import { createHmac } from 'node:crypto';
import { Server } from 'socket.io';
import { z } from 'zod';
import { findUserByToken, type User } from './auth';
import { config } from './config';
import type { Db } from './db';
import { addComment, type Comment, type Question } from './discussion';
import { toPublicError } from './errors';
import { createRateLimiter } from './rate-limit';

const RESULTS_INTERVAL_MS = 300;
const SCHEDULE_INTERVAL_MS = 1000;

interface Results {
  voteCount: number;
  options: { id: number; votes: number }[];
}

interface ClientEvents {
  'poll.join': (input: unknown) => void;
  'comment.send': (text: unknown, reply: (result: { error?: string }) => void) => void;
  typing: () => void;
}

interface ServerEvents {
  'results.updated': (results: Results) => void;
  'viewers.updated': (count: number) => void;
  /** The poll was edited or deleted. Clients fetch it again. */
  'poll.updated': () => void;
  'poll.opened': () => void;
  'poll.closed': () => void;
  'comment.new': (comment: Comment) => void;
  typing: (user: { userId: number; name: string }) => void;
  'question.new': (question: Question) => void;
  'question.upvoted': (change: { id: number; upvotes: number }) => void;
}

interface SocketData {
  /** Set when the viewer is logged in. */
  user?: User;
  pollId?: string;
}

const joinInput = z.object({
  pollId: z.string().min(1).max(50),
  resultsKey: z.string().optional(),
});

// Everyone viewing a poll is in its poll room. Only people allowed to see the
// results are in its results room, so votes don't leak to those yet to vote. Only
// logged-in viewers are in its discussion room, for chat and Q&A.
const pollRoom = (pollId: string) => `poll:${pollId}`;
const resultsRoom = (pollId: string) => `results:${pollId}`;
const discussionRoom = (pollId: string) => `discussion:${pollId}`;

/** Proves to the socket server that the API let this viewer see a poll's results. */
export function createResultsKey(pollId: string): string {
  return createHmac('sha256', config.jwtSecret).update(`results:${pollId}`).digest('base64url');
}

export function createLive(db: Db) {
  const io = new Server<ClientEvents, ServerEvents, Record<string, never>, SocketData>({
    cors: { origin: config.clientUrl },
  });
  const pendingResults = new Set<string>();
  const allowComment = createRateLimiter(5, 5000);
  const allowTyping = createRateLimiter(10, 5000);

  function sendViewerCount(pollId: string) {
    const room = pollRoom(pollId);
    io.to(room).emit('viewers.updated', io.sockets.adapter.rooms.get(room)?.size ?? 0);
  }

  async function sendResults(pollId: string) {
    const options = await db.all<Results['options']>(
      `SELECT id, (SELECT COUNT(*) FROM votes WHERE votes.option_id = options.id) AS votes
       FROM options WHERE poll_id = ?`,
      pollId,
    );
    if (!options.length) return; // The poll was deleted.

    const voteCount = options.reduce((total, option) => total + option.votes, 0);
    io.to(resultsRoom(pollId)).emit('results.updated', { voteCount, options });
  }

  /** Sends new results soon. Votes that arrive close together share one message. */
  function resultsChanged(pollId: string) {
    if (pendingResults.has(pollId)) return;
    pendingResults.add(pollId);
    setTimeout(() => {
      pendingResults.delete(pollId);
      sendResults(pollId).catch((error) => console.error('Could not send results:', error));
    }, RESULTS_INTERVAL_MS);
  }

  let checkedUntil = new Date().toISOString();

  /** Tells viewers about polls whose start or end time has passed since the last check. */
  async function announceScheduledChanges() {
    const since = checkedUntil;
    const now = new Date().toISOString();
    checkedUntil = now;

    const polls = await db.all<{ id: string; closed: number }[]>(
      `SELECT id, (ends_at IS NOT NULL AND ends_at <= ?) AS closed FROM polls
       WHERE (starts_at > ? AND starts_at <= ?) OR (ends_at > ? AND ends_at <= ?)`,
      now,
      since,
      now,
      since,
      now,
    );
    for (const poll of polls) {
      io.to(pollRoom(poll.id)).emit(poll.closed ? 'poll.closed' : 'poll.opened');
    }
  }

  setInterval(() => {
    announceScheduledChanges().catch((error) => console.error('Schedule check failed:', error));
  }, SCHEDULE_INTERVAL_MS).unref();

  // Voting doesn't need a login, so a missing or expired token just means no chat or Q&A.
  io.use((socket, next) => {
    findUserByToken(db, socket.handshake.auth.token).then((user) => {
      socket.data.user = user;
      next();
    }, next);
  });

  io.on('connection', (socket) => {
    // Sent on connecting, and again with a results key once the viewer has voted.
    socket.on('poll.join', (input) => {
      const parsed = joinInput.safeParse(input);
      if (!parsed.success) return;
      const { pollId, resultsKey } = parsed.data;

      // Each connection watches one poll.
      if (socket.data.pollId && socket.data.pollId !== pollId) return;

      if (!socket.data.pollId) {
        socket.data.pollId = pollId;
        socket.join(pollRoom(pollId));
        if (socket.data.user) socket.join(discussionRoom(pollId));
        sendViewerCount(pollId);
      }
      if (resultsKey === createResultsKey(pollId)) {
        socket.join(resultsRoom(pollId));
        // Covers votes made between loading the page and joining.
        resultsChanged(pollId);
      }
    });

    socket.on('comment.send', async (text, reply) => {
      const respond = typeof reply === 'function' ? reply : () => {};
      const { user, pollId } = socket.data;
      if (!user || !pollId) return respond({ error: 'Log in to join the chat' });
      if (!allowComment(user.id)) {
        return respond({ error: "You're sending messages too quickly. Wait a few seconds." });
      }

      try {
        const comment = await addComment(db, pollId, user, text);
        io.to(discussionRoom(pollId)).emit('comment.new', comment);
        respond({});
      } catch (error) {
        respond({ error: toPublicError(error).message });
      }
    });

    socket.on('typing', () => {
      const { user, pollId } = socket.data;
      if (!user || !pollId || !allowTyping(user.id)) return;
      socket.to(discussionRoom(pollId)).emit('typing', { userId: user.id, name: user.name });
    });

    socket.on('disconnect', () => {
      if (socket.data.pollId) sendViewerCount(socket.data.pollId);
    });
  });

  return {
    io,
    resultsChanged,

    pollChanged(pollId: string) {
      io.to(pollRoom(pollId)).emit('poll.updated');
    },

    questionAdded(pollId: string, question: Question) {
      io.to(discussionRoom(pollId)).emit('question.new', question);
    },

    questionUpvoted(pollId: string, change: { id: number; upvotes: number }) {
      io.to(discussionRoom(pollId)).emit('question.upvoted', change);
    },
  };
}

export type Live = ReturnType<typeof createLive>;
