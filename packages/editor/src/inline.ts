import { sanitizeHtml } from '@mimicak/pageloom-core';

export interface InlineEditOptions {
  /** `text`: one line, Enter commits. `textarea`: line breaks allowed. `richtext`: HTML. */
  mode: 'text' | 'textarea' | 'richtext';
  onCommit(value: string): void;
  onEnd?(): void;
}

export const EDITING_ATTR = 'data-lme-editing';

interface Snapshot {
  nodes: Node[];
  texts: Array<[Node, string | null]>;
}

/** Remembers the element's child nodes, which belong to the page's renderer, so they can be put back untouched. */
function snapshot(element: HTMLElement): Snapshot {
  const texts: Snapshot['texts'] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) texts.push([node, node.nodeValue]);
    node.childNodes.forEach(walk);
  };
  element.childNodes.forEach(walk);
  return { nodes: Array.from(element.childNodes), texts };
}

function restore(element: HTMLElement, saved: Snapshot): void {
  for (const [node, value] of saved.texts) node.nodeValue = value;
  element.replaceChildren(...saved.nodes);
}

/**
 * Makes `element` editable in place. Commits on blur (and on Enter for single
 * line text), cancels on Escape. The element's original child nodes are put
 * back before `onCommit` runs, so the page's renderer finds the DOM it created
 * and applies the new value itself.
 */
export function beginInlineEdit(element: HTMLElement, options: InlineEditOptions): () => void {
  const doc = element.ownerDocument;
  const rich = options.mode === 'richtext';
  const saved = snapshot(element);
  const original = rich ? element.innerHTML : (element.textContent ?? '');
  const hadTabIndex = element.getAttribute('tabindex');
  let finished = false;

  element.setAttribute('contenteditable', rich ? 'true' : 'plaintext-only');
  if (!rich && element.contentEditable !== 'plaintext-only') element.setAttribute('contenteditable', 'true');
  element.setAttribute(EDITING_ATTR, '');
  element.setAttribute('spellcheck', 'true');
  element.focus({ preventScroll: true });
  try {
    const range = doc.createRange();
    range.selectNodeContents(element);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  } catch {
    /* selection is a convenience */
  }

  const read = (): string => {
    if (rich) return sanitizeHtml(element.innerHTML);
    const text = options.mode === 'textarea' ? (element.innerText ?? element.textContent ?? '') : (element.textContent ?? '');
    const clean = text.replace(/ /g, ' ');
    return options.mode === 'text' ? clean.replace(/\s*\n\s*/g, ' ').trim() : clean.replace(/\n+$/, '');
  };

  const finish = (commit: boolean) => {
    if (finished) return;
    finished = true;
    const value = commit ? read() : original;
    element.removeEventListener('keydown', onKeyDown, true);
    element.removeEventListener('blur', onBlur, true);
    element.removeEventListener('paste', onPaste, true);
    element.removeAttribute('contenteditable');
    element.removeAttribute(EDITING_ATTR);
    element.removeAttribute('spellcheck');
    if (hadTabIndex === null) element.removeAttribute('tabindex');
    restore(element, saved);
    doc.getSelection()?.removeAllRanges();
    if (commit && value !== original) options.onCommit(value);
    options.onEnd?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    } else if (event.key === 'Enter' && !event.shiftKey && options.mode === 'text') {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      finish(true);
    }
  };
  const onBlur = () => finish(true);
  const onPaste = (event: ClipboardEvent) => {
    if (rich) return;
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain') ?? '';
    const clean = options.mode === 'text' ? text.replace(/\s*\n\s*/g, ' ') : text;
    doc.execCommand?.('insertText', false, clean);
  };

  element.addEventListener('keydown', onKeyDown, true);
  element.addEventListener('blur', onBlur, true);
  element.addEventListener('paste', onPaste, true);

  return () => finish(false);
}
