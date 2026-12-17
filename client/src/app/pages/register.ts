import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/error-message';
import { Logo } from '../shared/logo';

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, Logo],
  template: `
    <div class="auth">
      <div class="auth-brand">
        <app-logo />
        <div>
          <h2>Start a poll in under a minute.</h2>
          <p>Share a link, then watch votes and questions arrive live.</p>
        </div>
        <div class="sample" aria-hidden="true">
          <b>Where should we go for Diwali dinner?</b>
          <div><i style="width:42%;background:#fff"></i></div>
          <div><i style="width:27%;background:var(--coral)"></i></div>
        </div>
      </div>
      <div class="auth-form">
        <form class="auth-card" [formGroup]="form" (ngSubmit)="submit()">
          <h1>Create your account</h1>
          <p class="sub">Free to start. No credit card needed.</p>
          @if (error()) {
            <div class="banner coral" role="alert" style="margin-bottom:18px">{{ error() }}</div>
          }
          <div class="field">
            <label for="name">Full name</label>
            <input
              id="name"
              class="input"
              autocomplete="name"
              maxlength="80"
              placeholder="Aarav Mehta"
              formControlName="name"
            />
            @if (form.controls.name.touched && form.controls.name.invalid) {
              <span class="field-error">Enter your name</span>
            }
          </div>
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
              autocomplete="new-password"
              placeholder="At least 8 characters"
              formControlName="password"
            />
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <span class="field-error">Use at least 8 characters</span>
            }
          </div>
          <button class="btn pri block" [disabled]="saving()">
            {{ saving() ? 'Creating account…' : 'Create account' }}
          </button>
          <p class="foot">
            Already have an account?
            <a routerLink="/login" queryParamsHandling="preserve">Log in</a>
          </p>
        </form>
      </div>
    </div>
  `,
  styles: `
    .sample {
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: var(--r);
      padding: 20px;
    }
    .sample div {
      height: 10px;
      border-radius: 9px;
      background: rgba(255, 255, 255, 0.2);
      margin-top: 10px;
    }
    .sample i {
      display: block;
      height: 100%;
      border-radius: 9px;
    }
  `,
})
export class Register {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  /** Where to go after signing up, from the query string. */
  readonly returnUrl = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;

    this.saving.set(true);
    this.error.set('');
    this.auth.register(this.form.getRawValue()).subscribe({
      next: () => this.router.navigateByUrl(this.returnUrl() ?? '/polls'),
      error: (error) => {
        this.error.set(errorMessage(error));
        this.saving.set(false);
      },
    });
  }
}
