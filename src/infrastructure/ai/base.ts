import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import type { ExtractedProfile, IProfileExtractor } from '../../interfaces/IProfileExtractor.js';
import {
  PromptBuilder,
  ProfileExtractionPromptBuilder,
  getCurrentDate,
  type PromptOptions,
} from './PromptBuilder.js';
import {
  CVDataSchema,
  PROFILE_EXTRACTION_OUTPUT,
  ProfileExtractionSchema,
  TAILORED_CV_OUTPUT,
  formatZodError,
  type AIResponse,
  type ProfileExtractionResponse,
  type StructuredOutput,
} from './schemas.js';
import { DomainError } from '../../domain/errors/DomainError.js';

const MAX_ATTEMPTS = 2;
const MAX_ERROR_DETAIL_LENGTH = 300;
const promptBuilder = new PromptBuilder();
const profileExtractionPromptBuilder = new ProfileExtractionPromptBuilder();

export interface RequestPolicy {
  /** Abort a request (including reading its body) after this many milliseconds. */
  timeoutMs: number;
  /** Total attempts for responses worth retrying (429 and 5xx). */
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  sleep: (ms: number) => Promise<void>;
}

export const DEFAULT_REQUEST_POLICY: RequestPolicy = {
  timeoutMs: 120_000,
  maxAttempts: 3,
  baseDelayMs: 1_000,
  maxDelayMs: 30_000,
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
};

export interface JSONRequest {
  headers?: Record<string, string>;
  body: unknown;
}

export abstract class BaseAIProvider implements IAIProvider, IProfileExtractor {
  private readonly requestPolicy: RequestPolicy;

  constructor(requestPolicy: Partial<RequestPolicy> = {}) {
    this.requestPolicy = { ...DEFAULT_REQUEST_POLICY, ...requestPolicy };
  }

  abstract getProviderName(): string;
  abstract getModel(): string;
  abstract getEndpoint(): string;
  protected abstract callAPI(prompt: string, output: StructuredOutput): Promise<string>;

  /** Human-readable provider name used in error messages. */
  protected getDisplayName(): string {
    return this.getProviderName();
  }

  protected getErrorSuggestion(): string {
    return 'Check your AI_API_KEY and try again';
  }

  protected getConnectionSuggestion(): string {
    return 'Check your network connection and try again';
  }

  protected buildPrompt(profile: Profile, vacancy: string, language: Language, options: PromptOptions): string {
    return promptBuilder.build(profile, vacancy, language, options);
  }

  protected parseResponse(content: string): unknown {
    try {
      return JSON.parse(content.trim());
    } catch {
      throw new DomainError(
        `Failed to parse ${this.getDisplayName()} response as JSON`,
        'AI_ERROR',
        'The AI returned an invalid format. Try regenerating.'
      );
    }
  }

  protected requireAPIKey(apiKey: string | undefined): string {
    if (!apiKey) {
      throw new DomainError(
        `${this.getDisplayName()} API key not configured`,
        'AI_ERROR',
        'Set AI_API_KEY in your .env file'
      );
    }
    return apiKey;
  }

  protected async postJSON<T>(url: string, request: JSONRequest): Promise<T> {
    const { maxAttempts, sleep } = this.requestPolicy;

    for (let attempt = 1; ; attempt++) {
      const result = await this.sendJSON<T>(url, request);
      if (result.ok) return result.data;

      const retryable = result.status === 429 || result.status >= 500;
      if (!retryable || attempt >= maxAttempts) throw result.error;

      await sleep(this.retryDelay(attempt, result.retryAfter));
    }
  }

  private async sendJSON<T>(
    url: string,
    request: JSONRequest,
  ): Promise<{ ok: true; data: T } | { ok: false; status: number; retryAfter: string | null; error: DomainError }> {
    const { timeoutMs } = this.requestPolicy;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...request.headers },
        body: JSON.stringify(request.body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = (await response.text()).trim().slice(0, MAX_ERROR_DETAIL_LENGTH);
        return {
          ok: false,
          status: response.status,
          retryAfter: response.headers.get('retry-after'),
          error: new DomainError(
            `${this.getDisplayName()} API error: ${response.status}${detail ? ` - ${detail}` : ''}`,
            'AI_ERROR',
            this.getErrorSuggestion()
          ),
        };
      }

      return { ok: true, data: (await response.json()) as T };
    } catch (error) {
      if (controller.signal.aborted) {
        throw new DomainError(
          `${this.getDisplayName()} API request timed out after ${timeoutMs / 1000}s`,
          'AI_ERROR',
          'Try again, or configure a faster model'
        );
      }
      if (error instanceof TypeError) {
        throw new DomainError(
          `Could not reach the ${this.getDisplayName()} API: ${error.message}`,
          'AI_ERROR',
          this.getConnectionSuggestion()
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private retryDelay(attempt: number, retryAfter: string | null): number {
    const { baseDelayMs, maxDelayMs } = this.requestPolicy;
    const retryAfterSeconds = retryAfter === null ? NaN : Number(retryAfter);
    const delay = Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0
      ? retryAfterSeconds * 1000
      : baseDelayMs * 2 ** (attempt - 1);
    return Math.min(delay, maxDelayMs);
  }

  async generateCV(profile: Profile, vacancy: string, language: Language): Promise<CVData> {
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const options: PromptOptions = {
        currentDate: getCurrentDate(),
        previousError: lastError,
      };
      const prompt = this.buildPrompt(profile, vacancy, language, options);
      const response = await this.callAPI(prompt, TAILORED_CV_OUTPUT);
      const raw = this.parseResponse(response);

      const result = CVDataSchema.safeParse(raw);
      if (result.success) {
        const referenceError =
          this.validateExperienceReferences(result.data, profile) ??
          this.validateSkillReferences(result.data, profile);
        if (!referenceError) {
          return this.complete(result.data, profile);
        }

        lastError = referenceError;
        continue;
      }

      lastError = formatZodError(result.error);
    }

    throw new DomainError(
      `AI failed to produce valid CVData after ${MAX_ATTEMPTS} attempts`,
      'AI_VALIDATION',
      lastError
    );
  }

  async extractProfile(cvText: string): Promise<ExtractedProfile> {
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const prompt = profileExtractionPromptBuilder.build(cvText, lastError);
      const raw = this.parseResponse(await this.callAPI(prompt, PROFILE_EXTRACTION_OUTPUT));

      const result = ProfileExtractionSchema.safeParse(raw);
      if (!result.success) {
        lastError = formatZodError(result.error);
        continue;
      }

      lastError = findUngroundedFacts(result.data, cvText);
      if (!lastError) {
        return toExtractedProfile(result.data);
      }
    }

    throw new DomainError(
      `AI failed to extract a valid profile after ${MAX_ATTEMPTS} attempts`,
      'AI_VALIDATION',
      lastError
    );
  }

  private complete(cvData: AIResponse, profile: Profile): CVData {
    return {
      name: profile.name,
      contact: profile.contact,
      summary: cvData.summary,
      experience: cvData.experience.map(({ profile_index, description }) => ({
        ...profile.experience[profile_index],
        description,
      })),
      education: profile.education,
      skills: cvData.skills.map(({ category_index, item_indexes }) => {
        const category = profile.skills[category_index];
        return {
          category: category.category,
          items: item_indexes.map(itemIndex => category.items[itemIndex]),
        };
      }),
      languages: profile.languages,
      ...(cvData.match && { match: cvData.match }),
      generated_at: new Date().toISOString(),
    };
  }

  private validateExperienceReferences(cvData: AIResponse, profile: Profile): string | undefined {
    if (cvData.experience.length === 0 && profile.experience.length > 0) {
      return '- path experience: select at least one profile experience';
    }

    const invalidReference = cvData.experience.find(
      experience => experience.profile_index >= profile.experience.length
    );

    if (invalidReference) {
      return `- path experience: profile_index ${invalidReference.profile_index} does not reference a profile experience`;
    }

    const seen = new Set<number>();
    for (const { profile_index } of cvData.experience) {
      if (seen.has(profile_index)) {
        return `- path experience: profile_index ${profile_index} is referenced more than once`;
      }
      seen.add(profile_index);
    }

    return undefined;
  }

  private validateSkillReferences(cvData: AIResponse, profile: Profile): string | undefined {
    if (cvData.skills.length === 0 && profile.skills.some(category => category.items.length > 0)) {
      return '- path skills: select at least one profile skill';
    }

    const seenCategories = new Set<number>();
    for (const { category_index, item_indexes } of cvData.skills) {
      const category = profile.skills[category_index];
      if (!category) {
        return `- path skills: category_index ${category_index} does not reference a profile skill category`;
      }
      if (seenCategories.has(category_index)) {
        return `- path skills: category_index ${category_index} is referenced more than once`;
      }
      seenCategories.add(category_index);

      const seenItems = new Set<number>();
      for (const itemIndex of item_indexes) {
        if (itemIndex >= category.items.length) {
          return `- path skills: item_indexes ${itemIndex} does not reference a skill in category_index ${category_index}`;
        }
        if (seenItems.has(itemIndex)) {
          return `- path skills: item_indexes ${itemIndex} is referenced more than once in category_index ${category_index}`;
        }
        seenItems.add(itemIndex);
      }
    }

    return undefined;
  }
}

function normalizeForMatch(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Returns feedback for identity facts (name, email, roles and studies) that do
 * not appear in the CV text, so the AI cannot invent them.
 */
function findUngroundedFacts(extracted: ProfileExtractionResponse, cvText: string): string | undefined {
  const source = normalizeForMatch(cvText);
  const facts: Array<[path: string, value: string]> = [
    ['name', extracted.name],
    ['contact.email', extracted.contact.email],
    ...extracted.experience.flatMap((experience, index): Array<[string, string]> => [
      [`experience.${index}.title`, experience.title],
      [`experience.${index}.company`, experience.company],
    ]),
    ...extracted.education.flatMap((education, index): Array<[string, string]> => [
      [`education.${index}.degree`, education.degree],
      [`education.${index}.institution`, education.institution],
    ]),
  ];

  const ungrounded = facts.filter(([, value]) => {
    const normalized = normalizeForMatch(value);
    return normalized.length > 0 && !source.includes(normalized);
  });

  if (ungrounded.length === 0) return undefined;
  return ungrounded
    .map(([path, value]) => `- path ${path}: "${value}" does not appear in the CV text`)
    .join('\n');
}

function withoutEmpty<T extends Record<string, unknown>>(record: T): T {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== '')
  ) as T;
}

function toExtractedProfile(extracted: ProfileExtractionResponse): ExtractedProfile {
  return withoutEmpty({
    ...extracted,
    contact: { ...withoutEmpty(extracted.contact), email: extracted.contact.email },
    education: extracted.education.map(education => withoutEmpty(education)),
  });
}
