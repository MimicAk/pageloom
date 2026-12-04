// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { LoomNode } from '@mimicak/pageloom-core';
import { LoomPage, builtinWidgets, resolveIcon, type FormSubmission, type LoomProviderProps } from '../src/index';
import { vimeoId, youtubeId } from '../src/widgets/media';
import { formatCount } from '../src/widgets/basic';
import { Providers, makeConfig, makeDocument, n } from './helpers';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderNodes(nodes: LoomNode[], provider: Partial<LoomProviderProps> = {}) {
  return render(
    <Providers config={makeConfig()} {...provider}>
      <LoomPage pageKey="p" document={makeDocument('p', { root: nodes })} />
    </Providers>,
  );
}

describe('builtinWidgets', () => {
  const expected = [
    'container', 'grid', 'heading', 'text', 'image', 'button', 'spacer', 'divider', 'video', 'icon', 'icon-box',
    'html', 'tabs', 'accordion', 'gallery', 'carousel', 'testimonial', 'counter', 'progress', 'alert',
    'social-icons', 'form', 'nav-menu',
  ];

  it('contains every built-in widget, each with controls, an icon that exists and node mode', () => {
    // The first 23 widgets; the ones added later are listed in all-widgets.test.tsx.
    expect(builtinWidgets.map((w) => w.type)).toEqual(expect.arrayContaining(expected));
    for (const widget of builtinWidgets) {
      expect(widget.propsMode, widget.type).toBe('node');
      expect(widget.controls, widget.type).toBeTruthy();
      expect(widget.title, widget.type).toBeTruthy();
      expect(resolveIcon(widget.icon), `${widget.type} icon "${widget.icon}"`).toBeTruthy();
      expect(typeof widget.component, widget.type).toBe('function');
    }
  });

  it('renders every widget from its defaults without errors', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = renderNodes(expected.map((type) => n(type, {}, undefined, { id: `w-${type}` })));
    for (const type of expected) {
      const root = container.querySelector(`[data-lm-id="w-${type}"]`);
      expect(root, type).toBeTruthy();
      expect(root!.className, type).toContain(`lm-w-${type}`);
    }
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('resolves icon names in kebab and Pascal case, and rejects unknown ones', () => {
    expect(resolveIcon('circle-check')).toBe(resolveIcon('CircleCheck'));
    expect(resolveIcon('circle-check')).toBeTruthy();
    expect(resolveIcon('constructor')).toBeNull();
    expect(resolveIcon('no-such-icon-anywhere')).toBeNull();
    expect(resolveIcon(undefined)).toBeNull();
  });
});

describe('container and grid', () => {
  it('container sets its layout variables, tag, boxed inner and link', () => {
    const { container } = renderNodes([
      n('container', { tag: 'section', direction: 'row', wrap: true, gap: 32, contentWidth: 'boxed', maxWidth: 900 }, [n('spacer', {}, undefined, { id: 'child' })], { id: 'c' }),
      n('container', { tag: 'script', link: { href: '/go' } }, [], { id: 'linked' }),
      n('container', { tag: 'script' }, [], { id: 'bad-tag' }),
    ]);
    const c = container.querySelector('[data-lm-id="c"]') as HTMLElement;
    expect(c.tagName).toBe('SECTION');
    expect(c.className).toContain('lm-w-container--boxed');
    expect(c.style.getPropertyValue('--lm-c-dir')).toBe('row');
    expect(c.style.getPropertyValue('--lm-c-wrap')).toBe('wrap');
    expect(c.style.getPropertyValue('--lm-c-gap')).toBe('32px');
    expect(c.style.getPropertyValue('--lm-c-max')).toBe('900px');
    const inner = c.querySelector('.lm-w-container__inner')!;
    expect(inner.querySelector('[data-lm-id="child"]')!.parentElement).toBe(inner);
    expect(container.querySelector('[data-lm-id="linked"]')!.tagName).toBe('A');
    expect(container.querySelector('[data-lm-id="bad-tag"]')!.tagName).toBe('DIV');
  });

  it('grid sets its column count', () => {
    const { container } = renderNodes([n('grid', { columns: 4, gap: 8 }, [], { id: 'g' })]);
    const g = container.querySelector('[data-lm-id="g"]') as HTMLElement;
    expect(g.style.getPropertyValue('--lm-g-cols')).toBe('4');
    expect(g.style.getPropertyValue('--lm-g-gap')).toBe('8px');
  });
});

describe('text and html', () => {
  const dirty = '<p onclick="x()">Hi <a href="javascript:alert(1)">link</a></p><script>window.pwned = true</script>';

  it('text is sanitised', () => {
    const { container } = renderNodes([n('text', { html: dirty }, undefined, { id: 't' })]);
    const html = container.querySelector('[data-lm-id="t"]')!.innerHTML;
    expect(html).toContain('Hi');
    expect(html).not.toMatch(/script|onclick|javascript:/i);
  });

  it('html is sanitised unless the provider allows raw HTML', () => {
    const first = renderNodes([n('html', { html: dirty }, undefined, { id: 'h' })]);
    expect(first.container.querySelector('[data-lm-id="h"]')!.innerHTML).not.toMatch(/script|onclick|javascript:/i);
    first.unmount();
    const raw = renderNodes([n('html', { html: '<p onclick="x()">Raw</p>' }, undefined, { id: 'h' })], { allowRawHtml: true });
    expect(raw.container.querySelector('[data-lm-id="h"] p')!.getAttribute('onclick')).toBe('x()');
  });
});

describe('image and video', () => {
  it('image renders figure, lazy img, caption and link; unsafe sources are dropped', () => {
    const { container } = renderNodes([
      n('image', { image: { url: '/a.jpg', alt: 'A', width: 400, height: 300 }, caption: 'Cap', link: { href: '/big' } }, undefined, { id: 'i' }),
      n('image', { image: { url: 'javascript:alert(1)' } }, undefined, { id: 'bad' }),
    ]);
    const figure = container.querySelector('[data-lm-id="i"]')!;
    expect(figure.tagName).toBe('FIGURE');
    const img = figure.querySelector('a[href="/big"] img')!;
    expect(img.getAttribute('src')).toBe('/a.jpg');
    expect(img.getAttribute('alt')).toBe('A');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('width')).toBe('400');
    expect(figure.querySelector('figcaption')!.textContent).toBe('Cap');
    expect(container.querySelector('[data-lm-id="bad"] img')).toBeNull();
  });

  it('parses video ids strictly', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youtubeId('javascript:alert(1)')).toBeNull();
    expect(vimeoId('https://vimeo.com/123456789')).toBe('123456789');
    expect(vimeoId('https://player.vimeo.com/video/123456789?h=abc')).toBe('123456789');
    expect(vimeoId('https://example.com/123456789')).toBeNull();
  });

  it('embeds with the privacy-friendly players', () => {
    const { container } = renderNodes([
      n('video', { source: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Clip', loop: true }, undefined, { id: 'yt' }),
      n('video', { source: 'vimeo', url: 'https://vimeo.com/123456789' }, undefined, { id: 'vm' }),
      n('video', { source: 'file', file: { url: '/clip.mp4' }, poster: { url: '/poster.jpg' } }, undefined, { id: 'file' }),
      n('video', { source: 'youtube', url: 'https://evil.example/x' }, undefined, { id: 'none' }),
    ]);
    const yt = container.querySelector('[data-lm-id="yt"] iframe')!;
    expect(yt.getAttribute('src')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    expect(yt.getAttribute('src')).toContain('playlist=dQw4w9WgXcQ');
    expect(yt.getAttribute('title')).toBe('Clip');
    expect(yt.getAttribute('loading')).toBe('lazy');
    expect(container.querySelector('[data-lm-id="vm"] iframe')!.getAttribute('src')).toBe('https://player.vimeo.com/video/123456789?dnt=1');
    const file = container.querySelector('[data-lm-id="file"] video')!;
    expect(file.getAttribute('src')).toBe('/clip.mp4');
    expect(file.getAttribute('poster')).toBe('/poster.jpg');
    expect(container.querySelector('[data-lm-id="none"]')!.childElementCount).toBe(0);
  });
});

describe('tabs', () => {
  const items = [
    { title: 'One', content: '<p>First panel</p>' },
    { title: 'Two', content: '<p>Second panel</p><script>x</script>' },
    { title: 'Three', content: '<p>Third panel</p>' },
  ];

  it('follows the ARIA tabs pattern with mouse and keyboard', () => {
    renderNodes([n('tabs', { items })]);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['One', 'Two', 'Three']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);

    const visible = () => screen.getAllByRole('tabpanel').map((p) => p.textContent);
    expect(visible()).toEqual(['First panel']);
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0]!.id);
    expect(tabs[0]!.getAttribute('aria-controls')).toBe(panel.id);

    fireEvent.click(tabs[1]!);
    expect(visible()).toEqual(['Second panel']);
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(tabs[1]!, { key: 'ArrowRight' });
    expect(visible()).toEqual(['Third panel']);
    expect(document.activeElement).toBe(tabs[2]);
    fireEvent.keyDown(tabs[2]!, { key: 'ArrowRight' });
    expect(visible()).toEqual(['First panel']);
    fireEvent.keyDown(tabs[0]!, { key: 'End' });
    expect(visible()).toEqual(['Third panel']);
    fireEvent.keyDown(tabs[2]!, { key: 'Home' });
    expect(document.activeElement).toBe(tabs[0]);
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tabs[2]);
  });

  it('uses up and down arrows when vertical and honours the first open tab', () => {
    renderNodes([n('tabs', { items, orientation: 'vertical', defaultIndex: 2 })]);
    expect(screen.getByRole('tablist').getAttribute('aria-orientation')).toBe('vertical');
    const tabs = screen.getAllByRole('tab');
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tabs[1]!, { key: 'ArrowRight' });
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tabs[1]!, { key: 'ArrowDown' });
    expect(tabs[2]!.getAttribute('aria-selected')).toBe('true');
  });
});

describe('accordion', () => {
  const items = [
    { title: 'Q1', content: '<p>A1</p>' },
    { title: 'Q2', content: '<p>A2</p>' },
  ];

  it('opens one item at a time by default', () => {
    renderNodes([n('accordion', { items, firstOpen: true, multiple: false })]);
    const [q1, q2] = screen.getAllByRole('button');
    expect(q1!.getAttribute('aria-expanded')).toBe('true');
    expect(q2!.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getAllByRole('region').map((r) => r.textContent)).toEqual(['A1']);
    expect(screen.getByRole('region').getAttribute('aria-labelledby')).toBe(q1!.id);
    expect(q1!.parentElement!.tagName).toBe('H3');

    fireEvent.click(q2!);
    expect(q1!.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getAllByRole('region').map((r) => r.textContent)).toEqual(['A2']);
    fireEvent.click(q2!);
    expect(screen.queryAllByRole('region')).toEqual([]);

    fireEvent.keyDown(q2!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(q1);
    fireEvent.keyDown(q1!, { key: 'End' });
    expect(document.activeElement).toBe(q2);
  });

  it('can keep several items open', () => {
    renderNodes([n('accordion', { items, firstOpen: false, multiple: true, titleTag: 'h4' })]);
    const [q1, q2] = screen.getAllByRole('button');
    expect(screen.queryAllByRole('region')).toEqual([]);
    fireEvent.click(q1!);
    fireEvent.click(q2!);
    expect(screen.getAllByRole('region').length).toBe(2);
    expect(q1!.parentElement!.tagName).toBe('H4');
  });
});

describe('form', () => {
  const fields = [
    { type: 'text', label: 'Your name', required: true },
    { type: 'email', label: 'Email', name: 'email_address' },
    { type: 'textarea', label: 'Message' },
    { type: 'select', label: 'Topic', options: 'Sales\nSupport' },
    { type: 'checkbox', label: 'Subscribe' },
    { type: 'hidden', label: 'Source', options: 'landing' },
  ];
  const formNode = (props: Record<string, unknown> = {}) =>
    n('form', { formName: 'Contact', fields, successMessage: 'Sent!', errorMessage: 'Failed!', ...props }, undefined, { id: 'f' });

  function fill() {
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Support' } });
    fireEvent.click(screen.getByLabelText('Subscribe'));
  }

  it('labels its fields and hides the honeypot from people', () => {
    const { container } = renderNodes([formNode()]);
    expect((screen.getByLabelText(/Your name/) as HTMLInputElement).required).toBe(true);
    expect((screen.getByLabelText('Email') as HTMLInputElement).type).toBe('email');
    const trap = container.querySelector('input[name="lm_contact_site"]') as HTMLInputElement;
    expect(trap.tabIndex).toBe(-1);
    expect(trap.closest('[aria-hidden="true"]')).toBeTruthy();
  });

  it('hands the entry to the provider handler', async () => {
    const onFormSubmit = vi.fn<(submission: FormSubmission) => void>();
    const { container } = renderNodes([formNode({ action: '/api/contact' })], { onFormSubmit });
    fill();
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Sent!'));
    expect(onFormSubmit).toHaveBeenCalledTimes(1);
    expect(onFormSubmit.mock.calls[0]![0]).toEqual({
      formId: 'f',
      formName: 'Contact',
      pageKey: 'p',
      action: '/api/contact',
      data: {
        your_name: 'Ada',
        email_address: 'ada@example.com',
        message: 'Hello',
        topic: 'Support',
        subscribe: true,
        source: 'landing',
      },
    });
    // The form is cleared after a successful send.
    expect((screen.getByLabelText(/Your name/) as HTMLInputElement).value).toBe('');
  });

  it('posts JSON to the action URL when there is no handler', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderNodes([formNode({ action: '/api/contact' })]);
    fill();
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Sent!'));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/contact');
    expect(init!.method).toBe('POST');
    expect((init!.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    const body = JSON.parse(init!.body as string) as FormSubmission;
    expect(body.formName).toBe('Contact');
    expect(body.data.your_name).toBe('Ada');
    expect(body.data.subscribe).toBe(true);
    expect(body.data).not.toHaveProperty('lm_contact_site');
  });

  it('shows the error message when sending fails, the handler refuses, or nothing is configured', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    const failing = renderNodes([formNode({ action: '/api/contact' })]);
    fireEvent.submit(failing.container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Failed!'));
    failing.unmount();

    const refused = renderNodes([formNode()], { onFormSubmit: () => false });
    fireEvent.submit(refused.container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Failed!'));
    refused.unmount();

    const unconfigured = renderNodes([formNode()]);
    fireEvent.submit(unconfigured.container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Failed!'));
    errors.mockRestore();
  });

  it('never sends an entry whose honeypot was filled in', async () => {
    const onFormSubmit = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderNodes([formNode({ action: '/api/contact' })], { onFormSubmit });
    fill();
    fireEvent.change(container.querySelector('input[name="lm_contact_site"]')!, { target: { value: 'http://spam' } });
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Sent!'));
    expect(onFormSubmit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignores an unsafe action URL', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderNodes([formNode({ action: 'javascript:alert(1)' })]);
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Failed!'));
    expect(fetchMock).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe('other interactive widgets', () => {
  it('nav-menu toggles, closes on Escape and returns focus to the button', () => {
    const { container } = renderNodes([
      n('nav-menu', { label: 'Main', items: [{ label: 'Home', link: { href: '/' } }, { label: 'Bad', link: { href: 'javascript:x' } }], collapse: 'mobile' }, undefined, { id: 'nav' }),
    ]);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav.className).toContain('lm-w-nav-menu--collapse-mobile');
    // The base stylesheet hides the toggle until the menu collapses (a media query jsdom never matches).
    const toggle = within(nav).getByRole('button', { hidden: true });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector(`#${CSS.escape(toggle.getAttribute('aria-controls')!)}`)!.tagName).toBe('UL');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(nav.className).toContain('lm-w-nav-menu--open');
    const focus = vi.spyOn(toggle, 'focus');
    fireEvent.keyDown(nav, { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(focus).toHaveBeenCalled();
    expect(within(nav).getByText('Home').getAttribute('href')).toBe('/');
    expect(within(nav).getByText('Bad').hasAttribute('href')).toBe(false);
  });

  it('carousel moves with buttons, dots and arrow keys', () => {
    const slides = [1, 2, 3].map((i) => ({ image: { url: `/s${i}.jpg`, alt: `Slide ${i}` }, title: `Title ${i}` }));
    renderNodes([n('carousel', { slides, label: 'Featured', loop: true })]);
    const region = screen.getByRole('region', { name: 'Featured' });
    expect(region.getAttribute('aria-roledescription')).toBe('carousel');
    const track = region.querySelector('.lm-w-carousel__track') as HTMLElement;
    const active = () => region.querySelector('.lm-w-carousel__slide--active')!.getAttribute('aria-label');
    expect(active()).toBe('1 of 3');
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(active()).toBe('2 of 3');
    expect(track.style.transform).toBe('translateX(-100%)');
    fireEvent.click(screen.getByRole('button', { name: 'Go to slide 3' }));
    expect(active()).toBe('3 of 3');
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
    expect(active()).toBe('1 of 3');
    fireEvent.keyDown(region, { key: 'ArrowLeft' });
    expect(active()).toBe('3 of 3');
    expect(screen.getByRole('button', { name: 'Go to slide 3' }).getAttribute('aria-current')).toBe('true');
  });

  it('carousel autoplay advances and pauses on hover', () => {
    vi.useFakeTimers();
    try {
      const slides = [1, 2].map((i) => ({ title: `Title ${i}` }));
      renderNodes([n('carousel', { slides, label: 'Auto', autoplay: true, interval: 2000 })]);
      const region = screen.getByRole('region', { name: 'Auto' });
      const active = () => region.querySelector('.lm-w-carousel__slide--active')!.getAttribute('aria-label');
      act(() => void vi.advanceTimersByTime(2100));
      expect(active()).toBe('2 of 2');
      fireEvent.mouseEnter(region);
      act(() => void vi.advanceTimersByTime(6000));
      expect(active()).toBe('2 of 2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('gallery opens a lightbox dialog, navigates and closes with Escape', () => {
    const images = [1, 2].map((i) => ({ image: { url: `/g${i}.jpg`, alt: `Photo ${i}` }, caption: `Caption ${i}` }));
    renderNodes([n('gallery', { images, lightbox: true })]);
    const opener = screen.getByRole('button', { name: /Open image 1/ });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByRole('img').getAttribute('src')).toBe('/g1.jpg');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(screen.getByRole('dialog')).getByRole('img').getAttribute('src')).toBe('/g2.jpg');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('gallery accepts bare media values and can be plain images (imported pages)', () => {
    const { container } = renderNodes([
      n('gallery', { images: [{ url: '/a.jpg', alt: 'A' }, { url: 'javascript:x' }], link: 'none' }, undefined, { id: 'g' }),
    ]);
    const gallery = container.querySelector('[data-lm-id="g"]')!;
    expect([...gallery.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(['/a.jpg']);
    expect(gallery.querySelector('button')).toBeNull();
  });

  it('heading and icon-box text may hold inline HTML, sanitised', () => {
    const { container } = renderNodes([
      n('heading', { text: 'Big <em>news</em><img src=x onerror=alert(1)>', tag: 'span' }, undefined, { id: 'h' }),
      n('icon-box', { title: 'T', text: '<p>Body <a href="javascript:x">l</a></p>', iconPosition: 'start' }, undefined, { id: 'ib' }),
    ]);
    const heading = container.querySelector('[data-lm-id="h"]')!;
    expect(heading.tagName).toBe('SPAN');
    expect(heading.querySelector('em')!.textContent).toBe('news');
    expect(heading.innerHTML).not.toMatch(/onerror/);
    const box = container.querySelector('[data-lm-id="ib"]')!;
    expect(box.className).toContain('lm-w-icon-box--start');
    expect(box.innerHTML).not.toMatch(/javascript:/);
  });

  it('progress exposes its value, alert can be dismissed, counter shows the final number', () => {
    renderNodes([
      n('progress', { label: 'Skill', value: 30, max: 60 }),
      n('alert', { title: 'Heads up', text: 'Careful', dismissible: true }),
      n('counter', { end: 12500, separator: true, prefix: '$', suffix: '+', duration: 0, title: 'Raised' }, undefined, { id: 'count' }),
    ]);
    const bar = screen.getByRole('progressbar', { name: 'Skill' });
    expect(bar.getAttribute('aria-valuenow')).toBe('30');
    expect(bar.getAttribute('aria-valuemax')).toBe('60');
    expect(bar.getAttribute('aria-valuetext')).toBe('50%');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Heads up')).toBeNull();
    expect(screen.getAllByText('$12,500+').length).toBeGreaterThan(0);
    expect(formatCount(1234567.891, 2, true)).toBe('1,234,567.89');
    expect(formatCount(999, 0, true)).toBe('999');
  });

  it('social icons are labelled links', () => {
    renderNodes([
      n('social-icons', { newTab: true, items: [{ label: 'Our feed', icon: 'rss', link: { href: 'https://example.com/feed' } }, { label: 'Odd', icon: 'not-an-icon', link: { href: '/x' } }] }),
    ]);
    const feed = screen.getByRole('link', { name: 'Our feed' });
    expect(feed.getAttribute('target')).toBe('_blank');
    expect(feed.getAttribute('rel')).toContain('noopener');
    expect(feed.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    // Unknown icon names fall back to a generic icon instead of breaking.
    expect(screen.getByRole('link', { name: 'Odd' }).querySelector('svg')).toBeTruthy();
  });
});
