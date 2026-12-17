import { Component, computed, input } from '@angular/core';

const COLORS = ['#7C3AED', '#0369A1', '#B45309', '#BE185D', '#047857', '#4338CA'];

@Component({
  selector: 'app-avatar',
  template: `<div class="av" [style.background]="color()" [title]="name()">{{ initials() }}</div>`,
})
export class Avatar {
  readonly userId = input.required<number>();
  readonly name = input.required<string>();

  protected readonly color = computed(() => COLORS[this.userId() % COLORS.length]);
  protected readonly initials = computed(() => {
    const words = this.name().split(/\s+/).filter(Boolean);
    const shown = words.length > 1 ? [words[0], words[words.length - 1]] : words;
    return shown.map((word) => word.charAt(0).toUpperCase()).join('');
  });
}
