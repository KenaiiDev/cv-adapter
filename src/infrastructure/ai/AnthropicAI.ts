import type { AIProviderConfig } from '../config/AppConfig.js';
import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { Language } from '../../interfaces/IAIProvider.js';
import { BaseAIProvider } from './base.js';
import { PromptBuilder, type PromptOptions } from './PromptBuilder.js';
import { DomainError } from '../../domain/errors/DomainError.js';

const promptBuilder = new PromptBuilder();

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string }>;
}

export class AnthropicAI extends BaseAIProvider {
  constructor(private readonly config: AIProviderConfig = {}) {
    super();
  }

  getProviderName(): string {
    return 'anthropic';
  }

  getModel(): string {
    return this.config.model || 'claude-haiku-5-5';
  }

  getEndpoint(): string {
    return 'https://api.anthropic.com/v1/messages';
  }

  protected getAPIKey(): string {
    const key = this.config.apiKey;
    if (!key) {
      throw new DomainError(
        'Anthropic API key not configured',
        'AI_ERROR',
        'Set AI_API_KEY in your .env file'
      );
    }
    return key;
  }

  protected buildPrompt(profile: Profile, vacancy: string, language: Language, options: PromptOptions): string {
    return promptBuilder.build(profile, vacancy, language, options);
  }

  protected async callAPI(prompt: string): Promise<string> {
    const response = await fetch(this.getEndpoint(), {
      method: 'POST',
      headers: {
        'x-api-key': this.getAPIKey(),
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.getModel(),
        max_tokens: 16000,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!response.ok) {
      throw new DomainError(`Anthropic API error: ${response.status}`, 'AI_ERROR');
    }

    const data = (await response.json()) as AnthropicResponse;
    return data.content?.find(block => block.type === 'text')?.text || '';
  }

  protected parseResponse(content: string): Partial<CVData> {
    try {
      const cleaned = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      return JSON.parse(cleaned);
    } catch {
      throw new DomainError('Failed to parse Anthropic response', 'AI_ERROR');
    }
  }
}
