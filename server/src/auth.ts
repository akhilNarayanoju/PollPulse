import bcrypt from 'bcryptjs';
import { Router, type Request } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from './config';
import { ignoreCase, isDuplicate, nextId, type Db, type UserDoc } from './db';
import { HttpError } from './errors';

export interface User {
  id: number;
  name: string;
  email: string;
}

const email = z.string('Enter your email').trim().pipe(z.email('Enter a valid email'));

const registerInput = z.object({
  name: z.string('Enter your name').trim().min(1, 'Enter your name').max(80, 'Name is too long'),
  email,
  password: z
    .string('Enter a password')
    .min(8, 'Password must be at least 8 characters')
    // bcrypt only uses the first 72 bytes.
    .refine((value) => Buffer.byteLength(value) <= 72, 'Password is too long'),
});

const loginInput = z.object({
  email,
  password: z.string('Enter your password').min(1, 'Enter your password'),
});

function toUser(doc: UserDoc): User {
  return { id: doc._id, name: doc.name, email: doc.email };
}

function createSession(user: User) {
  const token = jwt.sign({}, config.jwtSecret, { subject: String(user.id), expiresIn: '7d' });
  return { token, user };
}

/** The logged-in user, or undefined if the request has no valid token. */
export async function findUser(db: Db, req: Request): Promise<User | undefined> {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  return scheme === 'Bearer' ? findUserByToken(db, token) : undefined;
}

export async function findUserByToken(db: Db, token: unknown): Promise<User | undefined> {
  if (typeof token !== 'string' || !token) return undefined;

  let userId: string | undefined;
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    userId = typeof payload === 'string' ? undefined : payload.sub;
  } catch {
    return undefined;
  }
  const doc = await db.users.findOne({ _id: Number(userId) });
  return doc ? toUser(doc) : undefined;
}

export async function requireUser(db: Db, req: Request): Promise<User> {
  const user = await findUser(db, req);
  if (!user) throw new HttpError(401, 'Please log in to continue');
  return user;
}

export function authRouter(db: Db) {
  const router = Router();

  router.post('/register', async (req, res) => {
    const input = registerInput.parse(req.body);
    const passwordHash = await bcrypt.hash(input.password, 10);

    const doc: UserDoc = {
      _id: await nextId(db, 'users'),
      name: input.name,
      email: input.email,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    try {
      await db.users.insertOne(doc);
    } catch (error) {
      if (isDuplicate(error)) {
        throw new HttpError(409, 'An account with this email already exists');
      }
      throw error;
    }

    res.status(201).json(createSession(toUser(doc)));
  });

  router.post('/login', async (req, res) => {
    const input = loginInput.parse(req.body);
    const doc = await db.users.findOne({ email: input.email }, { collation: ignoreCase });

    if (!doc || !(await bcrypt.compare(input.password, doc.passwordHash))) {
      throw new HttpError(401, 'Incorrect email or password');
    }
    res.json(createSession(toUser(doc)));
  });

  return router;
}
