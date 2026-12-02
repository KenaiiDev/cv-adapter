import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import { PromptBuilder, getCurrentDate, type PromptOptions } from './PromptBuilder.js';
import { CVDataSchema, formatZodError, type AIResponse } from './schemas.js';
import { DomainError } from '../../domain/errors/DomainError.js';

const MAX_ATTEMPTS = 2;
const MAX_ERROR_DETAIL_LENGTH = 300;
const promptBuilder = new PromptBuilder();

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

export abstract class BaseAIProvider implements IAIProvider {
  private readonly requestPolicy: RequestPolicy;

  constructor(requestPolicy: Partial<RequestPolicy> = {}) {
    this.requestPolicy = { ...DEFAULT_REQUEST_POLICY, ...requestPolicy };
  }

  abstract getProviderName(): string;
  abstract getModel(): string;
  abstract getEndpoint(): string;
  protected abstract callAPI(prompt: string): Promise<string>;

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
      const cleaned = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      return JSON.parse(cleaned);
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
      const response = await this.callAPI(prompt);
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

  private complete(cvData: AIResponse, profile: Profile): CVData {
    const descriptions = new Map(
      cvData.experience.map(experience => [experience.profile_index, experience.description])
    );

    return {
      name: profile.name,
      contact: profile.contact,
      summary: cvData.summary,
      experience: profile.experience.map((experience, index) => ({
        ...experience,
        description: descriptions.get(index) ?? experience.description,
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
      generated_at: new Date().toISOString(),
    };
  }

  private validateExperienceReferences(cvData: AIResponse, profile: Profile): string | undefined {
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
