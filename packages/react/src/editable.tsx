import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ComponentType,
  type CSSProperties,
  type ElementType,
  type JSX,
  type ReactElement,
} from 'react';
import {
  editableClass,
  sanitizeHtml,
  sanitizeUrl,
  type ControlField,
  type ControlSchema,
  type EditableRegistration,
  type MediaValue,
  type StyleGroupId,
} from '@mimicak/pageloom-core';
import { usePage, useLoom } from './context';
import { dataAttr, joinClass, mediaUrl, metaAttributes } from './util';
import type { ControlsFor } from './types';

// ---------------------------------------------------------------------------
// useEditable: the mechanism behind every editable component
// ---------------------------------------------------------------------------

export interface UseEditableOptions {
  /** Unique within the page. Overrides are stored under this id, so keep it stable. */
  id: string;
  /** Name shown in the editor. */
  title?: string;
  /** The props that can be changed in the editor. Only these are ever overridden. */
  controls?: ControlSchema;
  /** The values written in the page's source for the props named in `controls`. */
  defaultProps?: Record<string, unknown>;
  /** Style groups offered in the editor. Omitted: all. `false`: none. */
  styleGroups?: StyleGroupId[] | false;
}

export interface EditableRootProps {
  /** The class the override's styles are compiled to, plus the override's extra class. */
  className: string;
  id?: string;
  [attribute: `data-${string}`]: string;
}

export interface EditableBinding<P> {
  /** Source values with the stored override applied (sanitised). */
  props: P;
  /** Spread on the element that represents the editable (merge `className` with your own). */
  rootProps: EditableRootProps;
  editing: boolean;
  /** Attributes for the element that shows a text prop, so it can be edited on the canvas. Empty outside the editor. */
  inline: (prop: string) => Record<string, string>;
}

function flattenFields(controls: ControlSchema | undefined): Record<string, ControlField> {
  if (!controls) return {};
  if (!Array.isArray(controls)) return controls;
  const fields: Record<string, ControlField> = {};
  for (const section of controls) Object.assign(fields, section.fields);
  return fields;
}

/** Values the editor can receive and store: plain JSON data only. */
function toPlain(value: unknown, depth = 0): unknown {
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') return value;
  if (type !== 'object' || depth > 6) return undefined;
  if (Array.isArray(value)) return value.map((item) => toPlain(item, depth + 1) ?? null);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return undefined;
  if ('$$typeof' in (value as object)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as object)) {
    const plain = toPlain(item, depth + 1);
    if (plain !== undefined) out[key] = plain;
  }
  return out;
}

/** Stored values come from the editor's users: never trust HTML or URLs in them. */
function sanitizeOverride(field: ControlField, value: unknown): unknown {
  switch (field.type) {
    case 'richtext':
      return typeof value === 'string' ? sanitizeHtml(value) : value;
    case 'link': {
      if (!value || typeof value !== 'object') return value;
      const link = value as { href?: unknown };
      return { ...link, href: typeof link.href === 'string' ? sanitizeUrl(link.href) : '' };
    }
    case 'media': {
      if (!value || typeof value !== 'object') return value;
      return { ...(value as object), url: mediaUrl(value) };
    }
    default:
      return value;
  }
}

/**
 * Connects a piece of a hand-written page to the editor. Use it directly when
 * `<Editable>` and its presets do not fit your markup.
 */
export function useEditable<P extends object = Record<string, unknown>>(options: UseEditableOptions): EditableBinding<P> {
  const { id, title, controls, defaultProps, styleGroups } = options;
  const { config } = useLoom();
  const page = usePage();
  const editing = page?.editing ?? false;
  const bridge = editing ? (page?.bridge ?? null) : null;
  const override = page?.document?.overrides?.[id];

  const fields = useMemo(() => flattenFields(controls), [controls]);

  // Registration: re-sent only when what the editor would see actually changes.
  const registration: EditableRegistration = {
    id,
    title,
    controls,
    defaultProps: {},
    styleGroups,
  };
  for (const name of Object.keys(fields)) {
    const plain = toPlain(defaultProps?.[name]);
    if (plain !== undefined) registration.defaultProps[name] = plain;
  }
  let registrationKey: string;
  try {
    registrationKey = JSON.stringify(registration);
  } catch {
    registrationKey = id;
  }
  const latest = useRef(registration);
  latest.current = registration;
  useEffect(() => {
    if (!bridge) return;
    const unregister = bridge.registerEditable(latest.current);
    return typeof unregister === 'function' ? unregister : undefined;
  }, [bridge, registrationKey]);

  const props: Record<string, unknown> = { ...(defaultProps ?? {}) };
  if (override?.props) {
    for (const [name, value] of Object.entries(override.props)) {
      const field = fields[name];
      if (field && value !== undefined) props[name] = sanitizeOverride(field, value);
    }
  }

  const rootProps = {
    ...metaAttributes(config, override?.meta),
    className: joinClass(editableClass(config, id), override?.meta?.className),
    [dataAttr(config, 'editable')]: id,
  } as EditableRootProps;
  if (override?.meta?.htmlId) rootProps.id = override.meta.htmlId;

  const inlineAttr = dataAttr(config, 'inline');
  const inline = (prop: string): Record<string, string> => (editing ? { [inlineAttr]: prop } : {});

  return { props: props as P, rootProps, editing, inline };
}

// ---------------------------------------------------------------------------
// <Editable> and editable()
// ---------------------------------------------------------------------------

type EditableOwnKeys = 'id' | 'as' | 'title' | 'controls' | 'styleGroups' | 'wrapper';

export interface EditableOptions<P> {
  /** Name shown in the editor. */
  title?: string;
  /** Which props can be changed in the editor, keyed by prop name. */
  controls?: ControlsFor<P>;
  /** Style groups offered in the editor. Omitted: all. `false`: none. */
  styleGroups?: StyleGroupId[] | false;
  /**
   * The element that carries the editable's marker and styles.
   * - a tag name: wrap the component in that element (default `div` for components);
   * - `false`: no wrapper. `className` and the marker attribute are passed to the
   *   component, which must put them on its root element (default for tag names).
   */
  wrapper?: keyof JSX.IntrinsicElements | false;
}

export type EditableProps<C extends ElementType> = {
  /** Unique within the page. Overrides are stored under this id, so keep it stable. */
  id: string;
  /** The component or tag to render. */
  as: C;
} & EditableOptions<ComponentProps<C>> &
  Omit<ComponentProps<C>, EditableOwnKeys>;

const TAG_URL_PROPS = new Set(['href', 'src', 'action', 'formAction', 'poster']);

/**
 * Renders `as` with the props you write, overridden by what was changed in the
 * editor. Only the props named in `controls` can be overridden.
 *
 * ```tsx
 * <Editable id="promo" as={PromoCard} title="Promo card"
 *   controls={{ heading: { type: 'text', label: 'Heading' }, image: { type: 'media' } }}
 *   heading="Summer sale" image={{ url: '/summer.jpg' }} />
 * ```
 */
export function Editable<C extends ElementType>(allProps: EditableProps<C>): ReactElement {
  const { id, as, title, controls, styleGroups, wrapper, ...source } = allProps as EditableProps<ElementType> &
    Record<string, unknown>;
  const binding = useEditable<Record<string, unknown>>({
    id,
    title,
    controls: controls as ControlSchema | undefined,
    defaultProps: source,
    styleGroups,
  });
  const isTag = typeof as === 'string';
  const wrapperTag = wrapper ?? (isTag ? false : 'div');
  const props = { ...binding.props };

  if (isTag) {
    // A plain element takes any attribute, so stored URLs are checked here.
    for (const name of Object.keys(props)) {
      if (TAG_URL_PROPS.has(name) && typeof props[name] === 'string') {
        props[name] = sanitizeUrl(props[name] as string, { allowDataImages: name === 'src' || name === 'poster' });
      }
    }
  }

  if (wrapperTag === false) {
    const fields = flattenFields(controls as ControlSchema | undefined);
    const inlineChildren = isTag && fields.children?.inline ? binding.inline('children') : {};
    return createElement(as, {
      ...props,
      ...binding.rootProps,
      ...inlineChildren,
      className: joinClass(props.className as string | undefined, binding.rootProps.className),
    });
  }
  return createElement(wrapperTag, binding.rootProps, createElement(as, props));
}

/**
 * HOC form of `<Editable>`: declare once what is editable, then use the
 * component with an `id`.
 *
 * ```tsx
 * const EditablePromo = editable(PromoCard, { title: 'Promo card', controls: { heading: { type: 'text' } } });
 * <EditablePromo id="home-promo" heading="Summer sale" />
 * ```
 */
export function editable<P extends object>(
  Component: ComponentType<P>,
  options: EditableOptions<P> = {},
): ComponentType<Omit<P, 'id'> & { id: string }> {
  function EditableComponent(props: Omit<P, 'id'> & { id: string }) {
    return createElement(Editable as ComponentType<any>, { ...options, ...props, as: Component });
  }
  EditableComponent.displayName = `editable(${Component.displayName || Component.name || 'Component'})`;
  return EditableComponent;
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

type TextTag = 'span' | 'p' | 'div' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'li' | 'strong' | 'em' | 'small' | 'label' | 'blockquote' | 'figcaption' | 'a' | 'button';

export type EditableTextProps<T extends TextTag = 'span'> = {
  /** Unique within the page. */
  id: string;
  /** Element to render. Default `span`. */
  as?: T;
  /** Name shown in the editor. */
  title?: string;
  /** The source text. `children` (a string) works too. */
  text?: string;
  children?: string;
  /** Line breaks are kept and the editor shows a multi-line field. */
  multiline?: boolean;
  /** The value is rich text (sanitised HTML) edited with the editor's rich text tools. */
  rich?: boolean;
  styleGroups?: StyleGroupId[] | false;
} & Omit<ComponentProps<T>, 'id' | 'title' | 'children' | 'dangerouslySetInnerHTML'>;

const TEXT_STYLE_GROUPS: StyleGroupId[] = ['typography', 'spacing', 'background', 'border'];

/**
 * A piece of text that can be edited on the canvas.
 *
 * ```tsx
 * <EditableText id="hero-title" as="h1">Welcome</EditableText>
 * ```
 */
export function EditableText<T extends TextTag = 'span'>(allProps: EditableTextProps<T>): ReactElement {
  const { id, as, title, text, children, multiline, rich, styleGroups, className, style, ...rest } =
    allProps as EditableTextProps<TextTag> & { className?: string; style?: CSSProperties; href?: string };
  const controls = useMemo<ControlSchema>(
    () => ({
      text: { type: rich ? 'richtext' : multiline ? 'textarea' : 'text', label: title ?? 'Text', inline: true },
    }),
    [rich, multiline, title],
  );
  const binding = useEditable<{ text: string }>({
    id,
    title,
    controls,
    defaultProps: { text: text ?? children ?? '' },
    styleGroups: styleGroups ?? TEXT_STYLE_GROUPS,
  });
  const value = typeof binding.props.text === 'string' ? binding.props.text : '';
  const elementProps: Record<string, unknown> = {
    ...rest,
    ...binding.rootProps,
    ...binding.inline('text'),
    className: joinClass(className, binding.rootProps.className),
    style: multiline && !rich ? { whiteSpace: 'pre-line', ...style } : style,
  };
  if (typeof rest.href === 'string') elementProps.href = sanitizeUrl(rest.href);
  if (rich) {
    // Source text is the developer's, overrides were sanitised in useEditable; sanitise once more for the source.
    elementProps.dangerouslySetInnerHTML = { __html: sanitizeHtml(value) };
    return createElement(as ?? 'span', elementProps);
  }
  return createElement(as ?? 'span', elementProps, value);
}

export type EditableImageProps = {
  /** Unique within the page. */
  id: string;
  /** Name shown in the editor. */
  title?: string;
  src: string;
  alt?: string;
  styleGroups?: StyleGroupId[] | false;
} & Omit<ComponentProps<'img'>, 'id' | 'title' | 'src' | 'alt'>;

const IMAGE_STYLE_GROUPS: StyleGroupId[] = ['size', 'spacing', 'border', 'shadow', 'effects'];

/**
 * An image that can be replaced in the editor.
 *
 * ```tsx
 * <EditableImage id="hero-image" src="/hero.jpg" alt="Our workshop" width={1200} height={600} />
 * ```
 */
export function EditableImage(allProps: EditableImageProps): ReactElement {
  const { id, title, src, alt, styleGroups, className, width, height, ...rest } = allProps;
  const controls = useMemo<ControlSchema>(() => ({ image: { type: 'media', label: title ?? 'Image' } }), [title]);
  const source: MediaValue = { url: src, alt: alt ?? '' };
  if (typeof width === 'number') source.width = width;
  if (typeof height === 'number') source.height = height;
  const binding = useEditable<{ image: MediaValue }>({
    id,
    title,
    controls,
    defaultProps: { image: source },
    styleGroups: styleGroups ?? IMAGE_STYLE_GROUPS,
  });
  const image = binding.props.image ?? source;
  const replaced = image.url !== src;
  return (
    <img
      {...rest}
      {...binding.rootProps}
      className={joinClass(className, binding.rootProps.className)}
      src={mediaUrl(image) || undefined}
      alt={typeof image.alt === 'string' ? image.alt : (alt ?? '')}
      // A replaced image keeps the layout box only if it reports its own size.
      width={replaced ? (image.width ?? width) : width}
      height={replaced ? (image.height ?? height) : height}
    />
  );
}
