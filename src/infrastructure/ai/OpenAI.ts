import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';
import type { StructuredOutput } from './schemas.js';

export class OpenAIProvider extends OpenAICompatibleProvider {
  getProviderName(): string {
    return 'openai';
  }

  protected getDisplayName(): string {
    return 'OpenAI';
  }

  protected getDefaultModel(): string {
    return 'gpt-6-luna';
  }

  getEndpoint(): string {
    return 'https://api.openai.com/v1/chat/completions';
  }

  protected getRequestOptions(output: StructuredOutput): Record<string, unknown> {
    return {
      max_completion_tokens: 16000,
      response_format: {
        type: 'json_schema',
        json_schema: { name: output.name, strict: true, schema: output.schema },
      },
    };
  }
}
