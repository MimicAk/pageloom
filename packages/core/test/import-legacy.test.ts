import { describe, expect, it } from 'vitest';
import {
  compileDocumentCss,
  defineLoom,
  findNode,
  importLegacyBuilderData,
  validateDocument,
  walkDocument,
  type LoomNode,
} from '@mimicak/pageloom-core';

type Legacy = Record<string, unknown>;
const widget = (id: string, widgetType: string, settings: Legacy = {}): Legacy => ({ id, elType: 'widget', widgetType, settings, elements: [] });
const column = (id: string, size: number, elements: Legacy[], settings: Legacy = {}): Legacy => ({
  id,
  elType: 'column',
  settings: { _column_size: size, ...settings },
  elements,
});
const section = (id: string, elements: Legacy[], settings: Legacy = {}, extra: Legacy = {}): Legacy => ({ id, elType: 'section', settings, elements, ...extra });
const container = (id: string, elements: Legacy[], settings: Legacy = {}): Legacy => ({ id, elType: 'container', settings, elements });

const convert = (data: unknown) => importLegacyBuilderData(data, 'imported');
const only = (data: Legacy): LoomNode => {
  const { document } = convert([container('c0', [data], { content_width: 'full' })]);
  return document.root[0]!.children![0]!;
};

describe('importLegacyBuilderData: input shapes', () => {
  it('reads an element array, a JSON string, a template wrapper and a single element', () => {
    const elements = [container('c1', [widget('w1', 'heading', { title: 'Hi' })], { content_width: 'full' })];
    for (const data of [elements, JSON.stringify(elements), { content: elements, page_settings: [], version: '0.4', type: 'page' }, { elements }, elements[0]]) {
      const { document, warnings } = convert(data);
      expect(warnings).toEqual([]);
      expect(document.key).toBe('imported');
      expect(document.root).toHaveLength(1);
      expect(document.root[0]?.children?.[0]).toMatchObject({ id: 'w1', type: 'heading', props: { text: 'Hi', tag: 'h2' } });
    }
  });

  it('takes the title and page CSS from a template', () => {
    const { document } = convert({ title: 'Landing', content: [], page_settings: { post_title: 'Other', custom_css: 'body{margin:0}</style>' } });
    expect(document.title).toBe('Landing');
    expect(document.settings.customCss).toBe('body{margin:0}<\\/style>');
    expect(convert({ content: [], page_settings: { post_title: 'From settings' } }).document.title).toBe('From settings');
  });

  it('never throws on bad input', () => {
    for (const data of [null, undefined, 42, 'not json', {}, { content: 'x' }, [null, 5, 'x', {}, { elType: 'widget' }, { elType: 'section', elements: 'no' }]]) {
      const result = convert(data);
      expect(result.document.key).toBe('imported');
      expect(validateDocument(result.document).filter((issue) => issue.level === 'error')).toEqual([]);
    }
    expect(convert('not json').warnings).toEqual([{ message: 'The data is not valid JSON.' }]);
    expect(convert({}).warnings).toHaveLength(1);
  });

  it('produces valid, unique ids', () => {
    const { document } = convert([
      container('7f3a9c1', [widget('7f3a9c1', 'heading'), widget('', 'heading'), widget('AB-12', 'heading'), { elType: 'widget', widgetType: 'heading' }], { content_width: 'full' }),
      container('7f3a9c1', [], { content_width: 'full' }),
    ]);
    const seen: string[] = [];
    walkDocument(document, (node) => void seen.push(node.id));
    expect(seen[0]).toBe('n7f3a9c1');
    expect(seen).toContain('ab12');
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.every((id) => /^[a-z][a-z0-9]*$/.test(id))).toBe(true);
    expect(validateDocument(document)).toEqual([]);
  });
});

describe('importLegacyBuilderData: layout', () => {
  it('turns a boxed section with columns into nested flex containers', () => {
    const { document, warnings } = convert([
      section(
        's1',
        [
          column('c1', 33.333, [widget('w1', 'heading', { title: 'Left' })], { _inline_size: 40, _inline_size_tablet: 50 }),
          column('c2', 66.666, [], { content_position: 'center', align: 'flex-end', space_between_widgets: 10 }),
        ],
        {
          content_width: { unit: 'px', size: 960 },
          gap: 'wide',
          background_background: 'classic',
          background_color: '#f5f5f5',
          padding: { unit: 'px', top: '60', right: '20', bottom: '60', left: '20', isLinked: false },
          padding_mobile: { unit: 'px', top: '30', right: '10', bottom: '30', left: '10', isLinked: false },
          height: 'min-height',
          custom_height: { unit: 'vh', size: 50 },
          column_position: 'middle',
          html_tag: 'header',
        },
      ),
    ]);
    expect(warnings).toEqual([]);
    const outer = document.root[0]!;
    expect(outer).toMatchObject({ id: 's1', type: 'container', props: { tag: 'header' } });
    expect(outer.style).toEqual({
      base: { padding: '60px 20px', backgroundColor: '#f5f5f5', minHeight: '50vh', display: 'flex', flexDirection: 'column' },
      responsive: { mobile: { padding: '30px 10px' } },
    });
    const row = outer.children![0]!;
    expect(row).toMatchObject({ id: 's1i', type: 'container', props: {} });
    expect(row.style).toEqual({
      base: { display: 'flex', flexDirection: 'row', gap: '40px', alignItems: 'center', width: '100%', maxWidth: '960px', marginLeft: 'auto', marginRight: 'auto', flexGrow: 1 },
      responsive: { mobile: { flexDirection: 'column' } },
    });
    const [left, right] = row.children!;
    expect(left!.style).toEqual({
      base: { display: 'flex', flexDirection: 'column', minWidth: 0, width: '40%', gap: '20px' },
      responsive: { tablet: { width: '50%' }, mobile: { width: '100%' } },
    });
    expect(left!.children).toHaveLength(1);
    expect(right!.style?.base).toEqual({ display: 'flex', flexDirection: 'column', minWidth: 0, width: '66.666%', gap: '10px', justifyContent: 'center', alignItems: 'flex-end' });
    expect(right!.children).toEqual([]);
  });

  it('keeps full-width and inner sections as a single row container', () => {
    const { document } = convert([
      section('s1', [column('c1', 100, [section('s2', [column('c2', 50, []), column('c3', 50, [])], { gap: 'no' }, { isInner: true })])], { layout: 'full_width' }),
    ]);
    const outer = document.root[0]!;
    expect(outer.style?.base).toEqual({ display: 'flex', flexDirection: 'row', gap: '20px', width: '100%' });
    expect(outer.style?.responsive).toEqual({ mobile: { flexDirection: 'column' } });
    const inner = findNode(document, 's2')!.node;
    expect(inner.style?.base).toMatchObject({ flexDirection: 'row', gap: '0' });
    expect(inner.children).toHaveLength(2);
    expect(findNode(document, 's2i')).toBeNull();
  });

  it('maps flex containers, boxed and full', () => {
    const { document } = convert([
      container(
        'k1',
        [
          container('k2', [], {
            content_width: 'full',
            flex_direction: 'row',
            flex_direction_mobile: 'column',
            flex_justify_content: 'space-between',
            flex_align_items: 'center',
            flex_wrap: 'wrap',
            flex_gap: { unit: 'px', size: 30, column: '30', row: '10' },
            flex_gap_tablet: { unit: 'px', size: 12, column: '12', row: '12' },
            width: { unit: '%', size: 50 },
            width_mobile: { unit: '%', size: 100 },
            min_height: { unit: 'px', size: 300 },
            border_border: 'solid',
            border_width: { unit: 'px', top: '1', right: '1', bottom: '1', left: '1' },
            border_color: '#ddd',
            border_radius: { unit: 'px', top: '8', right: '8', bottom: '0', left: '0' },
            box_shadow_box_shadow_type: 'yes',
            box_shadow_box_shadow: { horizontal: 0, vertical: 4, blur: 12, spread: 0, color: 'rgba(0,0,0,0.2)' },
            z_index: 5,
          }),
        ],
        { boxed_width: { unit: 'px', size: 1200 }, background_background: 'gradient', background_color: '#000', background_color_b: '#fff', background_gradient_angle: { unit: 'deg', size: 90 } },
      ),
    ]);
    const outer = document.root[0]!;
    expect(outer.style?.base).toEqual({ backgroundImage: 'linear-gradient(90deg, #000 0%, #fff 100%)', width: '100%', display: 'flex', flexDirection: 'column' });
    const inner = outer.children![0]!;
    expect(inner.id).toBe('k1i');
    expect(inner.style?.base).toEqual({ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', maxWidth: '1200px', marginLeft: 'auto', marginRight: 'auto' });
    expect(inner.children![0]!.style).toEqual({
      base: {
        borderStyle: 'solid',
        borderWidth: '1px',
        borderColor: '#ddd',
        borderRadius: '8px 8px 0 0',
        boxShadow: '0 4px 12px 0 rgba(0,0,0,0.2)',
        zIndex: 5,
        minHeight: '300px',
        width: '50%',
        display: 'flex',
        flexDirection: 'row',
        gap: '10px 30px',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
      },
      responsive: { tablet: { gap: '12px' }, mobile: { width: '100%', flexDirection: 'column' } },
    });
  });

  it('maps grid containers and background images', () => {
    const node = only(
      container('g1', [], {
        content_width: 'full',
        container_type: 'grid',
        grid_columns_grid: { unit: 'fr', size: 3 },
        grid_columns_grid_mobile: { unit: 'fr', size: 1 },
        grid_rows_grid: { unit: 'custom', size: 'auto 1fr' },
        grid_gaps: { unit: 'px', column: '16', row: '24' },
        background_background: 'classic',
        background_image: { url: 'https://example.com/bg.jpg', id: 12 },
        background_position: 'center center',
        background_size: 'cover',
        background_repeat: 'no-repeat',
        background_hover_background: 'classic',
        background_hover_color: '#111',
      }),
    );
    expect(node.style).toEqual({
      base: {
        backgroundImage: 'url("https://example.com/bg.jpg")',
        backgroundPosition: 'center center',
        backgroundSize: 'cover',
        backgroundRepeat: 'no-repeat',
        width: '100%',
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gridTemplateRows: 'auto 1fr',
        gap: '24px 16px',
      },
      hover: { backgroundColor: '#111' },
      responsive: { mobile: { gridTemplateColumns: 'repeat(1, 1fr)' } },
    });
  });

  it('carries classes, id, visibility and custom CSS, without the old builder names', () => {
    const node = only(
      widget('w1', 'heading', {
        title: 'x',
        _css_classes: 'hero-title elementor-hidden-phone  e-con-thing inqb-x big',
        _element_id: 'top',
        hide_tablet: 'hidden-tablet',
        hide_mobile: 'hidden-mobile',
        hide_desktop: '',
        custom_css: 'selector { color: red }',
        _margin: { unit: 'px', top: '0', right: '0', bottom: '24', left: '0' },
        _padding: { unit: 'em', top: '1', right: '1', bottom: '1', left: '1' },
        _padding_mobile: { unit: 'px', top: '', right: '', bottom: '', left: '' },
        _background_background: 'classic',
        _background_color: '#eee',
        _z_index: '3',
      }),
    );
    expect(node.meta).toEqual({ className: 'hero-title big', htmlId: 'top', hiddenOn: ['tablet', 'mobile'], customCss: 'selector { color: red }' });
    expect(node.style?.base).toEqual({ margin: '0 0 24px 0', padding: '1em', backgroundColor: '#eee', zIndex: 3 });
    expect(node.style?.responsive).toBeUndefined();
  });
});

describe('importLegacyBuilderData: widgets', () => {
  it('maps headings with typography, colour, alignment and link', () => {
    const node = only(
      widget('w1', 'heading', {
        title: 'Hello <span>world</span><script>alert(1)</script>',
        header_size: 'h1',
        align: 'center',
        align_tablet: 'left',
        align_mobile: 'justify',
        title_color: '#112233',
        link: { url: 'https://example.com/', is_external: 'on', nofollow: 'on' },
        typography_typography: 'custom',
        typography_font_family: 'Poppins',
        typography_font_size: { unit: 'px', size: 48 },
        typography_font_size_tablet: { unit: 'px', size: 36 },
        typography_font_size_mobile: { unit: 'rem', size: 1.75 },
        typography_font_weight: '700',
        typography_text_transform: 'uppercase',
        typography_font_style: 'italic',
        typography_text_decoration: 'underline',
        typography_line_height: { unit: 'em', size: 1.2 },
        typography_line_height_mobile: { unit: 'px', size: 30 },
        typography_letter_spacing: { unit: 'px', size: -0.5 },
      }),
    );
    expect(node.type).toBe('heading');
    expect(node.props).toEqual({
      text: 'Hello <span>world</span>',
      tag: 'h1',
      link: { href: 'https://example.com/', target: '_blank', rel: 'nofollow' },
    });
    expect(node.style).toEqual({
      base: {
        textAlign: 'center',
        color: '#112233',
        fontFamily: 'Poppins',
        fontWeight: '700',
        fontStyle: 'italic',
        textTransform: 'uppercase',
        textDecoration: 'underline',
        fontSize: '48px',
        letterSpacing: '-0.5px',
        lineHeight: '1.2',
      },
      responsive: { tablet: { textAlign: 'left', fontSize: '36px' }, mobile: { textAlign: 'justify', fontSize: '1.75rem', lineHeight: '30px' } },
    });
  });

  it('ignores typography that is not switched on and keeps plain text plain', () => {
    const node = only(widget('w1', 'heading', { title: 'Tom & Jerry', typography_font_size: { unit: 'px', size: 48 }, link: { url: 'javascript:alert(1)' }, header_size: 'marquee' }));
    expect(node.props).toEqual({ text: 'Tom & Jerry', tag: 'h2' });
    expect(node.style).toBeUndefined();
  });

  it('maps the text editor and sanitises its HTML', () => {
    const node = only(widget('w1', 'text-editor', { editor: '<p onclick="x()">Hi <a href="javascript:alert(1)">there</a></p><script>alert(1)</script>', text_color: '#333', align: 'right' }));
    expect(node).toMatchObject({ type: 'text', props: { html: '<p>Hi <a>there</a></p>' }, style: { base: { textAlign: 'right', color: '#333' } } });
  });

  it('maps images', () => {
    const node = only(
      widget('w1', 'image', {
        image: { url: 'https://example.com/a.jpg', id: 42, alt: 'A photo', source: 'library' },
        align: 'center',
        align_mobile: 'left',
        width: { unit: '%', size: 60 },
        width_mobile: { unit: '%', size: 100 },
        image_border_radius: { unit: 'px', top: '12', right: '12', bottom: '12', left: '12' },
        caption_source: 'custom',
        caption: 'Caption',
        link_to: 'custom',
        link: { url: '/more', is_external: '', nofollow: '' },
      }),
    );
    expect(node.type).toBe('image');
    expect(node.props).toEqual({ image: { url: 'https://example.com/a.jpg', alt: 'A photo', id: '42' }, caption: 'Caption', link: { href: '/more' } });
    expect(node.style).toEqual({
      base: { alignSelf: 'center', width: '60%', borderRadius: '12px', overflow: 'hidden' },
      responsive: { mobile: { alignSelf: 'flex-start', width: '100%' } },
    });
    expect(only(widget('w2', 'image', { image: { url: '/a.png' }, link_to: 'file' })).props).toEqual({ image: { url: '/a.png' }, link: { href: '/a.png' } });
    expect(only(widget('w3', 'image', { image: { url: 'javascript:alert(1)' }, caption: 'not custom' })).props).toEqual({ image: { url: '' } });
  });

  it('maps buttons', () => {
    const node = only(
      widget('w1', 'button', {
        text: 'Buy now',
        link: { url: 'https://shop.example.com', is_external: 'on' },
        align: 'right',
        align_mobile: 'justify',
        button_text_color: '#fff',
        background_color: '#e63946',
        hover_color: '#000',
        button_background_hover_color: '#ffd166',
        border_radius: { unit: 'px', top: '4', right: '4', bottom: '4', left: '4' },
        text_padding: { unit: 'px', top: '12', right: '24', bottom: '12', left: '24' },
        typography_typography: 'custom',
        typography_font_weight: '600',
        selected_icon: { value: 'fas fa-shopping-cart', library: 'fa-solid' },
        icon_align: 'right',
      }),
    );
    expect(node.type).toBe('button');
    expect(node.props).toEqual({ text: 'Buy now', link: { href: 'https://shop.example.com', target: '_blank' }, icon: 'shopping-cart', iconPosition: 'end' });
    expect(node.style).toEqual({
      base: { alignSelf: 'flex-end', color: '#fff', backgroundColor: '#e63946', fontWeight: '600', borderRadius: '4px', padding: '12px 24px' },
      hover: { color: '#000', backgroundColor: '#ffd166' },
      responsive: { mobile: { alignSelf: 'stretch' } },
    });
  });

  it('maps spacers and dividers', () => {
    expect(only(widget('w1', 'spacer', { space: { unit: 'px', size: 80 }, space_mobile: { unit: 'px', size: 40 } }))).toMatchObject({
      type: 'spacer',
      props: {},
      style: { base: { height: '80px' }, responsive: { mobile: { height: '40px' } } },
    });
    expect(only(widget('w2', 'spacer')).style).toEqual({ base: { height: '50px' } });
    expect(only(widget('w3', 'divider', { style: 'dashed', weight: { unit: 'px', size: 2 }, color: '#ccc', width: { unit: '%', size: 50 }, gap: { unit: 'px', size: 30 }, align: 'center' }))).toMatchObject({
      type: 'divider',
      props: {},
      style: { base: { borderTopStyle: 'dashed', borderTopWidth: '2px', borderTopColor: '#ccc', width: '50%', marginTop: '30px', marginBottom: '30px', alignSelf: 'center' } },
    });
    expect(only(widget('w4', 'divider')).style?.base).toEqual({ borderTopStyle: 'solid', borderTopWidth: '1px', width: '100%', marginTop: '15px', marginBottom: '15px' });
  });

  it('maps videos', () => {
    expect(only(widget('w1', 'video', { youtube_url: 'https://www.youtube.com/watch?v=abc', autoplay: 'yes', mute: 'yes', loop: '', controls: 'yes', aspect_ratio: '169' }))).toMatchObject({
      type: 'video',
      props: { source: 'youtube', url: 'https://www.youtube.com/watch?v=abc', autoplay: true, muted: true, loop: false, controls: true },
      style: { base: { aspectRatio: '16 / 9' } },
    });
    expect(only(widget('w2', 'video', { video_type: 'vimeo', vimeo_url: 'https://vimeo.com/1', controls: '', aspect_ratio: '43' })).props).toMatchObject({ source: 'vimeo', url: 'https://vimeo.com/1', controls: false });
    expect(only(widget('w3', 'video', { video_type: 'hosted', hosted_url: { url: '/media/a.mp4', id: 9 } })).props).toMatchObject({ source: 'file', url: '/media/a.mp4', controls: true });
    expect(only(widget('w4', 'video', { video_type: 'hosted', insert_url: 'yes', external_url: { url: 'https://cdn.example.com/a.mp4' } })).props.url).toBe('https://cdn.example.com/a.mp4');
    expect(only(widget('w5', 'video', { video_type: 'dailymotion' })).type).toBe('html');
  });

  it('maps icons and icon boxes', () => {
    expect(only(widget('w1', 'icon', { selected_icon: { value: 'fas fa-envelope', library: 'fa-solid' }, primary_color: '#0af', size: { unit: 'px', size: 40 }, size_mobile: { unit: 'px', size: 28 }, align: 'center', link: { url: 'mailto:a@example.com' } }))).toMatchObject({
      type: 'icon',
      props: { icon: 'mail', link: { href: 'mailto:a@example.com' } },
      style: { base: { color: '#0af', fontSize: '40px', alignSelf: 'center' }, responsive: { mobile: { fontSize: '28px' } } },
    });
    expect(only(widget('w2', 'icon', { selected_icon: { value: 'far fa-star' } })).props.icon).toBe('star');
    expect(only(widget('w3', 'icon', { selected_icon: { value: { url: '/custom.svg', id: 3 }, library: 'svg' } })).props.icon).toBe('star');
    expect(only(widget('w4', 'icon-box', { selected_icon: { value: 'fas fa-rocket' }, title_text: 'Fast', description_text: 'Really <b>fast</b><img src=x onerror=alert(1)>', title_size: 'h4', position: 'left', text_align: 'center', link: { url: '/speed' } }))).toMatchObject({
      type: 'icon-box',
      props: { icon: 'rocket', title: 'Fast', text: 'Really <b>fast</b><img src="x">', titleTag: 'h4', link: { href: '/speed' }, iconPosition: 'start' },
      style: { base: { textAlign: 'center' } },
    });
    expect(only(widget('w5', 'icon-box', {})).props).toEqual({ icon: 'star', title: '', text: '', titleTag: 'h3', iconPosition: 'top' });
  });

  it('maps html, tabs, accordions and galleries', () => {
    expect(only(widget('w1', 'html', { html: '<div class="x"><script>track()</script></div>' })).props).toEqual({ html: '<div class="x"><script>track()</script></div>' });
    const tabs = [
      { _id: 'a1', tab_title: 'First', tab_content: '<p>One</p><script>x</script>' },
      { _id: 'a2', tab_title: 'Second', tab_content: 'Two' },
      'junk',
    ];
    const items = [{ title: 'First', content: '<p>One</p>' }, { title: 'Second', content: 'Two' }];
    expect(only(widget('w2', 'tabs', { tabs }))).toMatchObject({ type: 'tabs', props: { items } });
    expect(only(widget('w3', 'accordion', { tabs }))).toMatchObject({ type: 'accordion', props: { items } });
    expect(only(widget('w4', 'toggle', { tabs }))).toMatchObject({ type: 'accordion', props: { items } });
    expect(only(widget('w5', 'tabs', {})).props).toEqual({ items: [] });
    expect(only(widget('w6', 'image-gallery', { wp_gallery: [{ id: 1, url: 'https://example.com/1.jpg' }, { id: 2, url: 'javascript:alert(1)' }, { id: 3, url: '/3.jpg' }], gallery_columns: '3', gallery_link: 'none' }))).toMatchObject({
      type: 'gallery',
      props: { images: [{ url: 'https://example.com/1.jpg', id: '1' }, { url: '/3.jpg', id: '3' }], columns: 3, link: 'none' },
    });
    expect(only(widget('w7', 'image-gallery', {})).props).toEqual({ images: [], columns: 4, link: 'file' });
  });

  it('replaces unknown widgets with a placeholder and a warning', () => {
    const { document, warnings } = convert([
      container('c1', [widget('w1', 'eael-creative-button', { creative_button_text: 'EA button' }), widget('w2', 'form<script>'), { id: 'w3', elType: 'widget', settings: {} }], { content_width: 'full' }),
      { id: 'x1', elType: 'mystery', elements: [widget('w4', 'heading', { title: 'Kept' })] },
      { id: 'x2', elType: 'mystery' },
    ]);
    expect(document.root[0]!.children).toMatchObject([
      { id: 'w1', type: 'html', props: { html: '<p><em>Unsupported widget: eael-creative-button</em></p>' }, meta: { label: 'Unsupported: eael-creative-button' } },
      { id: 'w2', type: 'html', props: { html: '<p><em>Unsupported widget: form&lt;script&gt;</em></p>' } },
      { id: 'w3', type: 'html', meta: { label: 'Unsupported: unknown' } },
    ]);
    expect(document.root[1]).toMatchObject({ id: 'w4', type: 'heading' });
    expect(warnings).toEqual([
      { elementId: 'w1', widgetType: 'eael-creative-button', message: expect.stringContaining('eael-creative-button') },
      { elementId: 'w2', widgetType: 'form<script>', message: expect.any(String) },
      { elementId: 'w3', widgetType: 'unknown', message: expect.any(String) },
      { elementId: 'x1', message: expect.stringContaining('replaced by its content') },
      { elementId: 'x2', message: expect.stringContaining('skipped') },
    ]);
  });

  it('warns once about global styles and dynamic values', () => {
    const { warnings } = convert([
      container('c1', [
        widget('w1', 'heading', { title: 'a', __globals__: { title_color: 'globals/colors?id=primary' } }),
        widget('w2', 'heading', { title: 'b', __globals__: { title_color: 'globals/colors?id=accent', typography_typography: '' }, __dynamic__: { title: '[tag id="1"]' } }),
        widget('w3', 'heading', { title: 'c', __globals__: { title_color: '' }, __dynamic__: {} }),
      ], { content_width: 'full' }),
    ]);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.message).toMatch(/Global colours/);
    expect(warnings[1]?.message).toMatch(/Dynamic values/);
  });
});

describe('importLegacyBuilderData: a whole page', () => {
  const page = {
    title: 'Home',
    type: 'page',
    version: '0.4',
    page_settings: { custom_css: '.elementor-heading-title{color:red}' },
    content: [
      section('1a2b3c4', [
        column('2b3c4d5', 50, [
          widget('3c4d5e6', 'heading', { title: 'Welcome', align: 'center', _css_classes: 'elementor-animation-grow hero' }),
          widget('4d5e6f7', 'text-editor', { editor: '<p class="elementor-text">Intro</p>' }),
          widget('5e6f7a8', 'button', { text: 'Go', link: { url: '/go' } }),
        ]),
        column('6f7a8b9', 50, [widget('7a8b9c0', 'image', { image: { url: '/hero.jpg', id: 5 } }), widget('8b9c0d1', 'inq-dep-probe', { text: 'probe ok' })]),
      ]),
      container('9c0d1e2', [widget('ad1e2f3', 'spacer'), widget('be2f3a4', 'divider'), widget('cf3a4b5', 'tabs', { tabs: [{ tab_title: 'T', tab_content: 'C' }] })]),
    ],
  };

  it('imports into a sound document that compiles to CSS', () => {
    const { document, warnings } = convert(page);
    expect(document.title).toBe('Home');
    expect(warnings).toEqual([
      { message: expect.stringContaining('custom CSS') },
      { elementId: '8b9c0d1', widgetType: 'inq-dep-probe', message: expect.any(String) },
    ]);
    expect(validateDocument(document)).toEqual([]);

    const types: string[] = [];
    walkDocument(document, (node) => void types.push(node.type));
    expect(types).toEqual(['container', 'container', 'container', 'heading', 'text', 'button', 'container', 'image', 'html', 'container', 'container', 'spacer', 'divider', 'tabs']);

    const css = compileDocumentCss(document, defineLoom());
    expect(css).toContain('.lm-n-n1a2b3c4i{display:flex;flex-direction:row;gap:20px;width:100%;max-width:1140px;margin-left:auto;margin-right:auto}');
    expect(css).toContain('@media (max-width:640px){.lm-n-n1a2b3c4i{flex-direction:column}}');
    expect(css).toContain('.lm-n-n3c4d5e6{text-align:center}');
  });

  it('emits nothing named after the old builder in the tree', () => {
    const { document } = convert(page);
    const { settings, ...tree } = document;
    expect(settings.customCss).toBe('.elementor-heading-title{color:red}');
    expect(JSON.stringify(tree)).not.toMatch(/elementor|e-con|inqb|elType|widgetType/i);
    expect(findNode(document, 'n3c4d5e6')?.node.meta).toEqual({ className: 'hero' });
    expect(findNode(document, 'n4d5e6f7')?.node.props.html).toBe('<p>Intro</p>');
  });
});
