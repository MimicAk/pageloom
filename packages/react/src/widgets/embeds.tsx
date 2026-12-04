import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { sanitizeUrl, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, linkAttrs, mediaAlt, mediaUrl, px, toArray, toNumber, toText } from '../util';
import { Icon, useKit } from './kit';
import { RATIO_OPTIONS, clampNumber, safeColor, safeRatio } from './shared';

// --- map -----------------------------------------------------------------------

export interface MapProps {
  address: string;
  zoom: number;
  height: number;
  mapType: 'roadmap' | 'satellite';
  title: string;
  /** Show a button first and load the map only when it is pressed. */
  clickToLoad: boolean;
  loadLabel: string;
}

/** The embeddable map of an address. Needs no API key. '' for an empty address. */
export function mapEmbedUrl(address: unknown, zoom: unknown, mapType: unknown): string {
  const query = toText(address).trim();
  if (!query) return '';
  const params = new URLSearchParams({
    q: query,
    z: String(clampNumber(Math.round(toNumber(zoom, 14)), 1, 20)),
    t: mapType === 'satellite' ? 'k' : 'm',
    output: 'embed',
  });
  return `https://www.google.com/maps?${params}`;
}

function MapWidget({ props, rootProps }: WidgetProps<MapProps>) {
  const k = useKit('map');
  const [accepted, setAccepted] = useState(false);
  const src = mapEmbedUrl(props.address, props.zoom, props.mapType);
  const title = toText(props.title) || `Map: ${toText(props.address)}`;
  const waiting = !!props.clickToLoad && !accepted;
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(k.editing && 'editing'))}
      style={k.vars({ 'map-height': px(props.height, '360px') })}
    >
      {!src ? (
        k.editing ? (
          <span className={k.el('placeholder')}>
            <Icon name="map-pin" /> Enter an address
          </span>
        ) : null
      ) : waiting ? (
        <div className={k.el('consent')}>
          <span className={k.el('address')}>
            <Icon name="map-pin" /> {toText(props.address)}
          </span>
          <button
            type="button"
            className={k.el('load')}
            onClick={() => {
              if (!k.editing) setAccepted(true);
            }}
          >
            <span {...k.inline('loadLabel')}>{toText(props.loadLabel) || 'Show the map'}</span>
          </button>
        </div>
      ) : (
        <iframe
          className={k.el('frame')}
          src={src}
          title={title}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      )}
    </div>
  );
}

export const map = defineWidget<MapProps>({
  type: 'map',
  title: 'Map',
  description: 'A map of an address. Needs no account or key, and loads only when scrolled near.',
  icon: 'map-pin',
  category: 'media',
  keywords: ['map', 'location', 'address', 'directions', 'place'],
  component: MapWidget,
  controls: {
    address: { type: 'text', label: 'Address or place', placeholder: '10 Downing Street, London' },
    zoom: { type: 'slider', label: 'Zoom', min: 1, max: 20, step: 1 },
    height: { type: 'slider', label: 'Height', min: 120, max: 900, step: 10, unit: 'px' },
    mapType: {
      type: 'select',
      label: 'View',
      options: [
        { label: 'Map', value: 'roadmap' },
        { label: 'Satellite', value: 'satellite' },
      ],
    },
    title: { type: 'text', label: 'Accessible name', description: 'Read by screen readers. Made from the address when empty.' },
    clickToLoad: {
      type: 'toggle',
      label: 'Load only after a click',
      description: 'The map provider is contacted only once the visitor asks for the map.',
    },
    loadLabel: { type: 'text', label: 'Button label', inline: true, when: { field: 'clickToLoad', truthy: true } },
  },
  defaultProps: {
    address: 'Royal Observatory, Greenwich, London',
    zoom: 14,
    height: 360,
    mapType: 'roadmap',
    title: '',
    clickToLoad: false,
    loadLabel: 'Show the map',
  },
});

// --- embed ---------------------------------------------------------------------

export interface EmbedProps {
  /** An https address. Anything else is not embedded. */
  url: string;
  title: string;
  ratio: string;
  /** Used when `ratio` is `auto`. */
  height: number;
  lazy: boolean;
  allowScripts: boolean;
  allowSameOrigin: boolean;
  allowForms: boolean;
  allowPopups: boolean;
  allowFullscreen: boolean;
  allowMedia: boolean;
  allowClipboard: boolean;
}

/** The https URL of an embed, or '' when the stored value is anything else. */
export function embedUrl(value: unknown): string {
  const url = sanitizeUrl(toText(value).trim());
  return /^https:\/\/[^\s/?#]+/i.test(url) ? url : '';
}

/**
 * The `sandbox` and `allow` attributes of an embed, built only from the listed
 * switches: the frame can never navigate the page that contains it, open
 * modal dialogs over it, or start downloads.
 */
export function embedPermissions(props: Partial<EmbedProps>): { sandbox: string; allow: string } {
  const sandbox: string[] = [];
  if (props.allowScripts !== false) sandbox.push('allow-scripts');
  if (props.allowSameOrigin !== false) sandbox.push('allow-same-origin');
  if (props.allowForms) sandbox.push('allow-forms');
  if (props.allowPopups) sandbox.push('allow-popups', 'allow-popups-to-escape-sandbox');
  if (props.allowFullscreen !== false) sandbox.push('allow-presentation');
  const allow: string[] = [];
  if (props.allowFullscreen !== false) allow.push('fullscreen');
  if (props.allowMedia) allow.push('autoplay', 'encrypted-media', 'picture-in-picture');
  if (props.allowClipboard) allow.push('clipboard-write');
  return { sandbox: sandbox.join(' '), allow: allow.join('; ') };
}

function Embed({ props, rootProps }: WidgetProps<EmbedProps>) {
  const k = useKit('embed');
  const src = embedUrl(props.url);
  const ratio = safeRatio(props.ratio, '16 / 9');
  const { sandbox, allow } = embedPermissions(props);
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(k.editing && 'editing', ratio === 'auto' && 'fixed'))}
      style={k.vars({ 'emb-ratio': ratio, 'emb-height': px(props.height, '400px') })}
    >
      {src ? (
        <iframe
          className={k.el('frame')}
          src={src}
          title={toText(props.title) || 'Embedded content'}
          loading={props.lazy === false ? undefined : 'lazy'}
          sandbox={sandbox}
          allow={allow || undefined}
          allowFullScreen={props.allowFullscreen !== false}
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : k.editing ? (
        <span className={k.el('placeholder')}>
          <Icon name="app-window" /> Enter an https:// address
        </span>
      ) : null}
    </div>
  );
}

export const embed = defineWidget<EmbedProps>({
  type: 'embed',
  title: 'Embed',
  description: 'Another web page shown in a frame, with only the permissions you switch on.',
  icon: 'picture-in-picture-2',
  category: 'media',
  keywords: ['iframe', 'frame', 'embed', 'external', 'widget', 'calendar', 'booking'],
  component: Embed,
  controls: [
    {
      id: 'content',
      title: 'Content',
      fields: {
        url: { type: 'text', label: 'Address (https)', placeholder: 'https://example.com/embed' },
        title: { type: 'text', label: 'Accessible name', description: 'Says what the frame contains. Read by screen readers.' },
        ratio: {
          type: 'select',
          label: 'Shape',
          options: RATIO_OPTIONS.map((option) => (option.value === 'auto' ? { label: 'Fixed height', value: 'auto' } : option)),
        },
        height: { type: 'slider', label: 'Height', min: 100, max: 1200, step: 10, unit: 'px', when: { field: 'ratio', eq: 'auto' } },
        lazy: { type: 'toggle', label: 'Load when scrolled near' },
      },
    },
    {
      id: 'permissions',
      title: 'What the embedded page may do',
      fields: {
        allowScripts: { type: 'toggle', label: 'Run scripts', description: 'Most embeds need this.' },
        allowSameOrigin: {
          type: 'toggle',
          label: 'Use its own cookies and storage',
          description: 'Needed by embeds that keep you signed in. Never embed a page of your own site with this and scripts both on.',
        },
        allowForms: { type: 'toggle', label: 'Submit forms' },
        allowPopups: { type: 'toggle', label: 'Open new windows' },
        allowFullscreen: { type: 'toggle', label: 'Go full screen' },
        allowMedia: { type: 'toggle', label: 'Play media by itself' },
        allowClipboard: { type: 'toggle', label: 'Copy to the clipboard' },
      },
    },
  ],
  defaultProps: {
    url: '',
    title: '',
    ratio: '16 / 9',
    height: 400,
    lazy: true,
    allowScripts: true,
    allowSameOrigin: true,
    allowForms: false,
    allowPopups: false,
    allowFullscreen: true,
    allowMedia: false,
    allowClipboard: false,
  },
});

// --- audio ---------------------------------------------------------------------

export interface AudioProps {
  file?: MediaValue;
  /** Used when no file is chosen. */
  url: string;
  title: string;
  description: string;
  loop: boolean;
  preload: 'none' | 'metadata' | 'auto';
}

function Audio({ props, rootProps }: WidgetProps<AudioProps>) {
  const k = useKit('audio');
  const src = sanitizeUrl(toText(props.file?.url).trim()) || sanitizeUrl(toText(props.url).trim());
  const title = toText(props.title);
  const preload = props.preload === 'none' || props.preload === 'auto' ? props.preload : 'metadata';
  return (
    <figure {...rootProps}>
      {title || k.editing ? (
        <figcaption className={k.el('title')} {...k.inline('title')}>
          {title}
        </figcaption>
      ) : null}
      {src ? (
        <audio className={k.el('player')} src={src} controls loop={!!props.loop} preload={preload} aria-label={title || 'Audio'} />
      ) : k.editing ? (
        <span className={k.el('placeholder')}>
          <Icon name="audio-lines" /> Choose an audio file
        </span>
      ) : null}
      {props.description || k.editing ? (
        <p className={k.el('description')} {...k.inline('description')}>
          {toText(props.description)}
        </p>
      ) : null}
    </figure>
  );
}

export const audio = defineWidget<AudioProps>({
  type: 'audio',
  title: 'Audio',
  description: 'A sound file with the browser\'s own player.',
  icon: 'audio-lines',
  category: 'media',
  keywords: ['sound', 'music', 'podcast', 'mp3', 'player', 'recording'],
  component: Audio,
  controls: {
    file: { type: 'media', label: 'Audio file' },
    url: { type: 'text', label: 'Or the address of a file', placeholder: 'https://example.com/episode.mp3', when: { field: 'file', truthy: false } },
    title: { type: 'text', label: 'Title', inline: true },
    description: { type: 'textarea', label: 'Description', inline: true, description: 'A good place for a summary or a link to a transcript.' },
    loop: { type: 'toggle', label: 'Repeat' },
    preload: {
      type: 'select',
      label: 'Load before playing',
      options: [
        { label: 'Length and title only', value: 'metadata' },
        { label: 'Nothing', value: 'none' },
        { label: 'The whole file', value: 'auto' },
      ],
    },
  },
  defaultProps: { url: '', title: '', description: '', loop: false, preload: 'metadata' },
});

// --- hotspot -------------------------------------------------------------------

export interface HotspotPoint {
  /** Position from the left edge, 0 to 100. */
  x: number;
  /** Position from the top edge, 0 to 100. */
  y: number;
  title: string;
  text?: string;
  link?: LinkValue;
  linkLabel?: string;
}

export interface HotspotProps {
  image?: MediaValue;
  alt: string;
  points: HotspotPoint[];
  marker: 'dot' | 'plus' | 'number';
  color?: string;
  pulse: boolean;
}

function Hotspot({ props, rootProps }: WidgetProps<HotspotProps>) {
  const k = useKit('hotspot');
  const uid = useId();
  const src = mediaUrl(props.image);
  const points = toArray<HotspotPoint>(props.points);
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLElement | null>(null);
  const markers = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open === null) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape' && open !== null) {
      event.stopPropagation();
      markers.current[open]?.focus();
      setOpen(null);
    }
  };

  return (
    <figure
      {...rootProps}
      ref={root}
      className={joinClass(rootProps.className, k.mod(props.pulse !== false && !k.editing && 'pulse'))}
      style={k.vars({ 'hs-color': safeColor(props.color) })}
      onKeyDown={onKeyDown}
    >
      {src ? (
        <img className={k.el('img')} src={src} alt={toText(props.alt) || mediaAlt(props.image)} loading="lazy" decoding="async" />
      ) : (
        <span className={k.el('placeholder')}>{k.editing ? <Icon name="image" /> : null}</span>
      )}
      {points.map((point, index) => {
        const x = clampNumber(toNumber(point.x, 50), 0, 100);
        const y = clampNumber(toNumber(point.y, 50), 0, 100);
        const expanded = open === index;
        const link = linkAttrs(point.link);
        const title = toText(point.title) || `Point ${index + 1}`;
        return (
          <div
            key={index}
            className={k.el('point', expanded && 'open', x > 60 ? 'end' : x < 40 ? 'start' : 'middle', y > 60 ? 'above' : 'below')}
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <button
              ref={(element) => {
                markers.current[index] = element;
              }}
              type="button"
              className={k.el('marker', props.marker || 'dot')}
              aria-expanded={expanded}
              aria-controls={`${uid}-tip-${index}`}
              aria-label={title}
              onClick={() => {
                if (!k.editing) setOpen(expanded ? null : index);
              }}
            >
              {props.marker === 'number' ? index + 1 : props.marker === 'plus' ? <Icon name="plus" /> : null}
            </button>
            <div id={`${uid}-tip-${index}`} className={k.el('tip')} role="group" aria-label={title}>
              <strong className={k.el('tip-title')}>{title}</strong>
              {point.text ? <p className={k.el('tip-text')}>{toText(point.text)}</p> : null}
              {link ? (
                <a {...link} className={k.el('tip-link')} tabIndex={expanded ? undefined : -1}>
                  {toText(point.linkLabel) || 'Learn more'}
                </a>
              ) : null}
            </div>
          </div>
        );
      })}
    </figure>
  );
}

export const hotspot = defineWidget<HotspotProps>({
  type: 'hotspot',
  title: 'Image hotspots',
  description: 'An image with marked points that each open a short note.',
  icon: 'mouse-pointer-click',
  category: 'media',
  keywords: ['hotspot', 'pins', 'points', 'annotations', 'tooltip', 'interactive image'],
  component: Hotspot,
  controls: {
    image: { type: 'media', label: 'Image' },
    alt: { type: 'text', label: 'Alternative text', description: 'Describes the image for people who cannot see it.' },
    points: {
      type: 'repeater',
      label: 'Points',
      itemLabel: 'title',
      fields: {
        title: { type: 'text', label: 'Title' },
        text: { type: 'textarea', label: 'Text' },
        x: { type: 'slider', label: 'From the left', min: 0, max: 100, step: 1, unit: '%', default: 50 },
        y: { type: 'slider', label: 'From the top', min: 0, max: 100, step: 1, unit: '%', default: 50 },
        link: { type: 'link', label: 'Link' },
        linkLabel: { type: 'text', label: 'Link label', when: { field: 'link', truthy: true } },
      },
    },
    marker: {
      type: 'select',
      label: 'Marker',
      options: [
        { label: 'Dot', value: 'dot' },
        { label: 'Plus sign', value: 'plus' },
        { label: 'Number', value: 'number' },
      ],
    },
    color: { type: 'color', label: 'Marker colour' },
    pulse: { type: 'toggle', label: 'Pulse to draw attention' },
  },
  defaultProps: {
    alt: '',
    points: [
      { x: 30, y: 40, title: 'First point', text: 'Say what is worth noticing here.' },
      { x: 70, y: 60, title: 'Second point', text: 'And here.' },
    ],
    marker: 'plus',
    pulse: true,
  },
});

// --- image compare ---------------------------------------------------------------

export interface ImageCompareProps {
  before?: MediaValue;
  after?: MediaValue;
  beforeLabel: string;
  afterLabel: string;
  showLabels: boolean;
  /** Share of the "before" image shown at first, 0 to 100. */
  position: number;
  ratio: string;
  label: string;
}

function ImageCompare({ props, rootProps }: WidgetProps<ImageCompareProps>) {
  const k = useKit('image-compare');
  const initial = clampNumber(toNumber(props.position, 50), 0, 100);
  const [position, setPosition] = useState(initial);
  useEffect(() => setPosition(initial), [initial]);
  const root = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const before = mediaUrl(props.before);
  const after = mediaUrl(props.after);
  const beforeLabel = toText(props.beforeLabel) || 'Before';
  const afterLabel = toText(props.afterLabel) || 'After';

  const move = (clientX: number) => {
    const box = root.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    // The divider is positioned from the physical left edge in every writing direction.
    const share = ((clientX - box.left) / box.width) * 100;
    setPosition(clampNumber(Math.round(share), 0, 100));
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (k.editing || event.button !== 0) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    move(event.clientX);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current) move(event.clientX);
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (k.editing) return;
    let next: number | null = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = position - (event.shiftKey ? 10 : 2);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = position + (event.shiftKey ? 10 : 2);
    else if (event.key === 'PageDown') next = position - 10;
    else if (event.key === 'PageUp') next = position + 10;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;
    if (next === null) return;
    event.preventDefault();
    setPosition(clampNumber(next, 0, 100));
  };

  const empty = !before && !after;
  return (
    <div
      {...rootProps}
      ref={root}
      className={joinClass(rootProps.className, k.mod(empty && 'empty'))}
      style={k.vars({ 'ic-pos': `${position}%`, 'ic-ratio': safeRatio(props.ratio) })}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {empty ? (
        k.editing ? (
          <span className={k.el('placeholder')}>
            <Icon name="images" /> Choose two images
          </span>
        ) : null
      ) : (
        <>
          {after ? (
            <img className={k.el('img', 'after')} src={after} alt={mediaAlt(props.after, afterLabel)} draggable={false} decoding="async" />
          ) : null}
          {before ? (
            <img className={k.el('img', 'before')} src={before} alt={mediaAlt(props.before, beforeLabel)} draggable={false} decoding="async" />
          ) : null}
          {props.showLabels !== false ? (
            <>
              <span className={k.el('label', 'before')} {...k.inline('beforeLabel')}>
                {beforeLabel}
              </span>
              <span className={k.el('label', 'after')} {...k.inline('afterLabel')}>
                {afterLabel}
              </span>
            </>
          ) : null}
          <div
            className={k.el('handle')}
            role="slider"
            tabIndex={0}
            aria-label={toText(props.label) || `Share of the image showing "${beforeLabel}"`}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={position}
            aria-valuetext={`${position}% ${beforeLabel}, ${100 - position}% ${afterLabel}`}
            onKeyDown={onKeyDown}
          >
            <span className={k.el('grip')} aria-hidden="true">
              <Icon name="chevrons-left-right" />
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export const imageCompare = defineWidget<ImageCompareProps>({
  type: 'image-compare',
  title: 'Image compare',
  description: 'Two images of the same size with a divider that slides between them: before and after.',
  icon: 'square-split-horizontal',
  category: 'media',
  keywords: ['before after', 'compare', 'slider', 'difference', 'split'],
  component: ImageCompare,
  controls: {
    before: { type: 'media', label: 'First image ("before")' },
    after: { type: 'media', label: 'Second image ("after")' },
    showLabels: { type: 'toggle', label: 'Show labels' },
    beforeLabel: { type: 'text', label: 'First label', inline: true },
    afterLabel: { type: 'text', label: 'Second label', inline: true },
    position: { type: 'slider', label: 'Divider position at first', min: 0, max: 100, step: 1, unit: '%' },
    ratio: { type: 'select', label: 'Shape', options: RATIO_OPTIONS },
    label: { type: 'text', label: 'Accessible name of the divider' },
  },
  defaultProps: {
    beforeLabel: 'Before',
    afterLabel: 'After',
    showLabels: true,
    position: 50,
    ratio: 'auto',
    label: '',
  },
});
