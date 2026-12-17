import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../core/error-message';
import { PollSummary } from '../core/models';
import { Polls } from '../core/polls';
import { PollTime } from '../shared/poll-time';
import { ShareButton } from '../shared/share-button';
import { StatusBadge } from '../shared/status-badge';

@Component({
  selector: 'app-my-polls',
  imports: [RouterLink, PollTime, ShareButton, StatusBadge],
  template: `
    <div class="page">
      <div class="phead">
        <div>
          <h1>My polls</h1>
          @if (polls()?.length; as count) {
            <p>
              {{ count }} {{ count === 1 ? 'poll' : 'polls' }} · {{ totalVotes() }}
              {{ totalVotes() === 1 ? 'vote' : 'votes' }} so far
            </p>
          }
        </div>
        <a class="btn pri" routerLink="/polls/new">+ Create poll</a>
      </div>

      @if (error()) {
        <div class="banner coral" role="alert" style="margin-bottom:20px">{{ error() }}</div>
      }

      @if (polls(); as list) {
        @if (list.length) {
          <div class="cards">
            @for (poll of list; track poll.id) {
              <div class="card pcard">
                <div class="between">
                  <app-status-badge [status]="poll.status" />
                  <app-poll-time class="muted when" [poll]="poll" />
                </div>
                <h3>
                  <a [routerLink]="['/p', poll.id]">{{ poll.question }}</a>
                </h3>
                <div class="meta">
                  {{ poll.voteCount }} {{ poll.voteCount === 1 ? 'vote' : 'votes' }}
                  @if (poll.status === 'scheduled') {
                    · not open yet
                  }
                </div>
                <div class="acts">
                  <a class="btn sm" [routerLink]="['/polls', poll.id, 'edit']">Edit</a>
                  <app-share-button [pollId]="poll.id" />
                  <button
                    type="button"
                    class="btn sm txt"
                    [disabled]="deletingId() === poll.id"
                    (click)="delete(poll)"
                  >
                    Delete
                  </button>
                </div>
              </div>
            }
          </div>
        } @else {
          <div class="empty">
            <h2>No polls yet</h2>
            <p>
              Create your first poll and share the link in seconds.<br />
              Results appear live as people vote.
            </p>
            <a class="btn pri" routerLink="/polls/new">+ Create your first poll</a>
          </div>
        }
      } @else if (!error()) {
        <p class="loading">Loading your polls…</p>
      }
    </div>
  `,
  styles: `
    .when {
      font-size: 13px;
    }
    h3 {
      overflow-wrap: anywhere;
    }
    h3 a {
      color: inherit;
      font-weight: inherit;
    }
  `,
})
export class MyPolls {
  private readonly api = inject(Polls);

  protected readonly polls = signal<PollSummary[] | null>(null);
  protected readonly error = signal('');
  protected readonly deletingId = signal<string | null>(null);
  protected readonly totalVotes = computed(() =>
    (this.polls() ?? []).reduce((total, poll) => total + poll.voteCount, 0),
  );

  constructor() {
    this.api.mine().subscribe({
      next: (polls) => this.polls.set(polls),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected delete(poll: PollSummary) {
    if (!window.confirm(`Delete "${poll.question}" and all its votes? This can't be undone.`)) {
      return;
    }

    this.deletingId.set(poll.id);
    this.error.set('');
    this.api.delete(poll.id).subscribe({
      next: () => {
        this.polls.update((polls) => polls?.filter((p) => p.id !== poll.id) ?? null);
        this.deletingId.set(null);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.deletingId.set(null);
      },
    });
  }
}
