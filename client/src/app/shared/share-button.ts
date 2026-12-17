import { Component, ElementRef, computed, input, signal, viewChild } from '@angular/core';
import { QRCodeComponent } from 'angularx-qrcode';

/** Opens a pop-up with the poll's QR code and link. */
@Component({
  selector: 'app-share-button',
  imports: [QRCodeComponent],
  template: `
    <button type="button" class="btn sm" (click)="show()">Share</button>
    <dialog #dialog aria-label="Share this poll" (close)="open.set(false)" (click)="onClick($event)">
      @if (open()) {
        <div class="modal">
          <button type="button" class="x" aria-label="Close" (click)="dialog.close()">×</button>
          <h3>Share this poll</h3>
          <p class="sub">Anyone with the link or QR code can vote. Results update live.</p>
          <div class="qrbox">
            <qrcode [qrdata]="link()" [width]="184" [margin]="0" errorCorrectionLevel="M" />
          </div>
          <div class="lbl">Poll link</div>
          <div class="linkrow">
            <input #linkBox class="input" readonly aria-label="Poll link" [value]="link()" />
            <button type="button" class="btn pri" (click)="copyLink(linkBox)">
              {{ copied() ? 'Copied!' : 'Copy link' }}
            </button>
          </div>
          <p class="hint">Works on any device. No login needed to vote.</p>
        </div>
      }
    </dialog>
  `,
  styles: `
    dialog {
      padding: 0;
      border: 0;
      border-radius: 20px;
      color: inherit;
    }
    dialog::backdrop {
      background: rgba(17, 24, 39, 0.45);
    }
    .modal {
      max-width: 100%;
    }
  `,
})
export class ShareButton {
  readonly pollId = input.required<string>();

  protected readonly link = computed(() => `${location.origin}/p/${this.pollId()}`);
  protected readonly open = signal(false);
  protected readonly copied = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected show() {
    this.copied.set(false);
    this.open.set(true);
    this.dialog().nativeElement.showModal();
  }

  /** The content fills the dialog, so a click on the dialog itself is on the backdrop. */
  protected onClick(event: MouseEvent) {
    const dialog = this.dialog().nativeElement;
    if (event.target === dialog) dialog.close();
  }

  protected async copyLink(linkBox: HTMLInputElement) {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
    } catch {
      // The clipboard can be blocked, so select the link to copy by hand.
      linkBox.select();
    }
  }
}
