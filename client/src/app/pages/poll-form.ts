import { Component, OnInit, inject, input, signal } from '@angular/core';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../core/error-message';
import { Poll, PollInput, PollOption } from '../core/models';
import { Polls } from '../core/polls';
import { StatusBadge } from '../shared/status-badge';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;

/** ISO date → the local "YYYY-MM-DDTHH:mm" that a datetime-local input needs. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function toIso(local: string): string | null {
  return local ? new Date(local).toISOString() : null;
}

/** Creates a poll, or edits one when the route has an id. */
@Component({
  selector: 'app-poll-form',
  imports: [ReactiveFormsModule, RouterLink, StatusBadge],
  template: `
    <div class="page">
      <div class="phead">
        <div>
          <a routerLink="/polls">← Back to my polls</a>
          <h1 style="margin-top:8px">{{ id() ? 'Edit poll' : 'Create poll' }}</h1>
        </div>
      </div>

      @if (error()) {
        <div class="banner coral" role="alert" style="margin-bottom:20px">{{ error() }}</div>
      }

      @if (ready()) {
        @if (poll()?.voteCount) {
          <div class="banner info" style="margin-bottom:20px">
            <span>
              <b>People have already voted.</b> Their votes are kept, so options with votes can be
              reworded but not removed.
            </span>
          </div>
        }
        <form class="split" [formGroup]="form" (ngSubmit)="submit()">
          <div class="card">
            <div class="field">
              <label for="question">Question</label>
              <textarea
                id="question"
                class="area"
                rows="2"
                maxlength="200"
                placeholder="What do you want to ask?"
                formControlName="question"
              ></textarea>
              @if (form.controls.question.touched && form.controls.question.invalid) {
                <span class="field-error">Enter a question</span>
              }
            </div>

            <div class="lbl">Options</div>
            <div formArrayName="options">
              @for (option of form.controls.options.controls; track option; let i = $index) {
                <div class="opt" [formGroupName]="i">
                  <input
                    class="input"
                    maxlength="100"
                    formControlName="text"
                    [attr.aria-label]="'Option ' + (i + 1)"
                    [placeholder]="'Option ' + (i + 1)"
                  />
                  <button
                    type="button"
                    class="xbtn"
                    [attr.aria-label]="'Remove option ' + (i + 1)"
                    [title]="isLocked(i) ? 'This option already has votes' : 'Remove option'"
                    [disabled]="isLocked(i) || form.controls.options.length <= minOptions"
                    (click)="form.controls.options.removeAt(i)"
                  >
                    ✕
                  </button>
                </div>
                @if (option.touched && option.invalid) {
                  <p class="field-error opt-error">Enter text for this option, or remove it</p>
                }
              }
            </div>
            <button
              type="button"
              class="btn sm add"
              [disabled]="form.controls.options.length >= maxOptions"
              (click)="addOption()"
            >
              + Add option
            </button>

            <div class="dt">
              <div class="field">
                <label for="startsAt">Starts</label>
                <input
                  id="startsAt"
                  class="input"
                  type="datetime-local"
                  formControlName="startsAt"
                />
              </div>
              <div class="field">
                <label for="endsAt">Ends</label>
                <input id="endsAt" class="input" type="datetime-local" formControlName="endsAt" />
              </div>
            </div>
            <p class="hint times">
              Times are in your local time zone.
              @if (id()) {
                Leave the end empty for no end time.
              } @else {
                Leave the start empty to open now, and the end empty for no end time.
              }
            </p>
            <div class="row" style="justify-content:flex-end">
              <button class="btn pri" [disabled]="saving()">
                {{ saving() ? 'Saving…' : id() ? 'Save changes' : 'Publish' }}
              </button>
            </div>
          </div>

          <div class="card preview">
            <div class="lbl">Preview</div>
            @if (poll(); as current) {
              <div class="between" style="margin-bottom:12px">
                <app-status-badge [status]="current.status" />
                <span class="hint">
                  {{ current.voteCount }} {{ current.voteCount === 1 ? 'vote' : 'votes' }}
                </span>
              </div>
            }
            <div class="pv-question">
              {{ form.controls.question.value || 'Your question appears here' }}
            </div>
            @for (option of form.controls.options.controls; track option; let i = $index) {
              <div class="pv-opt">
                <span class="dot"></span>{{ option.controls.text.value || 'Option ' + (i + 1) }}
              </div>
            }
          </div>
        </form>
      } @else if (!error()) {
        <p class="loading">Loading poll…</p>
      }
    </div>
  `,
  styles: `
    .xbtn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .opt-error {
      margin: -4px 0 10px;
    }
    .add {
      margin: 4px 0 26px;
    }
    .times {
      margin: -6px 0 22px;
    }
    .pv-question {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.25;
    }
    .pv-question,
    .pv-opt {
      overflow-wrap: anywhere;
    }
  `,
})
export class PollForm implements OnInit {
  private readonly api = inject(Polls);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** From the route. Missing when creating a poll. */
  readonly id = input<string>();

  protected readonly minOptions = MIN_OPTIONS;
  protected readonly maxOptions = MAX_OPTIONS;
  protected readonly poll = signal<Poll | null>(null);
  protected readonly ready = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly form = this.fb.group({
    question: ['', [Validators.required, Validators.pattern(/\S/)]],
    options: this.fb.array([this.optionGroup(), this.optionGroup()]),
    startsAt: '',
    endsAt: '',
  });

  ngOnInit() {
    const id = this.id();
    if (!id) {
      this.ready.set(true);
      return;
    }
    this.api.get(id).subscribe({
      next: (poll) => this.fill(poll),
      error: (error) => this.error.set(errorMessage(error)),
    });
  }

  protected addOption() {
    this.form.controls.options.push(this.optionGroup());
  }

  /** Options that already have votes can't be removed. */
  protected isLocked(index: number): boolean {
    const optionId = this.form.controls.options.at(index).controls.id.value;
    return this.poll()?.options.some((o) => o.id === optionId && o.hasVotes) ?? false;
  }

  protected submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;

    const value = this.form.getRawValue();
    const pollInput: PollInput = {
      question: value.question,
      options: value.options.map(({ id, text }) => (id === null ? { text } : { id, text })),
      startsAt: toIso(value.startsAt),
      endsAt: toIso(value.endsAt),
    };
    const id = this.id();
    const request = id ? this.api.update(id, pollInput) : this.api.create(pollInput);

    this.saving.set(true);
    this.error.set('');
    request.subscribe({
      next: (poll) => this.router.navigate(['/p', poll.id]),
      error: (error) => {
        this.error.set(errorMessage(error));
        this.saving.set(false);
        // The message is at the top of the page, above a long form.
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  }

  private fill(poll: Poll) {
    if (!poll.isOwner) {
      this.error.set('Only the poll owner can edit this poll');
      return;
    }
    this.form.controls.options.clear();
    for (const option of poll.options) {
      this.form.controls.options.push(this.optionGroup(option));
    }
    this.form.patchValue({
      question: poll.question,
      startsAt: toLocalInput(poll.startsAt),
      endsAt: toLocalInput(poll.endsAt),
    });
    this.poll.set(poll);
    this.ready.set(true);
  }

  private optionGroup(option?: PollOption) {
    return this.fb.group({
      id: new FormControl<number | null>(option?.id ?? null),
      text: [option?.text ?? '', [Validators.required, Validators.pattern(/\S/)]],
    });
  }
}
