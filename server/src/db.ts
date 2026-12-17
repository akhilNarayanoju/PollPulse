import { MongoClient, MongoServerError, type Collection } from 'mongodb';
import { config } from './config';

// Dates are ISO strings in one exact format, so comparing them as text compares times.

export interface UserDoc {
  _id: number;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface PollOption {
  id: number;
  text: string;
}

export interface PollDoc {
  _id: string;
  ownerId: number;
  question: string;
  /** In display order. */
  options: PollOption[];
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoteDoc {
  pollId: string;
  optionId: number;
  voterKey: string;
  createdAt: string;
}

export interface CommentDoc {
  _id: number;
  pollId: string;
  userId: number;
  /** Copied from the user, whose name can't change. */
  name: string;
  text: string;
  createdAt: string;
}

export interface QuestionDoc extends CommentDoc {
  upvoterIds: number[];
}

interface CounterDoc {
  _id: string;
  value: number;
}

export interface Db {
  users: Collection<UserDoc>;
  polls: Collection<PollDoc>;
  votes: Collection<VoteDoc>;
  comments: Collection<CommentDoc>;
  questions: Collection<QuestionDoc>;
  counters: Collection<CounterDoc>;
  ping(): Promise<void>;
}

/** Makes email lookups and the unique email index ignore upper and lower case. */
export const ignoreCase = { locale: 'en', strength: 2 };

export async function openDatabase(): Promise<Db> {
  const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const database = client.db();

  const db: Db = {
    users: database.collection('users'),
    polls: database.collection('polls'),
    votes: database.collection('votes'),
    comments: database.collection('comments'),
    questions: database.collection('questions'),
    counters: database.collection('counters'),
    async ping() {
      await database.command({ ping: 1 });
    },
  };

  // Does nothing for indexes that already exist.
  await Promise.all([
    db.users.createIndex({ email: 1 }, { unique: true, collation: ignoreCase }),
    db.polls.createIndex({ ownerId: 1, createdAt: -1 }),
    db.polls.createIndex({ startsAt: 1 }),
    db.polls.createIndex({ endsAt: 1 }),
    // One vote per browser per poll.
    db.votes.createIndex({ pollId: 1, voterKey: 1 }, { unique: true }),
    db.votes.createIndex({ pollId: 1, optionId: 1 }),
    db.comments.createIndex({ pollId: 1, _id: -1 }),
    db.questions.createIndex({ pollId: 1 }),
  ]);

  return db;
}

/** The next number in a sequence. Numbers are never reused. */
export async function nextId(
  db: Db,
  sequence: 'users' | 'options' | 'comments' | 'questions',
): Promise<number> {
  const counter = await db.counters.findOneAndUpdate(
    { _id: sequence },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return counter!.value;
}

/** True if a write failed because it broke a unique index. */
export function isDuplicate(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

/** How many votes each option of a poll has. Options without votes are missing. */
export async function countVotes(db: Db, pollId: string): Promise<Map<number, number>> {
  const counts = await db.votes
    .aggregate<{ _id: number; votes: number }>([
      { $match: { pollId } },
      { $group: { _id: '$optionId', votes: { $sum: 1 } } },
    ])
    .toArray();
  return new Map(counts.map((count) => [count._id, count.votes]));
}

let lastWork: Promise<unknown> = Promise.resolve();

/**
 * Runs `work` after any earlier work has finished, so what it checks stays true while it
 * writes. For example, an option can't be removed while someone is voting for it.
 *
 * This is not a transaction: nothing is undone on failure, so do every check before the
 * first write. It only covers this process, so run a single copy of the server.
 */
export function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const result = lastWork.then(work);
  lastWork = result.catch(() => undefined);
  return result;
}
