// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MediaValue } from '@mimicak/pageloom-core';
import {
  Editable,
  EditableImage,
  EditablePage,
  EditableText,
  Region,
  LoomPage,
  bindComponent,
  editable,
} from '../src/index';
import { Providers, makeConfig, makeDocument, n } from './helpers';

afterEach(cleanup);

interface PromoProps {
  heading: string;
  body?: string;
  image?: MediaValue;
  onSelect?: () => void;
  className?: string;
}

function Promo({ heading, body, image, className, ...rest }: PromoProps) {
  return (
    <article className={className} {...rest}>
      <h2>{heading}</h2>
      {body ? <div data-testid="body" dangerouslySetInnerHTML={{ __html: body }} /> : null}
      {image ? <img src={image.url} alt={image.alt ?? ''} /> : null}
    </article>
  );
}

describe('Region', () => {
  it('renders the builder content stored for its id', () => {
    const document = makeDocument('landing', {
      regions: { 'below-hero': [n('heading', { text: 'From the builder' }, undefined, { id: 'h' })] },
    });
    const { container } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={document}>
          <main>
            <h1>Hand written</h1>
            <Region id="below-hero" as="section" className="slot" />
            <Region id="footer-extra" />
          </main>
        </EditablePage>
      </Providers>,
    );
    const region = container.querySelector('[data-lm-region="below-hero"]')!;
    expect(region.tagName).toBe('SECTION');
    expect(region.className).toContain('slot');
    expect(region.querySelector('[data-lm-id="h"]')!.parentElement).toBe(region);
    expect(screen.getByText('From the builder')).toBeTruthy();
    // An empty region still emits its wrapper, with nothing inside in view mode.
    const empty = container.querySelector('[data-lm-region="footer-extra"]')!;
    expect(empty.childElementCount).toBe(0);
    expect(container.querySelector('style[data-lm-css="landing"]')).toBeTruthy();
  });

  it('renders the source page untouched when there is no document', () => {
    const { container } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={null}>
          <EditableText id="t" as="h1">
            Source title
          </EditableText>
          <Region id="r" />
        </EditablePage>
      </Providers>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Source title');
    expect(container.querySelector('style[data-lm-css]')).toBeNull();
  });
});

describe('Editable', () => {
  const controls = {
    heading: { type: 'text', label: 'Heading' },
    body: { type: 'richtext', label: 'Body' },
    image: { type: 'media', label: 'Image' },
  } as const;

  it('renders source props, overridden by the stored override', () => {
    const document = makeDocument('landing', {
      overrides: {
        promo: {
          props: {
            heading: 'Edited heading',
            body: '<p>Fine</p><script>bad()</script><img src=x onerror=bad()>',
            image: { url: 'javascript:alert(1)', alt: 'x' },
            // Not a declared control: must never reach the component.
            onSelect: 'alert(1)',
            dangerouslySetInnerHTML: { __html: '<b>no</b>' },
          },
          style: { base: { color: 'rgb(9, 9, 9)' } },
          meta: { className: 'featured' },
        },
      },
    });
    const { container } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={document}>
          <Editable id="promo" as={Promo} title="Promo" controls={controls} heading="Source heading" body="<p>Source</p>" />
          <Editable id="untouched" as={Promo} controls={controls} heading="Second source" />
        </EditablePage>
      </Providers>,
    );
    const wrapper = container.querySelector('[data-lm-editable="promo"]')!;
    expect(wrapper.tagName).toBe('DIV');
    expect(wrapper.className).toContain('lm-e-promo');
    expect(wrapper.className).toContain('featured');
    expect(wrapper.querySelector('h2')!.textContent).toBe('Edited heading');
    const body = screen.getByTestId('body');
    expect(body.innerHTML).toContain('<p>Fine</p>');
    expect(body.innerHTML).not.toMatch(/script|onerror/i);
    // The unsafe URL is emptied (React then leaves the attribute out).
    expect(wrapper.querySelector('article > img')!.getAttribute('src') ?? '').toBe('');
    expect(container.querySelector('style[data-lm-css="landing"]')!.textContent).toContain('.lm-e-promo');

    expect(container.querySelector('[data-lm-editable="untouched"] h2')!.textContent).toBe('Second source');
  });

  it('passes class and marker to the component when there is no wrapper, and to tags directly', () => {
    const document = makeDocument('landing', {
      overrides: { cta: { props: { href: 'javascript:alert(1)', children: 'Edited link' } } },
    });
    const { container } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={document}>
          <Editable id="bare" as={Promo} wrapper={false} className="mine" controls={controls} heading="Bare" />
          <Editable
            id="cta"
            as="a"
            href="/pricing"
            className="link"
            controls={{ href: { type: 'text' }, children: { type: 'text', inline: true } }}
          >
            See pricing
          </Editable>
        </EditablePage>
      </Providers>,
    );
    const bare = container.querySelector('[data-lm-editable="bare"]')!;
    expect(bare.tagName).toBe('ARTICLE');
    expect(bare.className).toBe('mine lm-e-bare');
    const cta = container.querySelector('[data-lm-editable="cta"]')!;
    expect(cta.tagName).toBe('A');
    expect(cta.textContent).toBe('Edited link');
    expect(cta.className).toBe('link lm-e-cta');
    expect(cta.getAttribute('href') ?? '').not.toContain('javascript');
  });

  it('editable() wraps a component once and takes an id per use', () => {
    const EditablePromo = editable(Promo, { title: 'Promo', controls: { heading: { type: 'text' } } });
    const document = makeDocument('landing', { overrides: { b: { props: { heading: 'B edited' } } } });
    const { container } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={document}>
          <EditablePromo id="a" heading="A source" />
          <EditablePromo id="b" heading="B source" />
        </EditablePage>
      </Providers>,
    );
    expect(container.querySelector('[data-lm-editable="a"] h2')!.textContent).toBe('A source');
    expect(container.querySelector('[data-lm-editable="b"] h2')!.textContent).toBe('B edited');
  });

  it('EditableText and EditableImage apply their overrides', () => {
    const document = makeDocument('landing', {
      overrides: {
        title: { props: { text: 'Edited title' } },
        lead: { props: { text: '<em>Edited</em><script>x</script>' } },
        hero: { props: { image: { url: '/new.jpg', alt: 'New', width: 800, height: 400 } } },
      },
    });
    const { container } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={document}>
          <EditableText id="title" as="h1" className="big">
            Source title
          </EditableText>
          <EditableText id="lead" as="p" rich text="<b>Source</b>" />
          <EditableText id="plain" text="Unchanged" />
          <EditableImage id="hero" src="/old.jpg" alt="Old" width={1200} height={600} className="cover" />
          <EditableImage id="logo" src="/logo.svg" alt="Logo" />
        </EditablePage>
      </Providers>,
    );
    const title = container.querySelector('[data-lm-editable="title"]')!;
    expect(title.tagName).toBe('H1');
    expect(title.textContent).toBe('Edited title');
    expect(title.className).toBe('big lm-e-title');
    expect(title.hasAttribute('data-lm-inline')).toBe(false);
    const lead = container.querySelector('[data-lm-editable="lead"]')!;
    expect(lead.innerHTML).toBe('<em>Edited</em>');
    expect(container.querySelector('[data-lm-editable="plain"]')!.textContent).toBe('Unchanged');
    const hero = container.querySelector('[data-lm-editable="hero"]') as HTMLImageElement;
    expect(hero.getAttribute('src')).toBe('/new.jpg');
    expect(hero.alt).toBe('New');
    expect(hero.getAttribute('width')).toBe('800');
    expect(hero.className).toBe('cover lm-e-hero');
    expect(container.querySelector('[data-lm-editable="logo"]')!.getAttribute('src')).toBe('/logo.svg');
  });
});

describe('bindComponent', () => {
  interface CardProps {
    title: string;
    price?: number;
    image?: MediaValue;
    children?: React.ReactNode;
    footer?: React.ReactNode;
  }
  function ProductCard({ title, price, children, footer }: CardProps) {
    return (
      <div className="card">
        <h3>{title}</h3>
        {price !== undefined ? <span data-testid="price">{price}</span> : null}
        <div className="card-body">{children}</div>
        <div className="card-footer">{footer}</div>
      </div>
    );
  }

  const productCard = bindComponent(ProductCard, {
    type: 'app/product-card',
    title: 'Product card',
    controls: { title: { type: 'text', label: 'Title' }, price: { type: 'number' }, image: { type: 'media' } },
    defaultProps: { title: 'Product', price: 10 },
    container: true,
    slots: ['footer'],
    wrapper: 'section',
  });

  it('produces a spread-mode definition', () => {
    expect(productCard.propsMode).toBe('spread');
    expect(productCard.component).toBe(ProductCard);
    expect(productCard.category).toBe('custom');
    expect(productCard.type).toBe('app/product-card');
  });

  it('checks controls and defaultProps against the component props', () => {
    bindComponent(ProductCard, {
      type: 'app/x',
      title: 'X',
      // @ts-expect-error "titel" is not a prop of ProductCard
      controls: { titel: { type: 'text' } },
    });
    bindComponent(ProductCard, {
      type: 'app/y',
      title: 'Y',
      // @ts-expect-error price is a number
      defaultProps: { price: 'ten' },
    });
    bindComponent(ProductCard, {
      type: 'app/z',
      title: 'Z',
      controls: [{ title: 'Content', fields: { title: { type: 'text' } } }],
    });
    expect(true).toBe(true);
  });

  it('spreads stored props over defaults and wraps the component in the root element', () => {
    const document = makeDocument('shop', {
      root: [
        n('app/product-card', { title: 'Blue chair' }, [n('text', { html: '<p>Comfortable</p>' }, undefined, { id: 'desc' })], {
          id: 'card',
          slots: { footer: [n('button', { text: 'Buy' }, undefined, { id: 'buy' })] },
          meta: { className: 'wide' },
        }),
      ],
    });
    const { container } = render(
      <Providers config={makeConfig([productCard])}>
        <LoomPage pageKey="shop" document={document} />
      </Providers>,
    );
    const wrapper = container.querySelector('[data-lm-id="card"]')!;
    expect(wrapper.tagName).toBe('SECTION');
    expect(wrapper.className).toBe('lm-n-card lm-w-app-product-card wide');
    expect(wrapper.querySelector('h3')!.textContent).toBe('Blue chair');
    expect(screen.getByTestId('price').textContent).toBe('10');
    expect(wrapper.querySelector('.card-body [data-lm-id="desc"]')).toBeTruthy();
    expect(wrapper.querySelector('.card-footer [data-lm-id="buy"]')).toBeTruthy();
  });

  it('warns when a Region is used outside an EditablePage', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(
      <Providers config={makeConfig()}>
        <Region id="lost" />
      </Providers>,
    );
    expect(container.querySelector('[data-lm-region]')).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
