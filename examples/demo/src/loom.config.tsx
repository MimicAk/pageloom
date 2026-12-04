import { createHttpDataSource, defineLoom, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import {
  bindComponent,
  bindLazyComponent,
  builtinBlocks,
  builtinCategories,
  builtinWidgets,
  definePlugin,
  linkProps,
  mediaProps,
  withPlugins,
} from '@mimicak/pageloom-react';
import { FeaturePanel } from './components/FeaturePanel';
import { PricingCard } from './components/PricingCard';
import { ProfileCard } from './components/ProfileCard';

/**
 * A component written for this app, offered in the editor's palette.
 * Its own props become the settings an editor can change.
 */
const pricingCard = bindComponent(PricingCard, {
  type: 'app/pricing-card',
  title: 'Pricing card',
  icon: 'badge-dollar-sign',
  category: 'app',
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

/**
 * A component with children. `container: true` makes it a drop area: the
 * widgets placed inside arrive as the component's `children`.
 */
const featurePanel = bindComponent(FeaturePanel, {
  type: 'app/feature-panel',
  title: 'Feature panel',
  description: 'A titled panel of this app. Drop any widgets into it.',
  icon: 'panel-top',
  category: 'app',
  container: true,
  controls: {
    heading: { type: 'text', label: 'Heading' },
    tone: {
      type: 'select',
      label: 'Tone',
      options: [
        { label: 'Plain', value: 'plain' },
        { label: 'Tinted', value: 'tinted' },
      ],
    },
  },
  defaultProps: { heading: 'Why teams choose us', tone: 'tinted' },
  defaultChildren: [{ type: 'text', props: { html: '<p>Drop text, images or any other widget into this panel.</p>' } }],
});

/** What the editor stores for a profile card: a media value and a link value, not the component's own props. */
interface ProfileCardSettings {
  name: string;
  role: string;
  photo: MediaValue | null;
  link: LinkValue | null;
}

/**
 * `mapProps` turns the stored values into the props the component expects, so
 * the component keeps its own prop names (`avatarUrl`, `href`) and the editor
 * still gets a media picker and a link control.
 */
const profileCard = bindComponent(ProfileCard, {
  type: 'app/profile-card',
  title: 'Profile card',
  icon: 'circle-user',
  category: 'app',
  controls: {
    name: { type: 'text', label: 'Name' },
    role: { type: 'text', label: 'Role' },
    photo: { type: 'media', label: 'Photo' },
    link: { type: 'link', label: 'Links to' },
  },
  defaultProps: { name: 'Ada Lovelace', role: 'Engineering lead', photo: null, link: null },
  mapProps: (settings: ProfileCardSettings) => {
    const photo = mediaProps(settings.photo, settings.name);
    return {
      name: settings.name,
      role: settings.role,
      avatarUrl: photo?.src ?? '',
      avatarAlt: photo?.alt ?? '',
      ...linkProps(settings.link),
    };
  },
});

/**
 * A component that is loaded on demand: its code is a separate chunk, fetched
 * the first time a page shows it. The fallback keeps its place meanwhile.
 */
const usageChart = bindLazyComponent(() => import('./components/UsageChart'), {
  type: 'app/usage-chart',
  title: 'Usage chart',
  icon: 'chart-bar',
  category: 'app',
  fallback: <div className="usage-chart usage-chart--loading" aria-hidden="true" />,
  controls: {
    title: { type: 'text', label: 'Title' },
    points: {
      type: 'repeater',
      label: 'Bars',
      itemLabel: 'label',
      fields: {
        label: { type: 'text', label: 'Label' },
        value: { type: 'number', label: 'Value', min: 0 },
      },
    },
    color: { type: 'color', label: 'Bar colour' },
  },
  defaultProps: {
    title: 'Pages published per month',
    points: [
      { label: 'Jan', value: 12 },
      { label: 'Feb', value: 19 },
      { label: 'Mar', value: 27 },
    ],
    color: '#0f766e',
  },
});

/** The app's own widgets, one block built from them, and their palette category, as one plugin. */
const appPlugin = definePlugin({
  name: 'demo/app',
  widgets: [pricingCard, featurePanel, profileCard, usageChart],
  categories: [{ id: 'app', title: 'This app' }],
  blocks: [
    {
      id: 'app/team-panel',
      title: 'Team panel',
      description: 'A feature panel holding two profile cards.',
      category: 'Team',
      icon: 'users',
      keywords: ['people', 'profile'],
      template: {
        type: 'app/feature-panel',
        props: { heading: 'Meet the team', tone: 'tinted' },
        children: [
          {
            type: 'grid',
            props: { columns: 2, gap: 16 },
            style: { responsive: { mobile: { gridTemplateColumns: 'minmax(0, 1fr)' } } },
            children: [
              { type: 'app/profile-card', props: { name: 'Ada Lovelace', role: 'Engineering lead' } },
              { type: 'app/profile-card', props: { name: 'Grace Hopper', role: 'Product' } },
            ],
          },
        ],
      },
    },
  ],
});

export const loom = defineLoom(
  withPlugins(
    {
      widgets: builtinWidgets,
      // The ready-made sections of the editor's Blocks panel, and the palette groups of the built-in widgets.
      blocks: builtinBlocks,
      categories: builtinCategories,
      tokens: {
        colors: [
          { id: 'ink', label: 'Ink', value: '#14213d' },
          { id: 'teal', label: 'Teal', value: '#0f766e' },
          { id: 'sand', label: 'Sand', value: '#f4efe6' },
          { id: 'coral', label: 'Coral', value: '#e76f51' },
        ],
      },
    },
    [appPlugin],
  ),
);

export const dataSource = createHttpDataSource('/api/loom');

/** Where each page key is rendered in this app. The editor loads this address in its canvas. */
export function pageUrl(pageKey: string): string {
  return pageKey === 'about' ? '/about' : `/p/${pageKey}`;
}
