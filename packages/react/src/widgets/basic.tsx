import { useRef, useState, type ElementType } from 'react';
import { sanitizeHtml, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, linkAttrs, mediaAlt, mediaUrl, px, toArray, toNumber, toText } from '../util';
import { Icon, useIsoLayoutEffect, useKit } from './kit';

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const headingOptions = (extra: string[] = []) =>
  [...HEADING_TAGS, ...extra].map((tag) => ({ label: tag.length > 2 || tag === 'p' ? `<${tag}>` : tag.toUpperCase(), value: tag }));

function headingTag(tag: unknown, fallback: string, extra: string[] = []): ElementType {
  return (typeof tag === 'string' && (HEADING_TAGS.includes(tag) || extra.includes(tag)) ? tag : fallback) as ElementType;
}

// --- heading -------------------------------------------------------------------

export interface HeadingProps {
  /** May hold inline HTML (emphasis, line breaks); it is sanitised when rendered. */
  text: string;
  tag: string;
  link?: LinkValue;
}

function Heading({ props, rootProps }: WidgetProps<HeadingProps>) {
  const k = useKit('heading');
  const Tag = headingTag(props.tag, 'h2', ['p', 'div', 'span']);
  const link = linkAttrs(props.link);
  const content = { __html: sanitizeHtml(toText(props.text)) };
  if (link) {
    return (
      <Tag {...rootProps}>
        <a {...link} className={k.el('link')} {...k.inline('text')} dangerouslySetInnerHTML={content} />
      </Tag>
    );
  }
  return <Tag {...rootProps} {...k.inline('text')} dangerouslySetInnerHTML={content} />;
}

export const heading = defineWidget<HeadingProps>({
  type: 'heading',
  title: 'Heading',
  icon: 'heading-1',
  category: 'basic',
  keywords: ['title', 'headline', 'h1', 'h2'],
  component: Heading,
  controls: {
    text: { type: 'textarea', label: 'Text', inline: true },
    tag: { type: 'select', label: 'HTML tag', options: headingOptions(['p', 'div', 'span']) },
    link: { type: 'link', label: 'Link' },
  },
  defaultProps: { text: 'Add your heading', tag: 'h2' },
});

// --- text ----------------------------------------------------------------------

export interface TextProps {
  /** Rich text as HTML; sanitised when rendered. */
  html: string;
}

function Text({ props, rootProps }: WidgetProps<TextProps>) {
  const k = useKit('text');
  return (
    <div
      {...rootProps}
      {...k.inline('html')}
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(toText(props.html)) }}
    />
  );
}

export const text = defineWidget<TextProps>({
  type: 'text',
  title: 'Text',
  description: 'Rich text: paragraphs, lists, links.',
  icon: 'pilcrow',
  category: 'basic',
  keywords: ['paragraph', 'rich text', 'copy', 'editor'],
  component: Text,
  controls: { html: { type: 'richtext', label: 'Content', inline: true } },
  defaultProps: { html: '<p>Write something here. Select the text to format it.</p>' },
});

// --- button --------------------------------------------------------------------

export interface ButtonProps {
  text: string;
  link?: LinkValue;
  variant: 'solid' | 'outline' | 'ghost';
  size: 'sm' | 'md' | 'lg';
  icon?: string;
  iconPosition: 'start' | 'end';
  fullWidth: boolean;
}

function Button({ props, rootProps }: WidgetProps<ButtonProps>) {
  const k = useKit('button');
  const link = linkAttrs(props.link);
  const className = joinClass(
    rootProps.className,
    k.mod(props.variant || 'solid', props.size || 'md', props.fullWidth && 'full'),
  );
  const icon = props.icon ? <Icon name={props.icon} className={k.el('icon')} /> : null;
  const content = (
    <>
      {props.iconPosition !== 'end' ? icon : null}
      <span className={k.el('label')} {...k.inline('text')}>
        {toText(props.text)}
      </span>
      {props.iconPosition === 'end' ? icon : null}
    </>
  );
  return link ? (
    <a {...rootProps} {...link} className={className}>
      {content}
    </a>
  ) : (
    <button {...rootProps} type="button" className={className}>
      {content}
    </button>
  );
}

export const button = defineWidget<ButtonProps>({
  type: 'button',
  title: 'Button',
  icon: 'rectangle-horizontal',
  category: 'basic',
  keywords: ['link', 'cta', 'call to action'],
  component: Button,
  controls: {
    text: { type: 'text', label: 'Label', inline: true },
    link: { type: 'link', label: 'Link' },
    variant: {
      type: 'select',
      label: 'Look',
      options: [
        { label: 'Solid', value: 'solid' },
        { label: 'Outline', value: 'outline' },
        { label: 'Ghost', value: 'ghost' },
      ],
    },
    size: {
      type: 'select',
      label: 'Size',
      options: [
        { label: 'Small', value: 'sm' },
        { label: 'Medium', value: 'md' },
        { label: 'Large', value: 'lg' },
      ],
    },
    icon: { type: 'icon', label: 'Icon' },
    iconPosition: {
      type: 'select',
      label: 'Icon position',
      options: [
        { label: 'Before the label', value: 'start' },
        { label: 'After the label', value: 'end' },
      ],
      when: { field: 'icon', truthy: true },
    },
    fullWidth: { type: 'toggle', label: 'Full width' },
  },
  defaultProps: { text: 'Click here', variant: 'solid', size: 'md', iconPosition: 'start', fullWidth: false },
});

// --- icon ----------------------------------------------------------------------

export interface IconWidgetProps {
  icon: string;
  size: number;
  color?: string;
  label?: string;
  link?: LinkValue;
}

function IconWidget({ props, rootProps }: WidgetProps<IconWidgetProps>) {
  const k = useKit('icon');
  const link = linkAttrs(props.link);
  const style = k.vars({ 'i-size': px(props.size, '48px'), 'i-color': props.color || undefined });
  const glyph = <Icon name={props.icon} fallback="circle-question-mark" label={props.label || undefined} />;
  return link ? (
    <a {...rootProps} {...link} style={style} aria-label={props.label || undefined}>
      {glyph}
    </a>
  ) : (
    <span {...rootProps} style={style}>
      {glyph}
    </span>
  );
}

export const icon = defineWidget<IconWidgetProps>({
  type: 'icon',
  title: 'Icon',
  icon: 'star',
  category: 'basic',
  keywords: ['symbol', 'glyph'],
  component: IconWidget,
  controls: {
    icon: { type: 'icon', label: 'Icon' },
    size: { type: 'slider', label: 'Size', min: 8, max: 240, step: 1, unit: 'px' },
    color: { type: 'color', label: 'Colour' },
    link: { type: 'link', label: 'Link' },
    label: { type: 'text', label: 'Accessible name', description: 'Read by screen readers. Leave empty for a decorative icon.' },
  },
  defaultProps: { icon: 'star', size: 48 },
});

// --- icon box ------------------------------------------------------------------

export interface IconBoxProps {
  icon: string;
  title: string;
  text: string;
  titleTag: string;
  iconPosition: 'top' | 'start' | 'end';
  link?: LinkValue;
  iconSize: number;
}

function IconBox({ props, rootProps }: WidgetProps<IconBoxProps>) {
  const k = useKit('icon-box');
  const TitleTag = headingTag(props.titleTag, 'h3', ['p', 'div']);
  const link = linkAttrs(props.link);
  const title = (
    <span {...k.inline('title')}>{toText(props.title)}</span>
  );
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.iconPosition || 'top'))}
      style={k.vars({ 'ib-size': px(props.iconSize, '40px') })}
    >
      <span className={k.el('icon')}>
        <Icon name={props.icon} fallback="circle-question-mark" />
      </span>
      <div className={k.el('body')}>
        <TitleTag className={k.el('title')}>
          {link ? (
            <a {...link} className={k.el('link')}>
              {title}
            </a>
          ) : (
            title
          )}
        </TitleTag>
        {props.text || k.editing ? (
          <div
            className={k.el('text')}
            {...k.inline('text')}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(toText(props.text)) }}
          />
        ) : null}
      </div>
    </div>
  );
}

export const iconBox = defineWidget<IconBoxProps>({
  type: 'icon-box',
  title: 'Icon box',
  description: 'An icon with a title and a short text.',
  icon: 'badge-info',
  category: 'basic',
  keywords: ['feature', 'service', 'benefit'],
  component: IconBox,
  controls: {
    icon: { type: 'icon', label: 'Icon' },
    title: { type: 'text', label: 'Title', inline: true },
    text: { type: 'textarea', label: 'Text', inline: true },
    link: { type: 'link', label: 'Link' },
    iconPosition: {
      type: 'select',
      label: 'Icon position',
      options: [
        { label: 'Above', value: 'top' },
        { label: 'Before', value: 'start' },
        { label: 'After', value: 'end' },
      ],
    },
    iconSize: { type: 'slider', label: 'Icon size', min: 12, max: 160, step: 1, unit: 'px' },
    titleTag: { type: 'select', label: 'Title tag', options: headingOptions(['p', 'div']) },
  },
  defaultProps: {
    icon: 'sparkles',
    title: 'A clear benefit',
    text: 'Explain it in a sentence or two.',
    titleTag: 'h3',
    iconPosition: 'top',
    iconSize: 40,
  },
});

// --- html ----------------------------------------------------------------------

export interface HtmlProps {
  html: string;
}

function Html({ props, rootProps }: WidgetProps<HtmlProps>) {
  const k = useKit('html');
  const code = toText(props.html);
  // Raw output is the host's explicit choice (<LoomProvider allowRawHtml>); otherwise sanitised.
  const html = k.options.allowRawHtml ? code : sanitizeHtml(code);
  return <div {...rootProps} dangerouslySetInnerHTML={{ __html: html }} />;
}

export const html = defineWidget<HtmlProps>({
  type: 'html',
  title: 'HTML',
  description: 'Your own markup. Scripts and unsafe attributes are removed unless the site allows raw HTML.',
  icon: 'code',
  category: 'basic',
  keywords: ['code', 'embed', 'markup', 'custom'],
  component: Html,
  controls: { html: { type: 'code', label: 'HTML' } },
  defaultProps: { html: '' },
});

// --- alert ---------------------------------------------------------------------

export interface AlertProps {
  variant: 'info' | 'success' | 'warning' | 'danger';
  title: string;
  text: string;
  showIcon: boolean;
  dismissible: boolean;
}

const ALERT_ICONS: Record<string, string> = {
  info: 'info',
  success: 'circle-check',
  warning: 'triangle-exclamation-point',
  danger: 'circle-x',
};

function Alert({ props, rootProps }: WidgetProps<AlertProps>) {
  const k = useKit('alert');
  const [dismissed, setDismissed] = useState(false);
  const variant = props.variant in ALERT_ICONS ? props.variant : 'info';
  if (dismissed && !k.editing) return null;
  return (
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(variant))} role="note">
      {props.showIcon ? (
        <span className={k.el('icon')}>
          <Icon name={ALERT_ICONS[variant]} fallback="info" />
        </span>
      ) : null}
      <div className={k.el('body')}>
        {props.title || k.editing ? (
          <strong className={k.el('title')} {...k.inline('title')}>
            {toText(props.title)}
          </strong>
        ) : null}
        {props.text || k.editing ? (
          <div className={k.el('text')} {...k.inline('text')}>
            {toText(props.text)}
          </div>
        ) : null}
      </div>
      {props.dismissible ? (
        <button type="button" className={k.el('close')} aria-label="Dismiss" onClick={() => setDismissed(true)}>
          <Icon name="x" />
        </button>
      ) : null}
    </div>
  );
}

export const alert = defineWidget<AlertProps>({
  type: 'alert',
  title: 'Alert',
  description: 'A highlighted notice.',
  icon: 'megaphone',
  category: 'basic',
  keywords: ['notice', 'message', 'callout', 'warning', 'info'],
  component: Alert,
  controls: {
    variant: {
      type: 'select',
      label: 'Kind',
      options: [
        { label: 'Information', value: 'info' },
        { label: 'Success', value: 'success' },
        { label: 'Warning', value: 'warning' },
        { label: 'Danger', value: 'danger' },
      ],
    },
    title: { type: 'text', label: 'Title', inline: true },
    text: { type: 'textarea', label: 'Text', inline: true },
    showIcon: { type: 'toggle', label: 'Show icon' },
    dismissible: { type: 'toggle', label: 'Can be dismissed' },
  },
  defaultProps: {
    variant: 'info',
    title: 'Good to know',
    text: 'Add a short message here.',
    showIcon: true,
    dismissible: false,
  },
});

// --- testimonial ---------------------------------------------------------------

export interface TestimonialProps {
  quote: string;
  name: string;
  role: string;
  avatar?: MediaValue;
  rating: number;
}

function Testimonial({ props, rootProps }: WidgetProps<TestimonialProps>) {
  const k = useKit('testimonial');
  const avatar = mediaUrl(props.avatar);
  const rating = Math.min(5, Math.max(0, Math.round(toNumber(props.rating, 0))));
  return (
    <figure {...rootProps}>
      {rating > 0 ? (
        <div className={k.el('rating')} role="img" aria-label={`${rating} out of 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Icon key={n} name="star" className={k.el('star', n <= rating && 'on')} />
          ))}
        </div>
      ) : null}
      <blockquote className={k.el('quote')} {...k.inline('quote')}>
        {toText(props.quote)}
      </blockquote>
      <figcaption className={k.el('author')}>
        {avatar ? (
          <img className={k.el('avatar')} src={avatar} alt={mediaAlt(props.avatar)} loading="lazy" width={48} height={48} />
        ) : null}
        <span className={k.el('who')}>
          <span className={k.el('name')} {...k.inline('name')}>
            {toText(props.name)}
          </span>
          {props.role || k.editing ? (
            <span className={k.el('role')} {...k.inline('role')}>
              {toText(props.role)}
            </span>
          ) : null}
        </span>
      </figcaption>
    </figure>
  );
}

export const testimonial = defineWidget<TestimonialProps>({
  type: 'testimonial',
  title: 'Testimonial',
  icon: 'quote',
  category: 'basic',
  keywords: ['quote', 'review', 'customer'],
  component: Testimonial,
  controls: {
    quote: { type: 'textarea', label: 'Quote', inline: true },
    name: { type: 'text', label: 'Name', inline: true },
    role: { type: 'text', label: 'Role or company', inline: true },
    avatar: { type: 'media', label: 'Photo' },
    rating: { type: 'slider', label: 'Stars', min: 0, max: 5, step: 1, description: '0 hides the stars.' },
  },
  defaultProps: {
    quote: 'Working with them was easy from the first call to the final delivery.',
    name: 'Alex Morgan',
    role: 'Operations lead',
    rating: 0,
  },
});

// --- counter -------------------------------------------------------------------

export interface CounterProps {
  start: number;
  end: number;
  duration: number;
  decimals: number;
  separator: boolean;
  prefix: string;
  suffix: string;
  title: string;
}

/** Locale-independent on purpose: server and client must print the same text. */
export function formatCount(value: number, decimals: number, separator: boolean): string {
  const fixed = value.toFixed(Math.min(6, Math.max(0, Math.round(decimals))));
  if (!separator) return fixed;
  const [whole = '0', fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}

function Counter({ props, rootProps }: WidgetProps<CounterProps>) {
  const k = useKit('counter');
  const start = toNumber(props.start, 0);
  const end = toNumber(props.end, 100);
  const duration = Math.max(0, toNumber(props.duration, 2000));
  const ref = useRef<HTMLSpanElement | null>(null);
  // The final number is what the server (and a browser without scripting) shows.
  const [value, setValue] = useState(end);
  const animate = !k.editing && duration > 0 && start !== end;

  useIsoLayoutEffect(() => {
    if (!animate) {
      setValue(end);
      return;
    }
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setValue(start);
    let frame = 0;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      const began = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - began) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setValue(start + (end - start) * eased);
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      setValue(end);
    };
  }, [animate, start, end, duration]);

  const decimals = toNumber(props.decimals, 0);
  const final = `${toText(props.prefix)}${formatCount(end, decimals, !!props.separator)}${toText(props.suffix)}`;
  return (
    <div {...rootProps}>
      <span className={k.el('number')} ref={ref}>
        {/* Screen readers get the final number once, not every frame. */}
        <span aria-hidden="true">
          {toText(props.prefix)}
          {formatCount(value, decimals, !!props.separator)}
          {toText(props.suffix)}
        </span>
        <span className={k.sr}>{final}</span>
      </span>
      {props.title || k.editing ? (
        <span className={k.el('title')} {...k.inline('title')}>
          {toText(props.title)}
        </span>
      ) : null}
    </div>
  );
}

export const counter = defineWidget<CounterProps>({
  type: 'counter',
  title: 'Counter',
  description: 'A number that counts up when it scrolls into view.',
  icon: 'arrow-up-1-0',
  category: 'interactive',
  keywords: ['number', 'stat', 'count up', 'figure'],
  component: Counter,
  controls: {
    end: { type: 'number', label: 'Number' },
    start: { type: 'number', label: 'Counts from' },
    duration: { type: 'number', label: 'Duration', min: 0, max: 20000, step: 100, unit: 'ms' },
    decimals: { type: 'number', label: 'Decimals', min: 0, max: 6, step: 1 },
    separator: { type: 'toggle', label: 'Thousands separator' },
    prefix: { type: 'text', label: 'Prefix' },
    suffix: { type: 'text', label: 'Suffix' },
    title: { type: 'text', label: 'Title', inline: true },
  },
  defaultProps: {
    start: 0,
    end: 250,
    duration: 2000,
    decimals: 0,
    separator: true,
    prefix: '',
    suffix: '+',
    title: 'Happy customers',
  },
});

// --- progress ------------------------------------------------------------------

export interface ProgressProps {
  label: string;
  value: number;
  max: number;
  showValue: boolean;
  color?: string;
}

function Progress({ props, rootProps }: WidgetProps<ProgressProps>) {
  const k = useKit('progress');
  const max = Math.max(1, toNumber(props.max, 100));
  const value = Math.min(max, Math.max(0, toNumber(props.value, 0)));
  const percent = Math.round((value / max) * 100);
  const label = toText(props.label);
  return (
    <div {...rootProps} style={k.vars({ 'p-value': `${percent}%`, 'p-color': props.color || undefined })}>
      {label || props.showValue || k.editing ? (
        <div className={k.el('head')}>
          <span className={k.el('label')} {...k.inline('label')}>
            {label}
          </span>
          {props.showValue ? (
            <span className={k.el('value')} aria-hidden="true">
              {percent}%
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        className={k.el('track')}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${percent}%`}
        aria-label={label || 'Progress'}
      >
        <div className={k.el('bar')} />
      </div>
    </div>
  );
}

export const progress = defineWidget<ProgressProps>({
  type: 'progress',
  title: 'Progress bar',
  icon: 'chart-bar',
  category: 'basic',
  keywords: ['bar', 'skill', 'percentage', 'meter'],
  component: Progress,
  controls: {
    label: { type: 'text', label: 'Label', inline: true },
    value: { type: 'slider', label: 'Value', min: 0, max: 100, step: 1 },
    max: { type: 'number', label: 'Maximum', min: 1 },
    showValue: { type: 'toggle', label: 'Show percentage' },
    color: { type: 'color', label: 'Bar colour' },
  },
  defaultProps: { label: 'Progress', value: 70, max: 100, showValue: true },
});

// --- social icons ---------------------------------------------------------------

export interface SocialItem {
  icon: string;
  label: string;
  link?: LinkValue;
}

export interface SocialIconsProps {
  items: SocialItem[];
  size: number;
  shape: 'plain' | 'circle' | 'square';
  newTab: boolean;
}

function SocialIcons({ props, rootProps }: WidgetProps<SocialIconsProps>) {
  const k = useKit('social-icons');
  const items = toArray<SocialItem>(props.items);
  return (
    <ul
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.shape || 'plain'))}
      style={k.vars({ 'si-size': px(props.size, '20px') })}
    >
      {items.map((item, index) => {
        const link = linkAttrs(
          item.link && props.newTab ? { ...item.link, target: '_blank' } : item.link,
        );
        const label = toText(item.label) || toText(item.icon) || 'Link';
        const glyph = <Icon name={item.icon} fallback="link" />;
        return (
          <li key={index} className={k.el('item')}>
            {link ? (
              <a {...link} className={k.el('link')} aria-label={label} title={label}>
                {glyph}
              </a>
            ) : (
              <span className={k.el('link')} role="img" aria-label={label}>
                {glyph}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const socialIcons = defineWidget<SocialIconsProps>({
  type: 'social-icons',
  title: 'Social icons',
  description: 'A row of icon links to your profiles.',
  icon: 'share-2',
  category: 'basic',
  keywords: ['social', 'follow', 'share', 'profiles', 'links'],
  component: SocialIcons,
  controls: {
    items: {
      type: 'repeater',
      label: 'Links',
      itemLabel: 'label',
      fields: {
        label: { type: 'text', label: 'Name', description: 'Read by screen readers, e.g. "Our newsletter".' },
        icon: { type: 'icon', label: 'Icon' },
        link: { type: 'link', label: 'Link' },
      },
    },
    size: { type: 'slider', label: 'Icon size', min: 12, max: 64, step: 1, unit: 'px' },
    shape: {
      type: 'select',
      label: 'Shape',
      options: [
        { label: 'Icon only', value: 'plain' },
        { label: 'Circle', value: 'circle' },
        { label: 'Square', value: 'square' },
      ],
    },
    newTab: { type: 'toggle', label: 'Open in a new tab' },
  },
  defaultProps: {
    items: [
      { label: 'Website', icon: 'globe', link: { href: '#' } },
      { label: 'Email', icon: 'mail', link: { href: '#' } },
      { label: 'News feed', icon: 'rss', link: { href: '#' } },
    ],
    size: 20,
    shape: 'plain',
    newTab: true,
  },
});
