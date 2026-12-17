import { Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { PollConnection } from '../core/live';
import { Chat } from './chat';
import { Questions } from './questions';

/** The side panel on a poll, with Chat and Q&A tabs. Both need a login. */
@Component({
  selector: 'app-discussion',
  imports: [RouterLink, Chat, Questions],
  template: `
    <aside class="card panel">
      <div class="tabs">
        <button type="button" [class.on]="tab() === 'chat'" (click)="tab.set('chat')">Chat</button>
        <button type="button" [class.on]="tab() === 'questions'" (click)="tab.set('questions')">
          Q&amp;A
        </button>
      </div>
      <div class="pbody">
        @if (!auth.user()) {
          <div class="lock">
            <h3>Log in to join the {{ tab() === 'chat' ? 'chat' : 'Q&A' }}</h3>
            <p>See what people are saying and add your own thoughts.</p>
            <a
              class="btn pri"
              routerLink="/login"
              [queryParams]="{ returnUrl: '/p/' + pollId() }"
              >Log in</a
            >
          </div>
        } @else if (tab() === 'chat') {
          <app-chat [pollId]="pollId()" [connection]="connection()" />
        } @else {
          <app-questions [pollId]="pollId()" [connection]="connection()" />
        }
      </div>
    </aside>
  `,
})
export class Discussion {
  protected readonly auth = inject(Auth);

  readonly pollId = input.required<string>();
  readonly connection = input.required<PollConnection>();

  protected readonly tab = signal<'chat' | 'questions'>('chat');
}
