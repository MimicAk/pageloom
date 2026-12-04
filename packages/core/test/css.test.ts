import { describe, expect, it } from 'vitest';
import {
  compileDocumentCss,
  compileStyle,
  createEmptyDocument,
  declarationsToCss,
  defineLoom,
  editableClass,
  nodeClass,
  sanitizeCss,
  widgetClass,
} from '@mimicak/pageloom-core';
import { config, n } from './helpers';

describe('class names', () => {
  it('builds classes from the configured prefix', () => {
    expect(nodeClass(config, 'abc123')).toBe('lm-n-abc123');
    expect(widgetClass(config, 'heading')).toBe('lm-w-heading');
    expect(widgetClass(config, 'app/product-card')).toBe('lm-w-app-product-card');
    expect(widgetClass(config, 'a b.c:d')).toBe('lm-w-a-b-c-d');
    expect(editableClass(config, 'hero.title')).toBe('lm-e-hero-title');

    const custom = defineLoom({ classPrefix: 'acme' });
    expect(nodeClass(custom, 'x')).toBe('acme-n-x');
    expect(widgetClass(custom, 'x')).toBe('acme-w-x');
    expect(editableClass(custom, 'x')).toBe('acme-e-x');
  });

  it('cannot produce a selector that leaves the class', () => {
    expect(nodeClass(config, 'a{}</style>')).toBe('lm-n-a-style-');
  });
});

describe('declarationsToCss', () => {
  it('converts names and adds px to numbers', () => {
    expect(declarationsToCss({ fontSize: 16, color: 'red', marginTop: 0, WebkitLineClamp: 3, msFlexAlign: 'center' })).toBe(
      'font-size:16px;color:red;margin-top:0;-webkit-line-clamp:3;-ms-flex-align:center',
    );
  });

  it('leaves unitless properties and custom properties alone', () => {
    expect(
      declarationsToCss({ opacity: 0.5, lineHeight: 1.4, zIndex: 10, fontWeight: 700, flexGrow: 1, order: 2, aspectRatio: 1.5, '--gap': 8, '--Brand_color': '#fff' }),
    ).toBe('opacity:0.5;line-height:1.4;z-index:10;font-weight:700;flex-grow:1;order:2;aspect-ratio:1.5;--gap:8;--Brand_color:#fff');
  });

  it('skips empty and invalid entries', () => {
    expect(
      declarationsToCss({ color: '', margin: '   ', width: Number.NaN, height: Infinity, 'bad name': 'x', 'a:b': 'x', '--': 'x', ok: 'yes', nope: null as never, flag: true as never }),
    ).toBe('ok:yes');
    expect(declarationsToCss({})).toBe('');
  });

  it('keeps legitimate complex values', () => {
    expect(
      declarationsToCss({
        backgroundImage: 'url("data:image/png;base64,AAAA")',
        fontFamily: '"Helvetica Neue", Arial',
        transform: 'translate(10px, 5%) rotate(3deg)',
        content: '"a;b}c"',
        width: 'calc(100% - (2 * 10px))',
      }),
    ).toBe(
      'background-image:url("data:image/png;base64,AAAA");font-family:"Helvetica Neue", Arial;transform:translate(10px, 5%) rotate(3deg);content:"a;b}c";width:calc(100% - (2 * 10px))',
    );
  });

  it('stops values from breaking out of the declaration', () => {
    expect(declarationsToCss({ color: 'red; background: url(//evil)' })).toBe('color:red');
    expect(declarationsToCss({ color: 'red} body{display:none' })).toBe('color:red');
    expect(declarationsToCss({ color: 'red{' })).toBe('');
    expect(declarationsToCss({ color: '"unclosed' })).toBe('');
    expect(declarationsToCss({ color: 'red /* x */ ' })).toBe('color:red');
    expect(declarationsToCss({ color: 'red /* unclosed' })).toBe('color:red');
    expect(declarationsToCss({ color: 'red\\' })).toBe('color:red');
    expect(declarationsToCss({ width: 'calc(1px + (2px' })).toBe('width:calc(1px + (2px))');
    expect(declarationsToCss({ color: 'red\n;x' })).toBe('color:red');
  });

  it('drops script-bearing values and style-element terminators', () => {
    expect(declarationsToCss({ width: 'expression(alert(1))' })).toBe('');
    expect(declarationsToCss({ width: 'e\\78pression(alert(1))' })).toBe('');
    expect(declarationsToCss({ backgroundImage: 'url(javascript:alert(1))' })).toBe('');
    expect(declarationsToCss({ backgroundImage: 'url( JaVaScRiPt :alert(1))' })).toBe('');
    const css = declarationsToCss({ content: '"</style><script>alert(1)</script>"' });
    expect(css.toLowerCase()).not.toContain('</style');
    expect(css).not.toContain('</script');
  });
});

describe('compileStyle', () => {
  it('writes base, hover and media queries, widest first', () => {
    const css = compileStyle(config, '.x', {
      base: { color: 'red', fontSize: 20 },
      hover: { color: 'blue' },
      responsive: { mobile: { fontSize: 12 }, tablet: { fontSize: 16 } },
    });
    expect(css.split('\n')).toEqual([
      '.x{color:red;font-size:20px}',
      '.x:hover{color:blue}',
      '@media (max-width:1024px){.x{font-size:16px}}',
      '@media (max-width:640px){.x{font-size:12px}}',
    ]);
  });

  it('orders by maxWidth, not by declaration order of the breakpoints', () => {
    const shuffled = defineLoom({
      breakpoints: [
        { id: 'base', label: 'Base', previewWidth: 1400 },
        { id: 'phone', label: 'Phone', maxWidth: 480, previewWidth: 390 },
        { id: 'laptop', label: 'Laptop', maxWidth: 1366, previewWidth: 1280 },
        { id: 'tablet', label: 'Tablet', maxWidth: 900, previewWidth: 820 },
      ],
    });
    const css = compileStyle(shuffled, '.x', {
      responsive: { phone: { order: 1 }, tablet: { order: 2 }, laptop: { order: 3 }, unknown: { order: 4 } },
    });
    expect(css.match(/max-width:\d+/g)).toEqual(['max-width:1366', 'max-width:900', 'max-width:480']);
    expect(css).not.toContain('order:4');
  });

  it('merges declarations stored under the base breakpoint id into the base rule', () => {
    expect(compileStyle(config, '.x', { base: { color: 'red' }, responsive: { desktop: { margin: 4 } } })).toBe(
      '.x{color:red;margin:4px}',
    );
  });

  it('returns nothing for empty styles', () => {
    expect(compileStyle(config, '.x', undefined)).toBe('');
    expect(compileStyle(config, '.x', {})).toBe('');
    expect(compileStyle(config, '.x', { base: {}, hover: { color: '' }, responsive: { tablet: {} } })).toBe('');
  });
});

describe('sanitizeCss', () => {
  it('keeps ordinary CSS', () => {
    const css = '.a > .b::before { content: "}"; color: red; }\n@media (min-width: 10px) { .c { margin: 0 } }';
    expect(sanitizeCss(css)).toBe(css);
    expect(sanitizeCss(undefined)).toBe('');
    expect(sanitizeCss('   ')).toBe('');
  });

  it('cannot close the style element', () => {
    for (const payload of [
      '</style><script>alert(1)</script>',
      '.a{color:red}</STYLE ><img src=x onerror=alert(1)>',
      '.a::after{content:"</style><script>alert(1)</script>"}',
      '/* </style> */ .a{}',
      '<!-- .a{} --></style>',
    ]) {
      const out = sanitizeCss(payload);
      expect(out.toLowerCase()).not.toContain('</style');
      expect(out).not.toContain('</');
      expect(out).not.toContain('<!--');
    }
  });

  it('removes every @import, however it is spelled', () => {
    for (const payload of [
      '@import url("https://evil.example/x.css");',
      '@IMPORT "//evil.example/x.css" screen;',
      '@import url(https://evil.example/a;b.css);',
      '@\\69mport url(https://evil.example/x.css);',
      '@\\000069 mport "https://evil.example/x.css";',
      '@i\\mport "https://evil.example/x.css";',
      '.a{color:red} @import "https://evil.example/x.css"',
    ]) {
      const out = sanitizeCss(payload);
      expect(out).not.toContain('evil.example');
      expect(out.toLowerCase()).not.toContain('import');
    }
    expect(sanitizeCss('@import "a.css"; .a{color:red}')).toBe('.a{color:red}');
    expect(sanitizeCss('@media print{.a{color:red}} @font-face{font-family:x}')).toContain('@font-face');
  });

  it('closes what was left open so later rules survive', () => {
    expect(sanitizeCss('.a{color:red')).toBe('.a{color:red}');
    expect(sanitizeCss('@media print{.a{color:red}')).toBe('@media print{.a{color:red}}');
    expect(sanitizeCss('.a{color:red}} .b{}')).toBe('.a{color:red} .b{}');
    expect(sanitizeCss('.a{color:red} /* never closed .b{}')).toBe('.a{color:red}');
    expect(sanitizeCss('.a{content:"open}')).toBe('.a{content:"open}"}');
    expect(sanitizeCss('.a{color:red}\\')).toBe('.a{color:red}');
  });
});

describe('compileDocumentCss', () => {
  const build = () => {
    const document = createEmptyDocument('home');
    document.root = [
      n('a', 'container', {
        style: { base: { display: 'flex', gap: 16 }, hover: { opacity: 0.9 }, responsive: { mobile: { gap: 8 } } },
        children: [
          n('b', 'heading', {
            style: { base: { color: 'red' } },
            meta: { customCss: 'selector { outline: 1px solid } selector:hover > a { color: blue } .my-selector, .selector-x { top: 0 }' },
          }),
        ],
      }),
      n('c', 'heading', { meta: { hiddenOn: ['tablet'] } }),
      n('d', 'card', { slots: { header: [n('e', 'heading', { style: { base: { margin: 0 } } })] } }),
    ];
    document.regions = { side: [n('r', 'heading', { style: { base: { padding: 4 } }, meta: { hiddenOn: ['desktop', 'mobile'] } })] };
    document.overrides = {
      'hero.title': { style: { base: { fontSize: 40 }, responsive: { tablet: { fontSize: 30 } } }, meta: { hiddenOn: ['mobile'], customCss: 'selector{letter-spacing:1px}' } },
    };
    document.settings = { customCss: 'body { margin: 0 }' };
    return document;
  };

  it('emits every part in document order', () => {
    expect(compileDocumentCss(build(), config).split('\n')).toEqual([
      '.lm-n-a{display:flex;gap:16px}',
      '.lm-n-a:hover{opacity:0.9}',
      '@media (max-width:640px){.lm-n-a{gap:8px}}',
      '.lm-n-b{color:red}',
      '.lm-n-b { outline: 1px solid } .lm-n-b:hover > a { color: blue } .my-selector, .selector-x { top: 0 }',
      '@media (min-width:641px) and (max-width:1024px){.lm-n-c{display:none !important}}',
      '.lm-n-e{margin:0}',
      '.lm-n-r{padding:4px}',
      '@media (min-width:1025px){.lm-n-r{display:none !important}}',
      '@media (max-width:640px){.lm-n-r{display:none !important}}',
      '.lm-e-hero-title{font-size:40px}',
      '@media (max-width:1024px){.lm-e-hero-title{font-size:30px}}',
      '@media (max-width:640px){.lm-e-hero-title{display:none !important}}',
      '.lm-e-hero-title{letter-spacing:1px}',
      'body { margin: 0 }',
    ]);
  });

  it('follows the configured prefix and never hard-codes it', () => {
    const css = compileDocumentCss(build(), defineLoom({ classPrefix: 'acme' }));
    expect(css).toContain('.acme-n-a{');
    expect(css).toContain('.acme-e-hero-title{');
    expect(css).not.toMatch(/\.lm-/);
  });

  it('hides on every breakpoint when asked, and ignores unknown ids', () => {
    const document = createEmptyDocument('k');
    document.root = [n('x', 'heading', { meta: { hiddenOn: ['desktop', 'tablet', 'mobile', 'tv'] } })];
    expect(compileDocumentCss(document, config).split('\n')).toEqual([
      '@media (min-width:1025px){.lm-n-x{display:none !important}}',
      '@media (min-width:641px) and (max-width:1024px){.lm-n-x{display:none !important}}',
      '@media (max-width:640px){.lm-n-x{display:none !important}}',
    ]);
    const single = defineLoom({ breakpoints: [{ id: 'all', label: 'All', previewWidth: 1200 }] });
    document.root = [n('x', 'heading', { meta: { hiddenOn: ['all'] } })];
    expect(compileDocumentCss(document, single)).toBe('.lm-n-x{display:none !important}');
  });

  it('cannot be used to break out of the style element', () => {
    const document = createEmptyDocument('k');
    document.root = [
      n('x</style><script>alert(1)</script>', 'heading', {
        style: { base: { color: 'red;}</style><script>alert(2)</script>', content: '"</style>"' } },
        meta: { customCss: 'selector{}</style><script>alert(3)</script> @import url(https://evil.example/a.css);' },
      }),
    ];
    document.overrides = { 'e</style>': { style: { base: { color: '</style>' } } } };
    document.settings = { customCss: '</style><svg onload=alert(4)> @import "https://evil.example/b.css";' };
    const css = compileDocumentCss(document, config);
    expect(css.toLowerCase()).not.toContain('</style');
    expect(css).not.toContain('</');
    expect(css).not.toContain('evil.example');
  });

  it('returns an empty string for an empty document', () => {
    expect(compileDocumentCss(createEmptyDocument('k'), config)).toBe('');
  });
});
