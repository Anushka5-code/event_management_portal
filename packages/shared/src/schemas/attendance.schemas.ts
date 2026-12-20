import { z } from 'zod';

export const TokenSchema = z.object({
  token: z.string().trim().min(10).max(200),
});

export const CsvSchema = z.object({
  csv: z.string().min(1).max(400000),
});

export const ManualAttendanceSchema = z.object({
  present: z.boolean(),
});