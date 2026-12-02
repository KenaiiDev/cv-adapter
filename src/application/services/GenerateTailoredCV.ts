import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import type { CVDocumentGenerator } from '../../interfaces/CVDocumentGenerator.js';
import type { GeneratedCVReview } from '../../interfaces/GeneratedCVReview.js';
import type { Logger } from '../../interfaces/Logger.js';
import { defaultLogger } from '../../interfaces/Logger.js';
import { GenerateCV } from './GenerateCV.js';

export interface GenerateTailoredCVInput {
  profile: Profile;
  vacancy: string;
  language: Language;
  approval: Pick<GeneratedCVReview, 'review'>;
}

export type GenerateTailoredCVResult =
  | { status: 'approved'; cvData: CVData; document: Buffer }
  | { status: 'cancelled'; cvData: CVData };

/**
 * Headless use case: generates a tailored CV, asks the approval port, and renders
 * the document (PDF by default) in memory. It performs no file I/O, prompts, or process access.
 */
export class GenerateTailoredCV {
  constructor(
    private readonly aiProvider: IAIProvider,
    private readonly documentGenerator: CVDocumentGenerator,
    private readonly logger: Logger = defaultLogger,
    private readonly documentLabel = 'PDF',
  ) {}

  async execute({ profile, vacancy, language, approval }: GenerateTailoredCVInput): Promise<GenerateTailoredCVResult> {
    const cvData = await new GenerateCV(this.aiProvider, this.logger).execute(profile, vacancy, language);
    this.logger.log('✅ CV generated successfully');

    if (!(await approval.review(cvData))) {
      return { status: 'cancelled', cvData };
    }

    this.logger.log(`📄 Generating ${this.documentLabel}...`);
    const document = await this.documentGenerator.generate(cvData, language);
    return { status: 'approved', cvData, document };
  }
}
