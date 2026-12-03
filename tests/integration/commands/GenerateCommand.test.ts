import * as path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { GenerateCommand } from '../../../src/application/commands/GenerateCommand.ts';
import type { IAIProvider } from '../../../src/interfaces/IAIProvider.ts';
import type { IProfileRepository } from '../../../src/interfaces/IProfileRepository.ts';
import type { GeneratedCVReview } from '../../../src/interfaces/GeneratedCVReview.ts';
import type { GeneratePrompts } from '../../../src/interfaces/GeneratePrompts.ts';
import type { IPDFGenerator } from '../../../src/interfaces/IPDFGenerator.ts';
import type { CVDocumentGenerator } from '../../../src/interfaces/CVDocumentGenerator.ts';
import type { FileWriter } from '../../../src/interfaces/FileWriter.ts';
import type { Logger } from '../../../src/interfaces/Logger.ts';
import type { CVData } from '../../../src/domain/entities/CVData.ts';
import type { Profile } from '../../../src/domain/entities/Profile.ts';

describe('GenerateCommand', () => {
  let repository: MockProxy<IProfileRepository>;
  let aiProvider: MockProxy<IAIProvider>;
  let review: MockProxy<GeneratedCVReview>;
  let prompts: MockProxy<GeneratePrompts>;
  let pdfGenerator: MockProxy<IPDFGenerator>;
  let markdownGenerator: MockProxy<CVDocumentGenerator>;
  let docxGenerator: MockProxy<CVDocumentGenerator>;
  let fileWriter: MockProxy<FileWriter>;
  let logger: MockProxy<Logger>;
  let command: GenerateCommand;

  const profile: Profile = {
    name: 'Ada Lovelace',
    contact: { email: 'ada@example.com' },
    experience: [],
    education: [],
    skills: [],
    languages: [],
    updated_at: '2024-01-01',
  };
  const cvData: CVData = {
    ...profile,
    summary: 'Mathematician and software pioneer.',
    generated_at: '2024-02-01T00:00:00.000Z',
  };

  beforeEach(() => {
    repository = mock<IProfileRepository>();
    aiProvider = mock<IAIProvider>();
    review = mock<GeneratedCVReview>();
    prompts = mock<GeneratePrompts>();
    pdfGenerator = mock<IPDFGenerator>();
    markdownGenerator = mock<CVDocumentGenerator>();
    docxGenerator = mock<CVDocumentGenerator>();
    fileWriter = mock<FileWriter>();
    logger = mock<Logger>();

    repository.load.mockResolvedValue(profile);
    aiProvider.generateCV.mockResolvedValue(cvData);
    review.isInteractive.mockReturnValue(true);
    review.review.mockResolvedValue(true);
    prompts.requestFilename.mockResolvedValue('ada-cv');
    pdfGenerator.generate.mockResolvedValue(Buffer.from('pdf'));
    markdownGenerator.generate.mockResolvedValue(Buffer.from('# md'));
    docxGenerator.generate.mockResolvedValue(Buffer.from('docx'));

    command = new GenerateCommand(
      repository,
      () => aiProvider,
      review,
      prompts,
      { pdf: pdfGenerator, md: markdownGenerator, docx: docxGenerator },
      fileWriter,
      logger,
    );
  });

  it('writes a PDF only after an interactive reviewer approves the generated CV', async () => {
    await command.execute('Software engineer vacancy', 'en');

    expect(review.review).toHaveBeenCalledWith(cvData);
    expect(prompts.requestFilename).toHaveBeenCalledOnce();
    expect(pdfGenerator.generate).toHaveBeenCalledWith(cvData, 'en');
    expect(fileWriter.write).toHaveBeenCalledWith(
      expect.stringMatching(/ada-cv\.pdf$/),
      Buffer.from('pdf'),
    );
  });

  it('exports the approved CV as Markdown with --format md', async () => {
    await command.execute('Data engineer', 'en', { format: 'md' });

    expect(markdownGenerator.generate).toHaveBeenCalledWith(cvData, 'en');
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
    expect(fileWriter.write).toHaveBeenCalledWith(path.resolve(process.cwd(), 'ada-cv.md'), Buffer.from('# md'));
    expect(logger.log).toHaveBeenCalledWith('📄 Generating Markdown...');
    expect(logger.log).toHaveBeenCalledWith(`✅ Markdown saved to: ${path.resolve(process.cwd(), 'ada-cv.md')}`);
  });

  it('exports the approved CV as Word with --format docx', async () => {
    await command.execute('Data engineer', 'en', { format: 'docx' });

    expect(docxGenerator.generate).toHaveBeenCalledWith(cvData, 'en');
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
    expect(fileWriter.write).toHaveBeenCalledWith(path.resolve(process.cwd(), 'ada-cv.docx'), Buffer.from('docx'));
    expect(logger.log).toHaveBeenCalledWith('📄 Generating Word...');
    expect(logger.log).toHaveBeenCalledWith(`✅ Word saved to: ${path.resolve(process.cwd(), 'ada-cv.docx')}`);
  });

  it('rejects an unsupported output format before calling the AI', async () => {
    await expect(command.execute('Data engineer', 'en', { format: 'html' })).rejects.toMatchObject({
      message: 'Unsupported output format: html',
      code: 'INVALID_FORMAT',
      suggestion: 'Use --format pdf, --format md or --format docx',
    });

    expect(aiProvider.generateCV).not.toHaveBeenCalled();
    expect(fileWriter.write).not.toHaveBeenCalled();
  });

  it('keeps the PDF inside the current directory when the filename contains a path', async () => {
    prompts.requestFilename.mockResolvedValue('../../outside/ada-cv');

    await command.execute('Software engineer vacancy', 'en');

    expect(fileWriter.write).toHaveBeenCalledWith(
      path.resolve(process.cwd(), 'outside-ada-cv.pdf'),
      Buffer.from('pdf'),
    );
  });

  it('cancels without prompting for a filename, generating a PDF, or writing a file when review is declined', async () => {
    review.review.mockResolvedValue(false);

    await command.execute('Software engineer vacancy', 'en');

    expect(logger.log).toHaveBeenCalledWith('Generated CV cancelled.');
    expect(prompts.requestFilename).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
    expect(fileWriter.write).not.toHaveBeenCalled();
  });

  it('refuses to generate outside a TTY session without explicit approval', async () => {
    review.isInteractive.mockReturnValue(false);

    await expect(command.execute('Software engineer vacancy', 'en')).rejects.toMatchObject({
      code: 'GENERATE_APPROVAL_REQUIRED',
      suggestion: 'Run the command again with --yes and --lang <es|en> to approve the generated CV',
    });

    expect(aiProvider.generateCV).not.toHaveBeenCalled();
    expect(review.review).not.toHaveBeenCalled();
    expect(prompts.requestFilename).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
    expect(fileWriter.write).not.toHaveBeenCalled();
  });

  it('propagates a missing profile without exiting the process or reporting it', async () => {
    repository.load.mockResolvedValue(null);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await expect(command.execute('Data engineer')).rejects.toMatchObject({ code: 'PROFILE_NOT_FOUND' });

    expect(exit).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('keeps the CLI progress messages in order around approval and saving', async () => {
    await command.execute('Data engineer', 'en');

    const messages = logger.log.mock.calls.map(([message]) => String(message));
    expect(messages).toEqual([
      expect.stringContaining('🎯 Vacancy: Data engineer'),
      '🌐 Language: English',
      '\n📝 Generating CV...',
      expect.stringContaining('🤖 Generating CV using'),
      '✅ CV generated successfully',
      '📄 Generating PDF...',
      expect.stringMatching(/^✅ PDF saved to: .*ada-cv\.pdf$/),
    ]);
  });

  it('approves automatically with --yes outside a TTY and saves under the default filename', async () => {
    review.isInteractive.mockReturnValue(false);

    await command.execute('Software engineer vacancy', 'en', { yes: true });

    expect(review.review).not.toHaveBeenCalled();
    expect(prompts.requestLanguage).not.toHaveBeenCalled();
    expect(prompts.requestFilename).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).toHaveBeenCalledWith(cvData, 'en');
    expect(fileWriter.write).toHaveBeenCalledWith(
      expect.stringMatching(/CV-generated\.pdf$/),
      Buffer.from('pdf'),
    );
  });

  it('requires --lang when approving with --yes outside a TTY', async () => {
    review.isInteractive.mockReturnValue(false);

    await expect(command.execute('Software engineer vacancy', undefined, { yes: true })).rejects.toMatchObject({
      code: 'GENERATE_LANGUAGE_REQUIRED',
      suggestion: 'Pass --lang <es|en> when running without a TTY',
    });

    expect(prompts.requestLanguage).not.toHaveBeenCalled();
    expect(aiProvider.generateCV).not.toHaveBeenCalled();
    expect(fileWriter.write).not.toHaveBeenCalled();
  });

  it('skips only the review with --yes in a TTY session', async () => {
    prompts.requestLanguage.mockResolvedValue('es');

    await command.execute('Software engineer vacancy', undefined, { yes: true });

    expect(review.review).not.toHaveBeenCalled();
    expect(prompts.requestLanguage).toHaveBeenCalledOnce();
    expect(prompts.requestFilename).toHaveBeenCalledOnce();
    expect(fileWriter.write).toHaveBeenCalledWith(expect.stringMatching(/ada-cv\.pdf$/), Buffer.from('pdf'));
  });
});
