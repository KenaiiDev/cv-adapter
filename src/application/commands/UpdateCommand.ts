import { PDFParser } from '../../infrastructure/parsers/PDFParser.js';
import { JSONProfileRepository } from '../../infrastructure/repositories/JSONProfileRepository.js';
import { ParseProfile } from '../services/ParseProfile.js';
import type { IProfileRepository } from '../../interfaces/IProfileRepository.js';
import type { IProfileExtractor } from '../../interfaces/IProfileExtractor.js';
import type { Profile } from '../../domain/entities/Profile.js';
import type { Logger } from '../../interfaces/Logger.js';
import { defaultLogger } from '../../interfaces/Logger.js';
import { DomainError } from '../../domain/errors/DomainError.js';
import type { UpdateConfirmation } from '../../interfaces/UpdateConfirmation.js';
import { InquirerUpdateConfirmation } from '../../infrastructure/confirmation/InquirerUpdateConfirmation.js';
import { createProfileDiff, formatProfileDiff } from '../services/ProfileDiff.js';

export interface UpdateOptions {
  yes?: boolean;
  /** Parse the PDF with the configured AI provider instead of the regex parser. */
  aiParse?: boolean;
}

export class UpdateCommand {
  private parseProfile: ParseProfile;
  private repository: IProfileRepository;
  private logger: Logger;
  private confirmation: UpdateConfirmation;

  constructor(
    parseProfile: ParseProfile,
    repository: IProfileRepository,
    logger: Logger = defaultLogger,
    confirmation: UpdateConfirmation = new InquirerUpdateConfirmation(),
  ) {
    this.parseProfile = parseProfile;
    this.repository = repository;
    this.logger = logger;
    this.confirmation = confirmation;
  }

  async execute(
    pdfPath: string,
    lang: 'es' | 'en' = 'es',
    options: UpdateOptions = {},
  ): Promise<void> {
    const exists = await this.repository.exists();
    if (!exists) {
      this.logger.log('⚠️  No profile found. Running init instead...');
      const profile = await this.parse(pdfPath, lang, options);
      await this.repository.save(profile);
      this.logger.log(`\n✅ Profile created successfully!`);
      return;
    }

    const storedProfile = await this.repository.load();
    if (!storedProfile) {
      throw new DomainError('Stored profile could not be loaded', 'PROFILE_NOT_FOUND');
    }

    this.logger.log(`📄 Parsing updated PDF${options.aiParse ? ' with AI' : ''}: ${pdfPath}`);
    const profile = await this.parse(pdfPath, lang, options);
    this.logger.log(formatProfileDiff(createProfileDiff(storedProfile, profile)));

    if (!options.yes) {
      if (!this.confirmation.isInteractive()) {
        throw new DomainError(
          'Profile update requires confirmation in a non-interactive session',
          'UPDATE_CONFIRMATION_REQUIRED',
          'Run the update again with --yes to approve replacement',
        );
      }

      const confirmed = await this.confirmation.confirm('Replace the current profile?');
      if (!confirmed) {
        this.logger.log('Profile update cancelled.');
        return;
      }
    }

    await this.repository.replace(profile);
    this.logger.log(`\n✅ Profile updated successfully!`);
  }

  private parse(pdfPath: string, lang: 'es' | 'en', options: UpdateOptions): Promise<Profile> {
    return options.aiParse
      ? this.parseProfile.fromPDFWithAI(pdfPath)
      : this.parseProfile.fromPDF(pdfPath, lang);
  }
}

export function createUpdateCommand(createExtractor?: () => IProfileExtractor): UpdateCommand {
  const parser = new PDFParser();
  const repository = new JSONProfileRepository();
  const parseProfile = new ParseProfile(parser, createExtractor);
  return new UpdateCommand(
    parseProfile,
    repository,
    defaultLogger,
    new InquirerUpdateConfirmation(),
  );
}
