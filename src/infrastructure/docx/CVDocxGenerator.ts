import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Tab,
  TabStopType,
  TextRun,
  type IRunOptions,
} from 'docx';
import type { CVData } from '../../domain/entities/CVData.js';
import type { CVDocumentGenerator } from '../../interfaces/CVDocumentGenerator.js';
import type { Language } from '../../interfaces/IAIProvider.js';
import { getCVSectionLabels } from '../CVSectionLabels.js';

// Word measures pages and spacing in twips (1/20 pt) and font sizes in half-points.
const A4 = { width: 11906, height: 16838 };
const MARGIN = 500; // 25 pt, as in the PDF
const CONTENT_WIDTH = A4.width - 2 * MARGIN;
const FONT = 'Arial';
const GREY = '555555';
const LIGHT_GREY = '666666';

function pt(size: number): number {
  return size * 2;
}

/** Renders a CV as a Word document with the same sections, order and styling as the PDF. */
export class CVDocxGenerator implements CVDocumentGenerator {
  async generate(cvData: CVData, language: Language): Promise<Buffer> {
    const document = new Document({
      styles: { default: { document: { run: { font: FONT, size: pt(10) } } } },
      sections: [{
        properties: {
          page: {
            size: A4,
            margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
          },
        },
        children: this.render(cvData, language),
      }],
    });

    return Packer.toBuffer(document);
  }

  private render(cvData: CVData, language: Language): Paragraph[] {
    const labels = getCVSectionLabels(language);
    const paragraphs: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 80 },
        children: [new TextRun({ text: cvData.name.toUpperCase(), bold: true, size: pt(20) })],
      }),
    ];

    const { contact } = cvData;
    const contactLines = [
      [contact.location, contact.phone],
      [contact.email, contact.github, contact.linkedin],
    ]
      .map(parts => parts.filter(Boolean).join('  •  '))
      .filter(Boolean);
    for (const line of contactLines) {
      paragraphs.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: line, size: pt(9), color: '444444' })],
      }));
    }

    if (cvData.summary) {
      paragraphs.push(
        this.sectionTitle(labels.profile),
        new Paragraph({ spacing: { after: 120 }, children: [new TextRun(cvData.summary)] }),
      );
    }

    if (cvData.experience.length > 0) {
      paragraphs.push(this.sectionTitle(labels.experience));
      for (const experience of cvData.experience) {
        paragraphs.push(this.titleWithDate(
          experience.title,
          `${experience.start_date || ''} – ${experience.end_date || ''}`.trim(),
        ));
        if (experience.company) paragraphs.push(this.subtitle(experience.company));
        if (experience.description) {
          paragraphs.push(new Paragraph({
            spacing: { after: 160 },
            children: this.highlightSkills(experience.description),
          }));
        }
      }
    }

    if (cvData.education.length > 0) {
      paragraphs.push(this.sectionTitle(labels.education));
      for (const education of cvData.education) {
        paragraphs.push(this.titleWithDate(education.degree, education.year || ''));
        if (education.institution) paragraphs.push(this.subtitle(education.institution));
      }
    }

    if (cvData.skills.length > 0) {
      paragraphs.push(this.sectionTitle(labels.skills));
      for (const skill of cvData.skills) {
        paragraphs.push(new Paragraph({
          children: [
            new TextRun({ text: `${skill.category}: `, bold: true }),
            new TextRun(skill.items.join(' - ')),
          ],
        }));
      }
    }

    if (cvData.languages.length > 0) {
      paragraphs.push(
        this.sectionTitle(labels.languages),
        new Paragraph({
          children: [new TextRun(
            cvData.languages
              .map(({ language: name, level }) => (level ? `${name} (${level})` : name))
              .join('  •  '),
          )],
        }),
      );
    }

    return paragraphs;
  }

  private sectionTitle(title: string): Paragraph {
    return new Paragraph({
      spacing: { before: 240, after: 80 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '333333', space: 1 } },
      children: [new TextRun({ text: title, bold: true, size: pt(11) })],
    });
  }

  /** Bold uppercase title on the left and a grey date aligned to the right margin. */
  private titleWithDate(title: string, date: string): Paragraph {
    const children = [new TextRun({ text: title.toUpperCase(), bold: true, size: pt(11) })];
    if (date) {
      children.push(new TextRun({ children: [new Tab(), date], size: pt(9), color: LIGHT_GREY }));
    }
    return new Paragraph({
      spacing: { before: 120, after: 40 },
      tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
      children,
    });
  }

  private subtitle(text: string): Paragraph {
    return new Paragraph({
      spacing: { after: 60 },
      children: [new TextRun({ text, italics: true, color: GREY })],
    });
  }

  /** The AI marks highlighted skills as [skill]; they are rendered bold, as in the PDF. */
  private highlightSkills(text: string): TextRun[] {
    return text
      .split(/\[([^\]]+)\]/g)
      .map((part, index): IRunOptions => ({ text: part, bold: index % 2 === 1 }))
      .filter(run => run.text)
      .map(run => new TextRun(run));
  }
}
