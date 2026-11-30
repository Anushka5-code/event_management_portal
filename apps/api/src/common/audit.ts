import type { Prisma } from '@prisma/client';

type TransactionClient = Omit<
  Prisma.TransactionClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

interface WriteAuditLogParams {
  tx: TransactionClient;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string;
  meta?: Record<string, unknown>;
}

/**
 * Writes a single AuditLog row inside the given Prisma transaction client.
 *
 * Always call this inside a `$transaction` block so the audit row is committed
 * atomically with the state change it records. If the transaction rolls back,
 * the audit row is also rolled back.
 *
 * @example
 * await prisma.$transaction(async (tx) => {
 *   await tx.user.update({ ... });
 *   await writeAuditLog({ tx, actorId: actor.id, action: 'role:grant', entity: 'User', entityId: target.id });
 * });
 */
export async function writeAuditLog({
  tx,
  actorId,
  action,
  entity,
  entityId,
  meta,
}: WriteAuditLogParams): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: actorId ?? null,
      action,
      entity,
      entityId,
      // Prisma's Json type does not accept Record<string,unknown> directly;
      // cast through Prisma.InputJsonValue to satisfy the strict type.
      meta: meta !== undefined ? (meta as Prisma.InputJsonValue) : undefined,
    },
  });
}
