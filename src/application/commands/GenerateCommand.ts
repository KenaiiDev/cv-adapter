import * as path from 'path';
import type { IProfileRepository } from '../../interfaces/IProfileRepository.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import type { Logger } from '../../interfaces/Logger.js';
import { defaultLogger } from '../../interfaces/Logger.js';
import { GenerateTailoredCV } from '../services/GenerateTailoredCV.js';
import { DomainError } from '../../domain/errors/DomainError.js';
import {
  OUTPUT_FORMATS,
  isOutputFormat,
  type CVDocumentGenerator,
  type OutputFormat,
} from '../../interfaces/CVDocumentGenerator.js';
import type { GeneratedCVReview } from '../../interfaces/GeneratedCVReview.js';
import { DEFAULT_CV_FILENAME, type GeneratePrompts } from '../../interfaces/GeneratePrompts.js';
import { AutoApproveCVReview } from '../services/AutoApproveCVReview.js';
import { sanitizeFilename } from '../services/SanitizeFilename.js';
import type { FileWriter } from '../../interfaces/FileWriter.js';

export interface GenerateOptions {
  yes?: boolean;
  /** Output format; validated at runtime because it comes from the CLI. Defaults to pdf. */
  format?: string;
}

export class GenerateCommand {
  constructor(
    private readonly repository: IProfileRepository,
    private readonly aiProviderFactory: () => IAIProvider,
    private readonly review: GeneratedCVReview,
    private readonly prompts: GeneratePrompts,
    private readonly documentGenerators: Record<OutputFormat, CVDocumentGenerator>,
    private readonly fileWriter: FileWriter,
    private readonly logger: Logger = defaultLogger,
  ) {}

  async execute(vacancy: string, language?: Language, options: GenerateOptions = {}): Promise<void> {
    const format = options.format ?? 'pdf';
    if (!isOutputFormat(format)) {
      throw new DomainError(
        `Unsupported output format: ${format}`,
        'INVALID_FORMAT',
        'Use --format pdf, --format md or --format docx',
      );
    }
    const { extension, label } = OUTPUT_FORMATS[format];

    const interactive = this.review.isInteractive();
    if (!interactive && !options.yes) {
      throw new DomainError(
        'Generated CV requires approval in a non-interactive session',
        'GENERATE_APPROVAL_REQUIRED',
        'Run the command again with --yes and --lang <es|en> to approve the generated CV',
      );
    }
    if (!interactive && !language) {
      throw new DomainError(
        'Output language is required in a non-interactive session',
        'GENERATE_LANGUAGE_REQUIRED',
        'Pass --lang <es|en> when running without a TTY',
      );
    }

    const profile = await this.repository.load();
    if (!profile) {
      throw new DomainError(
        'No profile found. Run "cv init --pdf <path>" first.',
        'PROFILE_NOT_FOUND',
        'Run: cv init --pdf ~/path/to/your/cv.pdf'
      );
    }

    const lang: Language = language || await this.prompts.requestLanguage();
    const generateTailoredCV = new GenerateTailoredCV(
      this.aiProviderFactory(),
      this.documentGenerators[format],
      this.logger,
      label,
    );

    this.logger.log(`\n🎯 Vacancy: ${vacancy.substring(0, 80)}...`);
    this.logger.log(`🌐 Language: ${lang === 'es' ? 'Spanish' : 'English'}`);

    this.logger.log('\n📝 Generating CV...');
    const result = await generateTailoredCV.execute({
      profile,
      vacancy,
      language: lang,
      approval: options.yes ? new AutoApproveCVReview() : this.review,
    });

    if (result.status === 'cancelled') {
      this.logger.log('Generated CV cancelled.');
      return;
    }

    const filename = sanitizeFilename(interactive ? await this.prompts.requestFilename() : DEFAULT_CV_FILENAME);
    const outputPath = path.resolve(process.cwd(), `${filename}.${extension}`);
    await this.fileWriter.write(outputPath, result.document);

    this.logger.log(`✅ ${label} saved to: ${outputPath}`);
  }

}
