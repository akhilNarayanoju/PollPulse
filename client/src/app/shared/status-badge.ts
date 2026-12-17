import { Component, computed, input } from '@angular/core';
import { PollStatus } from '../core/models';

const BADGES: Record<PollStatus, { label: string; css: string }> = {
  live: { label: 'Live', css: 'badge b-live' },
  scheduled: { label: 'Scheduled', css: 'badge b-sched' },
  closed: { label: 'Closed', css: 'badge b-closed' },
};

@Component({
  selector: 'app-status-badge',
  template: `<span [class]="badge().css"><i></i>{{ badge().label }}</span>`,
})
export class StatusBadge {
  readonly status = input.required<PollStatus>();
  protected readonly badge = computed(() => BADGES[this.status()]);
}
