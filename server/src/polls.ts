import { randomBytes } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { findUser, requireUser } from './auth';
import {
  countVotes,
  isDuplicate,
  nextId,
  oneAtATime,
  type Db,
  type PollDoc,
  type PollOption,
} from './db';
import { HttpError } from './errors';
import { createResultsKey, type Live } from './live';
import { ensureVoterKey, readVoterKey } from './voter';

// Stored in one exact format so that dates can be compared as text.
const date = z.iso
  .datetime({ offset: true, error: 'Enter a valid date and time' })
  .transform((value) => new Date(value).toISOString());

const pollInput = z.object({
  question: z
    .string('Enter a question')
    .trim()
    .min(1, 'Enter a question')
    .max(200, 'Question must be 200 characters or fewer'),
  options: z
    .array(
      z.object({
        id: z.number().int().optional(),
        text: z
          .string('Enter text for every option')
          .trim()
          .min(1, 'Enter text for every option')
          .max(100, 'Options must be 100 characters or fewer'),
      }),
      'Add at least 2 options',
    )
    .min(2, 'Add at least 2 options')
    .max(10, 'A poll can have up to 10 options')
    .refine(
      (options) => new Set(options.map((o) => o.text.toLowerCase())).size === options.length,
      'Each option must be different',
    )
    .refine((options) => {
      const ids = options.flatMap((o) => o.id ?? []);
      return new Set(ids).size === ids.length;
    }, 'Each option must be different'),
  startsAt: date.nullish(),
  endsAt: date.nullish(),
});

const voteInput = z.object({ optionId: z.number('Choose an option').int() });

function checkDates(startsAt: string, endsAt: string | null) {
  if (endsAt && endsAt <= startsAt) {
    throw new HttpError(400, 'The end time must be after the start time');
  }
}

function pollStatus(poll: PollDoc) {
  const now = new Date().toISOString();
  if (poll.endsAt && poll.endsAt <= now) return 'closed';
  return poll.startsAt > now ? 'scheduled' : 'live';
}

function pollSummary(poll: PollDoc, voteCount: number) {
  return {
    id: poll._id,
    question: poll.question,
    status: pollStatus(poll),
    startsAt: poll.startsAt,
    endsAt: poll.endsAt,
    voteCount,
  };
}

export function pollsRouter(db: Db, live: Live) {
  const router = Router();

  async function findPoll(id: string): Promise<PollDoc> {
    const poll = await db.polls.findOne({ _id: id });
    if (!poll) throw new HttpError(404, 'Poll not found');
    return poll;
  }

  /** Keeps the ids of existing options and gives new ones an id. */
  async function withIds(options: { id?: number; text: string }[]): Promise<PollOption[]> {
    const result: PollOption[] = [];
    for (const { id, text } of options) {
      result.push({ id: id ?? (await nextId(db, 'options')), text });
    }
    return result;
  }

  async function findOwnPoll(id: string, userId: number): Promise<PollDoc> {
    const poll = await findPoll(id);
    if (poll.ownerId !== userId) throw new HttpError(403, 'Only the poll owner can do this');
    return poll;
  }

  /** A poll as one viewer may see it: results stay hidden until they vote or it closes. */
  async function pollDetails(id: string, viewer: { userId?: number; voterKey?: string }) {
    const poll = await findPoll(id);
    const votes = await countVotes(db, id);
    const voteCount = [...votes.values()].reduce((total, count) => total + count, 0);
    const summary = pollSummary(poll, voteCount);
    const isOwner = poll.ownerId === viewer.userId;
    const vote = viewer.voterKey
      ? await db.votes.findOne({ pollId: id, voterKey: viewer.voterKey })
      : null;
    const showResults = vote !== null || summary.status === 'closed';
    return {
      ...summary,
      isOwner,
      myOptionId: vote?.optionId ?? null,
      showResults,
      ...(showResults && { resultsKey: createResultsKey(id) }),
      options: poll.options.map((option) => ({
        id: option.id,
        text: option.text,
        ...(showResults && { votes: votes.get(option.id) ?? 0 }),
        // The owner needs this to know which options can't be removed.
        ...(isOwner && { hasVotes: votes.has(option.id) }),
      })),
    };
  }

  async function ownerDetails(id: string, userId: number, req: Request) {
    return pollDetails(id, { userId, voterKey: readVoterKey(req) });
  }

  router.get('/mine', async (req, res) => {
    const user = await requireUser(db, req);
    const polls = await db.polls.find({ ownerId: user.id }).sort({ createdAt: -1 }).toArray();
    const counts = await db.votes
      .aggregate<{ _id: string; votes: number }>([
        { $match: { pollId: { $in: polls.map((poll) => poll._id) } } },
        { $group: { _id: '$pollId', votes: { $sum: 1 } } },
      ])
      .toArray();
    const votes = new Map(counts.map((count) => [count._id, count.votes]));
    res.json(polls.map((poll) => pollSummary(poll, votes.get(poll._id) ?? 0)));
  });

  router.get('/:id', async (req, res) => {
    const user = await findUser(db, req);
    const voterKey = ensureVoterKey(req, res);
    res.json(await pollDetails(String(req.params.id), { userId: user?.id, voterKey }));
  });

  router.post('/:id/vote', async (req, res) => {
    const user = await findUser(db, req);
    const id = String(req.params.id);
    const { optionId } = voteInput.parse(req.body);
    const voterKey = readVoterKey(req);
    // Without the cookie there is no way to stop a second vote.
    if (!voterKey) throw new HttpError(400, 'Allow cookies in your browser to vote');

    await oneAtATime(async () => {
      const poll = await findPoll(id);
      const status = pollStatus(poll);
      if (status === 'closed') throw new HttpError(409, 'This poll is closed');
      if (status === 'scheduled') throw new HttpError(409, "This poll hasn't opened yet");
      if (!poll.options.some((option) => option.id === optionId)) {
        throw new HttpError(409, 'That option was removed. Choose another one.');
      }

      try {
        await db.votes.insertOne({
          pollId: id,
          optionId,
          voterKey,
          createdAt: new Date().toISOString(),
        });
      } catch (error) {
        if (isDuplicate(error)) throw new HttpError(409, "You've already voted");
        throw error;
      }
    });

    live.resultsChanged(id);
    res.status(201).json(await pollDetails(id, { userId: user?.id, voterKey }));
  });

  router.post('/', async (req, res) => {
    const user = await requireUser(db, req);
    const input = pollInput.parse(req.body);
    const id = randomBytes(6).toString('base64url');
    const now = new Date().toISOString();
    const startsAt = input.startsAt ?? now;
    const endsAt = input.endsAt ?? null;
    checkDates(startsAt, endsAt);
    if (endsAt && endsAt <= now) throw new HttpError(400, 'The end time must be in the future');

    await db.polls.insertOne({
      _id: id,
      ownerId: user.id,
      question: input.question,
      // A new poll has no existing options, so ignore any ids sent.
      options: await withIds(input.options.map(({ text }) => ({ text }))),
      startsAt,
      endsAt,
      createdAt: now,
      updatedAt: now,
    });

    res.status(201).json(await ownerDetails(id, user.id, req));
  });

  router.put('/:id', async (req, res) => {
    const user = await requireUser(db, req);
    const id = String(req.params.id);
    const input = pollInput.parse(req.body);

    await oneAtATime(async () => {
      const poll = await findOwnPoll(id, user.id);
      const startsAt = input.startsAt ?? poll.startsAt;
      const endsAt = input.endsAt ?? null;
      checkDates(startsAt, endsAt);

      const votes = await countVotes(db, id);
      const keptIds = new Set(input.options.map((option) => option.id));
      if (poll.options.some((option) => !keptIds.has(option.id) && votes.has(option.id))) {
        throw new HttpError(409, "You can't remove an option that already has votes");
      }
      const currentIds = new Set(poll.options.map((option) => option.id));
      if (input.options.some((option) => option.id !== undefined && !currentIds.has(option.id))) {
        throw new HttpError(409, 'This poll has changed. Reload and try again.');
      }

      await db.polls.updateOne(
        { _id: id },
        {
          $set: {
            question: input.question,
            options: await withIds(input.options),
            startsAt,
            endsAt,
            updatedAt: new Date().toISOString(),
          },
        },
      );
    });

    live.pollChanged(id);
    res.json(await ownerDetails(id, user.id, req));
  });

  router.delete('/:id', async (req, res) => {
    const user = await requireUser(db, req);
    const id = String(req.params.id);
    await oneAtATime(async () => {
      await findOwnPoll(id, user.id);
      await db.polls.deleteOne({ _id: id });
      await Promise.all([
        db.votes.deleteMany({ pollId: id }),
        db.comments.deleteMany({ pollId: id }),
        db.questions.deleteMany({ pollId: id }),
      ]);
    });
    live.pollChanged(id);
    res.status(204).end();
  });

  return router;
}
