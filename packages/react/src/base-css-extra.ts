/**
 * Stylesheet of the widgets added after the first set. Same rules as in
 * `base-css.ts`: `{w}` = `<prefix>-w-`, `{p}` = `<prefix>-`, and every selector
 * sits inside `:where()` so that it has no specificity.
 */
export const EXTRA_TEMPLATE = `
:where(.{w}columns){box-sizing:border-box;display:grid;grid-template-columns:var(--{p}col-tpl,minmax(0,1fr) minmax(0,1fr));gap:var(--{p}col-gap,0px);align-items:var(--{p}col-align,stretch);min-width:0}

:where(.{w}section){box-sizing:border-box;position:relative;display:flex;flex-direction:column;justify-content:var(--{p}sec-valign,flex-start);min-width:0;min-height:var(--{p}sec-min,0px);background-color:var(--{p}sec-bg,transparent)}
:where(.{w}section--light){color:#fff}
:where(.{w}section--dark){color:#111827}
:where(.{w}section__bg){position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:var(--{p}sec-pos,center);pointer-events:none}
:where(.{w}section__overlay){position:absolute;inset:0;background:var(--{p}sec-ov,transparent);opacity:var(--{p}sec-ov-o,.5);pointer-events:none}
:where(.{w}section__inner){box-sizing:border-box;position:relative;display:flex;flex-direction:column;gap:var(--{p}sec-gap,0px);width:100%;max-width:var(--{p}sec-max,1140px);min-width:0;margin-inline:auto}

:where(.{w}card){box-sizing:border-box;display:flex;flex-direction:column;min-width:0;border-radius:12px;overflow:hidden}
:where(.{w}card--outline){border:1px solid color-mix(in srgb,currentColor 18%,transparent)}
:where(.{w}card--elevated){box-shadow:0 1px 2px rgba(0,0,0,.06),0 10px 28px -14px rgba(0,0,0,.3)}
:where(.{w}card--plain){border-radius:0;overflow:visible}
:where(.{w}card--side){flex-direction:row;flex-wrap:wrap}
:where(.{w}card__media){flex:none;aspect-ratio:var(--{p}card-ratio,16 / 9);overflow:hidden}
:where(.{w}card--side) :where(.{w}card__media){flex:1 1 200px;aspect-ratio:auto;min-height:160px}
:where(.{w}card--plain) :where(.{w}card__media){border-radius:8px}
:where(.{w}card__img){display:block;width:100%;height:100%;object-fit:cover}
:where(.{w}card__body){box-sizing:border-box;display:flex;flex-direction:column;gap:.6em;flex:1 1 auto;min-width:0;padding:1.25em}
:where(.{w}card--side) :where(.{w}card__body){flex:2 1 260px}
:where(.{w}card--plain) :where(.{w}card__body){padding:1em 0 0}
:where(.{w}card__title){margin:0;font-size:1.25em;line-height:1.3}
:where(.{w}card__title-link){color:inherit;text-decoration:none}
:where(.{w}card__title-link:hover,.{w}card__more:hover){text-decoration:underline}
:where(.{w}card__text){margin:0;opacity:.8;white-space:pre-line}
:where(.{w}card__content){display:flex;flex-direction:column;gap:.75em;min-width:0}
:where(.{w}card__content:empty){display:none}
:where(.{w}card__more){display:inline-flex;align-items:center;gap:.35em;align-self:flex-start;margin-top:auto;padding-top:.25em;font-weight:600;color:inherit;text-decoration:none}

:where(.{w}icon-list){display:flex;flex-direction:column;gap:var(--{p}il-gap,10px);margin:0;padding:0;list-style:none}
:where(.{w}icon-list--inline){flex-direction:row;flex-wrap:wrap;column-gap:calc(var(--{p}il-gap,10px) * 2.5)}
:where(.{w}icon-list--divided) :where(.{w}icon-list__item + .{w}icon-list__item){padding-top:var(--{p}il-gap,10px);border-top:1px solid color-mix(in srgb,currentColor 15%,transparent)}
:where(.{w}icon-list__row){display:flex;align-items:flex-start;gap:.6em;color:inherit;text-decoration:none}
:where(.{w}icon-list__row--link:hover) :where(.{w}icon-list__text){text-decoration:underline}
:where(.{w}icon-list__icon){display:inline-flex;flex:none;margin-top:.2em;font-size:var(--{p}il-size,1.1em);line-height:1;color:var(--{p}il-color,currentColor)}

:where(.{w}image-box){display:flex;flex-direction:column;gap:1em;min-width:0}
:where(.{w}image-box--center){align-items:center;text-align:center}
:where(.{w}image-box--start){flex-direction:row;align-items:flex-start;text-align:start}
:where(.{w}image-box--end){flex-direction:row-reverse;align-items:flex-start;text-align:start}
:where(.{w}image-box__media){flex:none;width:100%;aspect-ratio:var(--{p}imb-ratio,auto);overflow:hidden;border-radius:8px}
:where(.{w}image-box--start,.{w}image-box--end) :where(.{w}image-box__media){width:38%}
:where(.{w}image-box__media-link){display:block;height:100%}
:where(.{w}image-box__img){display:block;width:100%;height:100%;object-fit:cover}
:where(.{w}image-box__body){flex:1 1 auto;min-width:0}
:where(.{w}image-box__title){margin:0 0 .35em;font-size:1.25em}
:where(.{w}image-box__link){color:inherit;text-decoration:inherit}
:where(.{w}image-box__text){margin:0;white-space:pre-line}
:where(.{w}image-box__placeholder,.{w}map__placeholder,.{w}embed__placeholder,.{w}audio__placeholder,.{w}image-compare__placeholder){display:flex;align-items:center;justify-content:center;gap:.5em;box-sizing:border-box;min-height:120px;width:100%;height:100%;border:1px dashed currentColor;border-radius:4px;opacity:.6}

:where(.{w}star-rating){display:inline-flex;flex-wrap:wrap;align-items:center;gap:.5em;align-self:flex-start}
:where(.{w}star-rating__stars){display:inline-flex;gap:.1em;font-size:var(--{p}sr-size,20px);line-height:1;color:var(--{p}sr-color,#f59e0b)}
:where(.{w}star-rating__star){position:relative;display:inline-flex}
:where(.{w}star-rating__empty){opacity:.3}
:where(.{w}star-rating__fill){position:absolute;top:0;bottom:0;inset-inline-start:0;display:inline-flex;overflow:hidden}
:where(.{w}star-rating__full){flex:none;fill:currentColor}
:where(.{w}star-rating__value){font-weight:600;font-variant-numeric:tabular-nums}
:where(.{w}star-rating__label){font-size:.9em;opacity:.75}

:where(.{w}blockquote){display:flex;flex-direction:column;gap:.75em;margin:0}
:where(.{w}blockquote--bar){padding-inline-start:1.25em;border-inline-start:3px solid var(--{p}accent,currentColor)}
:where(.{w}blockquote--center){align-items:center;text-align:center}
:where(.{w}blockquote__mark){display:inline-flex;font-size:2em;line-height:1;opacity:.35}
:where(.{w}blockquote__quote){margin:0;padding:0;border:0}
:where(.{w}blockquote__text){margin:0;font-size:1.25em;line-height:1.5;white-space:pre-line}
:where(.{w}blockquote__caption){display:flex;flex-wrap:wrap;gap:.25em .6em;font-size:.9em}
:where(.{w}blockquote__author){font-weight:600}
:where(.{w}blockquote__source){opacity:.75}
:where(.{w}blockquote__link){color:inherit}

:where(.{w}table){max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
:where(.{w}table__table){width:100%;border-collapse:collapse;text-align:start;font-variant-numeric:tabular-nums}
:where(.{w}table__caption){caption-side:top;padding-bottom:.6em;text-align:start;font-weight:600}
:where(.{w}table__cell){padding:.7em 1em;border-bottom:1px solid color-mix(in srgb,currentColor 15%,transparent);text-align:start;vertical-align:top}
:where(.{w}table--compact) :where(.{w}table__cell){padding:.4em .7em}
:where(.{w}table__cell--head){font-weight:600;white-space:nowrap}
:where(thead) :where(.{w}table__cell--head){border-bottom-width:2px}
:where(.{w}table--striped) :where(.{w}table__row:nth-child(even)){background:color-mix(in srgb,currentColor 5%,transparent)}
:where(.{w}table--bordered) :where(.{w}table__cell + .{w}table__cell){border-inline-start:1px solid color-mix(in srgb,currentColor 15%,transparent)}

:where(.{w}timeline){position:relative;display:flex;flex-direction:column;gap:1.75em;margin:0;padding:0;list-style:none}
:where(.{w}timeline__item){box-sizing:border-box;position:relative;padding-inline-start:2em}
:where(.{w}timeline__item)::before{content:"";position:absolute;top:.5em;bottom:-2.25em;inset-inline-start:5px;width:2px;background:color-mix(in srgb,var(--{p}tl-color,currentColor) 25%,transparent)}
:where(.{w}timeline__item:last-child)::before{display:none}
:where(.{w}timeline__marker){position:absolute;top:.4em;inset-inline-start:0;width:12px;height:12px;border-radius:50%;background:var(--{p}tl-color,currentColor)}
:where(.{w}timeline__date){display:block;margin-bottom:.15em;font-size:.85em;font-weight:600;opacity:.7}
:where(.{w}timeline__title){margin:0;font-size:1.125em}
:where(.{w}timeline__text){margin:.35em 0 0;white-space:pre-line}

:where(.{w}team-member){display:flex;flex-direction:column;gap:1em;min-width:0}
:where(.{w}team-member--center){align-items:center;text-align:center}
:where(.{w}team-member--horizontal){flex-direction:row;align-items:flex-start;text-align:start}
:where(.{w}team-member__photo){flex:none;width:120px;height:120px;object-fit:cover;border-radius:50%}
:where(.{w}team-member--photo-rounded) :where(.{w}team-member__photo){border-radius:12px}
:where(.{w}team-member--photo-square) :where(.{w}team-member__photo){border-radius:0}
:where(.{w}team-member__photo--empty){display:inline-flex;align-items:center;justify-content:center;font-size:48px;background:color-mix(in srgb,currentColor 10%,transparent)}
:where(.{w}team-member__body){min-width:0}
:where(.{w}team-member__name){margin:0;font-size:1.125em}
:where(.{w}team-member__role){margin:.15em 0 0;font-size:.9em;opacity:.7}
:where(.{w}team-member__bio){margin:.6em 0 0;white-space:pre-line}
:where(.{w}team-member__links){display:flex;gap:.75em;margin:.75em 0 0;padding:0;list-style:none;font-size:1.15em}
:where(.{w}team-member--center) :where(.{w}team-member__links){justify-content:center}
:where(.{w}team-member--horizontal) :where(.{w}team-member__links){justify-content:flex-start}
:where(.{w}team-member__link){display:inline-flex;color:inherit;opacity:.7}
:where(.{w}team-member__link:hover){opacity:1}

:where(.{w}steps){display:flex;flex-direction:column;gap:1.5em;margin:0;padding:0;list-style:none}
:where(.{w}steps--horizontal){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:2em}
:where(.{w}steps__item){display:flex;align-items:flex-start;gap:1em;min-width:0}
:where(.{w}steps--horizontal) :where(.{w}steps__item){flex-direction:column}
:where(.{w}steps__marker){flex:none;display:inline-flex;align-items:center;justify-content:center;width:2.5em;height:2.5em;border-radius:50%;background:var(--{p}st-color,var(--{p}accent,#1f2937));color:var(--{p}accent-contrast,#fff);font-weight:700;font-variant-numeric:tabular-nums}
:where(.{w}steps__body){min-width:0}
:where(.{w}steps__title){margin:0;font-size:1.125em}
:where(.{w}steps__text){margin:.35em 0 0;opacity:.85;white-space:pre-line}

:where(.{w}stats){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,max(140px,calc((100% - (var(--{p}sts-cols,4) - 1) * 2em) / var(--{p}sts-cols,4)))),1fr));gap:2em;margin:0}
:where(.{w}stats__item){display:flex;flex-direction:column;gap:.25em;min-width:0;text-align:center}
:where(.{w}stats--start) :where(.{w}stats__item){text-align:start}
:where(.{w}stats--divided) :where(.{w}stats__item + .{w}stats__item){padding-inline-start:2em;border-inline-start:1px solid color-mix(in srgb,currentColor 15%,transparent)}
:where(.{w}stats__value){order:1;margin:0;font-size:2.5em;font-weight:700;line-height:1.1;color:var(--{p}sts-color,inherit);font-variant-numeric:tabular-nums}
:where(.{w}stats__label){order:2;font-weight:600}
:where(.{w}stats__description){order:3;margin:0;font-size:.9em;opacity:.7}

:where(.{w}badge){--{p}bdg-c:currentColor;--{p}bdg-s:#374151;display:inline-flex;align-items:center;gap:.4em;align-self:flex-start;padding:.25em .75em;border:1px solid transparent;font-size:.8125em;font-weight:600;line-height:1.4;text-decoration:none;white-space:nowrap}
:where(.{w}badge--accent){--{p}bdg-c:var(--{p}accent,#1f2937);--{p}bdg-s:var(--{p}accent,#1f2937)}
:where(.{w}badge--info){--{p}bdg-c:#2563eb;--{p}bdg-s:#2563eb}
:where(.{w}badge--success){--{p}bdg-c:#15803d;--{p}bdg-s:#15803d}
:where(.{w}badge--warning){--{p}bdg-c:#b45309;--{p}bdg-s:#b45309}
:where(.{w}badge--danger){--{p}bdg-c:#b91c1c;--{p}bdg-s:#b91c1c}
:where(.{w}badge--soft){background:color-mix(in srgb,var(--{p}bdg-c) 13%,transparent);color:var(--{p}bdg-c)}
:where(.{w}badge--solid){background:var(--{p}bdg-s);color:#fff}
:where(.{w}badge--accent.{w}badge--solid){color:var(--{p}accent-contrast,#fff)}
:where(.{w}badge--outline){border-color:var(--{p}bdg-c);color:var(--{p}bdg-c)}
:where(.{w}badge--pill){border-radius:999px}
:where(.{w}badge--rounded){border-radius:6px}
:where(.{w}badge--sm){padding:.15em .6em;font-size:.75em}
:where(.{w}badge--lg){padding:.35em .9em;font-size:.9375em}
:where(.{w}badge__icon){flex:none}

:where(.{w}price-list){display:flex;flex-direction:column;gap:1.1em;margin:0;padding:0;list-style:none}
:where(.{w}price-list--divided) :where(.{w}price-list__item + .{w}price-list__item){padding-top:1.1em;border-top:1px solid color-mix(in srgb,currentColor 15%,transparent)}
:where(.{w}price-list__item){display:flex;align-items:flex-start;gap:1em}
:where(.{w}price-list__img){flex:none;width:64px;height:64px;object-fit:cover;border-radius:8px}
:where(.{w}price-list__body){flex:1 1 auto;min-width:0}
:where(.{w}price-list__head){display:flex;align-items:baseline;gap:.6em}
:where(.{w}price-list__title){margin:0;font-size:1.05em;font-weight:600}
:where(.{w}price-list__link){color:inherit;text-decoration:inherit}
:where(.{w}price-list__leader){flex:1 1 1em;min-width:1em;border-bottom:1px dotted color-mix(in srgb,currentColor 45%,transparent);transform:translateY(-.25em)}
:where(.{w}price-list__price){flex:none;margin-inline-start:auto;font-weight:700;font-variant-numeric:tabular-nums}
:where(.{w}price-list__description){margin:.25em 0 0;font-size:.9em;opacity:.75;white-space:pre-line}

:where(.{w}code-block){margin:0;border:1px solid color-mix(in srgb,currentColor 15%,transparent);border-radius:8px;overflow:hidden;background:color-mix(in srgb,currentColor 4%,transparent)}
:where(.{w}code-block__bar){display:flex;align-items:center;gap:.75em;padding:.45em .5em .45em 1em;border-bottom:1px solid color-mix(in srgb,currentColor 12%,transparent);font-size:.8125em}
:where(.{w}code-block__title){flex:1 1 auto;min-width:0;overflow:hidden;font-weight:600;text-overflow:ellipsis;white-space:nowrap}
:where(.{w}code-block__language){font-size:.9em;letter-spacing:.04em;text-transform:uppercase;opacity:.65}
:where(.{w}code-block__copy){display:inline-flex;align-items:center;gap:.4em;padding:.35em .7em;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer}
:where(.{w}code-block__copy:hover){background:color-mix(in srgb,currentColor 8%,transparent)}
:where(.{w}code-block__pre){margin:0;padding:1em;max-height:var(--{p}cb-max,none);overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:.875em;line-height:1.6;tab-size:2;white-space:pre}
:where(.{w}code-block--wrap) :where(.{w}code-block__pre){white-space:pre-wrap;overflow-wrap:anywhere}
:where(.{w}code-block__code){padding:0;background:none;font:inherit}
:where(.{w}code-block--numbered) :where(.{w}code-block__code){counter-reset:{p}line}
:where(.{w}code-block__line)::before{counter-increment:{p}line;content:counter({p}line);display:inline-block;width:2.5em;margin-inline-end:1em;text-align:end;opacity:.45;user-select:none}

:where(.{w}tooltip-text){position:relative;display:inline-block;align-self:flex-start}
:where(.{w}tooltip-text__trigger){cursor:help}
:where(.{w}tooltip-text--underlined) :where(.{w}tooltip-text__trigger){text-decoration:underline dotted;text-underline-offset:.2em}
:where(.{w}tooltip-text__tip){position:absolute;z-index:20;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(280px,80vw);padding:.5em .75em;border-radius:6px;background:#111827;color:#fff;font-size:.8125em;font-weight:400;line-height:1.4;text-align:start;white-space:pre-line;visibility:hidden;opacity:0;transition:opacity .15s ease,visibility .15s}
:where(.{w}tooltip-text--bottom) :where(.{w}tooltip-text__tip){top:calc(100% + 8px);bottom:auto}
:where(.{w}tooltip-text:hover,.{w}tooltip-text:focus-within) :where(.{w}tooltip-text__tip){visibility:visible;opacity:1}
:where(.{w}tooltip-text--dismissed) :where(.{w}tooltip-text__tip){visibility:hidden;opacity:0}

:where(.{w}read-more__content){position:relative;overflow:hidden;overflow-wrap:break-word}
:where(.{w}read-more--closed) :where(.{w}read-more__content){max-height:var(--{p}rm-height,120px)}
:where(.{w}read-more--closed.{w}read-more--fade) :where(.{w}read-more__content){-webkit-mask-image:linear-gradient(#000 calc(100% - 3em),transparent);mask-image:linear-gradient(#000 calc(100% - 3em),transparent)}
:where(.{w}read-more__content) > :where(:first-child){margin-top:0}
:where(.{w}read-more__content) > :where(:last-child){margin-bottom:0}
:where(.{w}read-more__toggle){display:inline-flex;align-items:center;gap:.35em;margin-top:.6em;padding:.2em 0;border:0;background:transparent;color:inherit;font:inherit;font-weight:600;text-decoration:underline;text-underline-offset:.2em;cursor:pointer}

:where(.{w}price-table){box-sizing:border-box;position:relative;display:flex;flex-direction:column;align-items:center;gap:1em;min-width:0;padding:2em 1.5em;border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:12px;text-align:center}
:where(.{w}price-table--start){align-items:flex-start;text-align:start}
:where(.{w}price-table--featured){border-width:2px;border-color:var(--{p}accent,#1f2937);box-shadow:0 14px 36px -20px rgba(0,0,0,.4)}
:where(.{w}price-table__ribbon){position:absolute;top:0;left:50%;transform:translate(-50%,-50%);padding:.2em .9em;border-radius:999px;background:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff);font-size:.75em;font-weight:700;letter-spacing:.02em;white-space:nowrap}
:where(.{w}price-table__title){margin:0;font-size:1.125em}
:where(.{w}price-table__description){margin:0;font-size:.9em;opacity:.75}
:where(.{w}price-table__price){display:flex;align-items:baseline;gap:.2em;margin:.25em 0;line-height:1}
:where(.{w}price-table__currency){align-self:flex-start;font-size:1.25em;font-weight:600}
:where(.{w}price-table__amount){font-size:3em;font-weight:700;font-variant-numeric:tabular-nums}
:where(.{w}price-table__period){margin-inline-start:.25em;opacity:.7}
:where(.{w}price-table__features){flex:1 1 auto;align-self:stretch;display:flex;flex-direction:column;gap:.6em;margin:.5em 0;padding:0;list-style:none;text-align:start}
:where(.{w}price-table__feature){display:flex;align-items:flex-start;gap:.6em}
:where(.{w}price-table__feature--excluded){opacity:.5}
:where(.{w}price-table__feature-icon){flex:none;margin-top:.2em}

:where(.{w}price-table__button,.{w}call-to-action__button,.{w}flip-box__button,.{w}modal__trigger,.{w}off-canvas__trigger,.{w}map__load){box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:.5em;padding:.65em 1.4em;border:1px solid transparent;border-radius:4px;background:transparent;color:inherit;font:inherit;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;cursor:pointer;transition:opacity .15s ease}
:where(.{w}price-table__button--solid,.{w}call-to-action__button--solid,.{w}modal__trigger--solid,.{w}off-canvas__trigger--solid,.{w}map__load){background:var(--{p}accent,#1f2937);border-color:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff)}
:where(.{w}price-table__button--outline,.{w}call-to-action__button--outline,.{w}modal__trigger--outline,.{w}off-canvas__trigger--outline,.{w}flip-box__button){border-color:currentColor}
:where(.{w}modal__trigger--link,.{w}off-canvas__trigger--link){padding:0;border:0;border-radius:0;text-decoration:underline;text-underline-offset:.2em}
:where(.{w}price-table__button:hover,.{w}call-to-action__button:hover,.{w}flip-box__button:hover,.{w}modal__trigger:hover,.{w}off-canvas__trigger:hover,.{w}map__load:hover){opacity:.85}
:where(.{w}price-table__button){align-self:stretch;margin-top:auto}

:where(.{w}flip-box){--{p}fb-turn:rotateY(180deg);min-width:0;height:var(--{p}fb-height,280px);perspective:1200px}
:where(.{w}flip-box--vertical){--{p}fb-turn:rotateX(180deg)}
:where(.{w}flip-box__inner){position:relative;width:100%;height:100%;transform-style:preserve-3d;transition:transform .6s cubic-bezier(.4,.2,.2,1)}
:where(.{w}flip-box--hover:hover,.{w}flip-box--hover:focus-within,.{w}flip-box--flipped) :where(.{w}flip-box__inner){transform:var(--{p}fb-turn)}
:where(.{w}flip-box__face){box-sizing:border-box;position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6em;padding:1.5em;border-radius:12px;overflow:hidden;text-align:center;-webkit-backface-visibility:hidden;backface-visibility:hidden}
:where(.{w}flip-box__face--front){border:1px solid color-mix(in srgb,currentColor 18%,transparent)}
:where(.{w}flip-box__face--back){transform:var(--{p}fb-turn);background:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff)}
:where(.{w}flip-box__icon){display:inline-flex;font-size:2.25em;line-height:1}
:where(.{w}flip-box__title){margin:0;font-size:1.25em}
:where(.{w}flip-box__text){margin:0;white-space:pre-line}
:where(.{w}flip-box__flip){position:absolute;top:.6em;inset-inline-end:.6em;display:inline-flex;padding:.5em;border:0;border-radius:50%;background:transparent;color:inherit;font-size:1.1em;cursor:pointer}

:where(.{w}call-to-action){box-sizing:border-box;display:flex;flex-direction:column;gap:1.5em;min-width:0}
:where(.{w}call-to-action--center){align-items:center;text-align:center}
:where(.{w}call-to-action--inline){flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;text-align:start}
:where(.{w}call-to-action__body){min-width:0}
:where(.{w}call-to-action--inline) :where(.{w}call-to-action__body){flex:1 1 320px}
:where(.{w}call-to-action__title){margin:0;font-size:1.75em;line-height:1.2}
:where(.{w}call-to-action__text){margin:.5em 0 0;opacity:.85;white-space:pre-line}
:where(.{w}call-to-action__actions){display:flex;flex-wrap:wrap;gap:.75em}
:where(.{w}call-to-action--center) :where(.{w}call-to-action__actions){justify-content:center}
:where(.{w}call-to-action--inline) :where(.{w}call-to-action__actions){justify-content:flex-start}

:where(.{w}countdown){display:flex;flex-wrap:wrap;justify-content:center;gap:1em}
:where(.{w}countdown[hidden]){display:none}
:where(.{w}countdown__unit){display:flex;flex-direction:column;align-items:center;min-width:4.5em;padding:.75em .5em;border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:8px}
:where(.{w}countdown__value){font-size:2.25em;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}
:where(.{w}countdown__label){font-size:.75em;letter-spacing:.06em;text-transform:uppercase;opacity:.7}
:where(.{w}countdown__message){font-weight:600}

:where(.{w}animated-headline){margin-block:0;overflow-wrap:break-word}
:where(.{w}animated-headline__rotator){display:inline-block;color:var(--{p}ah-color,var(--{p}accent,inherit))}
:where(.{w}animated-headline__word){display:inline-block;white-space:nowrap}
:where(.{w}animated-headline--fade) :where(.{w}animated-headline__word){animation:{p}fade-in .5s ease both}
:where(.{w}animated-headline--slide) :where(.{w}animated-headline__word){animation:{p}slide-up .45s ease both}
:where(.{w}animated-headline__caret){display:inline-block;width:2px;height:1em;margin-inline-start:2px;vertical-align:-.12em;background:currentColor;animation:{p}blink 1s steps(1) infinite}

:where(.{w}marquee,.{w}logo-strip){min-width:0}
:where(.{w}marquee__viewport,.{w}logo-strip__viewport){display:flex;gap:var(--{p}mq-gap,32px);overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}
:where(.{w}marquee__track,.{w}logo-strip__track){flex:none;display:flex;align-items:center;justify-content:space-around;gap:var(--{p}mq-gap,32px);min-width:100%;margin:0;padding:0;list-style:none;animation:{p}scroll-x var(--{p}mq-speed,30s) linear infinite;animation-direction:var(--{p}mq-dir,normal)}
:where(.{w}marquee--pausable:hover,.{w}marquee--pausable:focus-within,.{w}logo-strip--pausable:hover,.{w}logo-strip--pausable:focus-within) :where(.{w}marquee__track,.{w}logo-strip__track){animation-play-state:paused}
:where(.{w}marquee--still,.{w}logo-strip--still) :where(.{w}marquee__track,.{w}logo-strip__track){animation:none}
:where(.{w}marquee--still,.{w}logo-strip--still) :where(.{w}marquee__track--copy,.{w}logo-strip__track--copy){display:none}
:where(.{w}marquee__item){display:inline-flex;align-items:center;gap:var(--{p}mq-gap,32px);white-space:nowrap}
:where(.{w}marquee__link){color:inherit}
:where(.{w}marquee__separator){opacity:.5}

:where(.{w}logo-strip__grid){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,max(96px,calc((100% - (var(--{p}ls-cols,5) - 1) * var(--{p}mq-gap,40px)) / var(--{p}ls-cols,5)))),1fr));align-items:center;justify-items:center;gap:var(--{p}mq-gap,40px);margin:0;padding:0;list-style:none}
:where(.{w}logo-strip__item){flex:none;display:flex;align-items:center;justify-content:center}
:where(.{w}logo-strip__link){display:inline-flex;color:inherit;text-decoration:none}
:where(.{w}logo-strip__img){display:block;width:auto;max-width:100%;height:var(--{p}ls-height,40px);object-fit:contain}
:where(.{w}logo-strip__name){font-size:1.125em;font-weight:700;letter-spacing:-.01em;white-space:nowrap;opacity:.6}
:where(.{w}logo-strip--gray) :where(.{w}logo-strip__img){filter:grayscale(1);opacity:.7;transition:filter .2s ease,opacity .2s ease}
:where(.{w}logo-strip--gray) :where(.{w}logo-strip__item:hover,.{w}logo-strip__item:focus-within) :where(.{w}logo-strip__img){filter:none;opacity:1}

:where(.{w}newsletter){display:flex;flex-direction:column;gap:.75em;min-width:0}
:where(.{w}newsletter__trap){position:absolute;inset-inline-start:-10000px;width:1px;height:1px;overflow:hidden}
:where(.{w}newsletter__row){display:flex;flex-wrap:wrap;gap:.5em}
:where(.{w}newsletter--stacked) :where(.{w}newsletter__row){flex-direction:column}
:where(.{w}newsletter__input,.{w}search-form__input){box-sizing:border-box;flex:1 1 200px;min-width:0;padding:.6em .75em;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:4px;background:transparent;color:inherit;font:inherit}
:where(.{w}newsletter--stacked) :where(.{w}newsletter__input){flex:none}
:where(.{w}newsletter__submit,.{w}search-form__submit){display:inline-flex;align-items:center;justify-content:center;gap:.5em;padding:.65em 1.4em;border:1px solid var(--{p}accent,#1f2937);border-radius:4px;background:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff);font:inherit;font-weight:600;cursor:pointer}
:where(.{w}newsletter__submit:disabled){opacity:.6;cursor:progress}
:where(.{w}newsletter__consent){display:flex;align-items:flex-start;gap:.5em;font-size:.875em}
:where(.{w}newsletter__status:empty){display:none}
:where(.{w}newsletter__status--error){color:#b91c1c}

:where(.{w}share-buttons__list){display:flex;flex-wrap:wrap;gap:.5em;margin:0;padding:0;list-style:none}
:where(.{w}share-buttons__button){display:inline-flex;align-items:center;gap:.45em;padding:.45em .9em;border:1px solid transparent;border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:.9em;font-weight:600;line-height:1.2;text-decoration:none;cursor:pointer}
:where(.{w}share-buttons--outline) :where(.{w}share-buttons__button){border-color:color-mix(in srgb,currentColor 30%,transparent)}
:where(.{w}share-buttons--outline) :where(.{w}share-buttons__button:hover){background:color-mix(in srgb,currentColor 8%,transparent)}
:where(.{w}share-buttons--solid) :where(.{w}share-buttons__button){background:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff)}
:where(.{w}share-buttons--plain) :where(.{w}share-buttons__button){padding-inline:0;border-radius:0;text-decoration:underline;text-underline-offset:.2em}

:where(.{w}toggle__item,.{w}faq__item){border-bottom:1px solid color-mix(in srgb,currentColor 25%,transparent)}
:where(.{w}toggle--boxed){display:flex;flex-direction:column;gap:.6em}
:where(.{w}toggle--boxed) :where(.{w}toggle__item){padding-inline:1em;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px}
:where(.{w}toggle__heading,.{w}faq__heading){margin:0;font-size:inherit}
:where(.{w}toggle__button,.{w}faq__button){display:flex;align-items:center;justify-content:space-between;gap:1em;width:100%;padding:.9em 0;border:0;background:transparent;color:inherit;font:inherit;font-weight:600;text-align:start;cursor:pointer}
:where(.{w}toggle__marker,.{w}faq__marker){flex:none;transition:transform .2s ease}
:where(.{w}toggle__item--open,.{w}faq__item--open) :where(.{w}toggle__marker--chevron,.{w}faq__marker--chevron){transform:rotate(180deg)}
:where(.{w}toggle__panel,.{w}faq__panel){padding:0 0 1em}
:where(.{w}toggle__panel[hidden],.{w}faq__panel[hidden]){display:none}
:where(.{w}toggle__panel,.{w}faq__panel) > :where(:first-child){margin-top:0}
:where(.{w}toggle__panel,.{w}faq__panel) > :where(:last-child){margin-bottom:0}

:where(.{w}modal,.{w}off-canvas){display:flex;flex-direction:column;align-items:flex-start;gap:.75em;min-width:0}
:where(.{w}modal--triggerless,.{w}off-canvas--triggerless){display:none}
:where(.{w}modal__backdrop,.{w}off-canvas__backdrop){box-sizing:border-box;position:fixed;inset:0;z-index:2147483000;display:flex;background:rgba(0,0,0,.55);animation:{p}fade-in .2s ease both}
:where(.{w}modal__backdrop){align-items:center;justify-content:center;padding:16px;overflow-y:auto}
:where(.{w}modal__backdrop--top){align-items:flex-start;padding-top:8vh}
:where(.{w}off-canvas__backdrop){justify-content:flex-end}
:where(.{w}off-canvas__backdrop--start){justify-content:flex-start}
:where(.{w}modal__panel,.{w}off-canvas__panel){box-sizing:border-box;display:flex;flex-direction:column;min-width:0;background:var(--{p}surface,#fff);color:var(--{p}surface-text,#111827);outline:none}
:where(.{w}modal__panel){width:100%;max-width:var(--{p}mo-width,560px);max-height:calc(100vh - 32px);border-radius:12px;box-shadow:0 24px 64px -16px rgba(0,0,0,.5);animation:{p}pop-in .2s ease both}
:where(.{w}off-canvas__panel){width:min(var(--{p}oc-width,360px),100vw);height:100%;box-shadow:0 0 48px rgba(0,0,0,.35);animation:{p}slide-in-end .25s ease both}
:where(.{w}off-canvas__panel--start){animation-name:{p}slide-in-start}
:where(.{w}modal__panel--inline,.{w}off-canvas__panel--inline){width:100%;height:auto;max-height:none;border:1px dashed color-mix(in srgb,currentColor 40%,transparent);border-radius:12px;background:transparent;color:inherit;box-shadow:none;animation:none}
:where(.{w}off-canvas__panel--inline){max-width:var(--{p}oc-width,360px)}
:where(.{w}modal__header,.{w}off-canvas__header){display:flex;align-items:center;gap:1em;padding:1em 1em 0 1.5em}
:where(.{w}modal__title,.{w}off-canvas__title){flex:1 1 auto;min-width:0;margin:0;font-size:1.25em}
:where(.{w}modal__close,.{w}off-canvas__close){flex:none;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;margin-inline-start:auto;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;font-size:20px;cursor:pointer}
:where(.{w}modal__close:hover,.{w}off-canvas__close:hover){background:color-mix(in srgb,currentColor 10%,transparent)}
:where(.{w}modal__body,.{w}off-canvas__body){display:flex;flex-direction:column;gap:1em;min-height:0;padding:1em 1.5em 1.5em;overflow-y:auto}

:where(.{w}table-of-contents__title){margin:0 0 .6em;font-size:1em;font-weight:700}
:where(.{w}table-of-contents__list){display:flex;flex-direction:column;gap:.4em;margin:0;padding:0;list-style:none}
:where(.{w}table-of-contents--numbers) :where(.{w}table-of-contents__list){padding-inline-start:1.5em;list-style:decimal}
:where(.{w}table-of-contents--bullets) :where(.{w}table-of-contents__list){padding-inline-start:1.25em;list-style:disc}
:where(.{w}table-of-contents__item){margin-inline-start:calc(var(--{p}toc-depth,0) * 1.1em)}
:where(.{w}table-of-contents__link){color:inherit;text-decoration:none}
:where(.{w}table-of-contents__link:hover,.{w}breadcrumbs__link:hover){text-decoration:underline}
:where(.{w}table-of-contents__empty){margin:0;font-size:.9em;opacity:.6}

:where(.{w}breadcrumbs__list){display:flex;flex-wrap:wrap;align-items:center;gap:.25em .5em;margin:0;padding:0;list-style:none;font-size:.9em}
:where(.{w}breadcrumbs__item){display:inline-flex;align-items:center;gap:.5em}
:where(.{w}breadcrumbs__separator){display:inline-flex;opacity:.5}
:where(.{w}breadcrumbs__link){color:inherit;text-decoration:none}
:where(.{w}breadcrumbs__current){opacity:.7}

:where(.{w}search-form){display:flex;gap:.5em;min-width:0}
:where(.{w}search-form__submit){padding:.65em .9em}

:where(.{w}back-to-top){position:fixed;z-index:1000;bottom:var(--{p}btt-offset,24px);inset-inline-end:var(--{p}btt-offset,24px);display:inline-flex;align-items:center;justify-content:center;gap:.4em;min-width:44px;min-height:44px;padding:.5em .75em;border:0;border-radius:999px;background:var(--{p}accent,#1f2937);color:var(--{p}accent-contrast,#fff);font:inherit;font-size:1.1em;font-weight:600;cursor:pointer;box-shadow:0 6px 20px -6px rgba(0,0,0,.45);opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .2s ease,transform .2s ease,visibility .2s}
:where(.{w}back-to-top--start){inset-inline-start:var(--{p}btt-offset,24px);inset-inline-end:auto}
:where(.{w}back-to-top--visible){opacity:1;visibility:visible;transform:none}
:where(.{w}back-to-top--static){position:static;align-self:flex-end}
:where(.{w}back-to-top--static.{w}back-to-top--start){align-self:flex-start}

:where(.{w}anchor){height:0;scroll-margin-top:var(--{p}an-offset,0px)}
:where(.{w}anchor--editing){height:auto}
:where(.{w}anchor__label){display:inline-flex;align-items:center;gap:.4em;padding:.15em .6em;border:1px dashed currentColor;border-radius:4px;font-size:.75em;opacity:.6}

:where(.{w}map){position:relative;min-width:0;height:var(--{p}map-height,360px);overflow:hidden;border-radius:8px}
:where(.{w}map__frame){display:block;width:100%;height:100%;border:0}
:where(.{w}map--editing,.{w}embed--editing) :where(.{w}map__frame,.{w}embed__frame){pointer-events:none}
:where(.{w}map__consent){box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1em;height:100%;padding:1.5em;background:color-mix(in srgb,currentColor 6%,transparent);text-align:center}
:where(.{w}map__address){display:inline-flex;align-items:center;gap:.4em}

:where(.{w}embed){position:relative;width:100%;min-width:0;aspect-ratio:var(--{p}emb-ratio,16 / 9);overflow:hidden}
:where(.{w}embed--fixed){height:var(--{p}emb-height,400px);aspect-ratio:auto}
:where(.{w}embed__frame){position:absolute;inset:0;width:100%;height:100%;border:0}

:where(.{w}audio){display:flex;flex-direction:column;gap:.5em;margin:0}
:where(.{w}audio__title){font-weight:600}
:where(.{w}audio__player){display:block;width:100%}
:where(.{w}audio__description){margin:0;font-size:.9em;opacity:.8;white-space:pre-line}

:where(.{w}hotspot){position:relative;display:block;max-width:100%;margin:0}
:where(.{w}hotspot__img){display:block;width:100%;height:auto}
:where(.{w}hotspot__placeholder){display:flex;align-items:center;justify-content:center;min-height:240px;background:color-mix(in srgb,currentColor 8%,transparent);font-size:2em}
:where(.{w}hotspot__point){position:absolute;width:0;height:0}
:where(.{w}hotspot__point--open,.{w}hotspot__point:hover,.{w}hotspot__point:focus-within){z-index:6}
:where(.{w}hotspot__marker){position:absolute;top:0;left:0;transform:translate(-50%,-50%);display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:2px solid #fff;border-radius:50%;background:var(--{p}hs-color,var(--{p}accent,#1f2937));color:#fff;font:inherit;font-size:13px;font-weight:700;line-height:1;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.35)}
:where(.{w}hotspot__marker--dot){width:18px;height:18px}
:where(.{w}hotspot__marker)::after{content:"";position:absolute;inset:-10px;border-radius:50%}
:where(.{w}hotspot--pulse) :where(.{w}hotspot__marker)::before{content:"";position:absolute;inset:-2px;border:2px solid var(--{p}hs-color,var(--{p}accent,#1f2937));border-radius:50%;animation:{p}pulse 2s ease-out infinite}
:where(.{w}hotspot__marker:focus-visible){outline:2px solid #fff;outline-offset:2px;box-shadow:0 0 0 6px rgba(0,0,0,.65)}
:where(.{w}hotspot__tip){position:absolute;z-index:5;top:22px;left:0;transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(260px,70vw);padding:.75em 1em;border-radius:8px;background:#fff;color:#111827;font-size:.875em;line-height:1.45;text-align:start;box-shadow:0 8px 28px -8px rgba(0,0,0,.45);visibility:hidden;opacity:0;transition:opacity .15s ease,visibility .15s}
:where(.{w}hotspot__point--start) :where(.{w}hotspot__tip){transform:translateX(-20px)}
:where(.{w}hotspot__point--end) :where(.{w}hotspot__tip){transform:translateX(calc(-100% + 20px))}
:where(.{w}hotspot__point--above) :where(.{w}hotspot__tip){top:auto;bottom:22px}
:where(.{w}hotspot__point--open,.{w}hotspot__point:hover,.{w}hotspot__point:focus-within) :where(.{w}hotspot__tip){visibility:visible;opacity:1}
:where(.{w}hotspot__tip-title){display:block}
:where(.{w}hotspot__tip-text){margin:.25em 0 0;white-space:pre-line}
:where(.{w}hotspot__tip-link){display:inline-block;margin-top:.5em;color:inherit;font-weight:600}

:where(.{w}image-compare){position:relative;max-width:100%;aspect-ratio:var(--{p}ic-ratio,auto);overflow:hidden;border-radius:8px;cursor:ew-resize;touch-action:pan-y;user-select:none;-webkit-user-select:none}
:where(.{w}image-compare--empty){cursor:auto}
:where(.{w}image-compare__img){display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
:where(.{w}image-compare__img--before){position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--{p}ic-pos,50%)) 0 0)}
:where(.{w}image-compare__img--before:first-child){position:relative}
:where(.{w}image-compare__label){position:absolute;bottom:12px;padding:.25em .7em;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;font-size:.75em;font-weight:600}
:where(.{w}image-compare__label--before){left:12px}
:where(.{w}image-compare__label--after){right:12px}
:where(.{w}image-compare__handle){position:absolute;top:0;bottom:0;left:var(--{p}ic-pos,50%);width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.25);outline:none}
:where(.{w}image-compare__grip){position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:#fff;color:#111827;font-size:20px;box-shadow:0 2px 10px rgba(0,0,0,.4)}
:where(.{w}image-compare__handle:focus-visible) :where(.{w}image-compare__grip){outline:3px solid #fff;outline-offset:2px;box-shadow:0 0 0 7px rgba(0,0,0,.65)}

:where(.{w}table:focus-visible,.{w}code-block__pre:focus-visible,.{w}code-block__copy:focus-visible,.{w}tooltip-text__trigger:focus-visible,.{w}read-more__toggle:focus-visible,.{w}price-table__button:focus-visible,.{w}call-to-action__button:focus-visible,.{w}flip-box:focus-visible,.{w}flip-box__button:focus-visible,.{w}flip-box__flip:focus-visible,.{w}marquee__viewport:focus-visible,.{w}logo-strip__viewport:focus-visible,.{w}logo-strip__link:focus-visible,.{w}newsletter__input:focus-visible,.{w}newsletter__submit:focus-visible,.{w}search-form__input:focus-visible,.{w}search-form__submit:focus-visible,.{w}share-buttons__button:focus-visible,.{w}toggle__button:focus-visible,.{w}faq__button:focus-visible,.{w}modal__trigger:focus-visible,.{w}off-canvas__trigger:focus-visible,.{w}modal__close:focus-visible,.{w}off-canvas__close:focus-visible,.{w}back-to-top:focus-visible,.{w}map__load:focus-visible,.{w}team-member__link:focus-visible,.{w}card__more:focus-visible,.{w}card__title-link:focus-visible){outline:2px solid currentColor;outline-offset:2px}

@keyframes {p}fade-in{from{opacity:0}}
@keyframes {p}slide-up{from{opacity:0;transform:translateY(.4em)}}
@keyframes {p}blink{50%{opacity:0}}
@keyframes {p}scroll-x{to{transform:translateX(calc(-100% - var(--{p}mq-gap,32px)))}}
@keyframes {p}pop-in{from{opacity:0;transform:translateY(12px) scale(.98)}}
@keyframes {p}slide-in-end{from{transform:translateX(100%)}}
@keyframes {p}slide-in-start{from{transform:translateX(-100%)}}
@keyframes {p}pulse{from{opacity:.8;transform:scale(1)}to{opacity:0;transform:scale(2.2)}}
`;

/** Rules repeated for every breakpoint that has a max-width; `ID` is replaced by the breakpoint id. */
export const EXTRA_PER_BREAKPOINT = `:where(.{w}columns--stack-ID){grid-template-columns:minmax(0,1fr)}
:where(.{w}columns--stack-ID.{w}columns--stack-reverse){display:flex;flex-direction:column-reverse}`;

/** Applied above the narrowest breakpoint: layouts that need room. */
export const EXTRA_WIDE = `:where(.{w}timeline--alternate) :where(.{w}timeline__item){width:50%;padding-inline:0 2em;text-align:end}
:where(.{w}timeline--alternate) :where(.{w}timeline__item)::before{inset-inline-start:auto;inset-inline-end:-1px}
:where(.{w}timeline--alternate) :where(.{w}timeline__marker){inset-inline-start:auto;inset-inline-end:-6px}
:where(.{w}timeline--alternate) :where(.{w}timeline__item:nth-child(even)){margin-inline-start:50%;padding-inline:2em 0;text-align:start}
:where(.{w}timeline--alternate) :where(.{w}timeline__item:nth-child(even))::before{inset-inline-start:-1px;inset-inline-end:auto}
:where(.{w}timeline--alternate) :where(.{w}timeline__item:nth-child(even)) :where(.{w}timeline__marker){inset-inline-start:-6px;inset-inline-end:auto}`;

/** Applied at and below the narrowest breakpoint. */
export const EXTRA_NARROW = `:where(.{w}image-box--start,.{w}image-box--end,.{w}team-member--horizontal){flex-direction:column}
:where(.{w}image-box--start,.{w}image-box--end) :where(.{w}image-box__media){width:100%}
:where(.{w}stats--divided) :where(.{w}stats__item + .{w}stats__item){padding-inline-start:0;border-inline-start:0}
:where(.{w}price-list__head){flex-wrap:wrap}`;

export const EXTRA_REDUCED_MOTION = `@media (prefers-reduced-motion:reduce){:where(.{w}flip-box__inner,.{w}toggle__marker,.{w}faq__marker,.{w}tooltip-text__tip,.{w}hotspot__tip,.{w}back-to-top,.{w}logo-strip__img){transition:none}
:where(.{w}marquee__track,.{w}logo-strip__track,.{w}animated-headline__word,.{w}animated-headline__caret,.{w}modal__backdrop,.{w}off-canvas__backdrop,.{w}modal__panel,.{w}off-canvas__panel){animation:none}
:where(.{w}hotspot--pulse) :where(.{w}hotspot__marker)::before{animation:none;display:none}
:where(.{w}marquee__track--copy,.{w}logo-strip__track--copy){display:none}
:where(.{w}marquee__viewport,.{w}logo-strip__viewport){overflow-x:auto;-webkit-mask-image:none;mask-image:none}}`;
