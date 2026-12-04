// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { LoomNode } from '@mimicak/pageloom-core';
import { LoomPage } from '../src/index';
import { splitCells } from '../src/widgets/content';
import { faqSchema } from '../src/widgets/disclosure';
import { embedPermissions, embedUrl, mapEmbedUrl } from '../src/widgets/embeds';
import { parseTarget, splitRemaining } from '../src/widgets/marketing';
import { breadcrumbSchema, collectHeadings } from '../src/widgets/navigation';
import { renderDocument } from '../src/server';
import { Providers, installBridge, makeConfig, makeDocument, n, type FakeBridge } from './helpers';

let fake: FakeBridge | null = null;

afterEach(() => {
  cleanup();
  fake?.uninstall();
  fake = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

function show(nodes: LoomNode[], extra?: React.ReactNode) {
  return render(
    <Providers config={makeConfig()}>
      {extra}
      <LoomPage pageKey="p" document={makeDocument('p', { root: nodes })} />
    </Providers>,
  );
}

function edit(nodes: LoomNode[]) {
  fake = installBridge(makeDocument('p', { root: nodes }));
  return render(
    <Providers config={makeConfig()}>
      <LoomPage pageKey="p" />
    </Providers>,
  );
}

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOor6/XAwAEqgGshRryiQAAAABJRU5ErkJggg==';

describe('countdown', () => {
  const values = (container: HTMLElement) =>
    [...container.querySelectorAll('.lm-w-countdown__value')].map((element) => element.textContent);

  it('parses dates and splits the remaining time over the shown units', () => {
    expect(parseTarget('')).toBeNull();
    expect(parseTarget('not a date')).toBeNull();
    expect(parseTarget('2030-01-01T00:00:00Z')).toBe(Date.UTC(2030, 0, 1));
    expect(parseTarget('2030-01-01 10:30')).toBe(new Date('2030-01-01T10:30').getTime());
    const day = 86_400_000;
    expect(splitRemaining(day + 2 * 3_600_000 + 3 * 60_000 + 4_000, [true, true, true, true])).toEqual([1, 2, 3, 4]);
    // A hidden unit flows into the next smaller one.
    expect(splitRemaining(day + 2 * 3_600_000, [false, true, true, true])).toEqual([0, 26, 0, 0]);
    expect(splitRemaining(-5000, [true, true, true, true])).toEqual([0, 0, 0, 0]);
    // A started second counts as a whole one, so the display reaches zero exactly at the target.
    expect(splitRemaining(1500, [true, true, true, true])).toEqual([0, 0, 0, 2]);
  });

  it('counts down every second and stops at zero', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const { container } = show([n('countdown', { target: '2030-01-02T01:01:03Z' }, undefined, { id: 'cd' })]);
    const root = container.querySelector('[data-lm-id="cd"]')!;
    expect(root.getAttribute('role')).toBe('timer');
    expect(values(container)).toEqual(['01', '01', '01', '03']);
    expect(root.getAttribute('aria-label')).toBe('Time left: 1 days, 1 hours, 1 minutes, 3 seconds');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(values(container)).toEqual(['01', '01', '01', '02']);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(values(container)).toEqual(['01', '01', '01', '00']);
    act(() => {
      vi.advanceTimersByTime(86_400_000 * 2);
    });
    expect(values(container)).toEqual(['00', '00', '00', '00']);
    expect(root.className).toContain('lm-w-countdown--expired');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows only the chosen units, with their labels', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const { container } = show([
      n('countdown', { target: '2030-01-02T02:00:00Z', showDays: false, showSeconds: false, hoursLabel: 'Std', minutesLabel: '' }),
    ]);
    expect(values(container)).toEqual(['26', '00']);
    expect([...container.querySelectorAll('.lm-w-countdown__label')].map((element) => element.textContent)).toEqual(['Std', 'Minutes']);
  });

  it('shows the message, or hides itself, when the moment has passed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const { container } = show([
      n('countdown', { target: '2029-01-01T00:00:00Z', onExpire: 'message', expiredMessage: 'Too late' }, undefined, { id: 'a' }),
      n('countdown', { target: '2029-01-01T00:00:00Z', onExpire: 'hide' }, undefined, { id: 'b' }),
      n('countdown', { target: '2030-01-01T00:00:01Z', onExpire: 'message', expiredMessage: 'Just ended' }, undefined, { id: 'c' }),
    ]);
    const a = container.querySelector('[data-lm-id="a"]')!;
    expect(a.getAttribute('role')).toBe('status');
    expect(a.textContent).toBe('Too late');
    expect((container.querySelector('[data-lm-id="b"]') as HTMLElement).hidden).toBe(true);
    expect(container.querySelector('[data-lm-id="c"]')!.getAttribute('role')).toBe('timer');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector('[data-lm-id="c"]')!.textContent).toBe('Just ended');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('renders placeholders on the server, where the visitor\'s clock is unknown', () => {
    const { html } = renderDocument(makeDocument('p', { root: [n('countdown', { target: '2030-01-01T00:00:00Z' })] }), makeConfig());
    expect(html).toContain('role="timer"');
    expect(html).toContain('>--<');
    expect(html).not.toMatch(/__value">\d/);
  });

  it('renders nothing visible without a valid date, and says why in the editor', () => {
    const { container, unmount } = show([n('countdown', { target: 'soon' }, undefined, { id: 'cd' })]);
    expect(container.querySelector('[data-lm-id="cd"]')!.textContent).toBe('');
    unmount();
    const editor = edit([n('countdown', { target: 'soon' }, undefined, { id: 'cd' })]);
    expect(editor.container.querySelector('[data-lm-id="cd"]')!.textContent).toContain('Set a date');
  });
});

describe('toggle', () => {
  const items = [
    { title: 'One', content: '<p>First</p>' },
    { title: 'Two', content: '<p>Second</p><script>alert(1)</script>', open: true },
    { title: 'Three', content: '<p>Third</p>' },
  ];

  it('opens and closes each item on its own', () => {
    const { container } = show([n('toggle', { items })]);
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button')];
    const state = () => buttons.map((button) => button.getAttribute('aria-expanded'));
    expect(state()).toEqual(['false', 'true', 'false']);
    fireEvent.click(buttons[0]!);
    expect(state()).toEqual(['true', 'true', 'false']);
    fireEvent.click(buttons[2]!);
    expect(state()).toEqual(['true', 'true', 'true']);
    fireEvent.click(buttons[1]!);
    expect(state()).toEqual(['true', 'false', 'true']);
  });

  it('ties each button to its panel and hides closed panels', () => {
    const { container } = show([n('toggle', { items })]);
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button')];
    for (const button of buttons) {
      const panel = container.ownerDocument.getElementById(button.getAttribute('aria-controls')!)!;
      expect(panel.getAttribute('role')).toBe('region');
      expect(panel.getAttribute('aria-labelledby')).toBe(button.id);
      expect(panel.hidden).toBe(button.getAttribute('aria-expanded') !== 'true');
    }
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('h3 > button')).toBeTruthy();
  });

  it('moves focus between the buttons with the arrow keys, Home and End', () => {
    const { container } = show([n('toggle', { items })]);
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button')];
    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(buttons[1]);
    fireEvent.keyDown(buttons[1]!, { key: 'End' });
    expect(document.activeElement).toBe(buttons[2]);
    fireEvent.keyDown(buttons[2]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(buttons[2]);
    fireEvent.keyDown(buttons[2]!, { key: 'Home' });
    expect(document.activeElement).toBe(buttons[0]);
  });
});

describe('faq', () => {
  const items = [
    { question: 'Why?', answer: '<p>Because.</p>' },
    { question: 'How?', answer: '<p>Like <b>this</b>.</p>' },
    { question: '', answer: '<p>No question</p>' },
  ];

  it('keeps one question open at a time unless several are allowed', () => {
    const { container, unmount } = show([n('faq', { items, firstOpen: true, multiple: false })]);
    let buttons = [...container.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
    fireEvent.click(buttons[1]!);
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false']);
    unmount();
    const several = show([n('faq', { items, firstOpen: true, multiple: true })]);
    buttons = [...several.container.querySelectorAll<HTMLButtonElement>('button')];
    fireEvent.click(buttons[1]!);
    expect(buttons.map((button) => button.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'false']);
  });

  it('emits FAQPage structured data for complete questions, on the live page only', () => {
    expect(faqSchema([{ question: 'Q', answer: 'A' }])).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: 'Q', acceptedAnswer: { '@type': 'Answer', text: 'A' } }],
    });
    const { container, unmount } = show([n('faq', { items: [...items, { question: '</script><b>x', answer: '<p>y</p>' }] })]);
    const script = container.querySelector('script[type="application/ld+json"]')!;
    expect(script.innerHTML).not.toContain('</script');
    const data = JSON.parse(script.textContent!);
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity.map((entry: { name: string }) => entry.name)).toEqual(['Why?', 'How?', '</script><b>x']);
    unmount();
    const off = show([n('faq', { items, schema: false })]);
    expect(off.container.querySelector('script')).toBeNull();
    off.unmount();
    const editor = edit([n('faq', { items })]);
    expect(editor.container.querySelector('script')).toBeNull();
  });
});

describe('image-compare', () => {
  const node = () =>
    n('image-compare', { before: { url: PIXEL, alt: 'Old' }, after: { url: PIXEL }, position: 50, afterLabel: 'New' }, undefined, {
      id: 'ic',
    });

  it('is a slider with a name, a range and a readable value', () => {
    const { container } = show([node()]);
    const slider = container.querySelector('[role="slider"]')!;
    expect(slider.getAttribute('tabindex')).toBe('0');
    expect(slider.getAttribute('aria-valuemin')).toBe('0');
    expect(slider.getAttribute('aria-valuemax')).toBe('100');
    expect(slider.getAttribute('aria-valuenow')).toBe('50');
    expect(slider.getAttribute('aria-valuetext')).toBe('50% Before, 50% New');
    expect(slider.getAttribute('aria-label')).toBeTruthy();
    const images = [...container.querySelectorAll('img')].map((image) => image.getAttribute('alt'));
    expect(images.sort()).toEqual(['New', 'Old']);
  });

  it('moves with the arrow keys, Shift, Page Up / Down, Home and End, within 0 and 100', () => {
    const { container } = show([node()]);
    const root = container.querySelector<HTMLElement>('[data-lm-id="ic"]')!;
    const slider = container.querySelector('[role="slider"]')!;
    const now = () => Number(slider.getAttribute('aria-valuenow'));
    const press = (key: string, shiftKey = false) => fireEvent.keyDown(slider, { key, shiftKey });
    press('ArrowRight');
    expect(now()).toBe(52);
    expect(root.style.getPropertyValue('--lm-ic-pos')).toBe('52%');
    press('ArrowLeft');
    press('ArrowLeft');
    expect(now()).toBe(48);
    press('ArrowUp');
    expect(now()).toBe(50);
    press('ArrowDown');
    expect(now()).toBe(48);
    press('ArrowRight', true);
    expect(now()).toBe(58);
    press('ArrowLeft', true);
    expect(now()).toBe(48);
    press('PageUp');
    expect(now()).toBe(58);
    press('PageDown');
    expect(now()).toBe(48);
    press('End');
    expect(now()).toBe(100);
    press('ArrowRight');
    expect(now()).toBe(100);
    press('Home');
    expect(now()).toBe(0);
    press('ArrowLeft', true);
    expect(now()).toBe(0);
    expect(slider.getAttribute('aria-valuetext')).toBe('0% Before, 100% New');
  });

  it('prevents the page from scrolling on the keys it handles, and ignores other keys', () => {
    const { container } = show([node()]);
    const slider = container.querySelector('[role="slider"]')!;
    expect(fireEvent.keyDown(slider, { key: 'ArrowRight' })).toBe(false);
    expect(fireEvent.keyDown(slider, { key: 'a' })).toBe(true);
    expect(slider.getAttribute('aria-valuenow')).toBe('52');
  });

  it('follows the pointer while it is held down', () => {
    const { container } = show([node()]);
    const root = container.querySelector<HTMLElement>('[data-lm-id="ic"]')!;
    const slider = container.querySelector('[role="slider"]')!;
    root.getBoundingClientRect = () => ({ left: 100, width: 200, top: 0, height: 100, right: 300, bottom: 100, x: 100, y: 0, toJSON: () => ({}) });
    fireEvent.pointerMove(root, { clientX: 150 });
    expect(slider.getAttribute('aria-valuenow')).toBe('50');
    fireEvent.pointerDown(root, { clientX: 150, button: 0, pointerId: 1 });
    expect(slider.getAttribute('aria-valuenow')).toBe('25');
    fireEvent.pointerMove(root, { clientX: 250, pointerId: 1 });
    expect(slider.getAttribute('aria-valuenow')).toBe('75');
    fireEvent.pointerMove(root, { clientX: 900, pointerId: 1 });
    expect(slider.getAttribute('aria-valuenow')).toBe('100');
    fireEvent.pointerUp(root, { pointerId: 1 });
    fireEvent.pointerMove(root, { clientX: 150 });
    expect(slider.getAttribute('aria-valuenow')).toBe('100');
  });

  it('does not move in the editor, where keys and drags belong to the editor', () => {
    const { container } = edit([node()]);
    const slider = container.querySelector('[role="slider"]')!;
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuenow')).toBe('50');
  });
});

describe('modal', () => {
  const modalNode = (props: Record<string, unknown> = {}) =>
    n(
      'modal',
      { triggerText: 'Open it', title: 'Sign up', ...props },
      [
        n('button', { text: 'First', link: { href: '#one' } }, undefined, { id: 'first' }),
        n('button', { text: 'Last', link: { href: '#two' } }, undefined, { id: 'last' }),
      ],
      { id: 'modal' },
    );

  const trigger = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('[data-lm-id="modal"] > button')!;
  const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]');

  it('is closed at first: only the trigger is rendered', () => {
    const { container } = show([modalNode()]);
    expect(dialog()).toBeNull();
    expect(trigger(container).getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger(container).getAttribute('aria-expanded')).toBe('false');
    expect(trigger(container).textContent).toBe('Open it');
    expect(container.querySelector('[data-lm-id="first"]')).toBeNull();
  });

  it('opens as a labelled modal dialog, moves focus into it and stops the page from scrolling', () => {
    const { container } = show([modalNode()]);
    trigger(container).focus();
    fireEvent.click(trigger(container));
    const panel = dialog()!;
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(panel.getAttribute('aria-labelledby')!)!.textContent).toBe('Sign up');
    expect(trigger(container).getAttribute('aria-expanded')).toBe('true');
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(panel.querySelector('button[aria-label="Close"]'));
    expect(document.body.style.overflow).toBe('hidden');
    expect(panel.querySelector('[data-lm-id="first"]')).toBeTruthy();
  });

  it('keeps Tab and Shift+Tab inside the dialog', () => {
    const { container } = show([modalNode()]);
    fireEvent.click(trigger(container));
    const panel = dialog()!;
    const close = panel.querySelector<HTMLElement>('button[aria-label="Close"]')!;
    const last = panel.querySelector<HTMLElement>('[data-lm-id="last"]')!;
    const lastFocusable = (last.matches('a,button') ? last : last.querySelector<HTMLElement>('a,button'))!;
    expect(document.activeElement).toBe(close);
    // Shift+Tab on the first element wraps to the last.
    expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(lastFocusable);
    // Tab on the last element wraps to the first.
    expect(fireEvent.keyDown(lastFocusable, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(close);
    // In between, the browser moves focus itself.
    expect(fireEvent.keyDown(close, { key: 'Tab' })).toBe(true);
    // Focus that escaped is brought back.
    trigger(container).focus();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
  });

  it('closes on Escape and gives focus back to the trigger', () => {
    const { container } = show([modalNode()]);
    trigger(container).focus();
    fireEvent.click(trigger(container));
    expect(document.activeElement).not.toBe(trigger(container));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger(container));
    expect(trigger(container).getAttribute('aria-expanded')).toBe('false');
    expect(document.body.style.overflow).toBe('');
  });

  it('closes with the close button, and with a click on the backdrop unless that is turned off', () => {
    const { container, unmount } = show([modalNode()]);
    fireEvent.click(trigger(container));
    fireEvent.click(dialog()!.querySelector('button[aria-label="Close"]')!);
    expect(dialog()).toBeNull();
    fireEvent.click(trigger(container));
    fireEvent.mouseDown(dialog()!);
    expect(dialog(), 'a press inside the dialog keeps it open').toBeTruthy();
    fireEvent.mouseDown(dialog()!.parentElement!);
    expect(dialog()).toBeNull();
    unmount();
    const fixed = show([modalNode({ closeOnBackdrop: false })]);
    fireEvent.click(trigger(fixed.container));
    fireEvent.mouseDown(dialog()!.parentElement!);
    expect(dialog()).toBeTruthy();
  });

  it('opens from any link to its name, also without its own button', () => {
    const { container } = show(
      [modalNode({ showTrigger: false, openId: 'signup', showTitle: false })],
      <a href="#signup" data-testid="link">
        Join
      </a>,
    );
    expect(container.querySelector('[data-lm-id="modal"] > button')).toBeNull();
    const link = container.querySelector<HTMLAnchorElement>('[data-testid="link"]')!;
    link.focus();
    expect(fireEvent.click(link)).toBe(false);
    const panel = dialog()!;
    expect(panel).toBeTruthy();
    // A hidden title still names the dialog.
    const title = document.getElementById(panel.getAttribute('aria-labelledby')!)!;
    expect(title.textContent).toBe('Sign up');
    expect(title.className.split(' ')).toContain('lm-sr');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(link);
  });

  it('removes the dialog and restores scrolling when the page unmounts while it is open', () => {
    const { container, unmount } = show([modalNode()]);
    fireEvent.click(trigger(container));
    expect(dialog()).toBeTruthy();
    unmount();
    expect(dialog()).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('in the editor the content is shown in place and the trigger does not open anything', () => {
    const { container } = edit([modalNode()]);
    const root = container.querySelector('[data-lm-id="modal"]')!;
    expect(root.querySelector('[data-lm-id="first"]')).toBeTruthy();
    expect(dialog()).toBeNull();
    fireEvent.click(root.querySelector('button')!);
    expect(dialog()).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(root.querySelector('[data-lm-inline="title"]')!.textContent).toBe('Sign up');
  });

  it('renders only the trigger on the server', () => {
    const { html } = renderDocument(makeDocument('p', { root: [modalNode()] }), makeConfig());
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain('role="dialog"');
  });
});

describe('off-canvas', () => {
  it('opens a dialog panel on the chosen side and closes on Escape', () => {
    const { container } = show([
      n('off-canvas', { side: 'start', title: 'Menu' }, [n('text', { html: '<p>Links</p>' })], { id: 'oc' }),
    ]);
    const button = container.querySelector<HTMLButtonElement>('[data-lm-id="oc"] > button')!;
    button.focus();
    fireEvent.click(button);
    const panel = document.body.querySelector('[role="dialog"]')!;
    expect(panel.className).toContain('lm-w-off-canvas__panel--start');
    expect(panel.textContent).toContain('Links');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe('table-of-contents', () => {
  it('collectHeadings lists headings in order, gives them ids and skips what it is told to', () => {
    const scope = document.createElement('div');
    scope.innerHTML = `
      <h1>Title</h1>
      <h2>Getting  started</h2>
      <h3 id="given">Install</h3>
      <h2>Getting started</h2>
      <h2>  </h2>
      <h2>2024 in review</h2>
      <nav class="skip"><h2>Contents</h2></nav>
      <h4>Too deep</h4>`;
    document.body.appendChild(scope);
    const entries = collectHeadings(scope, 2, 3, '.skip');
    expect(entries).toEqual([
      { id: 'getting-started', text: 'Getting started', level: 2 },
      { id: 'given', text: 'Install', level: 3 },
      { id: 'getting-started-2', text: 'Getting started', level: 2 },
      { id: 's-2024-in-review', text: '2024 in review', level: 2 },
    ]);
    expect(scope.querySelector('h1')!.id).toBe('');
    // A second scan finds the same ids.
    expect(collectHeadings(scope, 3, 2, '.skip')).toEqual(entries);
    scope.remove();
  });

  it('links to the headings of its page, nested by level, and not to its own title', async () => {
    const { container } = show([
      n('table-of-contents', { title: 'On this page', minLevel: 2, maxLevel: 3, marker: 'numbers' }, undefined, { id: 'toc' }),
      n('heading', { text: 'Page title', tag: 'h1' }),
      n('heading', { text: 'Alpha', tag: 'h2' }, undefined, { id: 'alpha' }),
      n('heading', { text: 'Alpha one', tag: 'h3' }),
      n('heading', { text: 'Beta', tag: 'h2' }),
    ]);
    const toc = container.querySelector('[data-lm-id="toc"]')!;
    expect(toc.tagName).toBe('NAV');
    await waitFor(() => expect(toc.querySelectorAll('a')).toHaveLength(3));
    const links = [...toc.querySelectorAll('a')];
    expect(links.map((link) => link.textContent)).toEqual(['Alpha', 'Alpha one', 'Beta']);
    expect(toc.querySelector('ol')).toBeTruthy();
    for (const link of links) {
      const target = document.getElementById(decodeURIComponent(link.getAttribute('href')!.slice(1)))!;
      expect(target.textContent).toBe(link.textContent);
    }
    expect(container.querySelector('[data-lm-id="alpha"]')!.id).toBe('alpha');
    expect(links[1]!.parentElement!.className).toContain('level-2');
    expect(links[0]!.parentElement!.className).toContain('level-1');
    expect(document.getElementById(toc.getAttribute('aria-labelledby')!)!.textContent).toBe('On this page');
  });

  it('follows the page: a heading added later appears in the list', async () => {
    const config = makeConfig();
    const toc = n('table-of-contents', { title: '', minLevel: 2, maxLevel: 2 }, undefined, { id: 'toc' });
    const first = makeDocument('p', { root: [toc, n('heading', { text: 'Alpha', tag: 'h2' }, undefined, { id: 'h-a' })] });
    const { container, rerender } = render(
      <Providers config={config}>
        <LoomPage pageKey="p" document={first} />
      </Providers>,
    );
    const nav = container.querySelector('[data-lm-id="toc"]')!;
    expect(nav.getAttribute('aria-label')).toBe('Table of contents');
    await waitFor(() => expect(nav.querySelectorAll('a')).toHaveLength(1));
    const second = makeDocument('p', {
      root: [...first.root, n('heading', { text: 'Gamma', tag: 'h2' }, undefined, { id: 'h-g' })],
    });
    rerender(
      <Providers config={config}>
        <LoomPage pageKey="p" document={second} />
      </Providers>,
    );
    await waitFor(() => expect([...nav.querySelectorAll('a')].map((link) => link.textContent)).toEqual(['Alpha', 'Gamma']));
  });

  it('renders no list on the server and an explanation in the editor when there are no headings', () => {
    const node = n('table-of-contents', { title: 'Contents' }, undefined, { id: 'toc' });
    const { html } = renderDocument(makeDocument('p', { root: [node] }), makeConfig());
    expect(html).toContain('<nav');
    expect(html).not.toContain('<li');
    const { container } = edit([node]);
    expect(container.querySelector('[data-lm-id="toc"] p')!.textContent).toContain('Headings');
  });
});

describe('small pure helpers of the added widgets', () => {
  it('breadcrumbSchema describes the trail to search engines', () => {
    const data = breadcrumbSchema([
      { label: 'Home', href: 'https://example.com/' },
      { label: 'Shoes', href: '' },
    ]) as { '@type': string; itemListElement: Array<Record<string, unknown>> };
    expect(data['@type']).toBe('BreadcrumbList');
    expect(data.itemListElement).toHaveLength(2);
    expect(data.itemListElement[0]).toMatchObject({ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' });
    expect(data.itemListElement[1]).toMatchObject({ position: 2, name: 'Shoes' });
  });

  it('embedUrl accepts https pages only', () => {
    expect(embedUrl('https://example.com/widget')).toBe('https://example.com/widget');
    expect(embedUrl('http://example.com/widget')).toBe('');
    expect(embedUrl('javascript:alert(1)')).toBe('');
    expect(embedUrl('')).toBe('');
  });

  it('mapEmbedUrl builds a keyless map address from a place', () => {
    const url = new URL(mapEmbedUrl('Eiffel Tower, Paris', 99, 'satellite'));
    expect(url.protocol).toBe('https:');
    expect(url.searchParams.get('q')).toBe('Eiffel Tower, Paris');
    expect(url.searchParams.get('output')).toBe('embed');
    expect(url.searchParams.get('z')).toBe('20');
    expect(url.searchParams.get('t')).toBe('k');
    expect(mapEmbedUrl('', 14, 'roadmap')).toBe('');
  });

  it('embedPermissions never lets a frame navigate the page around it', () => {
    const everything = embedPermissions({
      allowScripts: true,
      allowSameOrigin: true,
      allowForms: true,
      allowPopups: true,
      allowFullscreen: true,
      allowMedia: true,
      allowClipboard: true,
    });
    expect(everything.sandbox).not.toContain('allow-top-navigation');
    expect(everything.sandbox).not.toContain('allow-modals');
    expect(everything.sandbox).not.toContain('allow-downloads');
    expect(everything.sandbox).toContain('allow-forms');
    const least = embedPermissions({ allowScripts: false, allowSameOrigin: false, allowFullscreen: false });
    expect(least).toEqual({ sandbox: '', allow: '' });
  });

  it('splitCells reads a table row', () => {
    expect(splitCells('a | b |c')).toEqual(['a', 'b', 'c']);
  });
});
