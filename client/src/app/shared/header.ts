import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Auth } from '../core/auth';
import { Avatar } from './avatar';
import { Logo } from './logo';

@Component({
  selector: 'app-header',
  imports: [RouterLink, RouterLinkActive, Avatar, Logo],
  template: `
    <header class="hdr">
      <div class="hdr-in">
        <a routerLink="/" class="home" aria-label="PollPulse home"><app-logo /></a>
        @if (auth.user(); as user) {
          <nav class="hdr-nav">
            <a
              routerLink="/polls"
              routerLinkActive="on"
              [routerLinkActiveOptions]="{ exact: true }"
              >My polls</a
            >
          </nav>
          <div class="hdr-r">
            <a class="btn pri sm" routerLink="/polls/new" aria-label="Create poll"
              >+<span class="lg">Create poll</span></a
            >
            <app-avatar [userId]="user.id" [name]="user.name" />
            <button type="button" class="btn sm" (click)="auth.logout()">Log out</button>
          </div>
        } @else {
          <div class="hdr-r">
            <a class="btn sm" routerLink="/login">Log in</a>
            <a class="btn pri sm" routerLink="/register">Sign up</a>
          </div>
        }
      </div>
    </header>
  `,
  styles: `
    .home {
      color: inherit;
    }
  `,
})
export class Header {
  protected readonly auth = inject(Auth);
}
