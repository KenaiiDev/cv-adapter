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

const OptionalTextSchema = z.string().optional();

/**
 * AI response for profile extraction. Structured output schemas require every
 * property, so optional fields may come back as empty strings; the extractor
 * drops them before building the profile.
 */
export const ProfileExtractionSchema = z.object({
  name: NonBlankTextSchema,
  contact: z.object({
    email: z.string(),
    phone: OptionalTextSchema,
    location: OptionalTextSchema,
    linkedin: OptionalTextSchema,
    github: OptionalTextSchema,
  }),
  summary: OptionalTextSchema,
  experience: z.array(z.object({
    title: z.string(),
    company: z.string(),
    start_date: z.string(),
    end_date: z.string(),
    description: z.string(),
  })),
  education: z.array(z.object({
    degree: z.string(),
    institution: z.string(),
    year: z.string(),
    description: OptionalTextSchema,
  })),
  skills: z.array(z.object({
    category: z.string(),
    items: z.array(z.string()),
  })),
  languages: z.array(z.object({
    language: z.string(),
    level: z.string(),
  })),
});

export type ProfileExtractionResponse = z.infer<typeof ProfileExtractionSchema>;

const text = { type: 'string' } as const;

function strictObject<const P extends Record<string, unknown>>(properties: P) {
  return {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties) as Array<keyof P>,
    properties,
  } as const;
}

/** JSON Schema sent to providers that support structured output for profile extraction. */
export const PROFILE_EXTRACTION_JSON_SCHEMA = strictObject({
  name: text,
  contact: strictObject({ email: text, phone: text, location: text, linkedin: text, github: text }),
  summary: text,
  experience: {
    type: 'array',
    items: strictObject({ title: text, company: text, start_date: text, end_date: text, description: text }),
  },
  education: {
    type: 'array',
    items: strictObject({ degree: text, institution: text, year: text, description: text }),
  },
  skills: {
    type: 'array',
    items: strictObject({ category: text, items: { type: 'array', items: text } }),
  },
  languages: {
    type: 'array',
    items: strictObject({ language: text, level: text }),
  },
});

/** A structured output request: the JSON schema and the name some providers require for it. */
export interface StructuredOutput {
  name: string;
  schema: object;
}

export const TAILORED_CV_OUTPUT: StructuredOutput = { name: 'tailored_cv', schema: AI_RESPONSE_JSON_SCHEMA };
export const PROFILE_EXTRACTION_OUTPUT: StructuredOutput = {
  name: 'cv_profile',
  schema: PROFILE_EXTRACTION_JSON_SCHEMA,
};

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map(i => `- path ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
}
