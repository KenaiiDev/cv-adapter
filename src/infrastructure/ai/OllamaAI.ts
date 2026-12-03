import type { AIProviderConfig } from '../config/AppConfig.js';
import { BaseAIProvider, type RequestPolicy } from './base.js';
import type { StructuredOutput } from './schemas.js';

interface OllamaChatResponse {
  message?: { content?: string };
}

export class OllamaAI extends BaseAIProvider {
  constructor(private readonly config: AIProviderConfig = {}, requestPolicy: Partial<RequestPolicy> = {}) {
    super(requestPolicy);
  }

  getProviderName(): string {
    return 'ollama';
  }

  protected getDisplayName(): string {
    return 'Ollama';
  }

  protected getErrorSuggestion(): string {
    return 'Make sure Ollama is running locally (ollama serve)';
  }

  protected getConnectionSuggestion(): string {
    return this.getErrorSuggestion();
  }

  getModel(): string {
    return this.config.model || 'llama3.2';
  }

  getEndpoint(): string {
    const baseUrl = this.config.baseUrl || 'http://localhost:11434';
    return `${baseUrl}/api/chat`;
  }

  protected async callAPI(prompt: string, output: StructuredOutput): Promise<string> {
    const data = await this.postJSON<OllamaChatResponse>(this.getEndpoint(), {
      body: {
        model: this.getModel(),
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        format: output.schema,
      },
    });

    return data.message?.content || '';
  }
}
