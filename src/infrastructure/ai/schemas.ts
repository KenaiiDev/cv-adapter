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
}) satisfies z.ZodType<AIResponse>;

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map(i => `- path ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
}
