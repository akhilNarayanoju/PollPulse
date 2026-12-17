import { Router } from 'express';
import { z } from 'zod';
import { requireUser, type User } from './auth';
import { nextId, oneAtATime, type CommentDoc, type Db, type QuestionDoc } from './db';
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

function toComment(doc: CommentDoc): Comment {
  return {
    id: doc._id,
    userId: doc.userId,
    name: doc.name,
    text: doc.text,
    createdAt: doc.createdAt,
  };
}

async function addMessage(
  db: Db,
  kind: 'comments' | 'questions',
  pollId: string,
  user: User,
  input: unknown,
): Promise<Comment> {
  const text = messageText.parse(input);

  return oneAtATime(async () => {
    if (!(await db.polls.findOne({ _id: pollId }))) throw new HttpError(404, 'Poll not found');

    const doc: CommentDoc = {
      _id: await nextId(db, kind),
      pollId,
      userId: user.id,
      name: user.name,
      text,
      createdAt: new Date().toISOString(),
    };
    if (kind === 'comments') {
      await db.comments.insertOne(doc);
    } else {
      await db.questions.insertOne({ ...doc, upvoterIds: [] });
    }
    return toComment(doc);
  });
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
    const comments = await db.comments
      .find({ pollId: String(req.params.id) })
      .sort({ _id: -1 })
      .limit(COMMENT_HISTORY)
      .toArray();
    res.json(comments.reverse().map(toComment));
  });

  router.get('/:id/questions', async (req, res) => {
    const user = await requireUser(db, req);
    const questions = await db.questions
      .aggregate<QuestionDoc & { upvotes: number }>([
        { $match: { pollId: String(req.params.id) } },
        { $addFields: { upvotes: { $size: '$upvoterIds' } } },
        { $sort: { upvotes: -1, _id: 1 } },
        { $limit: MAX_QUESTIONS },
      ])
      .toArray();
    res.json(
      questions.map((question) => ({
        ...toComment(question),
        upvotes: question.upvotes,
        upvoted: question.upvoterIds.includes(user.id),
      })),
    );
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
    const question = await db.questions.findOneAndUpdate(
      { _id: questionId, pollId },
      upvoted ? { $addToSet: { upvoterIds: user.id } } : { $pull: { upvoterIds: user.id } },
      { returnDocument: 'after' },
    );
    if (!question) throw new HttpError(404, 'Question not found');
    const upvotes = question.upvoterIds.length;

    live.questionUpvoted(pollId, { id: questionId, upvotes });
    res.json({ id: questionId, upvotes, upvoted });
  });

  return router;
}
