import { ChangeDetectionStrategy, Component, computed, input, output, viewChild, ElementRef } from '@angular/core';

/** Monospace textarea with a line-number gutter. Tab inserts two spaces; Ctrl/Cmd+S emits `save`. */
@Component({
  selector: 'app-code-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="editor">
      <div class="editor__gutter mono" #gutter aria-hidden="true">
        @for (n of lineNumbers(); track n) {
          <div>{{ n }}</div>
        }
      </div>
      <textarea
        #ta
        class="editor__text mono"
        spellcheck="false"
        wrap="off"
        [attr.aria-label]="label()"
        [readOnly]="readonly()"
        [value]="content()"
        (input)="onInput($event)"
        (keydown)="onKeydown($event)"
        (scroll)="syncScroll()"
      ></textarea>
    </div>
  `,
})
export class CodeEditor {
  readonly content = input.required<string>();
  readonly label = input('Template source');
  readonly readonly = input(false);
  readonly contentChange = output<string>();
  readonly save = output<void>();

  private readonly ta = viewChild.required<ElementRef<HTMLTextAreaElement>>('ta');
  private readonly gutter = viewChild.required<ElementRef<HTMLElement>>('gutter');

  protected readonly lineNumbers = computed(() => {
    const count = this.content().split('\n').length;
    return Array.from({ length: count }, (_, i) => i + 1);
  });

  protected onInput(e: Event): void {
    this.contentChange.emit((e.target as HTMLTextAreaElement).value);
  }

  protected onKeydown(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      this.save.emit();
      return;
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !this.readonly()) {
      e.preventDefault();
      const ta = this.ta().nativeElement;
      ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end');
      this.contentChange.emit(ta.value);
    }
  }

  protected syncScroll(): void {
    this.gutter().nativeElement.scrollTop = this.ta().nativeElement.scrollTop;
  }
}
