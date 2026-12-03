import type { AIProviderConfig } from '../config/AppConfig.js';
import { BaseAIProvider, type RequestPolicy } from './base.js';
import type { StructuredOutput } from './schemas.js';

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string }>;
}

export class AnthropicAI extends BaseAIProvider {
  constructor(private readonly config: AIProviderConfig = {}, requestPolicy: Partial<RequestPolicy> = {}) {
    super(requestPolicy);
  }

  getProviderName(): string {
    return 'anthropic';
  }

  protected getDisplayName(): string {
    return 'Anthropic';
  }

  getModel(): string {
    return this.config.model || 'claude-haiku-5-5';
  }

  getEndpoint(): string {
    return 'https://api.anthropic.com/v1/messages';
  }

  protected async callAPI(prompt: string, output: StructuredOutput): Promise<string> {
    const data = await this.postJSON<AnthropicResponse>(this.getEndpoint(), {
      headers: {
        'x-api-key': this.requireAPIKey(this.config.apiKey),
        'anthropic-version': '2023-06-01',
      },
      body: {
        model: this.getModel(),
        max_tokens: 16000,
        output_config: { format: { type: 'json_schema', schema: output.schema } },
        messages: [{ role: 'user', content: prompt }],
      },
    });

    return data.content?.find(block => block.type === 'text')?.text || '';
  }
}
