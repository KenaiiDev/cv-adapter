import { describe, it, expect } from 'vitest';
import { CVDataSchema, formatZodError } from '../../../../src/infrastructure/ai/schemas.ts';

describe('CVDataSchema', () => {
  it('should accept summary and profile-indexed experience descriptions', () => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [{ profile_index: 0, description: 'Tailored description' }],
      skills: [{ category_index: 0, item_indexes: [1, 0] }],
    });

    expect(result.success).toBe(true);
  });

  it('should strip AI-provided factual fields from the constrained response', () => {
    const result = CVDataSchema.safeParse({
      name: 'Invented Name',
      contact: { email: 'invented@example.com' },
      summary: 'Tailored summary',
      experience: [{ profile_index: 0, description: 'Tailored description', title: 'Invented Title' }],
      skills: [{ category_index: 0, item_indexes: [0], category: 'Invented Category' }],
      education: [],
    });

    expect(result).toEqual({
      success: true,
      data: {
        summary: 'Tailored summary',
        experience: [{ profile_index: 0, description: 'Tailored description' }],
        skills: [{ category_index: 0, item_indexes: [0] }],
      },
    });
  });

  it('should accept an optional vacancy match analysis', () => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [],
      skills: [],
      match: { score: 78, missing_keywords: ['Kubernetes', 'Go'] },
    });

    expect(result).toMatchObject({ success: true, data: { match: { score: 78, missing_keywords: ['Kubernetes', 'Go'] } } });
  });

  it.each([-1, 101, 50.5])('should reject a match score of %s', score => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [],
      skills: [],
      match: { score, missing_keywords: [] },
    });

    expect(result.success).toBe(false);
  });

  it('should reject blank missing keywords', () => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [],
      skills: [],
      match: { score: 50, missing_keywords: [' '] },
    });

    expect(result.success).toBe(false);
  });

  it('should reject a response missing the summary', () => {
    const result = CVDataSchema.safeParse({ experience: [] });

    expect(result.success).toBe(false);
  });

  it.each(['', '   '])('should reject an empty or whitespace-only summary', summary => {
    const result = CVDataSchema.safeParse({ summary, experience: [] });

    expect(result.success).toBe(false);
  });

  it.each(['', '   '])('should reject an empty or whitespace-only experience description', description => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [{ profile_index: 0, description }],
    });

    expect(result.success).toBe(false);
  });

  it('should reject a fractional profile experience index', () => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [{ profile_index: 0.5, description: 'Tailored description' }],
    });

    expect(result.success).toBe(false);
  });

  it('should reject a response missing the skill selection', () => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [],
    });

    expect(result.success).toBe(false);
  });

  it('should reject skills returned as free-text names instead of profile references', () => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [],
      skills: [{ category: 'Invented', items: ['Fabricated Skill'] }],
    });

    expect(result.success).toBe(false);
  });

  it.each([
    { category_index: -1, item_indexes: [0] },
    { category_index: 0.5, item_indexes: [0] },
    { category_index: 0, item_indexes: [-1] },
    { category_index: 0, item_indexes: [1.5] },
    { category_index: 0, item_indexes: [] },
  ])('should reject an invalid skill reference %o', skill => {
    const result = CVDataSchema.safeParse({
      summary: 'Tailored summary',
      experience: [],
      skills: [skill],
    });

    expect(result.success).toBe(false);
  });
});

describe('formatZodError', () => {
  it('should format a validation issue with its path and message', () => {
    const result = CVDataSchema.safeParse({ experience: [] });
    expect(result.success).toBe(false);
    if (result.success) return;

    expect(formatZodError(result.error)).toMatch(/^- path summary: /);
  });
});
