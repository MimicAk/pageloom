import type { ReactNode } from 'react';

export interface FeaturePanelProps {
  heading: string;
  tone?: 'plain' | 'tinted';
  /** Whatever the page places inside the panel. */
  children?: ReactNode;
}

/**
 * An app component that takes children. Bound with `container: true`, the
 * widgets an editor drops into it arrive as `children`.
 *
 * `children` is the direct content of one element (the body `div`) and is not
 * wrapped per child: that is what lets the editor find the drop area.
 */
export function FeaturePanel({ heading, tone = 'plain', children }: FeaturePanelProps) {
  return (
    <section className={`feature-panel feature-panel--${tone}`}>
      <h3 className="feature-panel__heading">{heading}</h3>
      <div className="feature-panel__body">{children}</div>
    </section>
  );
}
