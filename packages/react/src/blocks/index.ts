import type { BlockDefinition } from '@mimicak/pageloom-core';
import { definePlugin } from '../plugins';
import { builtinCategories, builtinWidgets } from '../widgets';
import { HAIRLINE, TINT, actions, band, box, button, el, eyebrow, intro, lead, panel, picture, tiles, title } from './helpers';

/** The groups of the built-in block library, in the order the editor should list them. */
export const builtinBlockCategories = [
  'Hero',
  'Features',
  'Content',
  'Social proof',
  'Pricing',
  'Call to action',
  'FAQ',
  'Team',
  'Contact',
  'Footer',
] as const;

const feature = (icon: string, heading: string, text: string, position: 'top' | 'start' = 'top') =>
  el('icon-box', { icon, title: heading, text, iconPosition: position, iconSize: 32, titleTag: 'h3' });

const quote = (text: string, name: string, role: string) =>
  panel([el('testimonial', { quote: text, name, role, rating: 5 })], {}, { height: '100%', boxSizing: 'border-box' });

const person = (name: string, role: string) =>
  el('team-member', {
    name,
    role,
    bio: '',
    layout: 'vertical',
    align: 'center',
    photoShape: 'circle',
    links: [{ label: 'Email', icon: 'mail', link: { href: '#' } }],
  });

const plan = (
  name: string,
  description: string,
  price: string,
  features: Array<[string, boolean]>,
  featured = false,
) =>
  el(
    'price-table',
    {
      title: name,
      description,
      currency: '$',
      price,
      period: '/ month',
      features: features.map(([text, included]) => ({ text, included })),
      buttonText: featured ? 'Start free trial' : 'Choose plan',
      buttonLink: { href: '#' },
      featured,
      ribbon: 'Most popular',
      align: 'start',
    },
    { style: { base: { height: '100%', boxSizing: 'border-box' } } },
  );

const footerColumn = (heading: string, links: string[]) =>
  box(
    [
      title(heading, 'h3', { fontSize: '0.875rem', letterSpacing: '0.06em', textTransform: 'uppercase', opacity: 0.7 }),
      el('nav-menu', {
        items: links.map((label) => ({ label, link: { href: '#' } })),
        label: heading,
        orientation: 'vertical',
        collapse: 'never',
      }),
    ],
    { gap: 12 },
  );

// On a dark band the default (dark) accent would vanish, so these buttons carry their own colours.
const lightButton = { base: { backgroundColor: '#ffffff', borderColor: '#ffffff', color: '#111827' } };
const lightOutline = { base: { borderColor: 'rgba(255, 255, 255, 0.7)', color: '#ffffff' } };

/**
 * Ready-made page sections for the editor's block library. They are built
 * from the built-in widgets only, take their fonts and colours from the host
 * page, and fold down for tablet and mobile through each node's responsive styles.
 *
 * ```ts
 * defineLoom({ widgets: builtinWidgets, blocks: builtinBlocks, categories: builtinCategories });
 * ```
 */
export const builtinBlocks: BlockDefinition[] = [
  // --- Hero ------------------------------------------------------------------
  {
    id: 'hero-centered',
    title: 'Hero, centred',
    description: 'A headline, a supporting line and two buttons in the middle of the page.',
    category: 'Hero',
    icon: 'layout-template',
    keywords: ['header', 'intro', 'headline', 'landing'],
    template: band(
      'Hero',
      [
        box(
          [
            eyebrow('New: version 2 is here'),
            title('A clear headline that says what you offer', 'h1', { textAlign: 'center', maxWidth: '820px' }),
            lead('One or two sentences that explain who it is for and why it is worth their time.', { textAlign: 'center' }),
            actions([button('Get started'), button('See how it works', 'outline')], 'center'),
          ],
          { align: 'center', gap: 24 },
          { base: { textAlign: 'center' } },
        ),
      ],
      {},
      {
        base: { paddingTop: '112px', paddingBottom: '112px' },
        responsive: { tablet: { paddingTop: '80px', paddingBottom: '80px' }, mobile: { paddingTop: '56px', paddingBottom: '56px' } },
      },
    ),
  },
  {
    id: 'hero-split',
    title: 'Hero with image',
    description: 'Headline and buttons on one side, a picture on the other. Stacks on tablets and phones.',
    category: 'Hero',
    icon: 'panels-top-left',
    keywords: ['header', 'split', 'two column', 'image', 'landing'],
    template: band('Hero', [
      el(
        'columns',
        { layout: '1-1', gap: 56, align: 'center', stackOn: 'tablet' },
        {
          children: [
            box(
              [
                eyebrow('For growing teams'),
                title('Explain the main benefit in one line', 'h1'),
                lead('Follow it with a short paragraph that answers the first question a visitor has.'),
                actions([button('Start free'), button('Book a demo', 'outline')]),
              ],
              { gap: 24, align: 'flex-start' },
            ),
            picture('Product screenshot'),
          ],
        },
      ),
    ]),
  },
  {
    id: 'hero-background',
    title: 'Hero with background',
    description: 'A tall, dark band for a background picture, with light text over it.',
    category: 'Hero',
    icon: 'image',
    keywords: ['header', 'cover', 'background', 'photo', 'banner'],
    template: band(
      'Hero',
      [
        box(
          [
            title('Make the first screen count', 'h1', { textAlign: 'center', maxWidth: '820px' }),
            lead('Choose a background image in the section settings. The overlay keeps this text readable.', {
              textAlign: 'center',
              opacity: 0.9,
            }),
            actions([button('Get started', 'solid', {}, lightButton), button('Learn more', 'outline', {}, lightOutline)], 'center'),
          ],
          { align: 'center', gap: 24 },
          { base: { textAlign: 'center' } },
        ),
      ],
      {
        backgroundColor: '#111827',
        overlayColor: '#111827',
        overlayOpacity: 55,
        tone: 'light',
        minHeight: '70vh',
        verticalAlign: 'center',
      },
      { responsive: { mobile: { paddingTop: '72px', paddingBottom: '72px' } } },
    ),
  },

  // --- Features ----------------------------------------------------------------
  {
    id: 'features-three',
    title: 'Features, three columns',
    description: 'Three benefits with an icon each, under a short introduction.',
    category: 'Features',
    icon: 'layout-grid',
    keywords: ['benefits', 'services', 'icons', 'grid'],
    template: band('Features', [
      intro('Everything you need to get going', 'Name the three things people value most, in their words.', 'Features'),
      tiles(
        3,
        [
          feature('zap', 'Fast to set up', 'Be up and running in minutes, not weeks.'),
          feature('shield-check', 'Safe by default', 'Sensible settings from the first day.'),
          feature('life-buoy', 'Help when you need it', 'Real people answer within a day.'),
        ],
        40,
        3,
      ),
    ]),
  },
  {
    id: 'features-four',
    title: 'Features, four columns',
    description: 'Four compact benefits in a row: two per row on tablets, one on phones.',
    category: 'Features',
    icon: 'layout-grid',
    keywords: ['benefits', 'services', 'icons', 'grid'],
    template: band(
      'Features',
      [
        intro('Why teams choose us'),
        tiles(4, [
          panel([feature('rocket', 'Quick start', 'Templates for the common cases.')]),
          panel([feature('layers', 'Fits your stack', 'Works with the tools you have.')]),
          panel([feature('gauge', 'Built for speed', 'Pages that load in a blink.')]),
          panel([feature('lock', 'Private', 'Your data stays yours.')]),
        ], 24),
      ],
      { backgroundColor: TINT },
    ),
  },
  {
    id: 'steps-row',
    title: 'How it works',
    description: 'Three numbered steps side by side.',
    category: 'Features',
    icon: 'list-ordered',
    keywords: ['process', 'steps', 'how it works', 'onboarding'],
    template: band('How it works', [
      intro('How it works', 'Three steps from first contact to result.'),
      el('steps', {
        layout: 'horizontal',
        marker: 'number',
        titleTag: 'h3',
        items: [
          { title: 'Tell us what you need', text: 'A short call or a message is enough to start.' },
          { title: 'We make a plan', text: 'You get a clear proposal with a timeline.' },
          { title: 'You see results', text: 'We deliver, measure and improve.' },
        ],
      }),
    ]),
  },

  // --- Content -----------------------------------------------------------------
  {
    id: 'content-image-right',
    title: 'Text with image on the right',
    description: 'A heading, a paragraph and a checklist beside a picture.',
    category: 'Content',
    icon: 'panel-right',
    keywords: ['about', 'text', 'image', 'two column', 'story'],
    template: band('Content', [
      el(
        'columns',
        { layout: '1-1', gap: 56, align: 'center', stackOn: 'tablet' },
        {
          children: [
            box(
              [
                title('Tell the story behind the product'),
                lead('Use this space for the longer explanation: what problem you solve and how you go about it.'),
                el('icon-list', {
                  items: [{ text: 'A concrete point' }, { text: 'Another reason to believe you' }, { text: 'One more for good measure' }],
                  icon: 'check',
                  layout: 'vertical',
                  iconSize: 18,
                  gap: 10,
                }),
                actions([button('Read more', 'outline', { size: 'md' })]),
              ],
              { gap: 20, align: 'flex-start' },
            ),
            picture('Illustration'),
          ],
        },
      ),
    ]),
  },
  {
    id: 'content-image-left',
    title: 'Text with image on the left',
    description: 'The mirror image of the block above. On small screens the text comes first.',
    category: 'Content',
    icon: 'panel-left',
    keywords: ['about', 'text', 'image', 'two column', 'story'],
    template: band('Content', [
      el(
        'columns',
        { layout: '1-1', gap: 56, align: 'center', stackOn: 'tablet', reverseOnStack: true },
        {
          children: [
            picture('Illustration'),
            box(
              [
                title('Show how it works in practice'),
                lead('Alternate this block with the one before it to walk through your product section by section.'),
                actions([button('See an example', 'outline', { size: 'md' })]),
              ],
              { gap: 20, align: 'flex-start' },
            ),
          ],
        },
      ),
    ]),
  },

  // --- Social proof --------------------------------------------------------------
  {
    id: 'stats-row',
    title: 'Stats row',
    description: 'Four key figures in a row.',
    category: 'Social proof',
    icon: 'chart-no-axes-column',
    keywords: ['numbers', 'metrics', 'figures', 'facts'],
    template: band(
      'Stats',
      [
        el('stats', {
          columns: 4,
          align: 'center',
          dividers: false,
          items: [
            { value: '12k+', label: 'Customers' },
            { value: '98%', label: 'Would recommend us' },
            { value: '24h', label: 'Average reply time' },
            { value: '40', label: 'Countries' },
          ],
        }),
      ],
      { backgroundColor: TINT },
      { base: { paddingTop: '64px', paddingBottom: '64px' } },
    ),
  },
  {
    id: 'logo-strip',
    title: 'Logo strip',
    description: 'A row of customer or partner logos under a short line.',
    category: 'Social proof',
    icon: 'gallery-horizontal',
    keywords: ['logos', 'clients', 'partners', 'trusted by'],
    template: band(
      'Logos',
      [
        el(
          'text',
          { html: '<p>Trusted by teams at</p>' },
          { style: { base: { textAlign: 'center', fontSize: '0.875rem', letterSpacing: '0.06em', textTransform: 'uppercase', opacity: 0.65 } } },
        ),
        el('logo-strip', {
          layout: 'grid',
          columns: 5,
          height: 36,
          gap: 40,
          grayscale: true,
          label: 'Companies we work with',
          logos: [{ name: 'Northwind' }, { name: 'Lumen' }, { name: 'Atlas & Co' }, { name: 'Harbor' }, { name: 'Fieldnote' }],
        }),
      ],
      { gap: 28 },
      { base: { paddingTop: '56px', paddingBottom: '56px' } },
    ),
  },
  {
    id: 'testimonial-single',
    title: 'Testimonial',
    description: 'One large customer quote in the middle of the page.',
    category: 'Social proof',
    icon: 'quote',
    keywords: ['quote', 'review', 'customer', 'praise'],
    template: band(
      'Testimonial',
      [
        el(
          'blockquote',
          {
            quote: 'We replaced three tools with this one and our team got its Fridays back.',
            author: 'Jordan Ellis',
            source: 'Head of Operations, Northwind',
            variant: 'mark',
            align: 'center',
          },
          { style: { base: { fontSize: '1.25rem' }, responsive: { mobile: { fontSize: '1rem' } } } },
        ),
      ],
      { maxWidth: 820 },
    ),
  },
  {
    id: 'testimonials-three',
    title: 'Testimonials, three up',
    description: 'Three customer quotes with star ratings.',
    category: 'Social proof',
    icon: 'message-square-text',
    keywords: ['quotes', 'reviews', 'customers', 'ratings'],
    template: band(
      'Testimonials',
      [
        intro('What customers say'),
        tiles(
          3,
          [
            quote('Setup took an afternoon. Support answered every question the same day.', 'Priya Nair', 'Founder, Lumen'),
            quote('The first tool our whole team actually enjoys using.', 'Marcus Lind', 'Product lead, Harbor'),
            quote('Clear pricing, no surprises, and it keeps getting better.', 'Elena Rossi', 'COO, Fieldnote'),
          ],
          24,
          1,
        ),
      ],
      { backgroundColor: TINT },
    ),
  },

  // --- Pricing -------------------------------------------------------------------
  {
    id: 'pricing-three',
    title: 'Pricing, three plans',
    description: 'Three plans side by side with the middle one highlighted.',
    category: 'Pricing',
    icon: 'badge-dollar-sign',
    keywords: ['plans', 'tiers', 'prices', 'subscription'],
    template: band('Pricing', [
      intro('Simple pricing', 'Start free. Change or cancel at any time.', 'Pricing'),
      tiles(
        3,
        [
          plan('Starter', 'For trying things out.', '0', [
            ['3 projects', true],
            ['Community support', true],
            ['Custom domain', false],
          ]),
          plan(
            'Team',
            'For growing teams.',
            '29',
            [
              ['20 projects', true],
              ['Priority support', true],
              ['Custom domain', true],
            ],
            true,
          ),
          plan('Business', 'For larger organisations.', '99', [
            ['Unlimited projects', true],
            ['Dedicated contact', true],
            ['Single sign-on', true],
          ]),
        ],
        24,
        1,
      ),
    ]),
  },

  // --- Call to action ------------------------------------------------------------
  {
    id: 'cta-band',
    title: 'Call to action, banner',
    description: 'A tinted box with a headline on one side and buttons on the other.',
    category: 'Call to action',
    icon: 'megaphone',
    keywords: ['cta', 'banner', 'conversion', 'sign up'],
    template: band(
      'Call to action',
      [
        el(
          'call-to-action',
          {
            title: 'Ready to get started?',
            text: 'Create your account in a minute. No card needed.',
            primaryText: 'Start free',
            primaryLink: { href: '#' },
            secondaryText: 'Talk to us',
            secondaryLink: { href: '#' },
            layout: 'inline',
            titleTag: 'h2',
          },
          {
            style: {
              base: { padding: '48px', borderRadius: '20px', backgroundColor: TINT },
              responsive: { mobile: { padding: '28px' } },
            },
          },
        ),
      ],
      {},
      { base: { paddingTop: '64px', paddingBottom: '64px' } },
    ),
  },
  {
    id: 'cta-dark',
    title: 'Call to action, dark band',
    description: 'A full-width dark band with a centred headline and buttons.',
    category: 'Call to action',
    icon: 'megaphone',
    keywords: ['cta', 'dark', 'conversion', 'sign up'],
    template: band(
      'Call to action',
      [
        box(
          [
            title('Start building today', 'h2', { textAlign: 'center' }),
            lead('Join the teams that already work this way.', { textAlign: 'center', opacity: 0.85 }),
            actions([button('Get started', 'solid', {}, lightButton), button('Contact sales', 'outline', {}, lightOutline)], 'center'),
          ],
          { align: 'center', gap: 20 },
          { base: { textAlign: 'center' } },
        ),
      ],
      { backgroundColor: '#111827', tone: 'light' },
    ),
  },
  {
    id: 'newsletter',
    title: 'Newsletter sign-up',
    description: 'A short pitch with an email field and a subscribe button.',
    category: 'Call to action',
    icon: 'mail-plus',
    keywords: ['newsletter', 'subscribe', 'email', 'signup'],
    template: band(
      'Newsletter',
      [
        box(
          [
            title('Stay in the loop', 'h2', { textAlign: 'center' }),
            lead('One useful email a month. No spam, unsubscribe at any time.', { textAlign: 'center' }),
            el(
              'newsletter',
              { layout: 'inline', placeholder: 'you@example.com', buttonLabel: 'Subscribe' },
              { style: { base: { width: '100%', maxWidth: '480px' } } },
            ),
          ],
          { align: 'center', gap: 20 },
          { base: { textAlign: 'center' } },
        ),
      ],
      { backgroundColor: TINT },
      { base: { paddingTop: '72px', paddingBottom: '72px' } },
    ),
  },

  // --- FAQ -----------------------------------------------------------------------
  {
    id: 'faq',
    title: 'FAQ',
    description: 'Questions and answers beside a short introduction, with FAQ data for search engines.',
    category: 'FAQ',
    icon: 'circle-question-mark',
    keywords: ['questions', 'answers', 'help', 'support'],
    template: band('FAQ', [
      el(
        'columns',
        { layout: '1-2', gap: 56, align: 'start', stackOn: 'tablet' },
        {
          children: [
            box([
              title('Frequently asked questions'),
              lead('Cannot find what you are looking for? Write to us and we will get back to you.'),
            ]),
            el('faq', {
              firstOpen: true,
              multiple: false,
              icon: 'plus',
              titleTag: 'h3',
              schema: true,
              items: [
                { question: 'How do I get started?', answer: '<p>Create an account and follow the three-step setup. It takes about five minutes.</p>' },
                { question: 'Can I change my plan later?', answer: '<p>Yes. You can move up or down at any time and only pay the difference.</p>' },
                { question: 'Is there a free trial?', answer: '<p>Every paid plan starts with 14 days free. No card is needed to try it.</p>' },
                { question: 'How do I reach support?', answer: '<p>Every plan includes email support. Larger plans add chat and a dedicated contact.</p>' },
              ],
            }),
          ],
        },
      ),
    ]),
  },

  // --- Team ----------------------------------------------------------------------
  {
    id: 'team-grid',
    title: 'Team grid',
    description: 'Four people with photo, name and role.',
    category: 'Team',
    icon: 'users',
    keywords: ['people', 'staff', 'about', 'members'],
    template: band('Team', [
      intro('Meet the team', 'The people you will be working with.'),
      tiles(4, [
        person('Sam Rivera', 'Product design'),
        person('Aiko Tanaka', 'Engineering'),
        person('Noah Becker', 'Customer success'),
        person('Lina Haddad', 'Operations'),
      ]),
    ]),
  },

  // --- Contact -------------------------------------------------------------------
  {
    id: 'contact',
    title: 'Contact',
    description: 'Contact details beside a form.',
    category: 'Contact',
    icon: 'mail',
    keywords: ['contact', 'form', 'address', 'email', 'phone'],
    template: band('Contact', [
      el(
        'columns',
        { layout: '1-1', gap: 56, align: 'start', stackOn: 'tablet' },
        {
          children: [
            box(
              [
                title('Get in touch'),
                lead('Tell us a little about what you need and we will reply within one working day.'),
                el('icon-list', {
                  icon: 'check',
                  layout: 'vertical',
                  iconSize: 20,
                  gap: 14,
                  items: [
                    { text: 'hello@example.com', icon: 'mail', link: { href: 'mailto:hello@example.com' } },
                    { text: '+1 (555) 010-0100', icon: 'phone', link: { href: 'tel:+15550100100' } },
                    { text: '100 Example Street, Springfield', icon: 'map-pin' },
                    { text: 'Monday to Friday, 9:00 to 17:00', icon: 'clock' },
                  ],
                }),
              ],
              { gap: 20 },
            ),
            panel([
              el('form', {
                formName: 'Contact',
                submitLabel: 'Send message',
                fields: [
                  { type: 'text', label: 'Name', required: true, width: 'half' },
                  { type: 'email', label: 'Email', required: true, width: 'half' },
                  { type: 'textarea', label: 'How can we help?', required: true, width: 'full' },
                ],
              }),
            ]),
          ],
        },
      ),
    ]),
  },

  // --- Footer --------------------------------------------------------------------
  {
    id: 'footer-columns',
    title: 'Footer with link columns',
    description: 'A short description of the site, three columns of links and a copyright line.',
    category: 'Footer',
    icon: 'panel-bottom',
    keywords: ['footer', 'links', 'sitemap', 'copyright'],
    template: band(
      'Footer',
      [
        el(
          'columns',
          { layout: '2-1-1-1', gap: 40, align: 'start', stackOn: 'mobile' },
          {
            // A node's own style outranks the widget's stacking rule, so the phone layout is spelled out too.
            style: {
              responsive: {
                tablet: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
                mobile: { gridTemplateColumns: 'minmax(0, 1fr)' },
              },
            },
            children: [
              box(
                [
                  title('Your company', 'h3'),
                  el(
                    'text',
                    { html: '<p>One sentence about what you do and who you do it for.</p>' },
                    { style: { base: { opacity: 0.75, maxWidth: '320px' } } },
                  ),
                  el('social-icons', {
                    size: 18,
                    shape: 'circle',
                    newTab: true,
                    items: [
                      { label: 'Website', icon: 'globe', link: { href: '#' } },
                      { label: 'Email', icon: 'mail', link: { href: '#' } },
                      { label: 'News feed', icon: 'rss', link: { href: '#' } },
                    ],
                  }),
                ],
                { gap: 16 },
              ),
              footerColumn('Product', ['Features', 'Pricing', 'Changelog']),
              footerColumn('Company', ['About', 'Careers', 'Contact']),
              footerColumn('Legal', ['Privacy', 'Terms', 'Imprint']),
            ],
          },
        ),
        el('divider', { line: 'solid', thickness: 1, width: 100, align: 'center', color: 'rgba(127, 127, 127, 0.35)' }),
        el(
          'text',
          { html: '<p>© Your company. All rights reserved.</p>' },
          { style: { base: { fontSize: '0.875rem', opacity: 0.7 } } },
        ),
      ],
      { tag: 'footer', gap: 32 },
      { base: { paddingTop: '64px', paddingBottom: '40px', borderTop: HAIRLINE } },
    ),
  },
];

/**
 * The whole built-in set as one plugin: every widget, the block library and
 * the extra palette categories.
 *
 * ```ts
 * const loom = defineLoom(withPlugins({}, [builtinPlugin, myPlugin]));
 * ```
 */
export const builtinPlugin = definePlugin({
  name: 'pageloom/builtin',
  widgets: builtinWidgets,
  blocks: builtinBlocks,
  categories: builtinCategories,
});
