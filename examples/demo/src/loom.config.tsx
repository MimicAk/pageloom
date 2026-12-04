import { createHttpDataSource, defineLoom } from '@pageloom/core';
import { bindComponent, builtinWidgets } from '@pageloom/react';
import { PricingCard } from './components/PricingCard';

/**
 * A component written for this app, offered in the editor's palette.
 * Its own props become the settings an editor can change.
 */
const pricingCard = bindComponent(PricingCard, {
  type: 'app/pricing-card',
  title: 'Pricing card',
  icon: 'badge-dollar-sign',
  category: 'custom',
  controls: {
    plan: { type: 'text', label: 'Plan name' },
    price: { type: 'text', label: 'Price' },
    period: {
      type: 'select',
      label: 'Billing period',
      options: [
        { label: 'per month', value: 'month' },
        { label: 'per year', value: 'year' },
      ],
    },
    features: {
      type: 'repeater',
      label: 'Features',
      itemLabel: 'text',
      fields: { text: { type: 'text', label: 'Feature' } },
    },
    highlighted: { type: 'toggle', label: 'Highlight this plan' },
    accent: { type: 'color', label: 'Accent colour', when: { field: 'highlighted', truthy: true } },
  },
  defaultProps: {
    plan: 'Starter',
    price: '$19',
    period: 'month',
    features: [{ text: '3 projects' }, { text: 'Email support' }],
    highlighted: false,
    accent: '#0f766e',
  },
});

export const loom = defineLoom({
  widgets: [...builtinWidgets, pricingCard],
  tokens: {
    colors: [
      { id: 'ink', label: 'Ink', value: '#14213d' },
      { id: 'teal', label: 'Teal', value: '#0f766e' },
      { id: 'sand', label: 'Sand', value: '#f4efe6' },
      { id: 'coral', label: 'Coral', value: '#e76f51' },
    ],
  },
});

export const dataSource = createHttpDataSource('/api/loom');

/** Where each page key is rendered in this app. The editor loads this address in its canvas. */
export function pageUrl(pageKey: string): string {
  return pageKey === 'about' ? '/about' : `/p/${pageKey}`;
}
