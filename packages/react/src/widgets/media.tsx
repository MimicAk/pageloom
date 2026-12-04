import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { sanitizeUrl, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, linkAttrs, mediaAlt, mediaUrl, px, toArray, toNumber, toText } from '../util';
import { Icon, useKit, type WidgetKit } from './kit';

function mediaSize(media: unknown): { width?: number; height?: number } {
  const value = media as Partial<MediaValue> | null | undefined;
  const size: { width?: number; height?: number } = {};
  if (typeof value?.width === 'number') size.width = value.width;
  if (typeof value?.height === 'number') size.height = value.height;
  return size;
}

// --- image ---------------------------------------------------------------------

export interface ImageProps {
  image?: MediaValue;
  alt: string;
  caption: string;
  link?: LinkValue;
  lazy: boolean;
  fit: 'auto' | 'cover' | 'contain';
}

function Image({ props, rootProps }: WidgetProps<ImageProps>) {
  const k = useKit('image');
  const src = mediaUrl(props.image);
  const link = linkAttrs(props.link);
  const img = src ? (
    <img
      className={k.el('img')}
      src={src}
      alt={toText(props.alt) || mediaAlt(props.image)}
      loading={props.lazy === false ? undefined : 'lazy'}
      decoding="async"
      {...mediaSize(props.image)}
    />
  ) : k.editing ? (
    <span className={k.el('placeholder')}>
      <Icon name="image" />
    </span>
  ) : null;
  return (
    <figure {...rootProps} className={joinClass(rootProps.className, k.mod(props.fit !== 'auto' && props.fit))}>
      {link && img ? (
        <a {...link} className={k.el('link')}>
          {img}
        </a>
      ) : (
        img
      )}
      {props.caption ? (
        <figcaption className={k.el('caption')} {...k.inline('caption')}>
          {toText(props.caption)}
        </figcaption>
      ) : null}
    </figure>
  );
}

export const image = defineWidget<ImageProps>({
  type: 'image',
  title: 'Image',
  icon: 'image',
  category: 'media',
  keywords: ['photo', 'picture', 'figure'],
  component: Image,
  controls: {
    image: { type: 'media', label: 'Image' },
    alt: { type: 'text', label: 'Alternative text', description: 'Describes the image for people who cannot see it.' },
    caption: { type: 'text', label: 'Caption', inline: true },
    link: { type: 'link', label: 'Link' },
    fit: {
      type: 'select',
      label: 'Fit',
      description: 'How the image fills a fixed height set in the Style tab.',
      options: [
        { label: 'Natural size', value: 'auto' },
        { label: 'Cover (crop)', value: 'cover' },
        { label: 'Contain', value: 'contain' },
      ],
    },
    lazy: { type: 'toggle', label: 'Load when scrolled near', description: 'Turn off for the first image on the page.' },
  },
  defaultProps: { alt: '', caption: '', lazy: true, fit: 'auto' },
});

// --- video ---------------------------------------------------------------------

export interface VideoProps {
  source: 'youtube' | 'vimeo' | 'file';
  url: string;
  file?: MediaValue;
  poster?: MediaValue;
  title: string;
  ratio: string;
  autoplay: boolean;
  muted: boolean;
  loop: boolean;
  controls: boolean;
}

/** Only an id that matches the provider's format is ever placed in an embed URL. */
export function youtubeId(url: string): string | null {
  const text = url.trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  const match =
    /^(?:https?:)?\/\/(?:www\.|m\.|music\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})(?![\w-])/i.exec(
      text,
    );
  return match?.[1] ?? null;
}

export function vimeoId(url: string): string | null {
  const text = url.trim();
  if (/^\d{4,12}$/.test(text)) return text;
  const match = /^(?:https?:)?\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/|channels\/[\w-]+\/|groups\/[\w-]+\/videos\/)?(\d{4,12})(?!\d)/i.exec(text);
  return match?.[1] ?? null;
}

const RATIOS = new Set(['16 / 9', '4 / 3', '1 / 1', '21 / 9', '9 / 16']);

function Video({ props, rootProps }: WidgetProps<VideoProps>) {
  const k = useKit('video');
  // Nothing plays by itself while the page is being edited.
  const autoplay = !!props.autoplay && !k.editing;
  const muted = !!props.muted || autoplay;
  const title = toText(props.title) || 'Video';
  const ratio = RATIOS.has(props.ratio) ? props.ratio : '16 / 9';
  let body: ReactNode = null;

  if (props.source === 'file') {
    const src = sanitizeUrl(toText(props.file?.url).trim());
    const poster = mediaUrl(props.poster);
    if (src) {
      body = (
        <video
          className={k.el('frame')}
          src={src}
          poster={poster || undefined}
          controls={props.controls !== false}
          autoPlay={autoplay}
          muted={muted}
          loop={!!props.loop}
          playsInline
          preload={autoplay ? 'auto' : 'metadata'}
          aria-label={title}
        />
      );
    }
  } else {
    let embed = '';
    if (props.source === 'vimeo') {
      const id = vimeoId(toText(props.url));
      if (id) {
        // dnt=1: the player sets no tracking cookies.
        const query = new URLSearchParams({ dnt: '1' });
        if (autoplay) query.set('autoplay', '1');
        if (muted) query.set('muted', '1');
        if (props.loop) query.set('loop', '1');
        if (props.controls === false) query.set('controls', '0');
        embed = `https://player.vimeo.com/video/${id}?${query}`;
      }
    } else {
      const id = youtubeId(toText(props.url));
      if (id) {
        const query = new URLSearchParams({ rel: '0' });
        if (autoplay) query.set('autoplay', '1');
        if (muted) query.set('mute', '1');
        if (props.loop) {
          query.set('loop', '1');
          query.set('playlist', id);
        }
        if (props.controls === false) query.set('controls', '0');
        // The no-cookie domain sets nothing until the visitor presses play.
        embed = `https://www.youtube-nocookie.com/embed/${id}?${query}`;
      }
    }
    if (embed) {
      body = (
        <iframe
          className={k.el('frame')}
          src={embed}
          title={title}
          loading="lazy"
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      );
    }
  }

  if (!body && k.editing) {
    body = (
      <span className={k.el('placeholder')}>
        <Icon name="play" /> Add a video address
      </span>
    );
  }
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(k.editing && 'editing'))}
      style={k.vars({ 'v-ratio': ratio })}
    >
      {body}
    </div>
  );
}

export const video = defineWidget<VideoProps>({
  type: 'video',
  title: 'Video',
  description: 'YouTube, Vimeo or a video file. Embeds use the providers\' privacy modes.',
  icon: 'play',
  category: 'media',
  keywords: ['youtube', 'vimeo', 'movie', 'film', 'player', 'embed'],
  component: Video,
  controls: {
    source: {
      type: 'select',
      label: 'Source',
      options: [
        { label: 'YouTube', value: 'youtube' },
        { label: 'Vimeo', value: 'vimeo' },
        { label: 'Video file', value: 'file' },
      ],
    },
    url: { type: 'text', label: 'Video address', placeholder: 'https://…', when: { field: 'source', neq: 'file' } },
    file: { type: 'media', label: 'Video file', when: { field: 'source', eq: 'file' } },
    poster: { type: 'media', label: 'Poster image', when: { field: 'source', eq: 'file' } },
    title: { type: 'text', label: 'Title', description: 'Announced by screen readers.' },
    ratio: {
      type: 'select',
      label: 'Aspect ratio',
      options: [
        { label: '16:9', value: '16 / 9' },
        { label: '4:3', value: '4 / 3' },
        { label: '1:1', value: '1 / 1' },
        { label: '21:9', value: '21 / 9' },
        { label: '9:16 (vertical)', value: '9 / 16' },
      ],
    },
    controls: { type: 'toggle', label: 'Player controls' },
    autoplay: { type: 'toggle', label: 'Autoplay', description: 'Browsers only autoplay muted video.' },
    muted: { type: 'toggle', label: 'Muted' },
    loop: { type: 'toggle', label: 'Loop' },
  },
  defaultProps: {
    source: 'youtube',
    url: '',
    title: '',
    ratio: '16 / 9',
    autoplay: false,
    muted: false,
    loop: false,
    controls: true,
  },
});

// --- gallery -------------------------------------------------------------------

export interface GalleryItem {
  image?: MediaValue;
  caption?: string;
}

export interface GalleryProps {
  /** Items shaped `{ image, caption }`; bare media values (`{ url, alt }`) are accepted too. */
  images: Array<GalleryItem | MediaValue>;
  columns: number;
  gap: number;
  ratio: string;
  lightbox: boolean;
  captions: boolean;
}

interface LightboxProps {
  k: WidgetKit;
  items: Array<{ src: string; alt: string; caption: string }>;
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}

function Lightbox({ k, items, index, onIndex, onClose }: LightboxProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const count = items.length;
  const item = items[index];

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight' && count > 1) {
        onIndex((index + 1) % count);
      } else if (event.key === 'ArrowLeft' && count > 1) {
        onIndex((index - 1 + count) % count);
      } else if (event.key === 'Tab') {
        // Keep focus inside the dialog.
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || !dialogRef.current?.contains(active))) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && (active === last || !dialogRef.current?.contains(active))) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, count, onIndex, onClose]);

  if (!item) return null;
  return createPortal(
    <div
      ref={dialogRef}
      className={k.el('lightbox')}
      role="dialog"
      aria-modal="true"
      aria-label={`Image ${index + 1} of ${count}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button ref={closeRef} type="button" className={k.el('lightbox-close')} aria-label="Close" onClick={onClose}>
        <Icon name="x" />
      </button>
      {count > 1 ? (
        <button
          type="button"
          className={k.el('lightbox-nav', 'prev')}
          aria-label="Previous image"
          onClick={() => onIndex((index - 1 + count) % count)}
        >
          <Icon name="chevron-left" />
        </button>
      ) : null}
      <figure className={k.el('lightbox-figure')}>
        <img className={k.el('lightbox-img')} src={item.src} alt={item.alt} />
        {item.caption ? <figcaption className={k.el('lightbox-caption')}>{item.caption}</figcaption> : null}
      </figure>
      {count > 1 ? (
        <button
          type="button"
          className={k.el('lightbox-nav', 'next')}
          aria-label="Next image"
          onClick={() => onIndex((index + 1) % count)}
        >
          <Icon name="chevron-right" />
        </button>
      ) : null}
    </div>,
    document.body,
  );
}

function Gallery({ props, rootProps }: WidgetProps<GalleryProps>) {
  const k = useKit('gallery');
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const items = toArray<GalleryItem & Partial<MediaValue>>(props.images)
    .map((item) => {
      const media = item.image ?? (typeof item.url === 'string' ? (item as MediaValue) : undefined);
      return {
        src: mediaUrl(media),
        alt: mediaAlt(media, toText(item.caption)),
        caption: toText(item.caption),
        size: mediaSize(media),
      };
    })
    .filter((item) => item.src);
  // `link: 'none'` is what imported galleries carry when their images were not clickable.
  const lightbox = props.lightbox !== false && (props as { link?: unknown }).link !== 'none' && !k.editing;
  const columns = Math.min(8, Math.max(1, Math.round(toNumber(props.columns, 3))));
  const ratio = RATIOS.has(props.ratio) || props.ratio === '3 / 4' ? props.ratio : 'auto';

  return (
    <div
      {...rootProps}
      style={k.vars({ 'ga-cols': columns, 'ga-gap': px(props.gap, '0px'), 'ga-ratio': ratio })}
    >
      {items.length === 0 && k.editing ? (
        <span className={k.el('placeholder')}>
          <Icon name="images" /> Add images
        </span>
      ) : null}
      {items.map((item, index) => {
        const img = <img className={k.el('img')} src={item.src} alt={item.alt} loading="lazy" decoding="async" {...item.size} />;
        return (
          <figure key={index} className={k.el('item')}>
            {lightbox ? (
              <button
                type="button"
                className={k.el('open')}
                aria-haspopup="dialog"
                aria-label={`Open image ${index + 1}${item.alt ? `: ${item.alt}` : ''}`}
                onClick={() => setOpen(index)}
              >
                {img}
              </button>
            ) : (
              img
            )}
            {props.captions && item.caption ? <figcaption className={k.el('caption')}>{item.caption}</figcaption> : null}
          </figure>
        );
      })}
      {open !== null && lightbox && items[open] ? (
        <Lightbox k={k} items={items} index={open} onIndex={setOpen} onClose={close} />
      ) : null}
    </div>
  );
}

export const gallery = defineWidget<GalleryProps>({
  type: 'gallery',
  title: 'Gallery',
  description: 'A grid of images that open in a full-screen viewer.',
  icon: 'images',
  category: 'media',
  keywords: ['photos', 'grid', 'lightbox', 'portfolio'],
  component: Gallery,
  controls: {
    images: {
      type: 'repeater',
      label: 'Images',
      itemLabel: 'caption',
      fields: {
        image: { type: 'media', label: 'Image' },
        caption: { type: 'text', label: 'Caption' },
      },
    },
    columns: { type: 'slider', label: 'Columns', min: 1, max: 8, step: 1 },
    gap: { type: 'slider', label: 'Gap', min: 0, max: 60, step: 1, unit: 'px' },
    ratio: {
      type: 'select',
      label: 'Thumbnail shape',
      options: [
        { label: 'Original', value: 'auto' },
        { label: 'Square', value: '1 / 1' },
        { label: 'Landscape 4:3', value: '4 / 3' },
        { label: 'Landscape 16:9', value: '16 / 9' },
        { label: 'Portrait 3:4', value: '3 / 4' },
      ],
    },
    captions: { type: 'toggle', label: 'Show captions under the images' },
    lightbox: { type: 'toggle', label: 'Open images in a viewer' },
  },
  defaultProps: { images: [], columns: 3, gap: 12, ratio: '1 / 1', lightbox: true, captions: false },
  defaultStyle: { responsive: { mobile: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } } },
});

// --- carousel ------------------------------------------------------------------

export interface CarouselSlide {
  image?: MediaValue;
  title?: string;
  text?: string;
  link?: LinkValue;
}

export interface CarouselProps {
  slides: CarouselSlide[];
  label: string;
  autoplay: boolean;
  interval: number;
  loop: boolean;
  arrows: boolean;
  dots: boolean;
  ratio: string;
}

function Carousel({ props, rootProps }: WidgetProps<CarouselProps>) {
  const k = useKit('carousel');
  const uid = useId();
  const slides = toArray<CarouselSlide>(props.slides);
  const count = slides.length;
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const drag = useRef<number | null>(null);
  const index = count ? Math.min(current, count - 1) : 0;
  const loop = props.loop !== false;
  const autoplay = !!props.autoplay && !k.editing && count > 1;
  const interval = Math.max(1500, toNumber(props.interval, 5000));

  const go = (target: number) => {
    if (count === 0) return;
    setCurrent(loop ? (target + count) % count : Math.min(count - 1, Math.max(0, target)));
  };

  useEffect(() => {
    if (!autoplay || paused) return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      setCurrent((value) => (value + 1 >= count ? (loop ? 0 : value) : value + 1));
    }, interval);
    return () => clearInterval(timer);
  }, [autoplay, paused, interval, count, loop]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(index - 1);
    }
  };
  const onPointerDown = (event: ReactPointerEvent) => {
    drag.current = event.clientX;
  };
  const onPointerUp = (event: ReactPointerEvent) => {
    if (drag.current === null || k.editing) return;
    const moved = event.clientX - drag.current;
    drag.current = null;
    if (Math.abs(moved) > 40) go(moved < 0 ? index + 1 : index - 1);
  };

  const ratio = RATIOS.has(props.ratio) ? props.ratio : 'auto';
  return (
    <section
      {...rootProps}
      aria-roledescription="carousel"
      aria-label={toText(props.label) || 'Slides'}
      style={k.vars({ 'ca-ratio': ratio })}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={onKeyDown}
    >
      <div className={k.el('viewport')} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <div
          id={`${uid}-track`}
          className={k.el('track')}
          style={{ transform: `translateX(${-index * 100}%)` }}
          aria-live={autoplay && !paused ? 'off' : 'polite'}
        >
          {count === 0 && k.editing ? (
            <span className={k.el('placeholder')}>
              <Icon name="gallery-horizontal" /> Add slides
            </span>
          ) : null}
          {slides.map((slide, n) => {
            const src = mediaUrl(slide.image);
            const link = linkAttrs(slide.link);
            const active = n === index;
            const content = (
              <>
                {src ? (
                  <img
                    className={k.el('img')}
                    src={src}
                    alt={mediaAlt(slide.image)}
                    loading={n === 0 ? undefined : 'lazy'}
                    decoding="async"
                    draggable={false}
                  />
                ) : null}
                {slide.title || slide.text ? (
                  <div className={k.el('caption')}>
                    {slide.title ? <strong className={k.el('title')}>{toText(slide.title)}</strong> : null}
                    {slide.text ? <span className={k.el('text')}>{toText(slide.text)}</span> : null}
                  </div>
                ) : null}
              </>
            );
            return (
              <div
                key={n}
                className={k.el('slide', active && 'active')}
                role="group"
                aria-roledescription="slide"
                aria-label={`${n + 1} of ${count}`}
                aria-hidden={active ? undefined : true}
              >
                {link ? (
                  <a {...link} className={k.el('link')} tabIndex={active ? undefined : -1}>
                    {content}
                  </a>
                ) : (
                  content
                )}
              </div>
            );
          })}
        </div>
      </div>
      {props.arrows !== false && count > 1 ? (
        <>
          <button
            type="button"
            className={k.el('arrow', 'prev')}
            aria-label="Previous slide"
            aria-controls={`${uid}-track`}
            disabled={!loop && index === 0}
            onClick={() => go(index - 1)}
          >
            <Icon name="chevron-left" />
          </button>
          <button
            type="button"
            className={k.el('arrow', 'next')}
            aria-label="Next slide"
            aria-controls={`${uid}-track`}
            disabled={!loop && index === count - 1}
            onClick={() => go(index + 1)}
          >
            <Icon name="chevron-right" />
          </button>
        </>
      ) : null}
      {props.dots !== false && count > 1 ? (
        <div className={k.el('dots')} role="group" aria-label="Choose a slide">
          {slides.map((_, n) => (
            <button
              key={n}
              type="button"
              className={k.el('dot', n === index && 'active')}
              aria-label={`Go to slide ${n + 1}`}
              aria-current={n === index ? 'true' : undefined}
              onClick={() => go(n)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export const carousel = defineWidget<CarouselProps>({
  type: 'carousel',
  title: 'Carousel',
  description: 'Slides with arrows, dots, swipe and optional autoplay.',
  icon: 'gallery-horizontal',
  category: 'media',
  keywords: ['slider', 'slides', 'slideshow', 'banner'],
  component: Carousel,
  controls: [
    {
      id: 'slides',
      title: 'Slides',
      fields: {
        slides: {
          type: 'repeater',
          label: 'Slides',
          itemLabel: 'title',
          fields: {
            image: { type: 'media', label: 'Image' },
            title: { type: 'text', label: 'Title' },
            text: { type: 'textarea', label: 'Text' },
            link: { type: 'link', label: 'Link' },
          },
        },
        label: { type: 'text', label: 'Accessible name', description: 'What the slides are about, for screen readers.' },
      },
    },
    {
      id: 'behaviour',
      title: 'Behaviour',
      fields: {
        ratio: {
          type: 'select',
          label: 'Slide shape',
          options: [
            { label: 'Image height', value: 'auto' },
            { label: '16:9', value: '16 / 9' },
            { label: '21:9', value: '21 / 9' },
            { label: '4:3', value: '4 / 3' },
            { label: '1:1', value: '1 / 1' },
          ],
        },
        arrows: { type: 'toggle', label: 'Arrows' },
        dots: { type: 'toggle', label: 'Dots' },
        loop: { type: 'toggle', label: 'Loop back to the start' },
        autoplay: { type: 'toggle', label: 'Autoplay', description: 'Pauses on hover and focus, and for visitors who prefer reduced motion.' },
        interval: {
          type: 'number',
          label: 'Time per slide',
          min: 1500,
          max: 60000,
          step: 500,
          unit: 'ms',
          when: { field: 'autoplay', truthy: true },
        },
      },
    },
  ],
  defaultProps: {
    slides: [],
    label: 'Slides',
    autoplay: false,
    interval: 5000,
    loop: true,
    arrows: true,
    dots: true,
    ratio: '16 / 9',
  },
});
