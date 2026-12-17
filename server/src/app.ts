import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { authRouter } from './auth';
import { config } from './config';
import type { Db } from './db';
import { discussionRouter } from './discussion';
import { handleError } from './errors';
import type { Live } from './live';
import { pollsRouter } from './polls';

export function createApp(db: Db, live: Live) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.clientUrl, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    await db.get('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter(db));
  app.use('/api/polls', pollsRouter(db, live));
  app.use('/api/polls', discussionRouter(db, live));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(handleError);

  return app;
}
