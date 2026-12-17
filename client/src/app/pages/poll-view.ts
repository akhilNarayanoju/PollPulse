import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../core/error-message';
import { Live, PollConnection } from '../core/live';
import { Poll, Results } from '../core/models';
import { Polls } from '../core/polls';
import { Discussion } from '../discussion/discussion';
import { PollTime } from '../shared/poll-time';
import { ResultBars } from '../shared/result-bars';
import { ShareButton } from '../shared/share-button';
import { StatusBadge } from '../shared/status-badge';

@Component({
  selector: 'app-poll-view',
  imports: [RouterLink, Discussion, PollTime, ResultBars, ShareButton, StatusBadge],
  template: `
    <div class="pwrap">
      <div [class]="showDiscussion() ? 'plate' : 'narrow'">
        <div class="main">
          @if (poll(); as current) {
            <div class="qhead">
              <app-status-badge [status]="current.status" />
              @if (viewers(); as count) {
                <span class="viewers">{{ count }} watching</span>
              }
              <span class="actions">
                @if (current.isOwner) {
                  <a class="btn sm" [routerLink]="['/polls', current.id, 'edit']">Edit</a>
                }
                <app-share-button [pollId]="current.id" />
              </span>
            </div>
            <h1 class="question">{{ current.question }}</h1>
            <p class="timeleft"><app-poll-time [poll]="current" /></p>

            @if (error()) {
              <div class="banner coral notice" role="alert">{{ error() }}</div>
            }
            @if (updated()) {
              <div class="banner coral notice" role="status">
                <span>
                  <b>This poll was updated.</b>
                  {{ current.myOptionId === null ? 'Check the options below.' : 'Your vote is kept.' }}
                </span>
              </div>
            }
            @if (current.status === 'closed') {
              <div class="banner grey notice">
                <span><b>Poll closed.</b> Final results are below.</span>
              </div>
            } @else if (current.myOptionId !== null && !justVoted()) {
              <div class="banner info notice">
                <span>
                  <b>You've already voted.</b> Results update live as others vote. You can't change
                  your vote.
                </span>
              </div>
            }

            @if (current.showResults) {
              <app-result-bars [poll]="current" />
            } @else {
              @for (option of current.options; track option.id) {
                <button
                  type="button"
                  class="choice"
                  [class.sel]="option.id === pickedId()"
                  [attr.aria-pressed]="option.id === pickedId()"
                  [disabled]="current.status !== 'live' || voting()"
                  (click)="picked.set(option.id)"
                >
                  <span class="radio"></span>{{ option.text }}
                </button>
              }
              <button
                type="button"
                class="btn pri block vote"
                [disabled]="pickedId() === null || current.status !== 'live' || voting()"
                (click)="vote()"
              >
                @if (current.status === 'scheduled') {
                  Voting hasn't opened yet
                } @else {
                  {{ voting() ? 'Sending your vote…' : 'Vote' }}
                }
              </button>
            }
          } @else if (error()) {
            <div class="banner coral" role="alert">{{ error() }}</div>
          } @else {
            <p class="loading">Loading poll…</p>
          }
        </div>
        @if (showDiscussion() && connection(); as live) {
          <app-discussion [pollId]="id()" [connection]="live" />
        }
      </div>
    </div>
  `,
  styles: `
    .narrow {
      max-width: 720px;
      margin: 0 auto;
    }
    .main {
      min-width: 0;
    }
    .actions {
      display: flex;
      gap: 8px;
      margin-left: auto;
    }
    .question,
    .choice {
      overflow-wrap: anywhere;
    }
    .choice:disabled {
      cursor: default;
    }
    .notice {
      margin-bottom: 20px;
    }
    .vote {
      height: 52px;
      margin-top: 18px;
    }
  `,
})
export class PollView implements OnInit, OnDestroy {
  private readonly api = inject(Polls);
  private readonly live = inject(Live);

  /** From the route. */
  readonly id = input.required<string>();

  protected readonly poll = signal<Poll | null>(null);
  protected readonly error = signal('');
  protected readonly viewers = signal(0);
  protected readonly updated = signal(false);
  protected readonly voting = signal(false);
  protected readonly justVoted = signal(false);

  protected readonly picked = signal<number | null>(null);
  /** The picked option, or null if an edit has since removed it. */
  protected readonly pickedId = computed(
    () => this.poll()?.options.find((option) => option.id === this.picked())?.id ?? null,
  );

  protected readonly connection = signal<PollConnection | null>(null);
  /** Chat and Q&A open up with the results. The owner can always see them. */
  protected readonly showDiscussion = computed(() => {
    const poll = this.poll();
    return !!poll && (poll.showResults || poll.isOwner);
  });

  private latestLoad = 0;

  ngOnInit() {
    this.load();
    const connection = this.live.connect(this.id());
    this.connection.set(connection);

    const { socket } = connection;
    let firstConnection = true;
    socket.on('connect', () => {
      // Catch up on anything missed while the connection was down.
      if (!firstConnection) this.load();
      firstConnection = false;
    });
    socket.on('results.updated', (results) => this.applyResults(results));
    socket.on('viewers.updated', (count) => this.viewers.set(count));
    socket.on('poll.updated', () => this.load(() => this.updated.set(true)));
    socket.on('poll.opened', () => this.load());
    socket.on('poll.closed', () => this.load());
  }

  ngOnDestroy() {
    this.connection()?.stop();
  }

  protected vote() {
    const optionId = this.pickedId();
    if (optionId === null || this.voting()) return;

    this.voting.set(true);
    this.error.set('');
    this.api.vote(this.id(), optionId).subscribe({
      next: (poll) => {
        this.justVoted.set(true);
        this.voting.set(false);
        this.show(poll);
      },
      error: (error) => {
        this.voting.set(false);
        this.error.set(errorMessage(error));
        // The poll closed, changed, or was voted on in another tab: show where it stands now.
        if (error instanceof HttpErrorResponse && error.status === 409) this.load();
      },
    });
  }

  private load(done?: () => void) {
    const load = ++this.latestLoad;
    this.api.get(this.id()).subscribe({
      next: (poll) => {
        if (load !== this.latestLoad) return;
        this.show(poll);
        done?.();
      },
      error: (error) => {
        if (load !== this.latestLoad) return;
        // Keep showing the poll through a network problem, but not once it's deleted.
        if (error instanceof HttpErrorResponse && error.status === 404) this.poll.set(null);
        this.error.set(errorMessage(error));
      },
    });
  }

  private show(poll: Poll) {
    this.latestLoad++; // Ignore older responses that are still on their way.
    this.poll.set(poll);
    if (poll.resultsKey) this.connection()?.showResults(poll.resultsKey);
  }

  private applyResults({ voteCount, options }: Results) {
    const votes = new Map(options.map((option) => [option.id, option.votes]));
    this.poll.update(
      (poll) =>
        poll && {
          ...poll,
          voteCount,
          options: poll.options.map((option) => ({ ...option, votes: votes.get(option.id) ?? 0 })),
        },
    );
  }
}
