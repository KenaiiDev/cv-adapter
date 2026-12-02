import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';

export class GroqAI extends OpenAICompatibleProvider {
  getProviderName(): string {
    return 'groq';
  }

  protected getDisplayName(): string {
    return 'Groq';
  }

  protected getDefaultModel(): string {
    return 'openai/gpt-oss-120b';
  }

  getEndpoint(): string {
    return 'https://api.groq.com/openai/v1/chat/completions';
  }

  protected getRequestOptions(): Record<string, unknown> {
    return { temperature: 0.7, max_tokens: 4096, response_format: { type: 'json_object' } };
  }
}
