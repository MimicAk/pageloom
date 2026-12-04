import { useId, useRef, useState, type ElementType, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { sanitizeHtml } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, toArray, toText } from '../util';
import { Icon, useKit, type WidgetKit } from './kit';
import { JsonLd, safeTag, tagOptions } from './shared';

interface DisclosureItem {
  title: string;
  /** Sanitised HTML. */
  html: string;
}

interface DisclosureListProps {
  k: WidgetKit;
  items: DisclosureItem[];
  initialOpen: number[];
  /** False: opening one item closes the others. */
  independent: boolean;
  Heading: ElementType;
  icon: 'chevron' | 'plus';
}

/**
 * Buttons that each show and hide a panel (the WAI-ARIA disclosure pattern),
 * with arrow keys, Home and End moving between the buttons.
 */
function DisclosureList({ k, items, initialOpen, independent, Heading, icon }: DisclosureListProps) {
  const uid = useId();
  const [open, setOpen] = useState<number[]>(initialOpen);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const toggle = (index: number) => {
    setOpen((current) => {
      if (current.includes(index)) return current.filter((n) => n !== index);
      return independent ? [...current, index] : [index];
    });
  };
  const onKeyDown = (event: ReactKeyboardEvent, index: number) => {
    const last = items.length - 1;
    let next = -1;
    if (event.key === 'ArrowDown') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowUp') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    if (next < 0) return;
    event.preventDefault();
    buttons.current[next]?.focus();
  };

  return (
    <>
      {items.map((item, index) => {
        const expanded = open.includes(index);
        return (
          <div key={index} className={k.el('item', expanded && 'open')}>
            <Heading className={k.el('heading')}>
              <button
                ref={(element: HTMLButtonElement | null) => {
                  buttons.current[index] = element;
                }}
                type="button"
                id={`${uid}-button-${index}`}
                className={k.el('button')}
                aria-expanded={expanded}
                aria-controls={`${uid}-panel-${index}`}
                onClick={() => toggle(index)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                <span className={k.el('title')}>{item.title || `Item ${index + 1}`}</span>
                <Icon
                  name={icon === 'plus' ? (expanded ? 'minus' : 'plus') : 'chevron-down'}
                  className={k.el('marker', icon)}
                />
              </button>
            </Heading>
            <div
              role="region"
              id={`${uid}-panel-${index}`}
              className={k.el('panel')}
              aria-labelledby={`${uid}-button-${index}`}
              hidden={!expanded}
              dangerouslySetInnerHTML={{ __html: item.html }}
            />
          </div>
        );
      })}
    </>
  );
}

const TITLE_TAGS = ['h2', 'h3', 'h4', 'h5', 'h6', 'div'];
const titleTagOptions = tagOptions(['div']).filter((option) => TITLE_TAGS.includes(option.value));

// --- toggle --------------------------------------------------------------------

export interface ToggleItem {
  title: string;
  content: string;
  open?: boolean;
}

export interface ToggleProps {
  items: ToggleItem[];
  icon: 'chevron' | 'plus';
  titleTag: string;
  bordered: boolean;
}

function Toggle({ props, rootProps }: WidgetProps<ToggleProps>) {
  const k = useKit('toggle');
  const items = toArray<ToggleItem>(props.items);
  return (
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(props.bordered && 'boxed'))}>
      <DisclosureList
        k={k}
        items={items.map((item) => ({ title: toText(item.title), html: sanitizeHtml(toText(item.content)) }))}
        initialOpen={items.flatMap((item, index) => (item.open ? [index] : []))}
        independent
        Heading={safeTag(TITLE_TAGS.includes(props.titleTag) ? props.titleTag : 'h3', 'h3', ['div'])}
        icon={props.icon === 'plus' ? 'plus' : 'chevron'}
      />
    </div>
  );
}

export const toggle = defineWidget<ToggleProps>({
  type: 'toggle',
  title: 'Toggle',
  description: 'Items that open and close on their own: opening one leaves the others as they are.',
  icon: 'chevrons-down-up',
  category: 'interactive',
  keywords: ['collapse', 'expand', 'details', 'disclosure', 'show hide', 'accordion'],
  component: Toggle,
  controls: {
    items: {
      type: 'repeater',
      label: 'Items',
      itemLabel: 'title',
      fields: {
        title: { type: 'text', label: 'Title' },
        content: { type: 'richtext', label: 'Content' },
        open: { type: 'toggle', label: 'Open at first' },
      },
    },
    icon: {
      type: 'select',
      label: 'Marker',
      options: [
        { label: 'Arrow', value: 'chevron' },
        { label: 'Plus and minus', value: 'plus' },
      ],
    },
    bordered: { type: 'toggle', label: 'Box around each item' },
    titleTag: { type: 'select', label: 'Title tag', options: titleTagOptions },
  },
  defaultProps: {
    items: [
      { title: 'Shipping', content: '<p>Orders leave our warehouse within two working days.</p>', open: false },
      { title: 'Returns', content: '<p>Send anything back within 30 days for a full refund.</p>', open: false },
    ],
    icon: 'plus',
    titleTag: 'h3',
    bordered: false,
  },
});

// --- faq -----------------------------------------------------------------------

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FaqProps {
  items: FaqItem[];
  firstOpen: boolean;
  multiple: boolean;
  icon: 'chevron' | 'plus';
  titleTag: string;
  /** Emit FAQPage structured data for search engines. */
  schema: boolean;
}

/** schema.org FAQPage for a list of questions. Answers keep their (sanitised) formatting, which the format allows. */
export function faqSchema(items: Array<{ question: string; answer: string }>): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

function Faq({ props, rootProps }: WidgetProps<FaqProps>) {
  const k = useKit('faq');
  const items = toArray<FaqItem>(props.items).map((item) => ({
    question: toText(item.question),
    answer: sanitizeHtml(toText(item.answer)),
  }));
  const complete = items.filter((item) => item.question && item.answer);
  return (
    <div {...rootProps}>
      <DisclosureList
        k={k}
        items={items.map((item) => ({ title: item.question, html: item.answer }))}
        initialOpen={props.firstOpen ? [0] : []}
        independent={!!props.multiple}
        Heading={safeTag(TITLE_TAGS.includes(props.titleTag) ? props.titleTag : 'h3', 'h3', ['div'])}
        icon={props.icon === 'plus' ? 'plus' : 'chevron'}
      />
      {props.schema !== false && !k.editing && complete.length > 0 ? <JsonLd data={faqSchema(complete)} /> : null}
    </div>
  );
}

export const faq = defineWidget<FaqProps>({
  type: 'faq',
  title: 'FAQ',
  description: 'Questions and answers that fold open, described to search engines as an FAQ.',
  icon: 'circle-question-mark',
  category: 'interactive',
  keywords: ['questions', 'answers', 'help', 'accordion', 'schema', 'structured data'],
  component: Faq,
  controls: {
    items: {
      type: 'repeater',
      label: 'Questions',
      itemLabel: 'question',
      fields: {
        question: { type: 'text', label: 'Question' },
        answer: { type: 'richtext', label: 'Answer' },
      },
    },
    firstOpen: { type: 'toggle', label: 'First question open' },
    multiple: { type: 'toggle', label: 'Several questions can be open' },
    icon: {
      type: 'select',
      label: 'Marker',
      options: [
        { label: 'Arrow', value: 'chevron' },
        { label: 'Plus and minus', value: 'plus' },
      ],
    },
    titleTag: { type: 'select', label: 'Question tag', options: titleTagOptions },
    schema: {
      type: 'toggle',
      label: 'Structured data for search engines',
      description: 'Adds FAQPage data to the page. Use it on one FAQ per page.',
    },
  },
  defaultProps: {
    items: [
      { question: 'How do I get started?', answer: '<p>Create an account and follow the three-step setup. It takes about five minutes.</p>' },
      { question: 'Can I change my plan later?', answer: '<p>Yes. You can move up or down at any time and only pay the difference.</p>' },
      { question: 'Do you offer support?', answer: '<p>Every plan includes email support. Larger plans add chat and a dedicated contact.</p>' },
    ],
    firstOpen: true,
    multiple: false,
    icon: 'chevron',
    titleTag: 'h3',
    schema: true,
  },
});
