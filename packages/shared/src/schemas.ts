import { z } from 'zod';

export const userRoleSchema = z.enum(['fan', 'admin']);
export const extraTypeSchema = z.enum(['WD', 'NB', 'B', 'LB']);
export const wicketTypeSchema = z.enum([
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
  'retired_hurt',
]);
export const predictionBucketSchema = z.enum(['0-5', '6-10', '11+']);

export const signupSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(160),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const predictionRequestSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: predictionBucketSchema,
});

export const chatRequestSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty').max(300, 'Message max 300 chars'),
});

export const askRequestSchema = z.object({
  question: z.string().trim().min(2, 'Question is too short').max(400, 'Question max 400 chars'),
});

export const simulateRequestSchema = z
  .object({
    action: z.enum(['step', 'step_over', 'pause', 'resume', 'reset']).default('step'),
    runs: z.coerce.number().int().min(0).max(7).optional(),
    runsOffBat: z.coerce.number().int().min(0).max(6).optional(),
    extraType: extraTypeSchema.nullable().optional(),
    extraRuns: z.coerce.number().int().min(0).max(7).optional(),
    isWicket: z.boolean().optional(),
    wicketType: wicketTypeSchema.optional(),
    dismissedRole: z.enum(['striker', 'nonStriker']).optional(),
    fielderName: z.string().trim().max(80).optional(),
  })
  .optional()
  .default({ action: 'step' });

export const pushSubscribeSchema = z.object({
  matchId: z.string().trim().min(1).default('demo'),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({
      p256dh: z.string().min(1),
      auth: z.string().min(1),
    }),
  }),
});
