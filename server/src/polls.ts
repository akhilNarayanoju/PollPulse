import { randomBytes } from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { findUser, requireUser } from './auth';
import { transaction, type Db } from './db';
import { HttpError } from './errors';
import { createResultsKey, type Live } from './live';
import { ensureVoterKey, readVoterKey } from './voter';

interface PollRow {
  id: string;
  owner_id: number;
  question: string;
  starts_at: string;
  ends_at: string | null;
  vote_count: number;
}

// Stored in one exact format so that SQLite can compare dates as text.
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

function pollStatus(poll: PollRow) {
  const now = new Date().toISOString();
  if (poll.ends_at && poll.ends_at <= now) return 'closed';
  return poll.starts_at > now ? 'scheduled' : 'live';
}

function pollSummary(poll: PollRow) {
  return {
    id: poll.id,
    question: poll.question,
    status: pollStatus(poll),
    startsAt: poll.starts_at,
    endsAt: poll.ends_at,
    voteCount: poll.vote_count,
  };
}

const selectPolls = `
  SELECT id, owner_id, question, starts_at, ends_at,
         (SELECT COUNT(*) FROM votes WHERE votes.poll_id = polls.id) AS vote_count
  FROM polls`;

export function pollsRouter(db: Db, live: Live) {
  const router = Router();

  async function findPoll(id: string): Promise<PollRow> {
    const poll = await db.get<PollRow>(`${selectPolls} WHERE id = ?`, id);
    if (!poll) throw new HttpError(404, 'Poll not found');
    return poll;
  }

  async function findOwnPoll(id: string, userId: number): Promise<PollRow> {
    const poll = await findPoll(id);
    if (poll.owner_id !== userId) throw new HttpError(403, 'Only the poll owner can do this');
    return poll;
  }

  /** A poll as one viewer may see it: results stay hidden until they vote or it closes. */
  async function pollDetails(id: string, viewer: { userId?: number; voterKey?: string }) {
    const poll = await findPoll(id);
    const summary = pollSummary(poll);
    const isOwner = poll.owner_id === viewer.userId;
    const vote = await db.get<{ option_id: number }>(
      'SELECT option_id FROM votes WHERE poll_id = ? AND voter_key = ?',
      id,
      viewer.voterKey,
    );
    const showResults = vote !== undefined || summary.status === 'closed';
    const options = await db.all<{ id: number; text: string; votes: number }[]>(
      `SELECT id, text,
              (SELECT COUNT(*) FROM votes WHERE votes.option_id = options.id) AS votes
       FROM options WHERE poll_id = ? ORDER BY position`,
      id,
    );
    return {
      ...summary,
      isOwner,
      myOptionId: vote?.option_id ?? null,
      showResults,
      ...(showResults && { resultsKey: createResultsKey(id) }),
      options: options.map((option) => ({
        id: option.id,
        text: option.text,
        ...(showResults && { votes: option.votes }),
        // The owner needs this to know which options can't be removed.
        ...(isOwner && { hasVotes: option.votes > 0 }),
      })),
    };
  }

  async function ownerDetails(id: string, userId: number, req: Request) {
    return pollDetails(id, { userId, voterKey: readVoterKey(req) });
  }

  router.get('/mine', async (req, res) => {
    const user = await requireUser(db, req);
    const polls = await db.all<PollRow[]>(
      `${selectPolls} WHERE owner_id = ? ORDER BY created_at DESC`,
      user.id,
    );
    res.json(polls.map(pollSummary));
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

    await transaction(db, async () => {
      const status = pollStatus(await findPoll(id));
      if (status === 'closed') throw new HttpError(409, 'This poll is closed');
      if (status === 'scheduled') throw new HttpError(409, "This poll hasn't opened yet");

      if (await db.get('SELECT id FROM votes WHERE poll_id = ? AND voter_key = ?', id, voterKey)) {
        throw new HttpError(409, "You've already voted");
      }
      if (!(await db.get('SELECT id FROM options WHERE id = ? AND poll_id = ?', optionId, id))) {
        throw new HttpError(409, 'That option was removed. Choose another one.');
      }
      await db.run(
        'INSERT INTO votes (poll_id, option_id, voter_key) VALUES (?, ?, ?)',
        id,
        optionId,
        voterKey,
      );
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

    await transaction(db, async () => {
      await db.run(
        'INSERT INTO polls (id, owner_id, question, starts_at, ends_at) VALUES (?, ?, ?, ?, ?)',
        id,
        user.id,
        input.question,
        startsAt,
        endsAt,
      );
      for (const [position, option] of input.options.entries()) {
        await db.run(
          'INSERT INTO options (poll_id, text, position) VALUES (?, ?, ?)',
          id,
          option.text,
          position,
        );
      }
    });

    res.status(201).json(await ownerDetails(id, user.id, req));
  });

  router.put('/:id', async (req, res) => {
    const user = await requireUser(db, req);
    const id = String(req.params.id);
    const input = pollInput.parse(req.body);

    await transaction(db, async () => {
      const poll = await findOwnPoll(id, user.id);
      const startsAt = input.startsAt ?? poll.starts_at;
      const endsAt = input.endsAt ?? null;
      checkDates(startsAt, endsAt);

      await db.run(
        'UPDATE polls SET question = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?',
        input.question,
        startsAt,
        endsAt,
        new Date().toISOString(),
        id,
      );

      const current = await db.all<{ id: number; vote_count: number }[]>(
        `SELECT id, (SELECT COUNT(*) FROM votes WHERE votes.option_id = options.id) AS vote_count
         FROM options WHERE poll_id = ?`,
        id,
      );
      const keptIds = new Set(input.options.map((option) => option.id));
      for (const option of current) {
        if (keptIds.has(option.id)) continue;
        if (option.vote_count > 0) {
          throw new HttpError(409, "You can't remove an option that already has votes");
        }
        await db.run('DELETE FROM options WHERE id = ?', option.id);
      }

      for (const [position, option] of input.options.entries()) {
        if (option.id === undefined) {
          await db.run(
            'INSERT INTO options (poll_id, text, position) VALUES (?, ?, ?)',
            id,
            option.text,
            position,
          );
          continue;
        }
        const { changes } = await db.run(
          'UPDATE options SET text = ?, position = ? WHERE id = ? AND poll_id = ?',
          option.text,
          position,
          option.id,
          id,
        );
        if (!changes) throw new HttpError(409, 'This poll has changed. Reload and try again.');
      }
    });

    live.pollChanged(id);
    res.json(await ownerDetails(id, user.id, req));
  });

  router.delete('/:id', async (req, res) => {
    const user = await requireUser(db, req);
    const id = String(req.params.id);
    await transaction(db, async () => {
      await findOwnPoll(id, user.id);
      await db.run('DELETE FROM polls WHERE id = ?', id);
    });
    live.pollChanged(id);
    res.status(204).end();
  });

  return router;
}
