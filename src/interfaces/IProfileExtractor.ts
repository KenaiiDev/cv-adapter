import type { Profile } from '../domain/entities/Profile.js';

export type ExtractedProfile = Omit<Profile, 'updated_at'>;

export interface IProfileExtractor {
  /** Extracts a structured profile from the plain text of a CV. */
  extractProfile(cvText: string): Promise<ExtractedProfile>;
}
