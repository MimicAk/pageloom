import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { sanitizeUrl, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { FormSubmission, WidgetProps } from '../types';
import { joinClass, linkAttrs, mediaAlt, mediaUrl, px, toArray, toNumber, toText } from '../util';
import { Icon, useKit, type WidgetKit } from './kit';
import {
  clampNumber,
  copyText,
  deliverSubmission,
  prefersReducedMotion,
  safeColor,
  safeTag,
  tagOptions,
  useMounted,
} from './shared';

// --- price table ---------------------------------------------------------------

export interface PriceFeature {
  text: string;
  included?: boolean;
}

export interface PriceTableProps {
  title: string;
  description: string;
  currency: string;
  price: string;
  period: string;
  features: PriceFeature[];
  buttonText: string;
  buttonLink?: LinkValue;
  featured: boolean;
  ribbon: string;
  titleTag: string;
  align: 'start' | 'center';
}

function PriceTable({ props, rootProps }: WidgetProps<PriceTableProps>) {
  const k = useKit('price-table');
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div']);
  const features = toArray<PriceFeature>(props.features);
  const link = linkAttrs(props.buttonLink);
  const featured = !!props.featured;
  const buttonClass = k.el('button', featured ? 'solid' : 'outline');
  const label = <span {...k.inline('buttonText')}>{toText(props.buttonText)}</span>;
  return (
    <article
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(featured && 'featured', props.align === 'start' ? 'start' : 'center'))}
    >
      {featured && (props.ribbon || k.editing) ? (
        <span className={k.el('ribbon')} {...k.inline('ribbon')}>
          {toText(props.ribbon)}
        </span>
      ) : null}
      <TitleTag className={k.el('title')} {...k.inline('title')}>
        {toText(props.title)}
      </TitleTag>
      {props.description || k.editing ? (
        <p className={k.el('description')} {...k.inline('description')}>
          {toText(props.description)}
        </p>
      ) : null}
      <p className={k.el('price')}>
        {props.currency ? <span className={k.el('currency')}>{toText(props.currency)}</span> : null}
        <span className={k.el('amount')} {...k.inline('price')}>
          {toText(props.price)}
        </span>
        {props.period || k.editing ? (
          <span className={k.el('period')} {...k.inline('period')}>
            {toText(props.period)}
          </span>
        ) : null}
      </p>
      {features.length > 0 ? (
        <ul className={k.el('features')}>
          {features.map((feature, index) => {
            const included = feature.included !== false;
            return (
              <li key={index} className={k.el('feature', !included && 'excluded')}>
                <Icon name={included ? 'check' : 'x'} className={k.el('feature-icon')} />
                <span>
                  {included ? null : <span className={k.sr}>Not included: </span>}
                  {toText(feature.text)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {props.buttonText || k.editing ? (
        link ? (
          <a {...link} className={buttonClass}>
            {label}
          </a>
        ) : (
          <span className={buttonClass}>{label}</span>
        )
      ) : null}
    </article>
  );
}

export const priceTable = defineWidget<PriceTableProps>({
  type: 'price-table',
  title: 'Price table',
  description: 'One plan: its price, what is included and a button.',
  icon: 'badge-dollar-sign',
  category: 'marketing',
  keywords: ['pricing', 'plan', 'tier', 'subscription', 'package'],
  component: PriceTable,
  controls: [
    {
      id: 'plan',
      title: 'Plan',
      fields: {
        title: { type: 'text', label: 'Plan name', inline: true },
        description: { type: 'text', label: 'Description', inline: true },
        currency: { type: 'text', label: 'Currency sign' },
        price: { type: 'text', label: 'Price', inline: true },
        period: { type: 'text', label: 'Period', inline: true, placeholder: '/ month' },
        features: {
          type: 'repeater',
          label: 'Features',
          itemLabel: 'text',
          fields: {
            text: { type: 'text', label: 'Feature' },
            included: { type: 'toggle', label: 'Included', default: true },
          },
        },
      },
    },
    {
      id: 'button',
      title: 'Button',
      fields: {
        buttonText: { type: 'text', label: 'Label', inline: true },
        buttonLink: { type: 'link', label: 'Link' },
      },
    },
    {
      id: 'look',
      title: 'Look',
      fields: {
        featured: { type: 'toggle', label: 'Highlight this plan' },
        ribbon: { type: 'text', label: 'Highlight label', inline: true, when: { field: 'featured', truthy: true } },
        align: {
          type: 'select',
          label: 'Alignment',
          options: [
            { label: 'Centre', value: 'center' },
            { label: 'Start', value: 'start' },
          ],
        },
        titleTag: { type: 'select', label: 'Name tag', options: tagOptions(['p', 'div']) },
      },
    },
  ],
  defaultProps: {
    title: 'Team',
    description: 'For growing teams.',
    currency: '$',
    price: '29',
    period: '/ month',
    features: [
      { text: '20 projects', included: true },
      { text: 'Unlimited members', included: true },
      { text: 'Priority support', included: true },
      { text: 'Single sign-on', included: false },
    ],
    buttonText: 'Choose plan',
    buttonLink: { href: '#' },
    featured: false,
    ribbon: 'Most popular',
    titleTag: 'h3',
    align: 'center',
  },
});

// --- flip box ------------------------------------------------------------------

export interface FlipBoxProps {
  icon: string;
  title: string;
  text: string;
  backTitle: string;
  backText: string;
  buttonText: string;
  buttonLink?: LinkValue;
  direction: 'horizontal' | 'vertical';
  trigger: 'hover' | 'click';
  height: number;
  /** Which side the editor shows. Has no effect on the live page. */
  editSide: 'front' | 'back';
  titleTag: string;
}

function FlipBox({ props, rootProps }: WidgetProps<FlipBoxProps>) {
  const k = useKit('flip-box');
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div']);
  const [flipped, setFlipped] = useState(false);
  const byClick = props.trigger === 'click';
  const link = linkAttrs(props.buttonLink);
  const showBack = k.editing ? props.editSide === 'back' : byClick && flipped;
  // In click mode only one side is reachable at a time; in hover mode both are read out.
  const hide = (back: boolean) => (byClick || k.editing ? back !== showBack : false);
  const frontRef = useRef<HTMLButtonElement | null>(null);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const moved = useRef(false);
  useEffect(() => {
    // After a keyboard or pointer flip, focus follows to the visible side.
    if (!moved.current) return;
    moved.current = false;
    (flipped ? backRef : frontRef).current?.focus();
  }, [flipped]);
  const flip = (to: boolean) => {
    moved.current = true;
    setFlipped(to);
  };

  return (
    <div
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(
          props.direction === 'vertical' ? 'vertical' : 'horizontal',
          byClick || k.editing ? 'manual' : 'hover',
          showBack && 'flipped',
        ),
      )}
      style={k.vars({ 'fb-height': px(props.height, '280px') })}
      // Hover mode: focusing the box (or anything in it) flips it, so the back is reachable without a pointer.
      tabIndex={!byClick && !k.editing ? 0 : undefined}
      role={!byClick && !k.editing ? 'group' : undefined}
      aria-label={!byClick && !k.editing ? toText(props.title) || undefined : undefined}
    >
      <div className={k.el('inner')}>
        <div className={k.el('face', 'front')} inert={hide(false)}>
          {props.icon ? (
            <span className={k.el('icon')}>
              <Icon name={props.icon} />
            </span>
          ) : null}
          <TitleTag className={k.el('title')} {...k.inline('title')}>
            {toText(props.title)}
          </TitleTag>
          {props.text || k.editing ? (
            <p className={k.el('text')} {...k.inline('text')}>
              {toText(props.text)}
            </p>
          ) : null}
          {byClick && !k.editing ? (
            <button ref={frontRef} type="button" className={k.el('flip')} onClick={() => flip(true)}>
              <Icon name="rotate-cw" />
              <span className={k.sr}>Show more about {toText(props.title)}</span>
            </button>
          ) : null}
        </div>
        <div className={k.el('face', 'back')} inert={hide(true)}>
          <TitleTag className={k.el('title')} {...k.inline('backTitle')}>
            {toText(props.backTitle)}
          </TitleTag>
          {props.backText || k.editing ? (
            <p className={k.el('text')} {...k.inline('backText')}>
              {toText(props.backText)}
            </p>
          ) : null}
          {link && props.buttonText ? (
            <a {...link} className={k.el('button')}>
              <span {...k.inline('buttonText')}>{toText(props.buttonText)}</span>
            </a>
          ) : null}
          {byClick && !k.editing ? (
            <button ref={backRef} type="button" className={k.el('flip')} onClick={() => flip(false)}>
              <Icon name="rotate-ccw" />
              <span className={k.sr}>Back</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export const flipBox = defineWidget<FlipBoxProps>({
  type: 'flip-box',
  title: 'Flip box',
  description: 'A box with a front and a back. It turns over when pointed at, focused or pressed.',
  icon: 'rotate-3d',
  category: 'marketing',
  keywords: ['flip', 'card', 'hover', 'reveal', 'turn'],
  component: FlipBox,
  controls: [
    {
      id: 'front',
      title: 'Front',
      fields: {
        icon: { type: 'icon', label: 'Icon' },
        title: { type: 'text', label: 'Title', inline: true },
        text: { type: 'textarea', label: 'Text', inline: true },
      },
    },
    {
      id: 'back',
      title: 'Back',
      fields: {
        backTitle: { type: 'text', label: 'Title', inline: true },
        backText: { type: 'textarea', label: 'Text', inline: true },
        buttonText: { type: 'text', label: 'Button label', inline: true },
        buttonLink: { type: 'link', label: 'Button link' },
      },
    },
    {
      id: 'behaviour',
      title: 'Behaviour',
      fields: {
        editSide: {
          type: 'select',
          label: 'Side shown while editing',
          options: [
            { label: 'Front', value: 'front' },
            { label: 'Back', value: 'back' },
          ],
        },
        trigger: {
          type: 'select',
          label: 'Turns over',
          options: [
            { label: 'When pointed at or focused', value: 'hover' },
            { label: 'When its button is pressed', value: 'click' },
          ],
        },
        direction: {
          type: 'select',
          label: 'Direction',
          options: [
            { label: 'Sideways', value: 'horizontal' },
            { label: 'Up and down', value: 'vertical' },
          ],
        },
        height: { type: 'slider', label: 'Height', min: 120, max: 640, step: 10, unit: 'px' },
        titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
      },
    },
  ],
  defaultProps: {
    icon: 'sparkles',
    title: 'Front side',
    text: 'Point at this box to turn it over.',
    backTitle: 'Back side',
    backText: 'More detail for people who want it.',
    buttonText: 'Learn more',
    buttonLink: { href: '#' },
    direction: 'horizontal',
    trigger: 'hover',
    height: 280,
    editSide: 'front',
    titleTag: 'h3',
  },
});

// --- call to action ------------------------------------------------------------

export interface CallToActionProps {
  title: string;
  text: string;
  titleTag: string;
  primaryText: string;
  primaryLink?: LinkValue;
  secondaryText: string;
  secondaryLink?: LinkValue;
  layout: 'stacked' | 'inline';
  align: 'start' | 'center';
}

function CallToAction({ props, rootProps }: WidgetProps<CallToActionProps>) {
  const k = useKit('call-to-action');
  const TitleTag = safeTag(props.titleTag, 'h2', ['p', 'div']);
  const primary = linkAttrs(props.primaryLink);
  const secondary = linkAttrs(props.secondaryLink);
  const action = (text: string, prop: string, link: ReturnType<typeof linkAttrs>, variant: string) => {
    if (!text && !k.editing) return null;
    const label = <span {...k.inline(prop)}>{text}</span>;
    const className = k.el('button', variant);
    return link ? (
      <a {...link} className={className}>
        {label}
      </a>
    ) : (
      <span className={className}>{label}</span>
    );
  };
  const first = action(toText(props.primaryText), 'primaryText', primary, 'solid');
  const second = action(toText(props.secondaryText), 'secondaryText', secondary, 'outline');
  return (
    <div
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(props.layout === 'inline' ? 'inline' : 'stacked', props.align === 'start' ? 'start' : 'center'),
      )}
    >
      <div className={k.el('body')}>
        <TitleTag className={k.el('title')} {...k.inline('title')}>
          {toText(props.title)}
        </TitleTag>
        {props.text || k.editing ? (
          <p className={k.el('text')} {...k.inline('text')}>
            {toText(props.text)}
          </p>
        ) : null}
      </div>
      {first || second ? (
        <div className={k.el('actions')}>
          {first}
          {second}
        </div>
      ) : null}
    </div>
  );
}

export const callToAction = defineWidget<CallToActionProps>({
  type: 'call-to-action',
  title: 'Call to action',
  description: 'A headline, a line of text and one or two buttons.',
  icon: 'megaphone',
  category: 'marketing',
  keywords: ['cta', 'banner', 'promo', 'conversion', 'sign up'],
  component: CallToAction,
  controls: [
    {
      id: 'content',
      title: 'Content',
      fields: {
        title: { type: 'text', label: 'Headline', inline: true },
        text: { type: 'textarea', label: 'Text', inline: true },
        primaryText: { type: 'text', label: 'Main button', inline: true },
        primaryLink: { type: 'link', label: 'Main button link' },
        secondaryText: { type: 'text', label: 'Second button', inline: true },
        secondaryLink: { type: 'link', label: 'Second button link' },
      },
    },
    {
      id: 'layout',
      title: 'Layout',
      fields: {
        layout: {
          type: 'select',
          label: 'Layout',
          options: [
            { label: 'Buttons below the text', value: 'stacked' },
            { label: 'Buttons beside the text', value: 'inline' },
          ],
        },
        align: {
          type: 'select',
          label: 'Alignment',
          options: [
            { label: 'Centre', value: 'center' },
            { label: 'Start', value: 'start' },
          ],
          when: { field: 'layout', eq: 'stacked' },
        },
        titleTag: { type: 'select', label: 'Headline tag', options: tagOptions(['p', 'div']) },
      },
    },
  ],
  defaultProps: {
    title: 'Ready to get started?',
    text: 'Join the teams that already work this way.',
    titleTag: 'h2',
    primaryText: 'Get started',
    primaryLink: { href: '#' },
    secondaryText: '',
    layout: 'stacked',
    align: 'center',
  },
});

// --- countdown -----------------------------------------------------------------

export interface CountdownProps {
  /** A date and time such as `2030-12-31T23:59`, read in the visitor's time zone unless it carries an offset. */
  target: string;
  showDays: boolean;
  showHours: boolean;
  showMinutes: boolean;
  showSeconds: boolean;
  daysLabel: string;
  hoursLabel: string;
  minutesLabel: string;
  secondsLabel: string;
  onExpire: 'zeros' | 'message' | 'hide';
  expiredMessage: string;
  label: string;
}

const UNITS = [
  { key: 'days', size: 86_400_000, show: 'showDays', label: 'daysLabel', fallback: 'Days' },
  { key: 'hours', size: 3_600_000, show: 'showHours', label: 'hoursLabel', fallback: 'Hours' },
  { key: 'minutes', size: 60_000, show: 'showMinutes', label: 'minutesLabel', fallback: 'Minutes' },
  { key: 'seconds', size: 1_000, show: 'showSeconds', label: 'secondsLabel', fallback: 'Seconds' },
] as const;

/** Time of a stored date string in milliseconds, or null when it is not a date. */
export function parseTarget(value: unknown): number | null {
  const text = toText(value).trim();
  if (!text) return null;
  const time = new Date(text.includes('T') || /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : text.replace(' ', 'T')).getTime();
  return Number.isFinite(time) ? time : null;
}

/** Splits a remaining time over the units that are shown; a hidden larger unit flows into the next one. */
export function splitRemaining(remaining: number, shown: boolean[]): number[] {
  let rest = Math.max(0, Math.ceil(remaining / 1000) * 1000);
  return UNITS.map((unit, index) => {
    if (!shown[index]) return 0;
    const amount = Math.floor(rest / unit.size);
    rest -= amount * unit.size;
    return amount;
  });
}

function Countdown({ props, rootProps }: WidgetProps<CountdownProps>) {
  const k = useKit('countdown');
  const target = parseTarget(props.target);
  // The server does not know the visitor's clock: the numbers appear after the first client render.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (target === null) return;
    setNow(Date.now());
    if (Date.now() >= target) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= target) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [target]);

  const shown = UNITS.map((unit) => props[unit.show] !== false);
  const expired = target !== null && now !== null && now >= target;
  const label = toText(props.label) || 'Countdown';

  if (target === null) {
    return (
      <div {...rootProps} className={joinClass(rootProps.className, k.mod('unset'))}>
        {k.editing ? <span className={k.el('message')}>Set a date and time for the countdown.</span> : null}
      </div>
    );
  }
  if (expired && props.onExpire === 'hide') {
    return (
      <div {...rootProps} className={joinClass(rootProps.className, k.mod('expired'))} hidden={!k.editing}>
        {k.editing ? <span className={k.el('message')}>The countdown has ended and is hidden on the live page.</span> : null}
      </div>
    );
  }
  if (expired && props.onExpire === 'message') {
    return (
      <div {...rootProps} className={joinClass(rootProps.className, k.mod('expired'))} role="status">
        <span className={k.el('message')}>{toText(props.expiredMessage)}</span>
      </div>
    );
  }

  const values = now === null ? null : splitRemaining(target - now, shown);
  const spoken =
    values === null
      ? label
      : `${label}: ${UNITS.map((unit, index) =>
          shown[index] ? `${values[index]} ${(toText(props[unit.label]) || unit.fallback).toLowerCase()}` : '',
        )
          .filter(Boolean)
          .join(', ')}`;
  return (
    // role="timer" is not announced on every tick; the label carries the remaining time when read.
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(expired && 'expired'))} role="timer" aria-label={spoken}>
      {UNITS.map((unit, index) => {
        if (!shown[index]) return null;
        const value = values?.[index];
        return (
          <span key={unit.key} className={k.el('unit', unit.key)} aria-hidden="true">
            <span className={k.el('value')}>{value === undefined ? '--' : String(value).padStart(2, '0')}</span>
            <span className={k.el('label')}>{toText(props[unit.label]) || unit.fallback}</span>
          </span>
        );
      })}
    </div>
  );
}

export const countdown = defineWidget<CountdownProps>({
  type: 'countdown',
  title: 'Countdown',
  description: 'Counts down the days, hours, minutes and seconds to a moment you set.',
  icon: 'timer',
  category: 'marketing',
  keywords: ['timer', 'deadline', 'launch', 'offer', 'clock', 'event'],
  component: Countdown,
  controls: [
    {
      id: 'target',
      title: 'Counts down to',
      fields: {
        target: {
          type: 'text',
          label: 'Date and time',
          placeholder: '2030-12-31T23:59',
          description:
            'Year-month-day, a T, then the time. Add an offset such as +02:00 or Z to fix the time zone; without one each visitor counts down to that time on their own clock.',
        },
        onExpire: {
          type: 'select',
          label: 'When it ends',
          options: [
            { label: 'Stay at zero', value: 'zeros' },
            { label: 'Show a message', value: 'message' },
            { label: 'Hide the countdown', value: 'hide' },
          ],
        },
        expiredMessage: { type: 'text', label: 'Message', when: { field: 'onExpire', eq: 'message' } },
        label: { type: 'text', label: 'Accessible name', description: 'Read by screen readers, e.g. "Sale ends in".' },
      },
    },
    {
      id: 'units',
      title: 'Units',
      fields: {
        showDays: { type: 'toggle', label: 'Days' },
        daysLabel: { type: 'text', label: 'Days label', when: { field: 'showDays', truthy: true } },
        showHours: { type: 'toggle', label: 'Hours' },
        hoursLabel: { type: 'text', label: 'Hours label', when: { field: 'showHours', truthy: true } },
        showMinutes: { type: 'toggle', label: 'Minutes' },
        minutesLabel: { type: 'text', label: 'Minutes label', when: { field: 'showMinutes', truthy: true } },
        showSeconds: { type: 'toggle', label: 'Seconds' },
        secondsLabel: { type: 'text', label: 'Seconds label', when: { field: 'showSeconds', truthy: true } },
      },
    },
  ],
  defaultProps: {
    target: '2030-01-01T00:00',
    showDays: true,
    showHours: true,
    showMinutes: true,
    showSeconds: true,
    daysLabel: 'Days',
    hoursLabel: 'Hours',
    minutesLabel: 'Minutes',
    secondsLabel: 'Seconds',
    onExpire: 'zeros',
    expiredMessage: 'This offer has ended.',
    label: 'Time left',
  },
});

// --- animated headline -----------------------------------------------------------

export interface AnimatedHeadlineProps {
  before: string;
  /** The words that take turns, one per line. */
  words: string;
  after: string;
  tag: string;
  effect: 'fade' | 'slide' | 'type';
  /** Milliseconds each word stays. */
  interval: number;
  color?: string;
}

function AnimatedHeadline({ props, rootProps }: WidgetProps<AnimatedHeadlineProps>) {
  const k = useKit('animated-headline');
  const Tag = safeTag(props.tag, 'h2', ['p', 'div']);
  const words = toText(props.words)
    .split(/\r?\n/)
    .map((word) => word.trim())
    .filter(Boolean);
  const count = words.length;
  const effect = props.effect === 'slide' || props.effect === 'type' ? props.effect : 'fade';
  const interval = Math.max(800, toNumber(props.interval, 2500));
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState<number | null>(null);
  const rotate = !k.editing && count > 1;

  useEffect(() => {
    if (!rotate || prefersReducedMotion()) return;
    if (effect !== 'type') {
      const timer = setInterval(() => setIndex((current) => (current + 1) % count), interval);
      return () => clearInterval(timer);
    }
    // Typing: write the word letter by letter, wait, erase it, go on to the next.
    let word = 0;
    let length = (words[0] ?? '').length;
    let erasing = true;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      if (erasing) {
        length -= 1;
        if (length <= 0) {
          length = 0;
          erasing = false;
          word = (word + 1) % count;
          setIndex(word);
        }
        setTyped(length);
        timer = setTimeout(step, 45);
      } else {
        length += 1;
        setTyped(length);
        if (length >= (words[word] ?? '').length) {
          erasing = true;
          timer = setTimeout(step, interval);
        } else {
          timer = setTimeout(step, 85);
        }
      }
    };
    timer = setTimeout(step, interval);
    return () => {
      clearTimeout(timer);
      setTyped(null);
      setIndex(0);
    };
    // The words are compared as text: a new array on every render must not restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotate, effect, interval, count, words.join('\n')]);

  const current = words[Math.min(index, Math.max(0, count - 1))] ?? '';
  const visible = effect === 'type' && typed !== null ? current.slice(0, typed) : current;
  return (
    <Tag {...rootProps} className={joinClass(rootProps.className, k.mod(effect))}>
      {props.before || k.editing ? (
        <span className={k.el('before')} {...k.inline('before')}>
          {toText(props.before)}
        </span>
      ) : null}{' '}
      <span className={k.el('rotator')} style={k.vars({ 'ah-color': safeColor(props.color) })}>
        {/* Screen readers get whole words; the animated letters are decoration. */}
        <span className={k.sr}>{current}</span>
        <span key={effect === 'type' ? 'typed' : index} className={k.el('word')} aria-hidden="true">
          {visible}
          {effect === 'type' && rotate ? <span className={k.el('caret')} /> : null}
        </span>
      </span>{' '}
      {props.after || k.editing ? (
        <span className={k.el('after')} {...k.inline('after')}>
          {toText(props.after)}
        </span>
      ) : null}
    </Tag>
  );
}

export const animatedHeadline = defineWidget<AnimatedHeadlineProps>({
  type: 'animated-headline',
  title: 'Animated headline',
  description: 'A headline in which one word keeps changing.',
  icon: 'whole-word',
  category: 'marketing',
  keywords: ['rotating', 'typing', 'typewriter', 'headline', 'words', 'animation'],
  component: AnimatedHeadline,
  controls: {
    before: { type: 'text', label: 'Text before', inline: true },
    words: { type: 'textarea', label: 'Changing words', description: 'One per line.' },
    after: { type: 'text', label: 'Text after', inline: true },
    effect: {
      type: 'select',
      label: 'Effect',
      options: [
        { label: 'Fade', value: 'fade' },
        { label: 'Slide up', value: 'slide' },
        { label: 'Typing', value: 'type' },
      ],
    },
    interval: { type: 'slider', label: 'Time per word', min: 800, max: 8000, step: 100, unit: 'ms' },
    color: { type: 'color', label: 'Colour of the changing word' },
    tag: { type: 'select', label: 'HTML tag', options: tagOptions(['p', 'div']) },
  },
  defaultProps: {
    before: 'Build pages that are',
    words: 'fast\nclear\nyours',
    after: '',
    tag: 'h2',
    effect: 'fade',
    interval: 2500,
  },
});

// --- marquee and logo strip ------------------------------------------------------

interface ScrollerProps {
  k: WidgetKit;
  label: string;
  /** Renders the items; `copy` is true for the repeated, hidden-from-assistive-technology run. */
  render: (copy: boolean) => ReactNode;
}

/**
 * An endless horizontal run: the items are rendered twice and both runs move
 * left by one run's width. The second run is hidden from assistive technology
 * and from the tab order. With reduced motion nothing moves and the box scrolls instead.
 */
function Scroller({ k, label, render }: ScrollerProps) {
  return (
    <div className={k.el('viewport')} role="group" aria-label={label} tabIndex={0}>
      <ul className={k.el('track')}>{render(false)}</ul>
      <ul className={k.el('track', 'copy')} aria-hidden="true">
        {render(true)}
      </ul>
    </div>
  );
}

function scrollerVars(k: WidgetKit, speed: unknown, gap: unknown, reverse: boolean) {
  return k.vars({
    'mq-speed': `${clampNumber(toNumber(speed, 30), 2, 600)}s`,
    'mq-gap': px(gap, '32px'),
    'mq-dir': reverse ? 'reverse' : 'normal',
  });
}

export interface MarqueeItem {
  text: string;
  link?: LinkValue;
}

export interface MarqueeProps {
  items: MarqueeItem[];
  separator: string;
  /** Seconds for one full pass. */
  speed: number;
  direction: 'left' | 'right';
  pauseOnHover: boolean;
  gap: number;
  label: string;
}

function Marquee({ props, rootProps }: WidgetProps<MarqueeProps>) {
  const k = useKit('marquee');
  const items = toArray<MarqueeItem>(props.items).filter((item) => toText(item.text));
  const separator = toText(props.separator);
  const render = (copy: boolean) =>
    items.map((item, index) => {
      const link = linkAttrs(item.link);
      return (
        <li key={index} className={k.el('item')}>
          {link ? (
            <a {...link} className={k.el('link')} tabIndex={copy ? -1 : undefined}>
              {toText(item.text)}
            </a>
          ) : (
            <span>{toText(item.text)}</span>
          )}
          {separator ? (
            <span className={k.el('separator')} aria-hidden="true">
              {separator}
            </span>
          ) : null}
        </li>
      );
    });
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.pauseOnHover !== false && 'pausable', k.editing && 'still'))}
      style={scrollerVars(k, props.speed, props.gap, props.direction === 'right')}
    >
      <Scroller k={k} label={toText(props.label) || 'Scrolling text'} render={render} />
    </div>
  );
}

export const marquee = defineWidget<MarqueeProps>({
  type: 'marquee',
  title: 'Marquee',
  description: 'Short texts that scroll across the page without end. Stands still for people who prefer less motion.',
  icon: 'chevrons-right',
  category: 'marketing',
  keywords: ['ticker', 'scrolling', 'news', 'announcement', 'banner'],
  component: Marquee,
  controls: {
    items: {
      type: 'repeater',
      label: 'Texts',
      itemLabel: 'text',
      fields: {
        text: { type: 'text', label: 'Text' },
        link: { type: 'link', label: 'Link' },
      },
    },
    separator: { type: 'text', label: 'Separator', placeholder: '•' },
    speed: { type: 'slider', label: 'Seconds for one pass', min: 5, max: 120, step: 1, unit: 's' },
    direction: {
      type: 'select',
      label: 'Direction',
      options: [
        { label: 'To the left', value: 'left' },
        { label: 'To the right', value: 'right' },
      ],
    },
    gap: { type: 'slider', label: 'Space between texts', min: 0, max: 120, step: 1, unit: 'px' },
    pauseOnHover: { type: 'toggle', label: 'Pause when pointed at or focused' },
    label: { type: 'text', label: 'Accessible name' },
  },
  defaultProps: {
    items: [{ text: 'Free delivery on every order' }, { text: 'New arrivals each week' }, { text: '30-day returns' }],
    separator: '•',
    speed: 30,
    direction: 'left',
    pauseOnHover: true,
    gap: 32,
    label: 'Announcements',
  },
});

export interface LogoItem {
  image?: MediaValue;
  name: string;
  link?: LinkValue;
}

export interface LogoStripProps {
  logos: LogoItem[];
  layout: 'grid' | 'marquee';
  /** Grid: the most logos per row. */
  columns: number;
  /** Height of each logo in px. */
  height: number;
  gap: number;
  grayscale: boolean;
  speed: number;
  pauseOnHover: boolean;
  label: string;
}

function LogoStrip({ props, rootProps }: WidgetProps<LogoStripProps>) {
  const k = useKit('logo-strip');
  const logos = toArray<LogoItem>(props.logos);
  const moving = props.layout === 'marquee';
  const label = toText(props.label) || 'Logos';
  const render = (copy: boolean) =>
    logos.map((logo, index) => {
      const src = mediaUrl(logo.image);
      const name = toText(logo.name) || mediaAlt(logo.image);
      const link = linkAttrs(logo.link);
      // A logo without an image shows its name, so the strip is usable before the files are uploaded.
      const mark = src ? (
        <img className={k.el('img')} src={src} alt={name} loading="lazy" decoding="async" />
      ) : (
        <span className={k.el('name')}>{name || `Logo ${index + 1}`}</span>
      );
      return (
        <li key={index} className={k.el('item')}>
          {link ? (
            <a {...link} className={k.el('link')} tabIndex={copy ? -1 : undefined}>
              {mark}
            </a>
          ) : (
            mark
          )}
        </li>
      );
    });
  const className = joinClass(
    rootProps.className,
    k.mod(
      moving ? 'marquee' : 'grid',
      props.grayscale && 'gray',
      moving && props.pauseOnHover !== false && 'pausable',
      moving && k.editing && 'still',
    ),
  );
  const style = {
    ...scrollerVars(k, props.speed, props.gap, false),
    ...k.vars({
      'ls-height': px(props.height, '40px'),
      'ls-cols': clampNumber(Math.round(toNumber(props.columns, 5)), 1, 12),
    }),
  };
  if (moving) {
    return (
      <div {...rootProps} className={className} style={style}>
        <Scroller k={k} label={label} render={render} />
      </div>
    );
  }
  return (
    <div {...rootProps} className={className} style={style}>
      <ul className={k.el('grid')} aria-label={label}>
        {render(false)}
      </ul>
    </div>
  );
}

export const logoStrip = defineWidget<LogoStripProps>({
  type: 'logo-strip',
  title: 'Logo strip',
  description: 'Customer or partner logos in a row, still or scrolling.',
  icon: 'gallery-horizontal',
  category: 'marketing',
  keywords: ['logos', 'clients', 'partners', 'brands', 'trusted by', 'sponsors'],
  component: LogoStrip,
  controls: {
    logos: {
      type: 'repeater',
      label: 'Logos',
      itemLabel: 'name',
      fields: {
        image: { type: 'media', label: 'Logo' },
        name: { type: 'text', label: 'Name', description: 'Read by screen readers, and shown until a logo is chosen.' },
        link: { type: 'link', label: 'Link' },
      },
    },
    layout: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'Still, in rows', value: 'grid' },
        { label: 'Scrolling', value: 'marquee' },
      ],
    },
    columns: { type: 'slider', label: 'Logos per row (at most)', min: 1, max: 12, step: 1, when: { field: 'layout', eq: 'grid' } },
    height: { type: 'slider', label: 'Logo height', min: 16, max: 160, step: 1, unit: 'px' },
    gap: { type: 'slider', label: 'Space between logos', min: 0, max: 120, step: 1, unit: 'px' },
    grayscale: { type: 'toggle', label: 'Grey until pointed at' },
    speed: { type: 'slider', label: 'Seconds for one pass', min: 5, max: 120, step: 1, unit: 's', when: { field: 'layout', eq: 'marquee' } },
    pauseOnHover: { type: 'toggle', label: 'Pause when pointed at or focused', when: { field: 'layout', eq: 'marquee' } },
    label: { type: 'text', label: 'Accessible name' },
  },
  defaultProps: {
    logos: [{ name: 'Northwind' }, { name: 'Lumen' }, { name: 'Atlas & Co' }, { name: 'Harbor' }, { name: 'Fieldnote' }],
    layout: 'grid',
    columns: 5,
    height: 40,
    gap: 40,
    grayscale: false,
    speed: 30,
    pauseOnHover: true,
    label: 'Companies we work with',
  },
});

// --- newsletter ----------------------------------------------------------------

export interface NewsletterProps {
  formName: string;
  label: string;
  placeholder: string;
  buttonLabel: string;
  layout: 'inline' | 'stacked';
  /** When set, a required checkbox with this text is shown. */
  consentText: string;
  action: string;
  successMessage: string;
  errorMessage: string;
}

type SendStatus = 'idle' | 'submitting' | 'success' | 'error';

function Newsletter({ props, rootProps, node }: WidgetProps<NewsletterProps>) {
  const k = useKit('newsletter');
  const id = useId();
  const [status, setStatus] = useState<SendStatus>('idle');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // A field people never see; programs that fill in every field give themselves away.
  const trap = `${k.config.classPrefix}_contact_site`;
  const consent = toText(props.consentText);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (k.editing || status === 'submitting') return;
    const form = event.currentTarget;
    const values = new FormData(form);
    if (toText(values.get(trap)) !== '') {
      setStatus('success');
      form.reset();
      return;
    }
    const data: FormSubmission['data'] = { email: toText(values.get('email')).trim() };
    if (consent) data.consent = values.get('consent') !== null;
    const submission: FormSubmission = {
      formId: node.id,
      formName: toText(props.formName),
      pageKey: k.pageKey,
      action: sanitizeUrl(toText(props.action).trim()),
      data,
    };
    setStatus('submitting');
    try {
      await deliverSubmission(k, submission);
      if (!alive.current) return;
      setStatus('success');
      form.reset();
    } catch (error) {
      if (typeof console !== 'undefined') console.error('@mimicak/pageloom-react newsletter:', error);
      if (alive.current) setStatus('error');
    }
  };

  return (
    <form
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.layout === 'stacked' ? 'stacked' : 'inline'))}
      noValidate={k.editing}
      onSubmit={onSubmit}
      aria-busy={status === 'submitting'}
    >
      <div className={k.el('trap')} aria-hidden="true">
        <label>
          Leave this field empty
          <input type="text" name={trap} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <div className={k.el('row')}>
        <label className={k.sr} htmlFor={`${id}-email`}>
          {toText(props.label) || 'Email address'}
        </label>
        <input
          id={`${id}-email`}
          className={k.el('input')}
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder={toText(props.placeholder) || undefined}
        />
        <button type="submit" className={k.el('submit')} disabled={status === 'submitting'}>
          <span {...k.inline('buttonLabel')}>{toText(props.buttonLabel) || 'Subscribe'}</span>
        </button>
      </div>
      {consent ? (
        <label className={k.el('consent')}>
          <input type="checkbox" name="consent" value="yes" required />
          <span>{consent}</span>
        </label>
      ) : null}
      <div className={k.el('status', status)} role="status" aria-live="polite">
        {status === 'success' ? toText(props.successMessage) : null}
        {status === 'error' ? toText(props.errorMessage) : null}
      </div>
    </form>
  );
}

export const newsletter = defineWidget<NewsletterProps>({
  type: 'newsletter',
  title: 'Newsletter sign-up',
  description: 'One email field and a button. Entries are delivered the same way as the form element.',
  icon: 'mail-plus',
  category: 'marketing',
  keywords: ['subscribe', 'email', 'signup', 'mailing list', 'opt in'],
  component: Newsletter,
  controls: [
    {
      id: 'field',
      title: 'Field',
      fields: {
        placeholder: { type: 'text', label: 'Placeholder' },
        buttonLabel: { type: 'text', label: 'Button label', inline: true },
        label: { type: 'text', label: 'Field name', description: 'Read by screen readers.' },
        consentText: {
          type: 'textarea',
          label: 'Consent checkbox',
          description: 'When filled in, people must tick a box with this text before they can sign up.',
        },
        layout: {
          type: 'select',
          label: 'Layout',
          options: [
            { label: 'Button beside the field', value: 'inline' },
            { label: 'Button below the field', value: 'stacked' },
          ],
        },
      },
    },
    {
      id: 'delivery',
      title: 'Delivery',
      fields: {
        formName: { type: 'text', label: 'Form name', description: 'Sent with every entry so you can tell forms apart.' },
        action: {
          type: 'text',
          label: 'Send entries to (URL)',
          placeholder: '/api/subscribe',
          description: 'Entries are posted as JSON. Not used when the site handles forms itself.',
        },
        successMessage: { type: 'text', label: 'Message after signing up' },
        errorMessage: { type: 'text', label: 'Message when it fails' },
      },
    },
  ],
  defaultProps: {
    formName: 'Newsletter',
    label: 'Email address',
    placeholder: 'you@example.com',
    buttonLabel: 'Subscribe',
    layout: 'inline',
    consentText: '',
    action: '',
    successMessage: 'Thank you. Please check your inbox to confirm.',
    errorMessage: 'Sorry, that did not work. Please try again.',
  },
});

// --- share buttons -------------------------------------------------------------

export interface ShareNetwork {
  network: string;
  label?: string;
}

export interface ShareButtonsProps {
  networks: ShareNetwork[];
  /** Address to share. Empty: the page the buttons are on. */
  url: string;
  /** Text to share. Empty: the page title. */
  text: string;
  look: 'outline' | 'solid' | 'plain';
  showIcons: boolean;
  label: string;
  copiedLabel: string;
}

interface NetworkDef {
  label: string;
  icon: string;
  href?: (url: string, text: string) => string;
}

const enc = encodeURIComponent;

/** Plain links to each service's own share page: no scripts, no tracking pixels. */
const NETWORKS: Record<string, NetworkDef> = {
  x: { label: 'X', icon: 'at-sign', href: (url, text) => `https://x.com/intent/post?url=${enc(url)}&text=${enc(text)}` },
  facebook: { label: 'Facebook', icon: 'thumbs-up', href: (url) => `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
  linkedin: { label: 'LinkedIn', icon: 'briefcase', href: (url) => `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
  whatsapp: { label: 'WhatsApp', icon: 'message-circle', href: (url, text) => `https://wa.me/?text=${enc(text ? `${text} ${url}` : url)}` },
  telegram: { label: 'Telegram', icon: 'send', href: (url, text) => `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}` },
  reddit: { label: 'Reddit', icon: 'messages-square', href: (url, text) => `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(text)}` },
  bluesky: { label: 'Bluesky', icon: 'cloud', href: (url, text) => `https://bsky.app/intent/compose?text=${enc(text ? `${text} ${url}` : url)}` },
  email: { label: 'Email', icon: 'mail', href: (url, text) => `mailto:?subject=${enc(text)}&body=${enc(url)}` },
  copy: { label: 'Copy link', icon: 'link' },
};

function ShareButtons({ props, rootProps }: WidgetProps<ShareButtonsProps>) {
  const k = useKit('share-buttons');
  const mounted = useMounted();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const fixedUrl = sanitizeUrl(toText(props.url).trim());
  // The page's own address is only known in the browser.
  const url = fixedUrl || (mounted && typeof location !== 'undefined' ? location.href : '');
  const text = toText(props.text) || (mounted && typeof document !== 'undefined' ? document.title : '');
  const networks = toArray<ShareNetwork>(props.networks).filter((item) => NETWORKS[toText(item.network)]);

  const copy = async () => {
    if (k.editing) return;
    const target = fixedUrl || (typeof location !== 'undefined' ? location.href : '');
    if (!target || !(await copyText(target))) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(props.look || 'outline'))}>
      <ul className={k.el('list')} aria-label={toText(props.label) || 'Share this page'}>
        {networks.map((item, index) => {
          const def = NETWORKS[toText(item.network)]!;
          const label = toText(item.label) || def.label;
          const icon = props.showIcons !== false ? <Icon name={def.icon} className={k.el('icon')} /> : null;
          return (
            <li key={index} className={k.el('item')}>
              {def.href ? (
                <a
                  className={k.el('button', toText(item.network))}
                  href={def.href(url, text)}
                  target={item.network === 'email' ? undefined : '_blank'}
                  rel="noopener noreferrer"
                >
                  {icon}
                  <span>{label}</span>
                </a>
              ) : (
                <button type="button" className={k.el('button', 'copy')} onClick={copy}>
                  {props.showIcons !== false ? <Icon name={copied ? 'check' : def.icon} className={k.el('icon')} /> : null}
                  <span>{copied ? toText(props.copiedLabel) || 'Copied' : label}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <span className={k.sr} role="status" aria-live="polite">
        {copied ? toText(props.copiedLabel) || 'Copied' : ''}
      </span>
    </div>
  );
}

export const shareButtons = defineWidget<ShareButtonsProps>({
  type: 'share-buttons',
  title: 'Share buttons',
  description: 'Links that share the page by email, messenger or social network. No third-party scripts are loaded.',
  icon: 'share',
  category: 'marketing',
  keywords: ['share', 'social', 'send', 'post', 'copy link'],
  component: ShareButtons,
  controls: {
    networks: {
      type: 'repeater',
      label: 'Buttons',
      itemLabel: 'network',
      fields: {
        network: {
          type: 'select',
          label: 'Share by',
          options: Object.entries(NETWORKS).map(([value, def]) => ({ label: def.label, value })),
        },
        label: { type: 'text', label: 'Label', description: 'Leave empty for the name of the service.' },
      },
    },
    url: { type: 'text', label: 'Address to share', placeholder: 'This page', description: 'Leave empty to share the page the buttons are on.' },
    text: { type: 'text', label: 'Text to share', placeholder: 'The page title' },
    look: {
      type: 'select',
      label: 'Look',
      options: [
        { label: 'Outline', value: 'outline' },
        { label: 'Solid', value: 'solid' },
        { label: 'Text only', value: 'plain' },
      ],
    },
    showIcons: { type: 'toggle', label: 'Icons' },
    label: { type: 'text', label: 'Accessible name' },
    copiedLabel: { type: 'text', label: 'Label after copying the link' },
  },
  defaultProps: {
    networks: [{ network: 'email' }, { network: 'whatsapp' }, { network: 'linkedin' }, { network: 'copy' }],
    url: '',
    text: '',
    look: 'outline',
    showIcons: true,
    label: 'Share this page',
    copiedLabel: 'Copied',
  },
});
