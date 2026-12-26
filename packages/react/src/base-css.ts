import type { LoomConfig } from '@mimicak/pageloom-core';
import {
  EXTRA_NARROW,
  EXTRA_PER_BREAKPOINT,
  EXTRA_REDUCED_MOTION,
  EXTRA_TEMPLATE,
  EXTRA_WIDE,
} from './base-css-extra';

/**
 * The stylesheet of the built-in widgets, written with two tokens:
 * `{w}` = `<prefix>-w-` (widget classes) and `{p}` = `<prefix>-` (everything else).
 *
 * Every selector sits inside `:where()`, so the rules have no specificity: a
 * node's own styles, the host's stylesheet and plain element selectors all win
 * without `!important`. Fonts and colours are inherited from the host page.
 */
const TEMPLATE = `
:where(.{p}root){display:flow-root}
:where([data-{p}region]:empty){display:none}
:where([data-{p}empty]){box-sizing:border-box;min-height:56px;min-width:56px;flex:1 1 auto}
:where(.{p}missing,.{p}error){box-sizing:border-box;padding:12px 16px;border:1px dashed currentColor;border-radius:4px;font-size:.875em;opacity:.8}
:where(.{p}sr){position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}

:where(.{w}container){box-sizing:border-box;display:flex;flex-direction:var(--{p}c-dir,column);flex-wrap:var(--{p}c-wrap,nowrap);justify-content:var(--{p}c-justify,flex-start);align-items:var(--{p}c-align,stretch);gap:var(--{p}c-gap,0px);min-width:0;color:inherit;text-decoration:none}
:where(.{w}container--boxed){display:block}
:where(.{w}container__inner){box-sizing:border-box;display:flex;flex-direction:var(--{p}c-dir,column);flex-wrap:var(--{p}c-wrap,nowrap);justify-content:var(--{p}c-justify,flex-start);align-items:var(--{p}c-align,stretch);gap:var(--{p}c-gap,0px);width:100%;max-width:var(--{p}c-max,1140px);margin-inline:auto}

:where(.{w}grid){box-sizing:border-box;display:grid;grid-template-columns:repeat(var(--{p}g-cols,3),minmax(0,1fr));gap:var(--{p}g-gap,0px);min-width:0}

:where(.{w}spacer){height:var(--{p}s-height,40px)}

:where(.{w}divider){box-sizing:border-box;width:var(--{p}d-width,100%);height:0;margin-block:0;margin-inline:auto;border:0;border-top:var(--{p}d-thickness,1px) var(--{p}d-line,solid) var(--{p}d-color,currentColor)}
:where(.{w}divider--start){margin-inline:0 auto}
:where(.{w}divider--end){margin-inline:auto 0}

:where(.{w}heading){margin-block:0;overflow-wrap:break-word}
:where(.{w}heading__link){color:inherit;text-decoration:inherit}

:where(.{w}text){overflow-wrap:break-word}
:where(.{w}text) > :where(:first-child){margin-top:0}
:where(.{w}text) > :where(:last-child){margin-bottom:0}

:where(.{w}image){margin:0;max-width:100%}
:where(.{w}image__img){display:block;max-width:100%;width:var(--{p}img-w,auto);height:var(--{p}img-h,auto);aspect-ratio:var(--{p}img-ratio,auto);object-fit:var(--{p}img-fit,fill)}
:where(.{w}image--cover,.{w}image--contain) :where(.{w}image__img){width:var(--{p}img-w,100%);height:var(--{p}img-h,100%)}
:where(.{w}image--cover) :where(.{w}image__img){object-fit:var(--{p}img-fit,cover)}
:where(.{w}image--contain) :where(.{w}image__img){object-fit:var(--{p}img-fit,contain)}
:where(.{w}image__link){display:block;height:100%}
:where(.{w}image__caption){margin-top:.5em;font-size:.875em;opacity:.8}
:where(.{w}image__placeholder,.{w}video__placeholder,.{w}gallery__placeholder,.{w}carousel__placeholder){display:flex;align-items:center;justify-content:center;gap:.5em;box-sizing:border-box;min-height:120px;width:100%;border:1px dashed currentColor;border-radius:4px;opacity:.6}

:where(.{w}button){box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:.5em;align-self:flex-start;padding:.65em 1.4em;border:1px solid transparent;border-radius:4px;font:inherit;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer;background:transparent;color:inherit;transition:opacity .15s ease}
:where(.{w}button--solid){background:var(--{p}accent,#1f2937);border-color:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff)}
:where(.{w}button--outline){border-color:currentColor}
:where(.{w}button--sm){padding:.4em .9em;font-size:.875em}
:where(.{w}button--lg){padding:.85em 1.9em;font-size:1.125em}
:where(.{w}button--full){display:flex;width:100%;align-self:stretch}
:where(.{w}button):hover{opacity:.85}
:where(.{w}button):focus-visible{outline:2px solid currentColor;outline-offset:2px}
:where(.{w}button__icon){flex:none}

:where(.{w}icon){display:inline-flex;align-self:flex-start;font-size:var(--{p}i-size,48px);line-height:1;color:var(--{p}i-color,inherit);text-decoration:none}

:where(.{w}icon-box){display:flex;flex-direction:column;gap:.75em}
:where(.{w}icon-box--start){flex-direction:row;align-items:flex-start}
:where(.{w}icon-box--end){flex-direction:row-reverse;align-items:flex-start}
:where(.{w}icon-box__icon){display:inline-flex;flex:none;font-size:var(--{p}ib-size,40px);line-height:1}
:where(.{w}icon-box__body){min-width:0}
:where(.{w}icon-box__title){margin:0 0 .35em;font-size:1.25em}
:where(.{w}icon-box__link){color:inherit;text-decoration:inherit}
:where(.{w}icon-box__text) > :where(:first-child){margin-top:0}
:where(.{w}icon-box__text) > :where(:last-child){margin-bottom:0}

:where(.{w}alert){box-sizing:border-box;display:flex;align-items:flex-start;gap:.75em;padding:.9em 1.1em;border:1px solid var(--{p}al-color,currentColor);border-inline-start-width:4px;border-radius:4px}
:where(.{w}alert--info){--{p}al-color:#2563eb}
:where(.{w}alert--success){--{p}al-color:#15803d}
:where(.{w}alert--warning){--{p}al-color:#b45309}
:where(.{w}alert--danger){--{p}al-color:#b91c1c}
:where(.{w}alert__icon){display:inline-flex;flex:none;font-size:1.25em;line-height:1.2;color:var(--{p}al-color,currentColor)}
:where(.{w}alert__body){flex:1 1 auto;min-width:0}
:where(.{w}alert__title){display:block}
:where(.{w}alert__text){white-space:pre-line}
:where(.{w}alert__close){display:inline-flex;flex:none;padding:.25em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}
:where(.{w}alert__close):focus-visible{outline:2px solid currentColor;outline-offset:1px}

:where(.{w}testimonial){margin:0;display:flex;flex-direction:column;gap:1em}
:where(.{w}testimonial__quote){margin:0;font-size:1.125em;white-space:pre-line}
:where(.{w}testimonial__author){display:flex;align-items:center;gap:.75em}
:where(.{w}testimonial__avatar){width:48px;height:48px;border-radius:50%;object-fit:cover;flex:none}
:where(.{w}testimonial__who){display:flex;flex-direction:column}
:where(.{w}testimonial__name){font-weight:600}
:where(.{w}testimonial__role){font-size:.875em;opacity:.75}
:where(.{w}testimonial__rating){display:flex;gap:.15em}
:where(.{w}testimonial__star){opacity:.25}
:where(.{w}testimonial__star--on){opacity:1;fill:currentColor}

:where(.{w}counter){display:flex;flex-direction:column;align-items:center;text-align:center;position:relative}
:where(.{w}counter__number){font-size:2.5em;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}
:where(.{w}counter__title){margin-top:.25em}

:where(.{w}progress__head){display:flex;justify-content:space-between;gap:1em;margin-bottom:.35em}
:where(.{w}progress__track){height:.6em;border-radius:999px;overflow:hidden;background:color-mix(in srgb,currentColor 15%,transparent)}
:where(.{w}progress__bar){width:var(--{p}p-value,0%);height:100%;border-radius:inherit;background:var(--{p}p-color,var(--{p}accent,currentColor))}

:where(.{w}social-icons){display:flex;flex-wrap:wrap;gap:.6em;margin:0;padding:0;list-style:none;font-size:var(--{p}si-size,20px)}
:where(.{w}social-icons__link){display:inline-flex;align-items:center;justify-content:center;color:inherit;text-decoration:none;line-height:1}
:where(.{w}social-icons--circle,.{w}social-icons--square) :where(.{w}social-icons__link){width:2.2em;height:2.2em;border:1px solid currentColor}
:where(.{w}social-icons--circle) :where(.{w}social-icons__link){border-radius:50%}
:where(.{w}social-icons--square) :where(.{w}social-icons__link){border-radius:4px}
:where(.{w}social-icons__link):focus-visible{outline:2px solid currentColor;outline-offset:2px}

:where(.{w}video){position:relative;aspect-ratio:var(--{p}v-ratio,16 / 9);width:100%;overflow:hidden}
:where(.{w}video__frame){position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:cover}
:where(.{w}video--editing) :where(.{w}video__frame){pointer-events:none}
:where(.{w}video__placeholder){position:absolute;inset:0;min-height:0}

:where(.{w}gallery){display:grid;grid-template-columns:repeat(var(--{p}ga-cols,3),minmax(0,1fr));gap:var(--{p}ga-gap,12px)}
:where(.{w}gallery__item){margin:0;min-width:0}
:where(.{w}gallery__open){display:block;width:100%;padding:0;border:0;background:transparent;font:inherit;color:inherit;cursor:zoom-in}
:where(.{w}gallery__open):focus-visible{outline:2px solid currentColor;outline-offset:2px}
:where(.{w}gallery__img){display:block;width:100%;height:auto;aspect-ratio:var(--{p}ga-ratio,auto);object-fit:cover}
:where(.{w}gallery__caption){margin-top:.35em;font-size:.875em;opacity:.8}
:where(.{w}gallery__placeholder){grid-column:1 / -1}
:where(.{w}gallery__lightbox){position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;padding:16px;background:rgba(0,0,0,.88);color:#fff}
:where(.{w}gallery__lightbox-figure){margin:0;display:flex;flex-direction:column;align-items:center;min-width:0;max-height:100%}
:where(.{w}gallery__lightbox-img){display:block;max-width:100%;max-height:calc(100vh - 96px);object-fit:contain}
:where(.{w}gallery__lightbox-caption){margin-top:.75em;text-align:center}
:where(.{w}gallery__lightbox-close,.{w}gallery__lightbox-nav){display:inline-flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:inherit;font-size:22px;cursor:pointer}
:where(.{w}gallery__lightbox-close){position:absolute;top:12px;inset-inline-end:12px}
:where(.{w}gallery__lightbox-close,.{w}gallery__lightbox-nav):focus-visible{outline:2px solid #fff;outline-offset:2px}

:where(.{w}carousel){position:relative}
:where(.{w}carousel__viewport){overflow:hidden;touch-action:pan-y}
:where(.{w}carousel__track){display:flex;transition:transform .4s ease}
:where(.{w}carousel__slide){position:relative;flex:0 0 100%;min-width:0;aspect-ratio:var(--{p}ca-ratio,auto)}
:where(.{w}carousel__link){display:block;height:100%;color:inherit;text-decoration:none}
:where(.{w}carousel__img){display:block;width:100%;height:100%;object-fit:cover;user-select:none}
:where(.{w}carousel__caption){position:absolute;inset-inline:0;bottom:0;display:flex;flex-direction:column;gap:.25em;padding:1.25em 1.5em 2.25em;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.65))}
:where(.{w}carousel__title){font-size:1.25em}
:where(.{w}carousel__arrow){position:absolute;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.45);color:#fff;font-size:20px;cursor:pointer}
:where(.{w}carousel__arrow--prev){inset-inline-start:10px}
:where(.{w}carousel__arrow--next){inset-inline-end:10px}
:where(.{w}carousel__arrow):disabled{opacity:.35;cursor:default}
:where(.{w}carousel__arrow,.{w}carousel__dot):focus-visible{outline:2px solid currentColor;outline-offset:2px}
:where(.{w}carousel__dots){position:absolute;inset-inline:0;bottom:10px;display:flex;justify-content:center;gap:8px}
:where(.{w}carousel__dot){width:10px;height:10px;padding:0;border:1px solid #fff;border-radius:50%;background:rgba(255,255,255,.35);cursor:pointer}
:where(.{w}carousel__dot--active){background:#fff}
:where(.{w}carousel__placeholder){flex:0 0 100%}

:where(.{w}tabs--vertical){display:flex;gap:1em;align-items:flex-start}
:where(.{w}tabs__list){display:flex;flex-wrap:wrap;gap:.25em;border-bottom:1px solid color-mix(in srgb,currentColor 25%,transparent)}
:where(.{w}tabs--vertical) :where(.{w}tabs__list){flex-direction:column;flex:none;border-bottom:0;border-inline-end:1px solid color-mix(in srgb,currentColor 25%,transparent)}
:where(.{w}tabs__tab){margin:0 0 -1px;padding:.6em 1em;border:0;border-bottom:2px solid transparent;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer;opacity:.7}
:where(.{w}tabs--vertical) :where(.{w}tabs__tab){margin:0 -1px 0 0;border-bottom:0;border-inline-end:2px solid transparent}
:where(.{w}tabs__tab--active){border-color:currentColor;opacity:1;font-weight:600}
:where(.{w}tabs__tab):focus-visible,:where(.{w}tabs__panel):focus-visible{outline:2px solid currentColor;outline-offset:-2px}
:where(.{w}tabs__panel){flex:1 1 auto;min-width:0;padding:1em 0}
:where(.{w}tabs--vertical) :where(.{w}tabs__panel){padding:0}
:where(.{w}tabs__panel[hidden]){display:none}
:where(.{w}tabs__panel,.{w}accordion__panel) > :where(:first-child){margin-top:0}
:where(.{w}tabs__panel,.{w}accordion__panel) > :where(:last-child){margin-bottom:0}

:where(.{w}accordion__item){border-bottom:1px solid color-mix(in srgb,currentColor 25%,transparent)}
:where(.{w}accordion__heading){margin:0;font-size:inherit}
:where(.{w}accordion__button){display:flex;align-items:center;justify-content:space-between;gap:1em;width:100%;padding:.9em 0;border:0;background:transparent;color:inherit;font:inherit;font-weight:600;text-align:start;cursor:pointer}
:where(.{w}accordion__button):focus-visible{outline:2px solid currentColor;outline-offset:2px}
:where(.{w}accordion__chevron){flex:none;transition:transform .2s ease}
:where(.{w}accordion__item--open) :where(.{w}accordion__chevron){transform:rotate(180deg)}
:where(.{w}accordion__panel){padding:0 0 1em}
:where(.{w}accordion__panel[hidden]){display:none}

:where(.{w}form){display:flex;flex-wrap:wrap;gap:1em}
:where(.{w}form__trap){position:absolute;inset-inline-start:-10000px;width:1px;height:1px;overflow:hidden}
:where(.{w}form__field){box-sizing:border-box;flex:1 1 100%;min-width:0;margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:.35em}
:where(.{w}form__field--half){flex:1 1 calc(50% - .5em);min-width:200px}
:where(.{w}form__label){padding:0;font-weight:600}
:where(.{w}form__input){box-sizing:border-box;width:100%;padding:.6em .75em;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:4px;background:transparent;color:inherit;font:inherit}
:where(.{w}form__input):focus-visible{outline:2px solid currentColor;outline-offset:1px}
:where(.{w}form__check){display:flex;align-items:flex-start;gap:.5em}
:where(.{w}form__actions){flex:1 1 100%}
:where(.{w}form__submit){padding:.65em 1.4em;border:1px solid var(--{p}accent,#1f2937);border-radius:4px;background:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff);font:inherit;font-weight:600;cursor:pointer}
:where(.{w}form__submit):disabled{opacity:.6;cursor:progress}
:where(.{w}form__submit):focus-visible{outline:2px solid currentColor;outline-offset:2px}
:where(.{w}form__status){flex:1 1 100%}
:where(.{w}form__status):empty{display:none}
:where(.{w}form__status--error){color:#b91c1c}

:where(.{w}nav-menu){position:relative}
:where(.{w}nav-menu__list){display:flex;flex-wrap:wrap;gap:.25em 1.5em;margin:0;padding:0;list-style:none}
:where(.{w}nav-menu--vertical) :where(.{w}nav-menu__list){flex-direction:column}
:where(.{w}nav-menu__link){display:inline-block;padding:.4em 0;color:inherit;text-decoration:none}
:where(a.{w}nav-menu__link):hover{text-decoration:underline}
:where(.{w}nav-menu__link):focus-visible,:where(.{w}nav-menu__toggle):focus-visible{outline:2px solid currentColor;outline-offset:2px}
:where(.{w}nav-menu__toggle){display:none;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:4px;background:transparent;color:inherit;font-size:22px;cursor:pointer}
`;

const COLLAPSED = `:where(.{w}nav-menu--collapse-ID) :where(.{w}nav-menu__toggle){display:inline-flex}
:where(.{w}nav-menu--collapse-ID) :where(.{w}nav-menu__list){display:none;flex-direction:column;padding-top:.5em}
:where(.{w}nav-menu--collapse-ID.{w}nav-menu--open) :where(.{w}nav-menu__list){display:flex}`;

const REDUCED_MOTION = `@media (prefers-reduced-motion:reduce){:where(.{w}carousel__track,.{w}accordion__chevron,.{w}button){transition:none}}`;

const cache = new Map<string, string>();

/**
 * The stylesheet of the built-in widgets for a configuration. `<LoomProvider>`
 * injects it as `<style data-<prefix>-base>`; call this yourself to put it in
 * your own stylesheet or in server-rendered HTML.
 */
export function getBaseCss(config: LoomConfig): string {
  const prefix = config.classPrefix;
  if (!/^[a-zA-Z][\w-]*$/.test(prefix)) {
    throw new Error(`@mimicak/pageloom-react: classPrefix "${prefix}" is not a valid CSS identifier.`);
  }
  const collapsing = config.breakpoints.filter(
    (breakpoint) => typeof breakpoint.maxWidth === 'number' && /^[a-z0-9_-]+$/i.test(breakpoint.id),
  );
  const cacheKey = `${prefix}|${collapsing.map((b) => `${b.id}:${b.maxWidth}`).join(',')}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;

  const parts = [TEMPLATE.trim(), EXTRA_TEMPLATE.trim(), COLLAPSED.replace(/ID/g, 'always')];
  // Widest first, so that a narrower breakpoint's rules come later and win.
  const ordered = [...collapsing].sort((a, b) => (b.maxWidth ?? 0) - (a.maxWidth ?? 0));
  for (const breakpoint of ordered) {
    const rules = `${COLLAPSED}\n${EXTRA_PER_BREAKPOINT}`.replace(/ID/g, breakpoint.id);
    parts.push(`@media (max-width:${breakpoint.maxWidth}px){${rules}}`);
  }
  // "Narrow" is the smallest breakpoint of the configuration (640px when there is none).
  const narrow = ordered.length > 0 ? (ordered[ordered.length - 1]?.maxWidth ?? 640) : 640;
  parts.push(`@media (min-width:${narrow + 1}px){${EXTRA_WIDE}}`);
  parts.push(`@media (max-width:${narrow}px){${EXTRA_NARROW}}`);
  parts.push(REDUCED_MOTION, EXTRA_REDUCED_MOTION);
  const css = parts
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/\{w\}/g, `${prefix}-w-`)
    .replace(/\{p\}/g, `${prefix}-`);
  cache.set(cacheKey, css);
  return css;
}
