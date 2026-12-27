import { z } from 'zod';

const passwordField = z.string().min(10).max(128);
const rollNoField = z.string().trim().min(1).max(20).transform((v) => v.toUpperCase());

export const RegisterSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: passwordField,
  rollNo: rollNoField.optional(),
  departmentId: z.string().optional(),
  year: z.number().int().min(1).max(4).optional(),
});

export const VerifyEmailSchema = z.object({
  token: z.string().min(1),
});

export const ResendVerificationSchema = z.object({
  email: z.string().email(),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  // No min-length enforcement on login — the password check handles wrong passwords
  password: z.string().min(1),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const ResetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: passwordField,
});

export const UpdateProfileSchema = z.object({
  name: z.string().min(1).optional(),
  rollNo: rollNoField.optional(),
  departmentId: z.string().optional(),
  year: z.number().int().positive().optional(),
  avatar: z.string().startsWith('data:image/jpeg;base64,').max(200000).nullable().optional(),
  bio: z.string().trim().max(160).optional(),
});

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type VerifyEmailInput = z.infer<typeof VerifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof ResendVerificationSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;