import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Comment, Poll, PollInput, PollSummary, Question } from './models';

@Injectable({ providedIn: 'root' })
export class Polls {
  private readonly http = inject(HttpClient);

  mine() {
    return this.http.get<PollSummary[]>('/api/polls/mine');
  }

  get(id: string) {
    return this.http.get<Poll>(`/api/polls/${id}`);
  }

  create(input: PollInput) {
    return this.http.post<Poll>('/api/polls', input);
  }

  update(id: string, input: PollInput) {
    return this.http.put<Poll>(`/api/polls/${id}`, input);
  }

  vote(id: string, optionId: number) {
    return this.http.post<Poll>(`/api/polls/${id}/vote`, { optionId });
  }

  comments(id: string) {
    return this.http.get<Comment[]>(`/api/polls/${id}/comments`);
  }

  questions(id: string) {
    return this.http.get<Question[]>(`/api/polls/${id}/questions`);
  }

  askQuestion(id: string, text: string) {
    return this.http.post<Question>(`/api/polls/${id}/questions`, { text });
  }

  upvoteQuestion(id: string, questionId: number, upvoted: boolean) {
    return this.http.put<{ id: number; upvotes: number; upvoted: boolean }>(
      `/api/polls/${id}/questions/${questionId}/upvote`,
      { upvoted },
    );
  }

  delete(id: string) {
    return this.http.delete<void>(`/api/polls/${id}`);
  }
}
