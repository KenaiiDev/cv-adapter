import { z } from 'zod';

const NonBlankTextSchema = z.string().refine(value => value.trim().length > 0, {
  message: 'Text must not be empty or whitespace-only',
});

export interface AIResponse {
  summary: string;
  experience: Array<{
    profile_index: number;
    description: string;
  }>;
  skills: Array<{
    category_index: number;
    item_indexes: number[];
  }>;
  match?: {
    score: number;
    missing_keywords: string[];
  };
}

const ProfileIndexSchema = z.number().int().nonnegative();

export const CVDataSchema = z.object({
  summary: NonBlankTextSchema,
  experience: z.array(
    z.object({
      profile_index: ProfileIndexSchema,
      description: NonBlankTextSchema,
    })
  ),
  skills: z.array(
    z.object({
      category_index: ProfileIndexSchema,
      item_indexes: z.array(ProfileIndexSchema).nonempty(),
    })
  ),
  match: z
    .object({
      score: z.number().int().min(0).max(100),
      missing_keywords: z.array(NonBlankTextSchema),
    })
    .optional(),
}) satisfies z.ZodType<AIResponse>;

const integer = { type: 'integer' } as const;

/**
 * JSON Schema sent to providers that support structured output. It mirrors
 * CVDataSchema without value constraints (non-blank text, non-negative indexes,
 * non-empty arrays), which strict modes reject; CVDataSchema still validates them.
 */
export const AI_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'experience', 'skills', 'match'],
  properties: {
    summary: { type: 'string' },
    experience: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['profile_index', 'description'],
        properties: {
          profile_index: integer,
          description: { type: 'string' },
        },
      },
    },
    skills: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['category_index', 'item_indexes'],
        properties: {
          category_index: integer,
          item_indexes: { type: 'array', items: integer },
        },
      },
    },
    match: {
      type: 'object',
      additionalProperties: false,
      required: ['score', 'missing_keywords'],
      properties: {
        score: integer,
        missing_keywords: { type: 'array', items: { type: 'string' } },
      },
    },
  },
} as const;

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map(i => `- path ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
}
