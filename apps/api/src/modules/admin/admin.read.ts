import { Request, Response, NextFunction, Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma';
import { authenticate } from '../../common/middleware/authenticate';
import { requireAdmin } from '../../common/middleware/requireAdmin';

function paging(req: Request) {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));
  return { page, limit };
}

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, 100) : undefined;
}

async function listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit } = paging(req);
    const search = text(req.query.search);
    const where: Prisma.UserWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { email: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          email: true,
          rollNo: true,
          roles: true,
          isActive: true,
          canCreateEvents: true,
          emailVerifiedAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);
    res.json({ items, total, page, limit });
  } catch (err) {
    next(err);
  }
}

async function auditLog(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { page, limit } = paging(req);
    const action = text(req.query.action);
    const where: Prisma.AuditLogWhereInput = action
      ? { action: { contains: action, mode: 'insensitive' } }
      : {};
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);
    const ids = Array.from(
      new Set(rows.map((r) => r.actorId).filter((x): x is string => typeof x === 'string')),
    );
    const people = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const byId = new Map(people.map((p) => [p.id, p]));
    const items = rows.map((r) => {
      const p = r.actorId ? byId.get(r.actorId) : undefined;
      return {
        id: r.id,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        meta: r.meta,
        createdAt: r.createdAt,
        actor: p ? { name: p.name, email: p.email } : null,
      };
    });
    res.json({ items, total, page, limit });
  } catch (err) {
    next(err);
  }
}

// Mounted at /admin (read-only endpoints)
export const adminReadRouter = Router();
adminReadRouter.get('/users', authenticate, requireAdmin, listUsers);
adminReadRouter.get('/audit-log', authenticate, requireAdmin, auditLog);