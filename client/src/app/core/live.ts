import { Injectable, inject } from '@angular/core';
import { Socket, io } from 'socket.io-client';
import { Auth } from './auth';
import { Comment, Question, Results } from './models';

interface ServerEvents {
  'results.updated': (results: Results) => void;
  'viewers.updated': (count: number) => void;
  /** The poll was edited or deleted. */
  'poll.updated': () => void;
  'poll.opened': () => void;
  'poll.closed': () => void;
  'comment.new': (comment: Comment) => void;
  typing: (user: { userId: number; name: string }) => void;
  'question.new': (question: Question) => void;
  'question.upvoted': (change: { id: number; upvotes: number }) => void;
}

interface ClientEvents {
  'poll.join': (input: { pollId: string; resultsKey?: string }) => void;
  'comment.send': (text: string, reply: (result: { error?: string }) => void) => void;
  typing: () => void;
}

/** A live connection to one poll. */
export class PollConnection {
  readonly socket: Socket<ServerEvents, ClientEvents>;
  private resultsKey?: string;

  constructor(
    private readonly pollId: string,
    token: string | null,
  ) {
    this.socket = io({ auth: { token } });
    // Runs on every connection, including after the network drops and comes back.
    this.socket.on('connect', () => this.join());
  }

  /** Starts live results, using the key the API sends once you can see them. */
  showResults(key: string) {
    if (key === this.resultsKey) return;
    this.resultsKey = key;
    if (this.socket.connected) this.join();
  }

  /** Sends a chat message. Returns an error to show, or undefined if it was sent. */
  async sendComment(text: string): Promise<string | undefined> {
    if (!this.socket.connected) return 'You are offline. Trying to reconnect…';
    try {
      const { error } = await this.socket.timeout(5000).emitWithAck('comment.send', text);
      return error;
    } catch {
      return 'Your message may not have been sent. Please try again.';
    }
  }

  stop() {
    this.socket.disconnect();
  }

  private join() {
    this.socket.emit('poll.join', { pollId: this.pollId, resultsKey: this.resultsKey });
  }
}

@Injectable({ providedIn: 'root' })
export class Live {
  private readonly auth = inject(Auth);

  connect(pollId: string) {
    return new PollConnection(pollId, this.auth.token());
  }
}
