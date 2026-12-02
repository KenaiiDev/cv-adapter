import { describe, expect, it } from 'vitest';
import { formatCVPreview } from '../../../../src/application/services/FormatCVPreview.ts';
import type { CVData } from '../../../../src/domain/entities/CVData.ts';

describe('formatCVPreview', () => {
  it('renders every PDF-backed CV field as readable deterministic text', () => {
    const cvData: CVData = {
      name: 'Ada Lovelace',
      contact: {
        email: 'ada@example.com',
        phone: '+44 20 0000 0000',
        location: 'London, UK',
        github: 'github.com/ada',
        linkedin: 'linkedin.com/in/ada',
      },
      summary: 'Mathematician and software pioneer.',
      experience: [{
        title: 'Analyst',
        company: 'Analytical Engines',
        start_date: '1842',
        end_date: '1843',
        description: 'Wrote the [first algorithm].',
      }],
      education: [{
        degree: 'Mathematics',
        institution: 'University of London',
        year: '1835',
        description: 'Private study',
      }],
      skills: [{ category: 'Languages', items: ['Mathematics', 'Algorithms'] }],
      languages: [{ language: 'English', level: 'Native' }],
      generated_at: '2024-02-01T00:00:00.000Z',
    };

    expect(formatCVPreview(cvData)).toBe([
      'Generated CV preview',
      '',
      'Ada Lovelace',
      'London, UK | +44 20 0000 0000',
      'ada@example.com | github.com/ada | linkedin.com/in/ada',
      '',
      'Profile',
      'Mathematician and software pioneer.',
      '',
      'Experience',
      'Analyst | 1842 – 1843',
      'Analytical Engines',
      'Wrote the [first algorithm].',
      '',
      'Education',
      'Mathematics | 1835',
      'University of London',
      '',
      'Skills',
      'Languages: Mathematics - Algorithms',
      '',
      'Languages',
      'English (Native)',
    ].join('\n'));
  });

  it('shows the vacancy match score and missing keywords after the CV sections', () => {
    const preview = formatCVPreview({
      name: 'Ada Lovelace',
      contact: { email: '' },
      summary: 'Pioneer.',
      experience: [],
      education: [],
      skills: [],
      languages: [],
      match: { score: 78, missing_keywords: ['Kubernetes', 'Go'] },
      generated_at: '2024-02-01T00:00:00.000Z',
    });

    expect(preview.endsWith([
      'Profile',
      'Pioneer.',
      '',
      'Vacancy match',
      'Score: 78/100',
      'Missing keywords: Kubernetes, Go',
    ].join('\n'))).toBe(true);
  });

  it('says when no vacancy keywords are missing', () => {
    const preview = formatCVPreview({
      name: 'Ada Lovelace',
      contact: { email: '' },
      summary: '',
      experience: [],
      education: [],
      skills: [],
      languages: [],
      match: { score: 95, missing_keywords: [] },
      generated_at: '2024-02-01T00:00:00.000Z',
    });

    expect(preview).toContain('Score: 95/100\nMissing keywords: none');
  });
});
