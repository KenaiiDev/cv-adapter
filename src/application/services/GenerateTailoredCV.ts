import type { Profile } from '../../domain/entities/Profile.js';
import type { CVData } from '../../domain/entities/CVData.js';
import type { IAIProvider, Language } from '../../interfaces/IAIProvider.js';
import type { IPDFGenerator } from '../../interfaces/IPDFGenerator.js';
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
  | { status: 'approved'; cvData: CVData; pdf: Buffer }
  | { status: 'cancelled'; cvData: CVData };

/**
 * Headless use case: generates a tailored CV, asks the approval port, and renders
 * the PDF in memory. It performs no file I/O, prompts, or process access.
 */
export class GenerateTailoredCV {
  constructor(
    private readonly aiProvider: IAIProvider,
    private readonly pdfGenerator: IPDFGenerator,
    private readonly logger: Logger = defaultLogger,
  ) {}

  async execute({ profile, vacancy, language, approval }: GenerateTailoredCVInput): Promise<GenerateTailoredCVResult> {
    const cvData = await new GenerateCV(this.aiProvider, this.logger).execute(profile, vacancy, language);
    this.logger.log('✅ CV generated successfully');

    if (!(await approval.review(cvData))) {
      return { status: 'cancelled', cvData };
    }

    this.logger.log('📄 Generating PDF...');
    const pdf = await this.pdfGenerator.generate(cvData, language);
    return { status: 'approved', cvData, pdf };
  }
}
