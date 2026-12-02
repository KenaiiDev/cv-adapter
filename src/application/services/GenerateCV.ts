import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import type { Logger } from '../../interfaces/Logger.js';
import { defaultLogger } from '../../interfaces/Logger.js';

export class GenerateCV {
  constructor(
    private readonly aiProvider: IAIProvider,
    private readonly logger: Logger = defaultLogger,
  ) {}

  async execute(profile: Profile, vacancy: string, language: Language): Promise<CVData> {
    this.logger.log(`🤖 Generating CV using ${this.aiProvider.getProviderName()}...`);

    return this.aiProvider.generateCV(profile, vacancy, language);
  }
}
