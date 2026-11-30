import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = this.constructor.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NotFound extends AppError {
  constructor(message = 'Not found') {
    super(404, message, 'NOT_FOUND');
  }
}

export class Forbidden extends AppError {
  constructor(message = 'Forbidden', code = 'FORBIDDEN') {
    super(403, message, code);
  }
}

export class Conflict extends AppError {
  constructor(message = 'Conflict', code = 'CONFLICT') {
    super(409, message, code);
  }
}

export class Unauthorized extends AppError {
  constructor(message = 'Unauthorized', code = 'UNAUTHORIZED') {
    super(401, message, code);
  }
}

export class BadRequest extends AppError {
  public readonly details?: object;

  constructor(message = 'Bad request', details?: object, code = 'BAD_REQUEST') {
    super(400, message, code);
    this.details = details;
  }

  static fromZod(error: ZodError): BadRequest {
    return new BadRequest('Validation error', error.format(), 'VALIDATION_ERROR');
  }
}
