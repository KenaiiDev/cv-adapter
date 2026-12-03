import { PDFParser } from '../../infrastructure/parsers/PDFParser.js';
import { JSONProfileRepository } from '../../infrastructure/repositories/JSONProfileRepository.js';
import { ParseProfile } from '../services/ParseProfile.js';
import type { Logger } from '../../interfaces/Logger.js';
import { defaultLogger } from '../../interfaces/Logger.js';
import type { IProfileRepository } from '../../interfaces/IProfileRepository.js';
import type { IProfileExtractor } from '../../interfaces/IProfileExtractor.js';

export interface InitOptions {
  /** Parse the PDF with the configured AI provider instead of the regex parser. */
  aiParse?: boolean;
}

export class InitCommand {
  private parseProfile: ParseProfile;
  private repository: IProfileRepository;
  private logger: Logger;

  constructor(
    parseProfile: ParseProfile,
    repository: IProfileRepository,
    logger: Logger = defaultLogger,
  ) {
    this.parseProfile = parseProfile;
    this.repository = repository;
    this.logger = logger;
  }

  async execute(pdfPath: string, lang: 'es' | 'en' = 'es', options: InitOptions = {}): Promise<void> {
    let profile;
    if (options.aiParse) {
      this.logger.log(`📄 Parsing PDF with AI: ${pdfPath}`);
      profile = await this.parseProfile.fromPDFWithAI(pdfPath);
    } else {
      this.logger.log(`📄 Parsing PDF: ${pdfPath}`);
      profile = await this.parseProfile.fromPDF(pdfPath, lang);
    }
    await this.repository.save(profile);
    this.logger.log(`\n✅ Profile initialized successfully!`);
  }
}

export function createInitCommand(createExtractor?: () => IProfileExtractor): InitCommand {
  const parser = new PDFParser();
  const repository = new JSONProfileRepository();
  const parseProfile = new ParseProfile(parser, createExtractor);
  return new InitCommand(parseProfile, repository, defaultLogger);
}
