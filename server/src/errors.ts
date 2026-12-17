import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

/** An error whose message is safe to show to the user. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Turns any error into one we can send. Logs it and hides the details if it's unexpected. */
export function toPublicError(err: any): { status: number; message: string } {
  if (err instanceof ZodError) {
    return { status: 400, message: err.issues[0]?.message ?? 'Invalid input' };
  }
  const status = typeof err?.status === 'number' ? err.status : 500;
  if (status < 500) return { status, message: err.message };

  console.error(err);
  return { status, message: 'Something went wrong' };
}

export const handleError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);

  const { status, message } = toPublicError(err);
  res.status(status).json({ error: message });
};
