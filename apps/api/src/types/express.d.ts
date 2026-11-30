import { User } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      /** Set by the `authenticate` middleware after verifying the access token. */
      user?: User;
    }
  }
}

export {};
