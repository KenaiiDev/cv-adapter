import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { GenerateTailoredCV } from '../../../../src/application/services/GenerateTailoredCV.ts';
import type { IAIProvider } from '../../../../src/interfaces/IAIProvider.ts';
import type { IPDFGenerator } from '../../../../src/interfaces/IPDFGenerator.ts';
import type { GeneratedCVReview } from '../../../../src/interfaces/GeneratedCVReview.ts';
import type { Logger } from '../../../../src/interfaces/Logger.ts';
import type { CVData } from '../../../../src/domain/entities/CVData.ts';
import { createMockProfile } from '../../../helpers/mockData.ts';

describe('GenerateTailoredCV', () => {
  let aiProvider: MockProxy<IAIProvider>;
  let pdfGenerator: MockProxy<IPDFGenerator>;
  let approval: MockProxy<GeneratedCVReview>;
  let logger: MockProxy<Logger>;
  let useCase: GenerateTailoredCV;

  const profile = createMockProfile();
  const cvData: CVData = {
    ...profile,
    summary: 'Tailored summary',
    generated_at: '2026-12-01T00:00:00.000Z',
  };
  const pdf = Buffer.from('pdf-bytes');

  beforeEach(() => {
    aiProvider = mock<IAIProvider>();
    pdfGenerator = mock<IPDFGenerator>();
    approval = mock<GeneratedCVReview>();
    logger = mock<Logger>();

    aiProvider.getProviderName.mockReturnValue('test');
    aiProvider.generateCV.mockResolvedValue(cvData);
    pdfGenerator.generate.mockResolvedValue(pdf);
    useCase = new GenerateTailoredCV(aiProvider, pdfGenerator, logger);
  });

  it('returns the generated CV data and PDF buffer when the CV is approved', async () => {
    approval.review.mockResolvedValue(true);

    const result = await useCase.execute({ profile, vacancy: 'Data engineer', language: 'en', approval });

    expect(result).toEqual({ status: 'approved', cvData, document: pdf });
    expect(aiProvider.generateCV).toHaveBeenCalledWith(profile, 'Data engineer', 'en');
    expect(approval.review).toHaveBeenCalledWith(cvData);
    expect(pdfGenerator.generate).toHaveBeenCalledWith(cvData, 'en');
  });

  it('returns the CV data without rendering a PDF when the CV is not approved', async () => {
    approval.review.mockResolvedValue(false);

    const result = await useCase.execute({ profile, vacancy: 'Data engineer', language: 'es', approval });

    expect(result).toEqual({ status: 'cancelled', cvData });
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('names the rendered document format in its progress message', async () => {
    approval.review.mockResolvedValue(true);
    const markdownUseCase = new GenerateTailoredCV(aiProvider, pdfGenerator, logger, 'Markdown');

    await markdownUseCase.execute({ profile, vacancy: 'Data engineer', language: 'en', approval });

    expect(logger.log).toHaveBeenCalledWith('📄 Generating Markdown...');
    expect(logger.log).not.toHaveBeenCalledWith('📄 Generating PDF...');
  });

  it('does not ask for approval when generation fails', async () => {
    aiProvider.generateCV.mockRejectedValue(new Error('provider down'));

    await expect(
      useCase.execute({ profile, vacancy: 'Data engineer', language: 'es', approval })
    ).rejects.toThrow('provider down');

    expect(approval.review).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });
});
