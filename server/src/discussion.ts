import { Router } from 'express';
import { z } from 'zod';
import { requireUser, type User } from './auth';
import { transaction, type Db } from './db';
import { HttpError } from './errors';
import type { Live } from './live';
import { createRateLimiter } from './rate-limit';

const COMMENT_HISTORY = 50;
const MAX_QUESTIONS = 200;

/** A chat message or a question. Text is stored as typed: Angular escapes it when showing it. */
export interface Comment {
  id: number;
  userId: number;
  name: string;
  text: string;
  createdAt: string;
}

export interface Question extends Comment {
  upvotes: number;
}

const messageText = z
  .string('Write a message first')
  .trim()
  .min(1, 'Write a message first')
  .max(500, 'Messages must be 500 characters or fewer');

const questionInput = z.object({ text: messageText });
const upvoteInput = z.object({ upvoted: z.boolean() });

async function requirePoll(db: Db, pollId: string) {
  if (!(await db.get('SELECT id FROM polls WHERE id = ?', pollId))) {
    throw new HttpError(404, 'Poll not found');
  }
}

async function addMessage(
  db: Db,
  table: 'comments' | 'questions',
  pollId: string,
  user: User,
  input: unknown,
): Promise<Comment> {
  const text = messageText.parse(input);
  const createdAt = new Date().toISOString();
  const id = await transaction(db, async () => {
    await requirePoll(db, pollId);
    const { lastID } = await db.run(
      `INSERT INTO ${table} (poll_id, user_id, text, created_at) VALUES (?, ?, ?, ?)`,
      pollId,
      user.id,
      text,
      createdAt,
    );
    return lastID!;
  });
  return { id, userId: user.id, name: user.name, text, createdAt };
}

/** Saves a chat message. Called by the socket server, which then sends it to everyone. */
export function addComment(db: Db, pollId: string, user: User, input: unknown) {
  return addMessage(db, 'comments', pollId, user, input);
}

/** Chat history and Q&A. Both need a login to read as well as to write. */
export function discussionRouter(db: Db, live: Live) {
  const router = Router();
  const allowQuestion = createRateLimiter(5, 60_000);
  const allowUpvote = createRateLimiter(20, 10_000);

  router.get('/:id/comments', async (req, res) => {
    await requireUser(db, req);
    const comments = await db.all<Comment[]>(
      `SELECT comments.id, user_id AS userId, name, text, comments.created_at AS createdAt
       FROM comments JOIN users ON users.id = user_id
       WHERE poll_id = ? ORDER BY comments.id DESC LIMIT ?`,
      String(req.params.id),
      COMMENT_HISTORY,
    );
    res.json(comments.reverse());
  });

  router.get('/:id/questions', async (req, res) => {
    const user = await requireUser(db, req);
    const questions = await db.all<(Question & { upvoted: number })[]>(
      `SELECT questions.id, user_id AS userId, name, text, questions.created_at AS createdAt,
              (SELECT COUNT(*) FROM question_upvotes WHERE question_id = questions.id) AS upvotes,
              EXISTS (SELECT 1 FROM question_upvotes
                      WHERE question_id = questions.id AND user_id = ?) AS upvoted
       FROM questions JOIN users ON users.id = user_id
       WHERE poll_id = ? ORDER BY upvotes DESC, questions.id LIMIT ?`,
      user.id,
      String(req.params.id),
      MAX_QUESTIONS,
    );
    res.json(questions.map((question) => ({ ...question, upvoted: question.upvoted === 1 })));
  });

  router.post('/:id/questions', async (req, res) => {
    const user = await requireUser(db, req);
    const { text } = questionInput.parse(req.body);
    if (!allowQuestion(user.id)) {
      throw new HttpError(429, "You're asking questions too quickly. Try again in a minute.");
    }
    const pollId = String(req.params.id);
    const question: Question = {
      ...(await addMessage(db, 'questions', pollId, user, text)),
      upvotes: 0,
    };
    live.questionAdded(pollId, question);
    res.status(201).json({ ...question, upvoted: false });
  });

  router.put('/:id/questions/:questionId/upvote', async (req, res) => {
    const user = await requireUser(db, req);
    const { upvoted } = upvoteInput.parse(req.body);
    if (!allowUpvote(user.id)) throw new HttpError(429, 'Too many upvotes. Try again shortly.');

    const pollId = String(req.params.id);
    const questionId = Number(req.params.questionId);
    const upvotes = await transaction(db, async () => {
      const question = await db.get(
        'SELECT id FROM questions WHERE id = ? AND poll_id = ?',
        questionId,
        pollId,
      );
      if (!question) throw new HttpError(404, 'Question not found');

      await db.run(
        upvoted
          ? 'INSERT OR IGNORE INTO question_upvotes (question_id, user_id) VALUES (?, ?)'
          : 'DELETE FROM question_upvotes WHERE question_id = ? AND user_id = ?',
        questionId,
        user.id,
      );
      const row = await db.get<{ total: number }>(
        'SELECT COUNT(*) AS total FROM question_upvotes WHERE question_id = ?',
        questionId,
      );
      return row?.total ?? 0;
    });

    live.questionUpvoted(pollId, { id: questionId, upvotes });
    res.json({ id: questionId, upvotes, upvoted });
  });

  return router;
}
