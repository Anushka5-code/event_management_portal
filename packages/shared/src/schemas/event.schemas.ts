import { z } from 'zod';

const eventFields = {
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().min(1).max(5000),
  rules: z.string().trim().max(5000).optional(),
  conditions: z.string().trim().max(5000).optional(),
  poster: z.string().startsWith('data:image/jpeg;base64,').max(700000).nullable().optional(),
  venue: z.string().trim().min(1).max(200),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  registrationDeadline: z.coerce.date(),
  capacity: z.number().int().min(1).max(100000).nullable().optional(),
  points: z.number().int().min(0).max(100).optional(),
  feedbackRequired: z.boolean().optional(),
  coordinatorsCanAddVolunteers: z.boolean().optional(),
  coordinatorsCanManageCertificates: z.boolean().optional(),
  teamEvent: z.boolean().optional(),
  minTeamSize: z.number().int().min(2).max(20).nullable().optional(),
  maxTeamSize: z.number().int().min(2).max(20).nullable().optional(),
};

export const CreateEventSchema = z
  .object(eventFields)
  .refine((v) => v.endsAt.getTime() > v.startsAt.getTime(), {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  })
  .refine((v) => v.registrationDeadline.getTime() <= v.startsAt.getTime(), {
    message: 'registrationDeadline must be on or before startsAt',
    path: ['registrationDeadline'],
  });

export const UpdateEventSchema = z
  .object(eventFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const ApproveEventSchema = z
  .object({ remarks: z.string().trim().max(500).optional() })
  .optional();

export const RejectEventSchema = z.object({
  remarks: z.string().trim().min(1).max(500),
});

export const AssignApproverSchema = z.object({
  approverEmail: z.string().trim().toLowerCase().email().max(254),
});

export const AddTeamMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(['COORDINATOR', 'VOLUNTEER']),
});

export const ChangeTeamRoleSchema = z.object({
  role: z.enum(['COORDINATOR', 'VOLUNTEER']),
});

export type CreateEventInput = z.infer<typeof CreateEventSchema>;
export type UpdateEventInput = z.infer<typeof UpdateEventSchema>;
export type AddTeamMemberInput = z.infer<typeof AddTeamMemberSchema>;