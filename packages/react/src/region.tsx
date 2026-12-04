import { createElement, useEffect, type JSX } from 'react';
import { usePage, useLoom } from './context';
import { NodeList } from './render';
import { dataAttr, joinClass } from './util';

export interface RegionProps {
  /** Unique within the page. Content is stored under this id, so keep it stable. */
  id: string;
  /** Name shown in the editor. */
  title?: string;
  /** Widget types that may be dropped here. Omitted: any. */
  allowedChildren?: string[];
  /** Wrapper element. Default `div`. */
  as?: keyof JSX.IntrinsicElements;
  className?: string;
}

/**
 * A place inside a hand-written page where content can be added in the editor.
 * Must be inside an `<EditablePage>`. Renders its wrapper even when empty (the
 * base stylesheet hides empty regions).
 */
export function Region({ id, title, allowedChildren, as = 'div', className }: RegionProps) {
  const { config } = useLoom();
  const page = usePage();
  const bridge = page?.editing ? page.bridge : null;
  const allowedKey = allowedChildren ? allowedChildren.join('\n') : null;

  useEffect(() => {
    if (!bridge) return;
    const registration = { id, title, allowedChildren: allowedKey === null ? undefined : allowedKey.split('\n').filter(Boolean) };
    const unregister = bridge.registerRegion(registration);
    return typeof unregister === 'function' ? unregister : undefined;
  }, [bridge, id, title, allowedKey]);

  if (!page) {
    if (typeof console !== 'undefined') {
      console.warn(`@mimicak/pageloom-react: <Region id="${id}"> is outside an <EditablePage> and renders nothing.`);
    }
    return null;
  }

  return createElement(
    as,
    { [dataAttr(config, 'region')]: id, className: joinClass(`${config.classPrefix}-region`, className) },
    <NodeList nodes={page.document?.regions?.[id]} emptyTarget={`region:${id}`} />,
  );
}
