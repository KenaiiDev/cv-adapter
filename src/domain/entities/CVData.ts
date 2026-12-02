export interface SkillCategory {
  category: string;
  items: string[];
}

/** Advisory analysis of how well the profile fits the vacancy; never rendered in the CV. */
export interface VacancyMatch {
  /** 0-100 */
  score: number;
  missing_keywords: string[];
}

export interface CVData {
  name: string;
  contact: {
    email: string;
    phone?: string;
    location?: string;
    linkedin?: string;
    github?: string;
  };
  summary: string;
  experience: {
    title: string;
    company: string;
    start_date: string;
    end_date: string;
    description: string;
  }[];
  education: {
    degree: string;
    institution: string;
    year: string;
    description?: string;
  }[];
  skills: SkillCategory[];
  languages: { language: string; level: string }[];
  match?: VacancyMatch;
  generated_at: string;
}

export function createEmptyCVData(): CVData {
  return {
    name: '',
    contact: { email: '' },
    summary: '',
    experience: [],
    education: [],
    skills: [],
    languages: [],
    generated_at: new Date().toISOString(),
  };
}