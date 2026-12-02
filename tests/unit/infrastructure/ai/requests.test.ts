import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroqAI } from '../../../../src/infrastructure/ai/GroqAI.ts';
import { GeminiAI } from '../../../../src/infrastructure/ai/GeminiAI.ts';
import { OpenAIProvider } from '../../../../src/infrastructure/ai/OpenAI.ts';
import { AnthropicAI } from '../../../../src/infrastructure/ai/AnthropicAI.ts';
import { OllamaAI } from '../../../../src/infrastructure/ai/OllamaAI.ts';
import type { BaseAIProvider, RequestPolicy } from '../../../../src/infrastructure/ai/base.ts';
import type { AIProviderConfig } from '../../../../src/infrastructure/config/AppConfig.ts';
import { DomainError } from '../../../../src/domain/errors/DomainError.ts';
import { createMockProfile } from '../../../helpers/mockData.ts';

const validAIResponse = JSON.stringify({
  summary: 'Tailored summary',
  experience: [{ profile_index: 0, description: 'Tailored description' }],
  skills: [{ category_index: 0, item_indexes: [0] }],
});

const successBody = JSON.stringify({
  choices: [{ message: { content: validAIResponse } }],
  content: [{ type: 'text', text: validAIResponse }],
  candidates: [{ content: { parts: [{ text: validAIResponse }] } }],
  message: { content: validAIResponse },
});

const providers: Array<{
  name: string;
  create: (config: AIProviderConfig, policy: Partial<RequestPolicy>) => BaseAIProvider;
}> = [
  { name: 'GroqAI', create: (config, policy) => new GroqAI(config, policy) },
  { name: 'GeminiAI', create: (config, policy) => new GeminiAI(config, policy) },
  { name: 'OpenAIProvider', create: (config, policy) => new OpenAIProvider(config, policy) },
  { name: 'AnthropicAI', create: (config, policy) => new AnthropicAI(config, policy) },
  { name: 'OllamaAI', create: (config, policy) => new OllamaAI(config, policy) },
];

function response(status: number, body = successBody, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers });
}

function stubResponses(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const next of responses) fetchMock.mockResolvedValueOnce(next);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function groq(policy: Partial<RequestPolicy> = {}) {
  return new GroqAI({ apiKey: 'test-key' }, { sleep: vi.fn().mockResolvedValue(undefined), ...policy });
}

function generate(provider: BaseAIProvider) {
  return provider.generateCV(createMockProfile(), 'Vacancy', 'en');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AI provider request retries', () => {
  it.each(providers)('$name retries a 503 response and returns the next successful one', async ({ create }) => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const fetchMock = stubResponses(response(503, 'unavailable'), response(200));

    const cv = await generate(create({ apiKey: 'test-key' }, { sleep }));

    expect(cv.summary).toBe('Tailored summary');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledOnce();
  });

  it('retries a 429 response with exponential backoff', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const fetchMock = stubResponses(response(429, 'slow down'), response(500, 'boom'), response(200));

    await generate(groq({ sleep, baseDelayMs: 1000 }));

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
  });

  it('waits for the Retry-After header when the API sends one', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    stubResponses(response(429, 'slow down', { 'Retry-After': '7' }), response(200));

    await generate(groq({ sleep }));

    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it('caps the delay between retries', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    stubResponses(response(429, 'slow down', { 'Retry-After': '3600' }), response(200));

    await generate(groq({ sleep, maxDelayMs: 30_000 }));

    expect(sleep).toHaveBeenCalledWith(30_000);
  });

  it('reports the last error after the maximum number of attempts', async () => {
    const fetchMock = stubResponses(response(503, 'one'), response(503, 'two'), response(503, 'three'));

    await expect(generate(groq({ maxAttempts: 3 }))).rejects.toMatchObject({
      message: 'Groq API error: 503 - three',
      code: 'AI_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([400, 401, 404])('does not retry a %i response', async status => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const fetchMock = stubResponses(response(status, 'rejected'), response(200));

    await expect(generate(groq({ sleep }))).rejects.toBeInstanceOf(DomainError);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe('AI provider request timeout', () => {
  it('aborts a request that exceeds the timeout', async () => {
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(generate(groq({ timeoutMs: 20 }))).rejects.toMatchObject({
      message: 'Groq API request timed out after 0.02s',
      code: 'AI_ERROR',
      suggestion: 'Try again, or configure a faster model',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});

describe('AI provider network errors', () => {
  it('reports an unreachable API as a domain error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    await expect(generate(groq())).rejects.toMatchObject({
      message: 'Could not reach the Groq API: fetch failed',
      code: 'AI_ERROR',
      suggestion: 'Check your network connection and try again',
    });
  });

  it('suggests starting Ollama when it cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    await expect(generate(new OllamaAI({}, { sleep: vi.fn() }))).rejects.toMatchObject({
      suggestion: 'Make sure Ollama is running locally (ollama serve)',
    });
  });
});
