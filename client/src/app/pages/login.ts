import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/error-message';
import { Logo } from '../shared/logo';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, Logo],
  template: `
    <div class="auth">
      <div class="auth-brand">
        <app-logo />
        <div>
          <h2>Ask. Vote. Watch the answer move.</h2>
          <p>
            Live polls for teams, classes and communities. Results update the moment someone votes.
          </p>
        </div>
        <svg width="355" height="170" viewBox="0 0 355 170" aria-hidden="true">
          <rect x="0" y="110" width="70" height="60" rx="14" fill="rgba(255,255,255,.25)" />
          <rect x="95" y="70" width="70" height="100" rx="14" fill="rgba(255,255,255,.4)" />
          <rect x="190" y="30" width="70" height="140" rx="14" fill="#FF6B6B" />
          <rect x="285" y="90" width="70" height="80" rx="14" fill="rgba(255,255,255,.25)" />
        </svg>
      </div>
      <div class="auth-form">
        <form class="auth-card" [formGroup]="form" (ngSubmit)="submit()">
          <h1>Welcome back</h1>
          <p class="sub">Log in to manage your polls and join the conversation.</p>
          @if (error()) {
            <div class="banner coral" role="alert" style="margin-bottom:18px">{{ error() }}</div>
          }
          <div class="field">
            <label for="email">Email</label>
            <input
              id="email"
              class="input"
              type="email"
              autocomplete="email"
              placeholder="you@company.com"
              formControlName="email"
            />
            @if (form.controls.email.touched && form.controls.email.invalid) {
              <span class="field-error">Enter a valid email</span>
            }
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input
              id="password"
              class="input"
              type="password"
              autocomplete="current-password"
              placeholder="Enter your password"
              formControlName="password"
            />
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <span class="field-error">Enter your password</span>
            }
          </div>
          <button class="btn pri block" [disabled]="saving()">
            {{ saving() ? 'Logging in…' : 'Log in' }}
          </button>
          <p class="foot">
            New to PollPulse?
            <a routerLink="/register" queryParamsHandling="preserve">Create an account</a>
          </p>
        </form>
      </div>
    </div>
  `,
})
export class Login {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  /** Where to go after logging in, from the query string. */
  readonly returnUrl = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;

    this.saving.set(true);
    this.error.set('');
    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => this.router.navigateByUrl(this.returnUrl() ?? '/polls'),
      error: (error) => {
        this.error.set(errorMessage(error));
        this.saving.set(false);
      },
    });
  }
}
