import {
  useEffect,
  useId,
  useRef,
  useState,
  type ElementType,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { sanitizeHtml, sanitizeUrl, type LinkValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { FormSubmission, FormValue, WidgetProps } from '../types';
import { joinClass, linkAttrs, toArray, toNumber, toText } from '../util';
import { Icon, useKit } from './kit';

// --- tabs ----------------------------------------------------------------------

export interface TabItem {
  title: string;
  content: string;
}

export interface TabsProps {
  items: TabItem[];
  orientation: 'horizontal' | 'vertical';
  defaultIndex: number;
}

function Tabs({ props, rootProps }: WidgetProps<TabsProps>) {
  const k = useKit('tabs');
  const uid = useId();
  const items = toArray<TabItem>(props.items);
  const [selected, setSelected] = useState(() => Math.max(0, Math.round(toNumber(props.defaultIndex, 1)) - 1));
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const active = Math.min(selected, Math.max(0, items.length - 1));
  const vertical = props.orientation === 'vertical';

  const onKeyDown = (event: ReactKeyboardEvent, index: number) => {
    const last = items.length - 1;
    let next = -1;
    if (event.key === (vertical ? 'ArrowDown' : 'ArrowRight')) next = index === last ? 0 : index + 1;
    else if (event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')) next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    if (next < 0) return;
    event.preventDefault();
    setSelected(next);
    tabs.current[next]?.focus();
  };

  return (
    <div {...rootProps} className={joinClass(rootProps.className, k.mod(vertical ? 'vertical' : 'horizontal'))}>
      <div className={k.el('list')} role="tablist" aria-orientation={vertical ? 'vertical' : 'horizontal'}>
        {items.map((item, index) => (
          <button
            key={index}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${index}`}
            className={k.el('tab', index === active && 'active')}
            aria-selected={index === active}
            aria-controls={`${uid}-panel-${index}`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setSelected(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {toText(item.title) || `Tab ${index + 1}`}
          </button>
        ))}
      </div>
      {items.map((item, index) => (
        <div
          key={index}
          role="tabpanel"
          id={`${uid}-panel-${index}`}
          className={k.el('panel', index === active && 'active')}
          aria-labelledby={`${uid}-tab-${index}`}
          hidden={index !== active}
          tabIndex={0}
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(toText(item.content)) }}
        />
      ))}
    </div>
  );
}

export const tabs = defineWidget<TabsProps>({
  type: 'tabs',
  title: 'Tabs',
  icon: 'panel-top',
  category: 'interactive',
  keywords: ['tabbed', 'panels', 'switcher'],
  component: Tabs,
  controls: {
    items: {
      type: 'repeater',
      label: 'Tabs',
      itemLabel: 'title',
      fields: {
        title: { type: 'text', label: 'Title' },
        content: { type: 'richtext', label: 'Content' },
      },
    },
    orientation: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'Tabs on top', value: 'horizontal' },
        { label: 'Tabs at the side', value: 'vertical' },
      ],
    },
    defaultIndex: { type: 'number', label: 'Tab open at first', min: 1, step: 1 },
  },
  defaultProps: {
    items: [
      { title: 'First tab', content: '<p>Content of the first tab.</p>' },
      { title: 'Second tab', content: '<p>Content of the second tab.</p>' },
    ],
    orientation: 'horizontal',
    defaultIndex: 1,
  },
});

// --- accordion -----------------------------------------------------------------

export interface AccordionItem {
  title: string;
  content: string;
}

export interface AccordionProps {
  items: AccordionItem[];
  multiple: boolean;
  firstOpen: boolean;
  titleTag: string;
}

const ACCORDION_TAGS = ['h2', 'h3', 'h4', 'h5', 'h6', 'div'];

function Accordion({ props, rootProps }: WidgetProps<AccordionProps>) {
  const k = useKit('accordion');
  const uid = useId();
  const items = toArray<AccordionItem>(props.items);
  const [open, setOpen] = useState<number[]>(() => (props.firstOpen ? [0] : []));
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const Heading = (ACCORDION_TAGS.includes(props.titleTag) ? props.titleTag : 'h3') as ElementType;

  const toggle = (index: number) => {
    setOpen((current) => {
      if (current.includes(index)) return current.filter((n) => n !== index);
      return props.multiple ? [...current, index] : [index];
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
    <div {...rootProps}>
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
                <span className={k.el('title')}>{toText(item.title) || `Item ${index + 1}`}</span>
                <Icon name="chevron-down" className={k.el('chevron')} />
              </button>
            </Heading>
            <div
              role="region"
              id={`${uid}-panel-${index}`}
              className={k.el('panel')}
              aria-labelledby={`${uid}-button-${index}`}
              hidden={!expanded}
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(toText(item.content)) }}
            />
          </div>
        );
      })}
    </div>
  );
}

export const accordion = defineWidget<AccordionProps>({
  type: 'accordion',
  title: 'Accordion',
  description: 'Collapsible questions and answers.',
  icon: 'list-collapse',
  category: 'interactive',
  keywords: ['faq', 'collapse', 'toggle', 'questions'],
  component: Accordion,
  controls: {
    items: {
      type: 'repeater',
      label: 'Items',
      itemLabel: 'title',
      fields: {
        title: { type: 'text', label: 'Title' },
        content: { type: 'richtext', label: 'Content' },
      },
    },
    firstOpen: { type: 'toggle', label: 'First item open' },
    multiple: { type: 'toggle', label: 'Several items can be open' },
    titleTag: {
      type: 'select',
      label: 'Title tag',
      options: ACCORDION_TAGS.map((tag) => ({ label: tag === 'div' ? '<div>' : tag.toUpperCase(), value: tag })),
    },
  },
  defaultProps: {
    items: [
      { title: 'First question', content: '<p>The answer to the first question.</p>' },
      { title: 'Second question', content: '<p>The answer to the second question.</p>' },
    ],
    firstOpen: true,
    multiple: false,
    titleTag: 'h3',
  },
});

// --- form ----------------------------------------------------------------------

export interface FormField {
  type: 'text' | 'email' | 'tel' | 'url' | 'number' | 'date' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'hidden';
  label: string;
  name?: string;
  placeholder?: string;
  required?: boolean;
  /** select and radio: one option per line. hidden: the value. */
  options?: string;
  width?: 'full' | 'half';
}

export interface FormProps {
  formName: string;
  fields: FormField[];
  submitLabel: string;
  action: string;
  successMessage: string;
  errorMessage: string;
}

const INPUT_TYPES = new Set(['text', 'email', 'tel', 'url', 'number', 'date']);
const AUTOCOMPLETE: Record<string, string> = { email: 'email', tel: 'tel', url: 'url' };

function fieldName(field: FormField, index: number, used: Set<string>): string {
  const base =
    (toText(field.name) || toText(field.label))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `field_${index + 1}`;
  let name = base;
  for (let n = 2; used.has(name); n += 1) name = `${base}_${n}`;
  used.add(name);
  return name;
}

function optionList(options: unknown): string[] {
  return toText(options)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

type FormStatus = 'idle' | 'submitting' | 'success' | 'error';

function Form({ props, rootProps, node }: WidgetProps<FormProps>) {
  const k = useKit('form');
  const uid = useId();
  const [status, setStatus] = useState<FormStatus>('idle');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const used = new Set<string>();
  const fields = toArray<FormField>(props.fields).map((field, index) => ({
    field,
    name: fieldName(field, index, used),
    id: `${uid}-field-${index}`,
  }));
  // A field people never see; programs that fill in every field give themselves away.
  const trap = `${k.config.classPrefix}_contact_site`;
  const action = sanitizeUrl(toText(props.action).trim());
  const handler = k.options.onFormSubmit;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (k.editing || status === 'submitting') return;
    const form = event.currentTarget;
    const values = new FormData(form);
    if (toText(values.get(trap)) !== '') {
      // Looks sent to the program that filled the hidden field; nothing leaves the page.
      setStatus('success');
      form.reset();
      return;
    }
    const data: Record<string, FormValue> = {};
    for (const { field, name } of fields) {
      if (field.type === 'checkbox') data[name] = values.get(name) !== null;
      else data[name] = toText(values.get(name));
    }
    const submission: FormSubmission = {
      formId: node.id,
      formName: toText(props.formName),
      pageKey: k.pageKey,
      action,
      data,
    };
    setStatus('submitting');
    try {
      if (handler) {
        if ((await handler(submission)) === false) throw new Error('The submission was rejected.');
      } else if (action) {
        const response = await fetch(action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(submission),
        });
        if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      } else {
        throw new Error('This form has no action URL and the site has no onFormSubmit handler.');
      }
      if (!alive.current) return;
      setStatus('success');
      form.reset();
    } catch (error) {
      if (typeof console !== 'undefined') console.error('@mimicak/pageloom-react form:', error);
      if (alive.current) setStatus('error');
    }
  };

  return (
    <form {...rootProps} noValidate={k.editing} onSubmit={onSubmit} aria-busy={status === 'submitting'}>
      <div className={k.el('trap')} aria-hidden="true">
        <label>
          Leave this field empty
          <input type="text" name={trap} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {fields.map(({ field, name, id }) => {
        const label = toText(field.label);
        const required = !!field.required;
        const mark = required ? (
          <span className={k.el('required')} aria-hidden="true">
            {' '}
            *
          </span>
        ) : null;
        const wrapper = k.el('field', field.width === 'half' && 'half', field.type);
        if (field.type === 'hidden') {
          return <input key={id} type="hidden" name={name} value={toText(field.options)} readOnly />;
        }
        if (field.type === 'checkbox') {
          return (
            <div key={id} className={wrapper}>
              <label className={k.el('check')}>
                <input type="checkbox" name={name} required={required} value="yes" />
                <span>
                  {label}
                  {mark}
                </span>
              </label>
            </div>
          );
        }
        if (field.type === 'radio') {
          return (
            <fieldset key={id} className={wrapper}>
              <legend className={k.el('label')}>
                {label}
                {mark}
              </legend>
              {optionList(field.options).map((option, n) => (
                <label key={n} className={k.el('check')}>
                  <input type="radio" name={name} value={option} required={required} />
                  <span>{option}</span>
                </label>
              ))}
            </fieldset>
          );
        }
        let control;
        if (field.type === 'textarea') {
          control = (
            <textarea id={id} name={name} className={k.el('input')} rows={4} required={required} placeholder={field.placeholder || undefined} />
          );
        } else if (field.type === 'select') {
          control = (
            <select id={id} name={name} className={k.el('input')} required={required} defaultValue="">
              <option value="">{field.placeholder || 'Choose…'}</option>
              {optionList(field.options).map((option, n) => (
                <option key={n} value={option}>
                  {option}
                </option>
              ))}
            </select>
          );
        } else {
          const type = INPUT_TYPES.has(field.type) ? field.type : 'text';
          control = (
            <input
              id={id}
              name={name}
              type={type}
              className={k.el('input')}
              required={required}
              placeholder={field.placeholder || undefined}
              autoComplete={AUTOCOMPLETE[type]}
            />
          );
        }
        return (
          <div key={id} className={wrapper}>
            <label className={k.el('label')} htmlFor={id}>
              {label}
              {mark}
            </label>
            {control}
          </div>
        );
      })}
      <div className={k.el('actions')}>
        <button type="submit" className={k.el('submit')} disabled={status === 'submitting'}>
          <span {...k.inline('submitLabel')}>{toText(props.submitLabel) || 'Send'}</span>
        </button>
      </div>
      <div className={k.el('status', status)} role="status" aria-live="polite">
        {status === 'success' ? toText(props.successMessage) : null}
        {status === 'error' ? toText(props.errorMessage) : null}
      </div>
    </form>
  );
}

export const form = defineWidget<FormProps>({
  type: 'form',
  title: 'Form',
  description: 'A contact form. Entries go to the site\'s form handler or to an address you set.',
  icon: 'mail',
  category: 'interactive',
  keywords: ['contact', 'fields', 'input', 'submit', 'lead'],
  component: Form,
  controls: [
    {
      id: 'fields',
      title: 'Fields',
      fields: {
        fields: {
          type: 'repeater',
          label: 'Fields',
          itemLabel: 'label',
          fields: {
            type: {
              type: 'select',
              label: 'Kind',
              options: [
                { label: 'Text', value: 'text' },
                { label: 'Email', value: 'email' },
                { label: 'Phone', value: 'tel' },
                { label: 'Web address', value: 'url' },
                { label: 'Number', value: 'number' },
                { label: 'Date', value: 'date' },
                { label: 'Long text', value: 'textarea' },
                { label: 'Dropdown', value: 'select' },
                { label: 'Choice (radio buttons)', value: 'radio' },
                { label: 'Checkbox', value: 'checkbox' },
                { label: 'Hidden value', value: 'hidden' },
              ],
            },
            label: { type: 'text', label: 'Label' },
            name: { type: 'text', label: 'Field name', description: 'The key in the submitted data. Made from the label when empty.' },
            placeholder: { type: 'text', label: 'Placeholder', when: { field: 'type', in: ['text', 'email', 'tel', 'url', 'number', 'textarea', 'select'] } },
            options: {
              type: 'textarea',
              label: 'Options (one per line) or hidden value',
              when: { field: 'type', in: ['select', 'radio', 'hidden'] },
            },
            required: { type: 'toggle', label: 'Required' },
            width: {
              type: 'select',
              label: 'Width',
              options: [
                { label: 'Full', value: 'full' },
                { label: 'Half', value: 'half' },
              ],
            },
          },
        },
        submitLabel: { type: 'text', label: 'Button label', inline: true },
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
          placeholder: '/api/contact',
          description: 'Entries are posted as JSON. Not used when the site handles forms itself.',
        },
        successMessage: { type: 'text', label: 'Message after sending' },
        errorMessage: { type: 'text', label: 'Message when sending fails' },
      },
    },
  ],
  defaultProps: {
    formName: 'Contact',
    fields: [
      { type: 'text', label: 'Name', required: true, width: 'half' },
      { type: 'email', label: 'Email', required: true, width: 'half' },
      { type: 'textarea', label: 'Message', required: true, width: 'full' },
    ],
    submitLabel: 'Send',
    action: '',
    successMessage: 'Thank you. Your message has been sent.',
    errorMessage: 'Sorry, the message could not be sent. Please try again.',
  },
});

// --- nav menu ------------------------------------------------------------------

export interface NavItem {
  label: string;
  link?: LinkValue;
}

export interface NavMenuProps {
  items: NavItem[];
  label: string;
  orientation: 'horizontal' | 'vertical';
  collapse: string;
  toggleLabel: string;
}

function NavMenu({ props, rootProps }: WidgetProps<NavMenuProps>) {
  const k = useKit('nav-menu');
  const uid = useId();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement | null>(null);
  const items = toArray<NavItem>(props.items);
  const collapse = /^[a-z0-9_-]+$/i.test(toText(props.collapse)) ? props.collapse : 'never';

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      setOpen(false);
      toggle.current?.focus();
    }
  };

  return (
    <nav
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(props.orientation === 'vertical' ? 'vertical' : 'horizontal', `collapse-${collapse}`, open && 'open'),
      )}
      aria-label={toText(props.label) || 'Menu'}
      onKeyDown={onKeyDown}
    >
      <button
        ref={toggle}
        type="button"
        className={k.el('toggle')}
        aria-expanded={open}
        aria-controls={`${uid}-list`}
        aria-label={toText(props.toggleLabel) || 'Menu'}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name={open ? 'x' : 'menu'} />
      </button>
      <ul id={`${uid}-list`} className={k.el('list')}>
        {items.map((item, index) => {
          const link = linkAttrs(item.link);
          return (
            <li key={index} className={k.el('item')}>
              {link ? (
                <a {...link} className={k.el('link')} onClick={() => setOpen(false)}>
                  {toText(item.label)}
                </a>
              ) : (
                <span className={k.el('link')}>{toText(item.label)}</span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const navMenu = defineWidget<NavMenuProps>({
  type: 'nav-menu',
  title: 'Navigation menu',
  description: 'A list of links that folds into a menu button on small screens.',
  icon: 'menu',
  category: 'interactive',
  keywords: ['navigation', 'links', 'header', 'menu', 'hamburger'],
  component: NavMenu,
  controls: {
    items: {
      type: 'repeater',
      label: 'Links',
      itemLabel: 'label',
      fields: {
        label: { type: 'text', label: 'Label' },
        link: { type: 'link', label: 'Link' },
      },
    },
    orientation: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'In a row', value: 'horizontal' },
        { label: 'Stacked', value: 'vertical' },
      ],
    },
    collapse: {
      type: 'select',
      label: 'Fold into a menu button',
      description: 'Uses the breakpoint ids of the site configuration.',
      options: [
        { label: 'On mobile', value: 'mobile' },
        { label: 'On tablet and smaller', value: 'tablet' },
        { label: 'Always', value: 'always' },
        { label: 'Never', value: 'never' },
      ],
    },
    label: { type: 'text', label: 'Accessible name', description: 'E.g. "Main menu". Read by screen readers.' },
    toggleLabel: { type: 'text', label: 'Menu button name' },
  },
  defaultProps: {
    items: [
      { label: 'Home', link: { href: '/' } },
      { label: 'About', link: { href: '#' } },
      { label: 'Contact', link: { href: '#' } },
    ],
    label: 'Main menu',
    orientation: 'horizontal',
    collapse: 'mobile',
    toggleLabel: 'Menu',
  },
});
