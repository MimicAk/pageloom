import { useEffect, useLayoutEffect, useMemo, type CSSProperties } from 'react';
import { icons, type LucideIcon } from 'lucide-react';
import { widgetClass, type LoomConfig } from '@mimicak/pageloom-core';
import { useEditing, usePage, useLoom } from '../context';
import type { LoomRuntimeOptions } from '../types';

export const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type Mod = string | false | null | undefined;

export interface WidgetKit {
  config: LoomConfig;
  options: LoomRuntimeOptions;
  editing: boolean;
  pageKey: string | null;
  /** Root modifier classes: `lm-w-tabs--vertical`. */
  mod: (...mods: Mod[]) => string;
  /** Part class with optional modifiers: `lm-w-tabs__tab lm-w-tabs__tab--active`. */
  el: (part: string, ...mods: Mod[]) => string;
  /** Prefixed custom property name: `--lm-gap`. */
  v: (name: string) => string;
  /** Inline style object from custom properties; undefined values are skipped. */
  vars: (values: Record<string, string | number | undefined>) => CSSProperties;
  /** Attributes marking the element that shows an inline-editable text prop (edit mode only). */
  inline: (prop: string) => Record<string, string>;
  /** Visually hidden text class. */
  sr: string;
}

/** Class-name and attribute helpers for a built-in widget; everything follows the configured prefix. */
export function useKit(type: string): WidgetKit {
  const { config, options } = useLoom();
  const editing = useEditing();
  const pageKey = usePage()?.pageKey ?? null;
  return useMemo(() => {
    const base = widgetClass(config, type);
    const prefix = config.classPrefix;
    const v = (name: string) => `--${prefix}-${name}`;
    return {
      config,
      options,
      editing,
      pageKey,
      mod: (...mods) =>
        mods
          .filter(Boolean)
          .map((mod) => `${base}--${mod}`)
          .join(' '),
      el: (part, ...mods) =>
        [`${base}__${part}`, ...mods.filter(Boolean).map((mod) => `${base}__${part}--${mod}`)].join(' '),
      v,
      vars: (values) => {
        const style: Record<string, string | number> = {};
        for (const [name, value] of Object.entries(values)) {
          if (value !== undefined && value !== '') style[v(name)] = value;
        }
        return style as CSSProperties;
      },
      inline: (prop) => (editing ? { [`data-${prefix}-inline`]: prop } : {}),
      sr: `${prefix}-sr`,
    };
  }, [config, options, editing, pageKey, type]);
}

const iconMap = icons as unknown as Record<string, LucideIcon>;

/** `circle-check`, `circleCheck` and `CircleCheck` all resolve to the same icon. */
export function resolveIcon(name: unknown): LucideIcon | null {
  if (typeof name !== 'string' || !name.trim()) return null;
  const pascal = name
    .trim()
    .split(/[\s_-]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return Object.prototype.hasOwnProperty.call(iconMap, pascal) ? (iconMap[pascal] ?? null) : null;
}

export interface IconProps {
  /** lucide icon name. */
  name: unknown;
  /** Used when `name` is unknown. Without it an unknown icon renders nothing. */
  fallback?: string;
  size?: number | string;
  className?: string;
  /** Accessible name. Without it the icon is decorative. */
  label?: string;
}

/** A lucide icon by name. Unknown names fall back to `fallback`, or to nothing. */
export function Icon({ name, fallback, size = '1em', className, label }: IconProps) {
  const Glyph = resolveIcon(name) ?? resolveIcon(fallback);
  if (!Glyph) return null;
  return label ? (
    <Glyph size={size} className={className} role="img" aria-label={label} />
  ) : (
    <Glyph size={size} className={className} aria-hidden="true" focusable="false" />
  );
}
