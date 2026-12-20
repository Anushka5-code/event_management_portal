import { z } from 'zod';

export const GenerateCertificatesSchema = z.object({
  winnerEmails: z.array(z.string().trim().toLowerCase().email().max(254)).max(50).optional(),
});

export const RevokeCertificateSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

export const FeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});