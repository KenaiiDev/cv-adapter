import type { AIProviderConfig } from '../config/AppConfig.js';
import { BaseAIProvider, type RequestPolicy } from './base.js';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

export class GeminiAI extends BaseAIProvider {
  constructor(private readonly config: AIProviderConfig = {}, requestPolicy: Partial<RequestPolicy> = {}) {
    super(requestPolicy);
  }

  getProviderName(): string {
    return 'gemini';
  }

  protected getDisplayName(): string {
    return 'Gemini';
  }

  getModel(): string {
    return this.config.model || 'gemini-3.8-flash';
  }

  getEndpoint(): string {
    return 'https://generativelanguage.googleapis.com/v1beta';
  }

  protected async callAPI(prompt: string): Promise<string> {
    const data = await this.postJSON<GeminiResponse>(
      `${this.getEndpoint()}/models/${this.getModel()}:generateContent`,
      {
        headers: { 'x-goog-api-key': this.requireAPIKey(this.config.apiKey) },
        body: {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
          },
        },
      },
    );

    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }
}
