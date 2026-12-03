import { describe, it, expect, vi, afterEach } from 'vitest';
import { OpenAIProvider } from '../../../../src/infrastructure/ai/OpenAI.ts';
import { AnthropicAI } from '../../../../src/infrastructure/ai/AnthropicAI.ts';
import { OllamaAI } from '../../../../src/infrastructure/ai/OllamaAI.ts';
import { PROFILE_EXTRACTION_JSON_SCHEMA } from '../../../../src/infrastructure/ai/schemas.ts';
import { DomainError } from '../../../../src/domain/errors/DomainError.ts';

const CV_TEXT = `Jane Doe
jane@example.com | +54 11 5555-5555 | Buenos Aires
EXPERIENCE
Senior Developer - Acme Corp
Jan 2020 - Present
Built payment services.
EDUCATION
Computer Science - University of Buenos Aires - 2018
SKILLS
Languages: TypeScript, Go
LANGUAGES
English - Advanced`;

function extractedProfile(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Jane Doe',
    contact: {
      email: 'jane@example.com',
      phone: '+54 11 5555-5555',
      location: 'Buenos Aires',
      linkedin: '',
      github: '',
    },
    summary: '',
    experience: [{
      title: 'Senior Developer',
      company: 'Acme Corp',
      start_date: 'Jan 2020',
      end_date: 'Present',
      description: 'Built payment services.',
    }],
    education: [{
      degree: 'Computer Science',
      institution: 'University of Buenos Aires',
      year: '2018',
      description: '',
    }],
    skills: [{ category: 'Languages', items: ['TypeScript', 'Go'] }],
    languages: [{ language: 'English', level: 'Advanced' }],
    ...overrides,
  };
}

function chatResponse(content: unknown) {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function stubFetchSequence(...contents: unknown[]) {
  const fetchMock = vi.fn();
  for (const content of contents) {
    fetchMock.mockResolvedValueOnce(chatResponse(content));
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>, call = 0): Record<string, unknown> {
  const init = fetchMock.mock.calls[call][1] as RequestInit;
  return JSON.parse(init.body as string);
}

function sentPrompt(fetchMock: ReturnType<typeof vi.fn>, call = 0): string {
  const messages = sentBody(fetchMock, call).messages as Array<{ content: string }>;
  return messages[0].content;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AI profile extraction', () => {
  it('returns the profile extracted from the CV text without updated_at', async () => {
    stubFetchSequence(extractedProfile());

    const profile = await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    expect(profile).toEqual({
      name: 'Jane Doe',
      contact: { email: 'jane@example.com', phone: '+54 11 5555-5555', location: 'Buenos Aires' },
      experience: [{
        title: 'Senior Developer',
        company: 'Acme Corp',
        start_date: 'Jan 2020',
        end_date: 'Present',
        description: 'Built payment services.',
      }],
      education: [{ degree: 'Computer Science', institution: 'University of Buenos Aires', year: '2018' }],
      skills: [{ category: 'Languages', items: ['TypeScript', 'Go'] }],
      languages: [{ language: 'English', level: 'Advanced' }],
    });
  });

  it('sends the CV text in the prompt and asks for verbatim extraction', async () => {
    const fetchMock = stubFetchSequence(extractedProfile());

    await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    const prompt = sentPrompt(fetchMock);
    expect(prompt).toContain(CV_TEXT);
    expect(prompt).toContain('Copy names, companies, titles, institutions and dates exactly as they appear');
  });

  it('requests the profile extraction JSON schema instead of the tailored CV schema', async () => {
    const fetchMock = stubFetchSequence(extractedProfile());

    await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    expect(sentBody(fetchMock).response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'cv_profile', strict: true, schema: PROFILE_EXTRACTION_JSON_SCHEMA },
    });
  });

  it('passes the extraction schema to Anthropic and Ollama structured output', async () => {
    const anthropicFetch = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(extractedProfile()) }] }),
      { status: 200 },
    ));
    vi.stubGlobal('fetch', anthropicFetch);
    await new AnthropicAI({ apiKey: 'test-key' }).extractProfile(CV_TEXT);
    expect(sentBody(anthropicFetch).output_config).toEqual({
      format: { type: 'json_schema', schema: PROFILE_EXTRACTION_JSON_SCHEMA },
    });

    const ollamaFetch = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ message: { content: JSON.stringify(extractedProfile()) } }),
      { status: 200 },
    ));
    vi.stubGlobal('fetch', ollamaFetch);
    await new OllamaAI().extractProfile(CV_TEXT);
    expect(sentBody(ollamaFetch).format).toEqual(PROFILE_EXTRACTION_JSON_SCHEMA);
  });

  it('retries with feedback when an extracted fact does not appear in the CV text', async () => {
    const invented = extractedProfile({
      experience: [{
        title: 'Senior Developer',
        company: 'Globex',
        start_date: 'Jan 2020',
        end_date: 'Present',
        description: 'Built payment services.',
      }],
    });
    const fetchMock = stubFetchSequence(invented, extractedProfile());

    const profile = await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentPrompt(fetchMock, 1)).toContain(
      '- path experience.0.company: "Globex" does not appear in the CV text',
    );
    expect(profile.experience[0].company).toBe('Acme Corp');
  });

  it('retries with feedback when the response does not match the profile schema', async () => {
    const fetchMock = stubFetchSequence(extractedProfile({ name: '  ' }), extractedProfile());

    await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentPrompt(fetchMock, 1)).toContain('- path name: Text must not be empty or whitespace-only');
  });

  it('fails with AI_VALIDATION after two invalid attempts', async () => {
    const invented = extractedProfile({ name: 'John Smith' });
    stubFetchSequence(invented, invented);

    await expect(
      new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT),
    ).rejects.toMatchObject({
      constructor: DomainError,
      code: 'AI_VALIDATION',
      message: 'AI failed to extract a valid profile after 2 attempts',
      suggestion: '- path name: "John Smith" does not appear in the CV text',
    });
  });

  it('keeps an empty email, which the profile requires, when the CV has none', async () => {
    stubFetchSequence(extractedProfile({
      contact: { email: '', phone: '', location: '', linkedin: '', github: '' },
    }));

    const profile = await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    expect(profile.contact).toEqual({ email: '' });
  });

  it('matches facts ignoring case and repeated whitespace', async () => {
    const fetchMock = stubFetchSequence(extractedProfile({ name: 'JANE   doe' }));

    const profile = await new OpenAIProvider({ apiKey: 'test-key' }).extractProfile(CV_TEXT);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(profile.name).toBe('JANE   doe');
  });
});
