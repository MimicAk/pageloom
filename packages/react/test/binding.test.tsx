// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { defineLoom, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import {
  LoomPage,
  bindComponent,
  bindLazyComponent,
  builtinWidgets,
  definePlugin,
  linkProps,
  mediaProps,
  mediaSrc,
  registerPlugin,
  registerWidget,
  unregisterWidget,
  useRegisteredWidgets,
  withPlugins,
  type MapPropsContext,
} from '../src/index';
import { renderDocument } from '../src/server';
import { Providers, installBridge, makeConfig, makeDocument, n, type FakeBridge } from './helpers';

let fake: FakeBridge | null = null;

afterEach(() => {
  cleanup();
  fake?.uninstall();
  fake = null;
  vi.restoreAllMocks();
});

function Panel({ heading, children }: { heading: string; children?: ReactNode }) {
  return (
    <section className="panel">
      <h3>{heading}</h3>
      <div className="panel-body">{children}</div>
    </section>
  );
}

const panel = bindComponent(Panel, {
  type: 'app/panel',
  title: 'Panel',
  container: true,
  controls: { heading: { type: 'text', label: 'Heading' } },
  defaultProps: { heading: 'Panel' },
});

function Layout({ title, header, aside }: { title: string; header?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="layout">
      <header className="layout-header">{header}</header>
      <h2>{title}</h2>
      <aside className="layout-aside">{aside}</aside>
    </div>
  );
}

const layout = bindComponent(Layout, {
  type: 'app/layout',
  title: 'Layout',
  slots: ['header', 'aside'],
  controls: { title: { type: 'text', label: 'Title' } },
  defaultProps: { title: 'Layout' },
});

describe('bindComponent: children', () => {
  it('passes dropped widgets as children, as direct children of the element the component renders them in', () => {
    const document = makeDocument('p', {
      root: [
        n('app/panel', { heading: 'Hello' }, [n('spacer', {}, undefined, { id: 'a' }), n('divider', {}, undefined, { id: 'b' })], {
          id: 'panel',
        }),
      ],
    });
    const { container } = render(
      <Providers config={makeConfig([panel])}>
        <LoomPage pageKey="p" document={document} />
      </Providers>,
    );
    const root = container.querySelector('[data-lm-id="panel"]')!;
    expect(root.tagName).toBe('DIV');
    expect(root.className).toContain('lm-w-app-panel');
    expect(root.querySelector('h3')!.textContent).toBe('Hello');
    const body = root.querySelector('.panel-body')!;
    expect([...body.children].map((child) => child.getAttribute('data-lm-id'))).toEqual(['a', 'b']);
  });

  it('applies defaults, and renders the empty placeholder inside the component in edit mode', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fake = installBridge(makeDocument('p', { root: [n('app/panel', {}, [], { id: 'panel' })] }));
    const { container } = render(
      <Providers config={makeConfig([panel])}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    const body = container.querySelector('[data-lm-id="panel"] .panel-body')!;
    expect(container.querySelector('h3')!.textContent).toBe('Panel');
    expect(body.children).toHaveLength(1);
    expect(body.children[0]!.getAttribute('data-lm-empty')).toBe('panel:default');
    expect(warn).not.toHaveBeenCalled();
  });

  it('renders no placeholder outside the editor', () => {
    const { container } = render(
      <Providers config={makeConfig([panel])}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('app/panel', {}, [], { id: 'panel' })] })} />
      </Providers>,
    );
    expect(container.querySelector('[data-lm-empty]')).toBeNull();
    expect(container.querySelector('.panel-body')!.children).toHaveLength(0);
  });

  it('does not pass children to a component that is not a container', () => {
    const seen: unknown[] = [];
    function Leaf(props: { label: string; children?: ReactNode }) {
      seen.push(props.children);
      return <span>{props.label}</span>;
    }
    const leaf = bindComponent(Leaf, { type: 'app/leaf', title: 'Leaf', controls: { label: { type: 'text' } } });
    render(
      <Providers config={makeConfig([leaf])}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('app/leaf', { label: 'x' })] })} />
      </Providers>,
    );
    expect(seen.every((children) => children === undefined)).toBe(true);
  });

  it('warns once in the editor when a container component does not render its children', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    function Forgetful({ label }: { label: string; children?: ReactNode }) {
      return <p>{label}</p>;
    }
    const forgetful = bindComponent(Forgetful, {
      type: 'app/forgetful',
      title: 'Forgetful',
      container: true,
      controls: { label: { type: 'text' } },
    });
    fake = installBridge(
      makeDocument('p', { root: [n('app/forgetful', { label: 'a' }, []), n('app/forgetful', { label: 'b' }, [])] }),
    );
    render(
      <Providers config={makeConfig([forgetful])}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    const messages = warn.mock.calls.map((call) => String(call[0])).filter((message) => message.includes('app/forgetful'));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('children');
  });
});

describe('bindComponent: slots', () => {
  it('passes every named slot as a prop of that name', () => {
    const document = makeDocument('p', {
      root: [
        n('app/layout', { title: 'T' }, undefined, {
          id: 'layout',
          slots: {
            header: [n('spacer', {}, undefined, { id: 'h1' }), n('divider', {}, undefined, { id: 'h2' })],
            aside: [n('spacer', {}, undefined, { id: 's1' })],
          },
        }),
      ],
    });
    const { container } = render(
      <Providers config={makeConfig([layout])}>
        <LoomPage pageKey="p" document={document} />
      </Providers>,
    );
    const ids = (selector: string) =>
      [...container.querySelector(selector)!.children].map((child) => child.getAttribute('data-lm-id'));
    expect(ids('.layout-header')).toEqual(['h1', 'h2']);
    expect(ids('.layout-aside')).toEqual(['s1']);
    expect(container.querySelector('h2')!.textContent).toBe('T');
  });

  it('renders one placeholder per empty slot in edit mode', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fake = installBridge(
      makeDocument('p', {
        root: [n('app/layout', {}, undefined, { id: 'layout', slots: { header: [n('spacer', {}, undefined, { id: 'h1' })] } })],
      }),
    );
    const { container } = render(
      <Providers config={makeConfig([layout])}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    const header = container.querySelector('.layout-header')!;
    const aside = container.querySelector('.layout-aside')!;
    expect([...header.children].map((child) => child.getAttribute('data-lm-id'))).toEqual(['h1']);
    expect(aside.children).toHaveLength(1);
    expect(aside.children[0]!.getAttribute('data-lm-empty')).toBe('layout:aside');
    expect(container.querySelector('[data-lm-empty="layout:header"]')).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('bindComponent: mapProps', () => {
  interface StoredProps {
    name: string;
    photo: MediaValue | null;
    link: LinkValue | null;
  }

  function Product({ name, src, alt, href, target }: { name: string; src: string; alt: string; href?: string; target?: string }) {
    return (
      <a href={href} target={target} className="product">
        <img src={src} alt={alt} />
        {name}
      </a>
    );
  }

  it('converts stored props into component props, with the node and mode as context', () => {
    const contexts: MapPropsContext[] = [];
    const product = bindComponent(Product, {
      type: 'app/product',
      title: 'Product',
      controls: {
        name: { type: 'text', label: 'Name' },
        photo: { type: 'media', label: 'Photo' },
        link: { type: 'link', label: 'Link' },
      },
      defaultProps: { name: 'Product' },
      mapProps: (props: StoredProps, context) => {
        contexts.push(context);
        return { name: props.name, src: mediaSrc(props.photo), alt: props.photo?.alt ?? '', ...linkProps(props.link) };
      },
    });
    const config = makeConfig([product]);
    const document = makeDocument('p', {
      root: [
        n(
          'app/product',
          { photo: { url: '/shoe.jpg', alt: 'A shoe' }, link: { href: '/shoes', target: '_blank' } },
          undefined,
          { id: 'prod' },
        ),
      ],
    });
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="p" document={document} />
      </Providers>,
    );
    const anchor = container.querySelector('[data-lm-id="prod"] a.product')!;
    expect(anchor.getAttribute('href')).toBe('/shoes');
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.textContent).toBe('Product');
    const image = anchor.querySelector('img')!;
    expect(image.getAttribute('src')).toBe('/shoe.jpg');
    expect(image.getAttribute('alt')).toBe('A shoe');
    expect(contexts[0]!.node.id).toBe('prod');
    expect(contexts[0]!.editing).toBe(false);
    expect(contexts[0]!.config).toBe(config);
    expect(contexts[0]!.pageKey).toBe('p');
    // Server rendering goes through the same mapping.
    expect(renderDocument(document, config).html).toContain('src="/shoe.jpg"');
  });

  it('reports edit mode in the context', () => {
    const modes: boolean[] = [];
    const product = bindComponent(Product, {
      type: 'app/product',
      title: 'Product',
      controls: { name: { type: 'text' }, photo: { type: 'media' }, link: { type: 'link' } },
      mapProps: (props: StoredProps, context) => {
        modes.push(context.editing);
        return { name: props.name ?? '', src: mediaSrc(props.photo), alt: '' };
      },
    });
    fake = installBridge(makeDocument('p', { root: [n('app/product', { name: 'x' })] }));
    render(
      <Providers config={makeConfig([product])}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    expect(modes.length).toBeGreaterThan(0);
    expect(modes.every(Boolean)).toBe(true);
  });

  it('keeps container children and slots when props are mapped', () => {
    const mapped = bindComponent(Panel, {
      type: 'app/mapped-panel',
      title: 'Mapped panel',
      container: true,
      controls: { label: { type: 'text' } },
      mapProps: (props: { label: string }) => ({ heading: props.label.toUpperCase() }),
    });
    const { container } = render(
      <Providers config={makeConfig([mapped])}>
        <LoomPage
          pageKey="p"
          document={makeDocument('p', { root: [n('app/mapped-panel', { label: 'abc' }, [n('spacer', {}, undefined, { id: 'kid' })])] })}
        />
      </Providers>,
    );
    expect(container.querySelector('h3')!.textContent).toBe('ABC');
    expect(container.querySelector('.panel-body')!.firstElementChild!.getAttribute('data-lm-id')).toBe('kid');
  });
});

describe('mediaSrc, mediaProps and linkProps', () => {
  it('mediaSrc returns a safe URL or an empty string', () => {
    expect(mediaSrc({ url: '/a.jpg' })).toBe('/a.jpg');
    expect(mediaSrc('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(mediaSrc(null)).toBe('');
    expect(mediaSrc(undefined)).toBe('');
    expect(mediaSrc({ url: 'javascript:alert(1)' })).toBe('');
  });

  it('mediaProps returns src, alt and dimensions, or null without an image', () => {
    expect(mediaProps(null)).toBeNull();
    expect(mediaProps({ url: 'javascript:alert(1)' })).toBeNull();
    expect(mediaProps({ url: '/a.jpg', alt: 'A', width: 10, height: 20 })).toMatchObject({
      src: '/a.jpg',
      alt: 'A',
      width: 10,
      height: 20,
    });
    expect(mediaProps({ url: '/a.jpg' }, 'Fallback')!.alt).toBe('Fallback');
  });

  it('linkProps returns safe anchor attributes', () => {
    expect(linkProps(null)).toEqual({});
    expect(linkProps({ href: 'javascript:alert(1)' })).toEqual({});
    expect(linkProps({ href: '/x' })).toEqual({ href: '/x' });
    const external = linkProps({ href: 'https://example.com', target: '_blank', rel: 'nofollow' });
    expect(linkProps('https://example.com')).toEqual({ href: 'https://example.com' });
    expect(external.href).toBe('https://example.com');
    expect(external.target).toBe('_blank');
    expect(external.rel).toContain('noopener');
    expect(external.rel).toContain('nofollow');
  });
});

describe('bindLazyComponent', () => {
  function Chart({ title }: { title: string }) {
    return <figure className="chart">{title}</figure>;
  }

  it('shows the fallback, then the component once its code has loaded', async () => {
    const load = vi.fn(() => Promise.resolve({ default: Chart }));
    const chart = bindLazyComponent(load, {
      type: 'app/chart',
      title: 'Chart',
      fallback: <span className="loading">Loading</span>,
      controls: { title: { type: 'text', label: 'Title' } },
      defaultProps: { title: 'Sales' },
    });
    expect(chart.propsMode).toBe('spread');
    expect((chart as unknown as Record<string, unknown>).fallback).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
    const { container } = render(
      <Providers config={makeConfig([chart])}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('app/chart', {}, undefined, { id: 'c' })] })} />
      </Providers>,
    );
    const root = container.querySelector('[data-lm-id="c"]')!;
    expect(root.querySelector('.loading')).toBeTruthy();
    await waitFor(() => expect(root.querySelector('.chart')).toBeTruthy());
    expect(root.querySelector('.chart')!.textContent).toBe('Sales');
    expect(root.querySelector('.loading')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('accepts a loader that resolves to the component itself, and a fallback function of the props', async () => {
    const chart = bindLazyComponent(() => Promise.resolve(Chart), {
      type: 'app/chart',
      title: 'Chart',
      fallback: (props) => <span className="loading">{props.title}…</span>,
      controls: { title: { type: 'text' } },
    });
    const { container } = render(
      <Providers config={makeConfig([chart])}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('app/chart', { title: 'Q1' })] })} />
      </Providers>,
    );
    expect(container.querySelector('.loading')!.textContent).toBe('Q1…');
    await waitFor(() => expect(container.querySelector('.chart')!.textContent).toBe('Q1'));
  });

  it('preload() loads the code once, ahead of rendering', async () => {
    const load = vi.fn(() => Promise.resolve({ default: Chart }));
    const chart = bindLazyComponent(load, { type: 'app/chart', title: 'Chart', controls: { title: { type: 'text' } } });
    await chart.preload();
    await chart.preload();
    expect(load).toHaveBeenCalledTimes(1);
    const { container } = render(
      <Providers config={makeConfig([chart])}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('app/chart', { title: 'Q2' })] })} />
      </Providers>,
    );
    await waitFor(() => expect(container.querySelector('.chart')!.textContent).toBe('Q2'));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('server rendering does not throw and outputs the fallback inside the node root', () => {
    const chart = bindLazyComponent(() => new Promise<{ default: typeof Chart }>(() => {}), {
      type: 'app/chart',
      title: 'Chart',
      fallback: <span className="loading">Loading chart</span>,
      controls: { title: { type: 'text' } },
    });
    const config = makeConfig([chart]);
    const { html } = renderDocument(makeDocument('p', { root: [n('app/chart', {}, undefined, { id: 'c' })] }), config);
    expect(html).toContain('data-lm-id="c"');
    expect(html).toContain('Loading chart');
  });

  it('passes children to a lazy container and applies mapProps', async () => {
    const lazyPanel = bindLazyComponent(() => Promise.resolve({ default: Panel }), {
      type: 'app/lazy-panel',
      title: 'Lazy panel',
      container: true,
      controls: { label: { type: 'text' } },
      mapProps: (props: { label: string }) => ({ heading: `# ${props.label}` }),
    });
    const { container } = render(
      <Providers config={makeConfig([lazyPanel])}>
        <LoomPage
          pageKey="p"
          document={makeDocument('p', { root: [n('app/lazy-panel', { label: 'L' }, [n('spacer', {}, undefined, { id: 'kid' })])] })}
        />
      </Providers>,
    );
    await waitFor(() => expect(container.querySelector('h3')!.textContent).toBe('# L'));
    expect(container.querySelector('.panel-body')!.firstElementChild!.getAttribute('data-lm-id')).toBe('kid');
  });

  it('rejects a loader that resolves to something that is not a component', async () => {
    const broken = bindLazyComponent(() => Promise.resolve({ notDefault: 1 } as never), {
      type: 'app/broken',
      title: 'Broken',
    });
    await expect(broken.preload()).rejects.toThrow(/default export/);
  });

  it('needs a type', () => {
    expect(() => bindLazyComponent(() => Promise.resolve(Chart), {} as never)).toThrow(/type/);
    expect(() => bindComponent(Chart, {} as never)).toThrow(/type/);
  });
});

describe('runtime registration', () => {
  function Late({ text }: { text: string }) {
    return <em className="late">{text}</em>;
  }
  const late = bindComponent(Late, { type: 'app/late', title: 'Late', controls: { text: { type: 'text' } } });

  it('renders a widget that is registered after the first render, and removes it again', () => {
    const config = makeConfig();
    const document = makeDocument('p', { root: [n('app/late', { text: 'now' }, undefined, { id: 'late' })] });
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="p" document={document} />
      </Providers>,
    );
    expect(container.querySelector('[data-lm-id="late"]')).toBeNull();

    let remove: () => void = () => {};
    act(() => {
      remove = registerWidget(config, late);
    });
    expect(container.querySelector('[data-lm-id="late"] .late')!.textContent).toBe('now');

    act(() => remove());
    expect(container.querySelector('[data-lm-id="late"]')).toBeNull();

    act(() => {
      registerWidget(config, late);
    });
    expect(container.querySelector('.late')).toBeTruthy();
    let removed = false;
    act(() => {
      removed = unregisterWidget(config, 'app/late');
    });
    expect(removed).toBe(true);
    expect(container.querySelector('.late')).toBeNull();
    expect(unregisterWidget(config, 'app/late')).toBe(false);
  });

  it('shows the missing-widget note in the editor until the widget is registered', () => {
    const config = makeConfig();
    fake = installBridge(makeDocument('p', { root: [n('app/late', { text: 'x' }, undefined, { id: 'late' })] }));
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    expect(container.querySelector('[data-lm-id="late"]')!.className).toBe('lm-missing');
    act(() => {
      registerWidget(config, late);
    });
    expect(container.querySelector('[data-lm-id="late"]')!.className).toContain('lm-w-app-late');
  });

  it('replaces a widget in place, and the remover leaves a newer definition alone', () => {
    const config = makeConfig();
    const first = bindComponent(() => <b className="v1">one</b>, { type: 'app/swap', title: 'Swap' });
    const second = bindComponent(() => <b className="v2">two</b>, { type: 'app/swap', title: 'Swap' });
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('app/swap')] })} />
      </Providers>,
    );
    let removeFirst: () => void = () => {};
    act(() => {
      removeFirst = registerWidget(config, first);
    });
    expect(container.querySelector('.v1')).toBeTruthy();
    act(() => {
      registerWidget(config, second);
    });
    expect(container.querySelector('.v1')).toBeNull();
    expect(container.querySelector('.v2')).toBeTruthy();
    act(() => removeFirst());
    expect(container.querySelector('.v2')).toBeTruthy();
  });

  it('useRegisteredWidgets follows the registry, from an argument or from the provider', () => {
    const config = makeConfig();
    function Count({ explicit }: { explicit?: boolean }) {
      const widgets = useRegisteredWidgets(explicit ? config : undefined);
      return <output data-testid={explicit ? 'explicit' : 'context'}>{widgets.map((widget) => widget.type).join(',')}</output>;
    }
    render(
      <>
        <Count explicit />
        <Providers config={config}>
          <Count />
        </Providers>
      </>,
    );
    const types = (id: string) => screen.getByTestId(id).textContent!.split(',');
    expect(types('explicit')).toHaveLength(builtinWidgets.length);
    expect(types('context')).not.toContain('app/late');
    act(() => {
      registerWidget(config, late);
    });
    expect(types('explicit')).toContain('app/late');
    expect(types('context')).toContain('app/late');
    act(() => {
      unregisterWidget(config, 'app/late');
    });
    expect(types('explicit')).not.toContain('app/late');
    expect(types('context')).toHaveLength(builtinWidgets.length);
  });

  it('useRegisteredWidgets without a config or provider explains what is missing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Bare() {
      useRegisteredWidgets();
      return null;
    }
    expect(() => render(<Bare />)).toThrow(/LoomProvider/);
  });
});

describe('plugins', () => {
  const a = bindComponent(() => <i>a</i>, { type: 'shop/a', title: 'A' });
  const b = bindComponent(() => <i>b</i>, { type: 'shop/b', title: 'B' });
  const aAgain = bindComponent(() => <i className="again">a2</i>, { type: 'shop/a', title: 'A, again' });

  it('definePlugin checks and copies its input', () => {
    const plugin = definePlugin({ name: 'shop', widgets: [a] });
    expect(plugin).toEqual({ name: 'shop', widgets: [a], blocks: [], categories: [] });
    expect(() => definePlugin({ name: '' })).toThrow(/name/);
    expect(() => definePlugin({ name: 'x', widgets: [{} as never] })).toThrow(/type/);
    expect(() => definePlugin({ name: 'x', blocks: [{} as never] })).toThrow(/id/);
  });

  it('withPlugins merges widgets, blocks and categories into the input of defineLoom', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const shop = definePlugin({
      name: 'shop',
      widgets: [a, b],
      blocks: [{ id: 'shop/row', title: 'Row', template: { type: 'shop/a' } }],
      categories: [{ id: 'shop', title: 'Shop' }],
    });
    const input = withPlugins({ widgets: builtinWidgets, classPrefix: 'x', categories: [{ id: 'mine', title: 'Mine' }] }, [shop]);
    expect(input.classPrefix).toBe('x');
    const config = defineLoom(input);
    expect(config.registry.get('shop/a')).toBe(a);
    expect(config.registry.get('shop/b')).toBe(b);
    expect(config.blocks.map((block) => block.id)).toEqual(['shop/row']);
    expect(config.categories.map((category) => category.id)).toEqual(expect.arrayContaining(['mine', 'shop']));
    expect(warn).not.toHaveBeenCalled();
    expect(withPlugins()).toEqual({ widgets: [], blocks: [], categories: [] });
  });

  it('on duplicate types and ids the last one wins, in the first one\'s position, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = definePlugin({
      name: 'first',
      widgets: [a, b],
      blocks: [{ id: 'row', title: 'First row', template: { type: 'shop/a' } }],
    });
    const second = definePlugin({
      name: 'second',
      widgets: [aAgain],
      blocks: [{ id: 'row', title: 'Second row', template: { type: 'shop/b' } }],
    });
    const input = withPlugins({}, [first, second]);
    expect(input.widgets).toEqual([aAgain, b]);
    expect(input.blocks!.map((block) => block.title)).toEqual(['Second row']);
    const messages = warn.mock.calls.map((call) => String(call[0]));
    expect(messages.some((message) => message.includes('widget "shop/a"') && message.includes('second'))).toBe(true);
    expect(messages.some((message) => message.includes('block "row"'))).toBe(true);
    expect(messages).toHaveLength(2);
  });

  it('a plugin overrides a widget of the config itself', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const heading = bindComponent(() => <h6>custom</h6>, { type: 'heading', title: 'Heading' });
    const config = defineLoom(withPlugins({ widgets: builtinWidgets }, [definePlugin({ name: 'theme', widgets: [heading] })]));
    expect(config.registry.get('heading')).toBe(heading);
    expect(config.registry.list()).toHaveLength(builtinWidgets.length);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('registerPlugin adds a plugin to a running config and returns its undo', () => {
    const config = makeConfig();
    const before = { blocks: config.blocks.length, categories: config.categories.length, widgets: config.registry.list().length };
    const plugin = definePlugin({
      name: 'shop',
      widgets: [a, b],
      blocks: [{ id: 'shop/row', title: 'Row', template: { type: 'shop/a' } }],
      categories: [{ id: 'shop', title: 'Shop' }],
    });
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: [n('shop/a', {}, undefined, { id: 'a' })] })} />
      </Providers>,
    );
    expect(container.querySelector('[data-lm-id="a"]')).toBeNull();
    let undo: () => void = () => {};
    act(() => {
      undo = registerPlugin(config, plugin);
    });
    expect(container.querySelector('[data-lm-id="a"]')!.textContent).toBe('a');
    expect(config.blocks.some((block) => block.id === 'shop/row')).toBe(true);
    expect(config.categories.some((category) => category.id === 'shop')).toBe(true);
    act(() => undo());
    expect(container.querySelector('[data-lm-id="a"]')).toBeNull();
    expect(config.blocks).toHaveLength(before.blocks);
    expect(config.categories).toHaveLength(before.categories);
    expect(config.registry.list()).toHaveLength(before.widgets);
  });
});

describe('types (checked by tsc, not at run time)', () => {
  it('checks controls, defaultProps, slots and mapProps against the component', () => {
    function Card(_props: { title: string; count: number; footer?: ReactNode }) {
      return null;
    }
    const ok = bindComponent(Card, {
      type: 't/card',
      title: 'Card',
      slots: ['footer'],
      controls: { title: { type: 'text' }, count: { type: 'number' } },
      defaultProps: { title: 'x', count: 1 },
    });
    expect(ok.type).toBe('t/card');

    bindComponent(Card, {
      type: 't/card',
      title: 'Card',
      // @ts-expect-error "titel" is not a prop of Card
      controls: { titel: { type: 'text' } },
    });
    bindComponent(Card, {
      type: 't/card',
      title: 'Card',
      // @ts-expect-error count is a number
      defaultProps: { count: 'three' },
    });
    bindComponent(Card, {
      type: 't/card',
      title: 'Card',
      // @ts-expect-error "sidebar" is not a prop of Card
      slots: ['sidebar'],
    });
    // @ts-expect-error the stored props do not fit Card, so mapProps is required
    bindComponent<{ title: string; count: number; footer?: ReactNode }, { label: string }>(Card, {
      type: 't/card',
      title: 'Card',
      controls: { label: { type: 'text' } },
    });
    bindComponent(Card, {
      type: 't/card',
      title: 'Card',
      controls: { label: { type: 'text' } },
      // @ts-expect-error mapProps must return Card's props: count is missing
      mapProps: (props: { label: string }) => ({ title: props.label }),
    });
    const mapped = bindComponent(Card, {
      type: 't/card',
      title: 'Card',
      controls: { label: { type: 'text' } },
      defaultProps: { label: 'x' },
      mapProps: (props: { label: string }) => ({ title: props.label, count: props.label.length }),
    });
    expect(typeof mapped.mapProps).toBe('function');
  });
});
