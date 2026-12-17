import { Component, computed, input } from '@angular/core';
import { Poll } from '../core/models';

@Component({
  selector: 'app-result-bars',
  template: `
    <div class="totals">
      <div>
        <b>{{ poll().voteCount }}</b>
        <span>{{ poll().voteCount === 1 ? 'total vote' : 'total votes' }}</span>
      </div>
      <div>
        <b>{{ poll().status === 'closed' ? 'Final' : 'Live' }}</b>
        <span>{{ poll().status === 'closed' ? 'results' : 'results update as people vote' }}</span>
      </div>
    </div>
    <div class="bars">
      @for (row of rows(); track row.id) {
        <div class="brow" [class.mine]="row.mine">
          <div class="bt">
            <span class="text">
              {{ row.text }}
              @if (row.mine) {
                <span class="youvoted">You voted</span>
              }
            </span>
            <span class="pc">{{ row.percent }}%</span>
          </div>
          <div class="tr"><div class="fl" [style.width.%]="row.percent"></div></div>
        </div>
      }
    </div>
  `,
  styles: `
    .text {
      overflow-wrap: anywhere;
    }
  `,
})
export class ResultBars {
  readonly poll = input.required<Poll>();

  protected readonly rows = computed(() => {
    const { options, voteCount, myOptionId } = this.poll();
    return options.map((option) => ({
      id: option.id,
      text: option.text,
      mine: option.id === myOptionId,
      percent: voteCount ? Math.round(((option.votes ?? 0) / voteCount) * 100) : 0,
    }));
  });
}
