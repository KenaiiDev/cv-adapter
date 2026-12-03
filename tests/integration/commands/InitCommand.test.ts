import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { IParser } from '../../../src/interfaces/IParser.ts';
import type { IProfileRepository } from '../../../src/interfaces/IProfileRepository.ts';
import type { ParseProfile } from '../../../src/application/services/ParseProfile.ts';
import type { Logger } from '../../../src/interfaces/Logger.ts';
import type { Profile } from '../../../src/domain/entities/Profile.ts';
import { InitCommand } from '../../../src/application/commands/InitCommand.ts';

describe('InitCommand', () => {
  let mockParser: MockProxy<IParser>;
  let mockRepo: MockProxy<IProfileRepository>;
  let mockParseProfile: MockProxy<ParseProfile>;
  let mockLogger: MockProxy<Logger>;
  let command: InitCommand;

  const mockProfile: Profile = {
    name: 'Test User',
    contact: { email: 'test@example.com' },
    experience: [],
    education: [],
    skills: [{ category: 'Languages', items: ['JavaScript'] }],
    languages: [],
    updated_at: '2024-01-01',
  };

  beforeEach(() => {
    mockParser = mock<IParser>();
    mockRepo = mock<IProfileRepository>();
    mockParseProfile = mock<ParseProfile>();
    mockLogger = mock<Logger>();

    command = new InitCommand(mockParseProfile, mockRepo, mockLogger);
  });

  it('should log parsing message and call parseProfile.fromPDF', async () => {
    mockParseProfile.fromPDF.mockResolvedValue(mockProfile);
    mockLogger.log.mockImplementation(() => {});

    await command.execute('/path/to/cv.pdf');

    expect(mockLogger.log).toHaveBeenCalledWith('📄 Parsing PDF: /path/to/cv.pdf');
    expect(mockParseProfile.fromPDF).toHaveBeenCalledWith('/path/to/cv.pdf', 'es');
  });

  it('should log success message on successful init', async () => {
    mockParseProfile.fromPDF.mockResolvedValue(mockProfile);
    mockLogger.log.mockImplementation(() => {});

    await command.execute('/path/to/cv.pdf');

    expect(mockLogger.log).toHaveBeenCalledWith(expect.stringContaining('✅ Profile initialized successfully'));
  });

  it('persists the validated candidate explicitly', async () => {
    mockParseProfile.fromPDF.mockResolvedValue(mockProfile);

    await command.execute('/path/to/cv.pdf');

    expect(mockRepo.save).toHaveBeenCalledWith(mockProfile);
  });

  it('should use default language es when not specified', async () => {
    mockParseProfile.fromPDF.mockResolvedValue(mockProfile);
    mockLogger.log.mockImplementation(() => {});

    await command.execute('/path/to/cv.pdf');

    expect(mockParseProfile.fromPDF).toHaveBeenCalledWith('/path/to/cv.pdf', 'es');
  });

  it('should accept custom language parameter', async () => {
    mockParseProfile.fromPDF.mockResolvedValue(mockProfile);
    mockLogger.log.mockImplementation(() => {});

    await command.execute('/path/to/cv.pdf', 'en');

    expect(mockParseProfile.fromPDF).toHaveBeenCalledWith('/path/to/cv.pdf', 'en');
  });

  it.each([
    ['a DomainError', async () => {
      const { DomainError } = await import('../../../src/domain/errors/DomainError.ts');
      return new DomainError('Parse failed', 'PARSE_ERROR');
    }],
    ['an unexpected error', async () => new Error('Unexpected error')],
  ])('propagates %s without exiting the process or reporting it', async (_case, createError) => {
    const error = await createError();
    mockParseProfile.fromPDF.mockRejectedValue(error);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await expect(command.execute('/path/to/cv.pdf')).rejects.toBe(error);

    expect(exit).not.toHaveBeenCalled();
    expect(mockLogger.error).not.toHaveBeenCalled();
  });

  it('parses the PDF with the AI when aiParse is requested', async () => {
    mockParseProfile.fromPDFWithAI.mockResolvedValue(mockProfile);

    await command.execute('/path/to/cv.pdf', 'es', { aiParse: true });

    expect(mockLogger.log).toHaveBeenCalledWith('📄 Parsing PDF with AI: /path/to/cv.pdf');
    expect(mockParseProfile.fromPDFWithAI).toHaveBeenCalledWith('/path/to/cv.pdf');
    expect(mockParseProfile.fromPDF).not.toHaveBeenCalled();
    expect(mockRepo.save).toHaveBeenCalledWith(mockProfile);
  });
});
