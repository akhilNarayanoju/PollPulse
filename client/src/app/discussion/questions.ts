import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { errorMessage } from '../core/error-message';
import { PollConnection } from '../core/live';
import { Question } from '../core/models';
import { Polls } from '../core/polls';

@Component({
  selector: 'app-questions',
  imports: [DatePipe],
  template: `
    <form class="qa-ask" (submit)="ask($event)">
      <textarea
        class="area"
        maxlength="500"
        placeholder="Ask a question…"
        aria-label="Your question"
        [value]="draft()"
        (input)="onInput($event)"
      ></textarea>
      <div class="between" style="margin-top:8px">
        <span class="hint">Most upvoted questions appear first</span>
        <button class="btn sm pri" [disabled]="!draft().trim() || sending()">Ask</button>
      </div>
      @if (error()) {
        <p class="field-error" role="alert">{{ error() }}</p>
      }
    </form>
    <div class="list">
      @for (question of sorted(); track question.id) {
        <div class="qa-item">
          <button
            type="button"
            class="up"
            [class.on]="question.upvoted"
            [attr.aria-pressed]="!!question.upvoted"
            [attr.aria-label]="'Upvote, ' + question.upvotes + ' so far'"
            (click)="toggleUpvote(question)"
          >
            <span aria-hidden="true">▲</span>
            <span>{{ question.upvotes }}</span>
          </button>
          <div class="text">
            <p>{{ question.text }}</p>
            <div class="hint">
              Asked by {{ question.name }} · {{ question.createdAt | date: 'd MMM, h:mm a' }}
            </div>
          </div>
        </div>
      } @empty {
        <p class="hint">
          {{ loaded() ? 'No questions yet. Ask the first one.' : 'Loading questions…' }}
        </p>
      }
    </div>
  `,
  styles: `
    .list {
      max-height: 420px;
      overflow-y: auto;
    }
    .text {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class Questions implements OnInit, OnDestroy {
  private readonly api = inject(Polls);

  readonly pollId = input.required<string>();
  readonly connection = input.required<PollConnection>();

  private readonly questions = signal<Question[]>([]);
  protected readonly sorted = computed(() =>
    [...this.questions()].sort((a, b) => b.upvotes - a.upvotes || a.id - b.id),
  );
  protected readonly loaded = signal(false);
  protected readonly draft = signal('');
  protected readonly sending = signal(false);
  protected readonly error = signal('');

  private readonly load = () => {
    this.api.questions(this.pollId()).subscribe({
      next: (questions) => {
        this.questions.set(questions);
        this.loaded.set(true);
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  };

  private readonly addQuestion = (question: Question) => {
    // Our own question arrives twice: as the reply to asking it, and live.
    this.questions.update((questions) =>
      questions.some((q) => q.id === question.id) ? questions : [...questions, question],
    );
  };

  private readonly applyUpvote = (change: { id: number; upvotes: number; upvoted?: boolean }) => {
    this.questions.update((questions) =>
      questions.map((question) => (question.id === change.id ? { ...question, ...change } : question)),
    );
  };

  ngOnInit() {
    const { socket } = this.connection();
    socket.on('connect', this.load); // Catch up after a dropped connection.
    socket.on('question.new', this.addQuestion);
    socket.on('question.upvoted', this.applyUpvote);
    this.load();
  }

  ngOnDestroy() {
    const { socket } = this.connection();
    socket.off('connect', this.load);
    socket.off('question.new', this.addQuestion);
    socket.off('question.upvoted', this.applyUpvote);
  }

  protected onInput(event: Event) {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected ask(event: Event) {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text || this.sending()) return;

    this.sending.set(true);
    this.error.set('');
    this.api.askQuestion(this.pollId(), text).subscribe({
      next: (question) => {
        this.addQuestion(question);
        this.draft.set('');
        this.sending.set(false);
      },
      error: (error) => {
        this.error.set(errorMessage(error));
        this.sending.set(false);
      },
    });
  }

  protected toggleUpvote(question: Question) {
    this.error.set('');
    this.api.upvoteQuestion(this.pollId(), question.id, !question.upvoted).subscribe({
      next: this.applyUpvote,
      error: (error) => this.error.set(errorMessage(error)),
    });
  }
}
