export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Session {
  token: string;
  user: User;
}

export type PollStatus = 'live' | 'scheduled' | 'closed';

export interface PollSummary {
  id: string;
  question: string;
  status: PollStatus;
  startsAt: string;
  endsAt: string | null;
  voteCount: number;
}

export interface PollOption {
  id: number;
  text: string;
  /** Only sent when you can see the results. */
  votes?: number;
  /** Only sent to the poll's owner. */
  hasVotes?: boolean;
}

export interface Poll extends PollSummary {
  isOwner: boolean;
  /** The option this browser voted for. */
  myOptionId: number | null;
  /** True once you have voted, or the poll has closed. */
  showResults: boolean;
  /** Unlocks live results. Only sent when you can see the results. */
  resultsKey?: string;
  options: PollOption[];
}

export interface Results {
  voteCount: number;
  options: { id: number; votes: number }[];
}

export interface Comment {
  id: number;
  userId: number;
  name: string;
  text: string;
  createdAt: string;
}

export interface Question extends Comment {
  upvotes: number;
  /** Whether you upvoted it. Missing on questions that arrive live, which are new. */
  upvoted?: boolean;
}

export interface PollInput {
  question: string;
  options: { id?: number; text: string }[];
  startsAt: string | null;
  endsAt: string | null;
}
