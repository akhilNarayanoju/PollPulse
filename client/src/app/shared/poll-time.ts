import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { PollSummary } from '../core/models';

/** When a poll opens or closes, in the viewer's own time zone. */
@Component({
  selector: 'app-poll-time',
  imports: [DatePipe],
  template: `
    @if (poll().status === 'scheduled') {
      Opens {{ poll().startsAt | date: 'd MMM, h:mm a' }}
    } @else if (poll().endsAt) {
      {{ poll().status === 'closed' ? 'Closed' : 'Closes' }}
      {{ poll().endsAt | date: 'd MMM, h:mm a' }}
    } @else {
      No end time
    }
  `,
})
export class PollTime {
  readonly poll = input.required<PollSummary>();
}
