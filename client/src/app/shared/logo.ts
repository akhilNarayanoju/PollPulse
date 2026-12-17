import { Component } from '@angular/core';

@Component({
  selector: 'app-logo',
  template: `
    <div class="logo">
      <span class="mark">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#fff"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 12h4l3-8 4 16 3-8h4" />
        </svg>
      </span>
      PollPulse
    </div>
  `,
})
export class Logo {}
