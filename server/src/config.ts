import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ quiet: true });

const serverRoot = path.join(__dirname, '..');

const isProduction = process.env.NODE_ENV === 'production';

function readJwtSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (isProduction) {
    throw new Error('JWT_SECRET must be set in production');
  }
  return 'local-development-secret';
}

export const config = {
  isProduction,
  port: Number(process.env.PORT) || 3000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:4200',
  databaseFile: path.resolve(serverRoot, process.env.DATABASE_FILE || 'data/pollpulse.db'),
  migrationsPath: path.join(serverRoot, 'migrations'),
  jwtSecret: readJwtSecret(),
};
