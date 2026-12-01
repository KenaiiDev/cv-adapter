import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import { PromptBuilder, getCurrentDate, type PromptOptions } from './PromptBuilder.js';
import { CVDataSchema, formatZodError, type AIResponse } from './schemas.js';
import { DomainError } from '../../domain/errors/DomainError.js';

const MAX_ATTEMPTS = 2;

export abstract class BaseAIProvider implements IAIProvider {
  abstract getProviderName(): string;
  abstract getModel(): string;
  abstract getEndpoint(): string;
  protected abstract buildPrompt(profile: Profile, vacancy: string, language: Language, options: PromptOptions): string;
  protected abstract parseResponse(content: string): unknown;

  async generateCV(profile: Profile, vacancy: string, language: Language): Promise<CVData> {
    const promptBuilder = new PromptBuilder();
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

  protected abstract callAPI(prompt: string): Promise<string>;
}
