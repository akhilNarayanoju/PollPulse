import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/error-message';
import { PollConnection } from '../core/live';
import { Comment } from '../core/models';
import { Polls } from '../core/polls';
import { Avatar } from '../shared/avatar';

const TYPING_SEND_INTERVAL_MS = 2000;
const TYPING_SHOWN_MS = 3500;

@Component({
  selector: 'app-chat',
  imports: [DatePipe, Avatar],
  template: `
    <div class="msgs" #list>
      @for (comment of comments(); track comment.id) {
        @if (comment.userId === auth.user()?.id) {
          <div class="msg me">
            <div class="mine">
              <div>
                <span class="tm">{{ comment.createdAt | date: 'd MMM, h:mm a' }}</span>
                <span class="nm"> You</span>
              </div>
              <div class="tx">{{ comment.text }}</div>
            </div>
          </div>
        } @else {
          <div class="msg">
            <app-avatar [userId]="comment.userId" [name]="comment.name" />
            <div>
              <div>
                <span class="nm">{{ comment.name }}</span>
                <span class="tm">{{ comment.createdAt | date: 'd MMM, h:mm a' }}</span>
              </div>
              <div class="tx">{{ comment.text }}</div>
            </div>
          </div>
        }
      } @empty {
        <p class="hint">{{ loaded() ? 'No messages yet. Say hello!' : 'Loading messages…' }}</p>
      }
    </div>
    <div class="typing" aria-live="polite">
      @if (typingText(); as text) {
        <span class="dots"><i></i><i></i><i></i></span>{{ text }}
      }
    </div>
    @if (error()) {
      <p class="field-error" role="alert">{{ error() }}</p>
    }
    <form class="composer" (submit)="send($event)">
      <input
        class="input"
        maxlength="500"
        autocomplete="off"
        placeholder="Say something…"
        aria-label="Message"
        [value]="draft()"
        (input)="onInput($event)"
      />
      <button class="btn pri" [disabled]="!draft().trim() || sending()">Send</button>
    </form>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      flex: 1;
    }
    .msgs {
      max-height: 420px;
      overflow-y: auto;
    }
    .mine {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
    }
    .tx {
      overflow-wrap: anywhere;
    }
    .typing {
      min-height: 34px;
      margin-bottom: 8px;
    }
  `,
})
export class Chat implements OnInit, OnDestroy {
  protected readonly auth = inject(Auth);
  private readonly api = inject(Polls);
  private readonly injector = inject(Injector);

  readonly pollId = input.required<string>();
  readonly connection = input.required<PollConnection>();

  protected readonly comments = signal<Comment[]>([]);
  protected readonly loaded = signal(false);
  protected readonly draft = signal('');
  protected readonly sending = signal(false);
  protected readonly error = signal('');

  private readonly typing = signal<{ userId: number; name: string }[]>([]);
  protected readonly typingText = computed(() => {
    const names = this.typing().map((user) => user.name.split(' ')[0]);
    if (names.length > 2) return 'Several people are typing…';
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
    return names.length ? `${names[0]} is typing…` : '';
  });

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly typingTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private lastTypingSent = 0;

  private readonly load = () => {
    this.api.comments(this.pollId()).subscribe({
      next: (comments) => {
        this.add(comments);
        this.loaded.set(true);
      },
      error: (error) => this.error.set(errorMessage(error)),
    });
  };

  private readonly onComment = (comment: Comment) => {
    this.stopTyping(comment.userId);
    this.add([comment]);
  };

  private readonly onTyping = (user: { userId: number; name: string }) => {
    // Someone typing in another of their own tabs isn't news to them.
    if (user.userId === this.auth.user()?.id) return;
    this.stopTyping(user.userId);
    this.typing.update((users) => [...users, user]);
    this.typingTimers.set(
      user.userId,
      setTimeout(() => this.stopTyping(user.userId), TYPING_SHOWN_MS),
    );
  };

  ngOnInit() {
    const { socket } = this.connection();
    socket.on('connect', this.load); // Catch up after a dropped connection.
    socket.on('comment.new', this.onComment);
    socket.on('typing', this.onTyping);
    this.load();
  }

  ngOnDestroy() {
    const { socket } = this.connection();
    socket.off('connect', this.load);
    socket.off('comment.new', this.onComment);
    socket.off('typing', this.onTyping);
    this.typingTimers.forEach((timer) => clearTimeout(timer));
  }

  protected onInput(event: Event) {
    this.draft.set((event.target as HTMLInputElement).value);
    const now = Date.now();
    if (!this.draft().trim() || now - this.lastTypingSent < TYPING_SEND_INTERVAL_MS) return;
    this.lastTypingSent = now;
    this.connection().socket.volatile.emit('typing');
  }

  protected async send(event: Event) {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text || this.sending()) return;

    this.sending.set(true);
    const error = await this.connection().sendComment(text);
    this.sending.set(false);
    this.error.set(error ?? '');
    // Keep anything typed while the message was being sent.
    if (!error && this.draft().trim() === text) this.draft.set('');
    this.lastTypingSent = 0;
  }

  /** Adds messages, skipping any we already have, and follows the newest one. */
  private add(comments: Comment[]) {
    const { scrollHeight, scrollTop, clientHeight } = this.list().nativeElement;
    const atBottom = scrollHeight - scrollTop - clientHeight < 60;

    this.comments.update((current) => {
      const byId = new Map([...current, ...comments].map((comment) => [comment.id, comment]));
      return [...byId.values()].sort((a, b) => a.id - b.id);
    });

    // Don't pull people down while they're reading older messages.
    if (!atBottom) return;
    afterNextRender(
      () => {
        const list = this.list().nativeElement;
        list.scrollTop = list.scrollHeight;
      },
      { injector: this.injector },
    );
  }

  private stopTyping(userId: number) {
    clearTimeout(this.typingTimers.get(userId));
    this.typingTimers.delete(userId);
    this.typing.update((users) => users.filter((user) => user.userId !== userId));
  }
}
