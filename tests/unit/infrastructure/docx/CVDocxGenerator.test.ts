import { describe, expect, it } from 'vitest';
import { CVDocxGenerator } from '../../../../src/infrastructure/docx/CVDocxGenerator.ts';
import type { CVData } from '../../../../src/domain/entities/CVData.ts';
import { readZipEntry } from '../../../helpers/readZipEntry.ts';

const cvData: CVData = {
  name: 'Ada Lovelace',
  contact: {
    email: 'ada@example.com',
    phone: '+44 20 0000 0000',
    location: 'London',
    github: 'github.com/ada',
    linkedin: 'linkedin.com/in/ada',
  },
  summary: 'Mathematician & software pioneer.',
  experience: [
    {
      title: 'Analyst',
      company: 'Analytical Engine Co.',
      start_date: '1842',
      end_date: '1843',
      description: 'Wrote the first algorithm using [Bernoulli numbers].',
    },
    { title: 'Translator', company: '', start_date: '1840', end_date: '', description: '' },
  ],
  education: [{ degree: 'Mathematics', institution: 'Private tutoring', year: '1835' }],
  skills: [
    { category: 'Languages', items: ['Python', 'TypeScript'] },
    { category: 'Math', items: ['Calculus'] },
  ],
  languages: [
    { language: 'English', level: 'Native' },
    { language: 'French', level: '' },
  ],
  generated_at: '2024-02-01T00:00:00.000Z',
};

async function documentXml(data: CVData, language: 'es' | 'en' = 'en'): Promise<string> {
  return readZipEntry(await new CVDocxGenerator().generate(data, language), 'word/document.xml');
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Visible text of each paragraph, with tabs as "\t". */
function paragraphs(xml: string): string[] {
  return [...xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map(([, body]) =>
    [...body.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:tab\/>/g)]
      .map(([tag, text]) => (tag === '<w:tab/>' ? '\t' : decodeXml(text)))
      .join(''),
  );
}

/** Runs whose properties mark them bold. */
function boldTexts(xml: string): string[] {
  return [...xml.matchAll(/<w:r>\s*<w:rPr>((?:(?!<\/w:rPr>)[\s\S])*)<\/w:rPr>\s*<w:t\b[^>]*>([^<]*)<\/w:t>/g)]
    .filter(([, properties]) => /<w:b\/>|<w:b w:val="(true|1)"\/>/.test(properties))
    .map(([, , text]) => decodeXml(text));
}

describe('CVDocxGenerator', () => {
  it('produces a Word document archive', async () => {
    const docx = await new CVDocxGenerator().generate(cvData, 'en');

    expect(docx.subarray(0, 2).toString('latin1')).toBe('PK');
    expect(readZipEntry(docx, '[Content_Types].xml')).toContain(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
    );
  });

  it('renders every CV section in the same order as the PDF', async () => {
    expect(paragraphs(await documentXml(cvData))).toEqual([
      'ADA LOVELACE',
      'London  •  +44 20 0000 0000',
      'ada@example.com  •  github.com/ada  •  linkedin.com/in/ada',
      'PROFILE',
      'Mathematician & software pioneer.',
      'EXPERIENCE',
      'ANALYST\t1842 – 1843',
      'Analytical Engine Co.',
      'Wrote the first algorithm using Bernoulli numbers.',
      'TRANSLATOR\t1840 –',
      'EDUCATION',
      'MATHEMATICS\t1835',
      'Private tutoring',
      'SKILLS',
      'Languages: Python - TypeScript',
      'Math: Calculus',
      'LANGUAGES',
      'English (Native)  •  French',
    ]);
  });

  it('renders highlighted skills, skill categories and headings in bold', async () => {
    const bold = boldTexts(await documentXml(cvData));

    expect(bold).toEqual(expect.arrayContaining([
      'ADA LOVELACE',
      'PROFILE',
      'ANALYST',
      'Bernoulli numbers',
      'Languages: ',
    ]));
    expect(bold).not.toContain('Wrote the first algorithm using ');
  });

  it('uses Spanish section titles for Spanish CVs', async () => {
    const text = paragraphs(await documentXml(cvData, 'es'));

    expect(text).toEqual(expect.arrayContaining([
      'PERFIL',
      'EXPERIENCIA PROFESIONAL',
      'EDUCACIÓN',
      'HABILIDADES',
      'IDIOMAS',
    ]));
  });

  it('omits empty sections and contact lines', async () => {
    const text = paragraphs(await documentXml({
      ...cvData,
      contact: { email: '' },
      summary: '',
      experience: [],
      education: [],
      skills: [],
      languages: [],
    }));

    expect(text).toEqual(['ADA LOVELACE']);
  });
});
