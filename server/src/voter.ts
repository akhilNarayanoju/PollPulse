import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from './config';

const COOKIE = 'pollpulse_voter';
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** The anonymous id that limits each browser to one vote per poll. */
export function readVoterKey(req: Request): string | undefined {
  const value: unknown = req.cookies?.[COOKIE];
  return typeof value === 'string' && value.length <= 64 ? value : undefined;
}

/** Gives the browser a voter id when it first opens a poll, before it can vote. */
export function ensureVoterKey(req: Request, res: Response): string {
  const existing = readVoterKey(req);
  if (existing) return existing;

  const voterKey = randomUUID();
  res.cookie(COOKIE, voterKey, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: ONE_YEAR_MS,
  });
  return voterKey;
}
