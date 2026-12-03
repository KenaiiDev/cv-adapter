import type { AIProviderConfig } from '../config/AppConfig.js';
import { BaseAIProvider, type RequestPolicy } from './base.js';
import type { StructuredOutput } from './schemas.js';

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
}

/**
 * Shared client for providers that expose the OpenAI Chat Completions API.
 * Subclasses only describe the endpoint, the default model and the
 * provider-specific request options.
 */
export abstract class OpenAICompatibleProvider extends BaseAIProvider {
  constructor(protected readonly config: AIProviderConfig = {}, requestPolicy: Partial<RequestPolicy> = {}) {
    super(requestPolicy);
  }

  protected abstract getDefaultModel(): string;
  protected abstract getRequestOptions(output: StructuredOutput): Record<string, unknown>;

  getModel(): string {
    return this.config.model || this.getDefaultModel();
  }

  protected async callAPI(prompt: string, output: StructuredOutput): Promise<string> {
    const data = await this.postJSON<ChatCompletionResponse>(this.getEndpoint(), {
      headers: { Authorization: `Bearer ${this.requireAPIKey(this.config.apiKey)}` },
      body: {
        model: this.getModel(),
        messages: [{ role: 'user', content: prompt }],
        ...this.getRequestOptions(output),
      },
    });

    return data.choices?.[0]?.message?.content || '';
  }
}
