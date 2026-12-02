import type { Language } from '../interfaces/IAIProvider.js';

export interface CVSectionLabels {
  profile: string;
  experience: string;
  education: string;
  skills: string;
  languages: string;
}

export function getCVSectionLabels(language: Language): CVSectionLabels {
  return language === 'es'
    ? {
        profile: 'PERFIL',
        experience: 'EXPERIENCIA PROFESIONAL',
        education: 'EDUCACIÓN',
        skills: 'HABILIDADES',
        languages: 'IDIOMAS',
      }
    : {
        profile: 'PROFILE',
        experience: 'EXPERIENCE',
        education: 'EDUCATION',
        skills: 'SKILLS',
        languages: 'LANGUAGES',
      };
}
