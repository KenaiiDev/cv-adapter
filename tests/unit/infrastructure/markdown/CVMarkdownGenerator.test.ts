import { describe, expect, it } from 'vitest';
import { CVMarkdownGenerator } from '../../../../src/infrastructure/markdown/CVMarkdownGenerator.ts';
import type { CVData } from '../../../../src/domain/entities/CVData.ts';

const cvData: CVData = {
  name: 'Ada Lovelace',
  contact: {
    email: 'ada@example.com',
    phone: '+44 20 0000 0000',
    location: 'London',
    github: 'github.com/ada',
    linkedin: 'linkedin.com/in/ada',
  },
  summary: 'Mathematician and software pioneer.',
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

async function render(data: CVData, language: 'es' | 'en' = 'en'): Promise<string> {
  return (await new CVMarkdownGenerator().generate(data, language)).toString('utf8');
}

describe('CVMarkdownGenerator', () => {
  it('renders every CV section as Markdown', async () => {
    await expect(render(cvData)).resolves.toBe(`# Ada Lovelace

London • +44 20 0000 0000
ada@example.com • github.com/ada • linkedin.com/in/ada

## PROFILE

Mathematician and software pioneer.

## EXPERIENCE

### Analyst — Analytical Engine Co.

*1842 – 1843*

Wrote the first algorithm using **Bernoulli numbers**.

### Translator

*1840 –*

## EDUCATION

### Mathematics — Private tutoring

*1835*

## SKILLS

- **Languages:** Python, TypeScript
- **Math:** Calculus

## LANGUAGES

- English (Native)
- French
`);
  });

  it('uses Spanish section titles for Spanish CVs', async () => {
    const markdown = await render(cvData, 'es');

    expect(markdown).toContain('## PERFIL');
    expect(markdown).toContain('## EXPERIENCIA PROFESIONAL');
    expect(markdown).toContain('## EDUCACIÓN');
    expect(markdown).toContain('## HABILIDADES');
    expect(markdown).toContain('## IDIOMAS');
  });

  it('omits empty sections and contact lines', async () => {
    const markdown = await render({
      ...cvData,
      contact: { email: '' },
      summary: '',
      experience: [],
      education: [],
      skills: [],
      languages: [],
    });

    expect(markdown).toBe('# Ada Lovelace\n');
  });
});
