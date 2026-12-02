import type { CVData } from '../../domain/entities/CVData.js';
import type { CVDocumentGenerator } from '../../interfaces/CVDocumentGenerator.js';
import type { Language } from '../../interfaces/IAIProvider.js';
import { getCVSectionLabels } from '../CVSectionLabels.js';

/** Renders a CV as Markdown with the same sections and order as the PDF. */
export class CVMarkdownGenerator implements CVDocumentGenerator {
  async generate(cvData: CVData, language: Language): Promise<Buffer> {
    return Buffer.from(this.render(cvData, language), 'utf8');
  }

  private render(cvData: CVData, language: Language): string {
    const labels = getCVSectionLabels(language);
    const blocks: string[] = [`# ${cvData.name}`];

    const { contact } = cvData;
    const contactLines = [
      [contact.location, contact.phone],
      [contact.email, contact.github, contact.linkedin],
    ]
      .map(parts => parts.filter(Boolean).join(' • '))
      .filter(Boolean);
    if (contactLines.length > 0) blocks.push(contactLines.join('\n'));

    if (cvData.summary) {
      blocks.push(`## ${labels.profile}`, cvData.summary);
    }

    if (cvData.experience.length > 0) {
      blocks.push(`## ${labels.experience}`);
      for (const experience of cvData.experience) {
        blocks.push(`### ${[experience.title, experience.company].filter(Boolean).join(' — ')}`);
        blocks.push(`*${`${experience.start_date} – ${experience.end_date}`.trim()}*`);
        if (experience.description) blocks.push(this.highlightSkills(experience.description));
      }
    }

    if (cvData.education.length > 0) {
      blocks.push(`## ${labels.education}`);
      for (const education of cvData.education) {
        blocks.push(`### ${[education.degree, education.institution].filter(Boolean).join(' — ')}`);
        if (education.year) blocks.push(`*${education.year}*`);
      }
    }

    if (cvData.skills.length > 0) {
      blocks.push(
        `## ${labels.skills}`,
        cvData.skills.map(skill => `- **${skill.category}:** ${skill.items.join(', ')}`).join('\n'),
      );
    }

    if (cvData.languages.length > 0) {
      blocks.push(
        `## ${labels.languages}`,
        cvData.languages
          .map(({ language: name, level }) => `- ${level ? `${name} (${level})` : name}`)
          .join('\n'),
      );
    }

    return `${blocks.join('\n\n')}\n`;
  }

  /** The AI marks highlighted skills as [skill]; the PDF renders them bold. */
  private highlightSkills(text: string): string {
    return text.replace(/\[([^\]]+)\]/g, '**$1**');
  }
}
