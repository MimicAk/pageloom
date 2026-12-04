import type { LinkValue } from '@mimicak/pageloom-core';
import type { ControlProps } from '../context';

function relTokens(rel: string | undefined): string[] {
  return (rel ?? '').split(/\s+/).filter(Boolean);
}

export function LinkControl({ id, field, value, onChange }: ControlProps<LinkValue>) {
  const link: LinkValue = value && typeof value === 'object' ? value : { href: typeof value === 'string' ? value : '' };
  const rel = relTokens(link.rel);
  const update = (patch: Partial<LinkValue>) => {
    const next: LinkValue = { ...link, ...patch };
    if (!next.target || next.target === '_self') delete next.target;
    if (!next.rel) delete next.rel;
    onChange(next.href || next.target || next.rel ? next : undefined);
  };
  const toggleRel = (token: string, on: boolean) => {
    const tokens = rel.filter((t) => t !== token);
    if (on) tokens.push(token);
    update({ rel: tokens.join(' ') });
  };
  return (
    <div className="lme-link">
      <input
        id={id}
        className="lme-input"
        type="url"
        inputMode="url"
        spellCheck={false}
        value={link.href ?? ''}
        placeholder={field.placeholder ?? 'https://… or /page'}
        onChange={(event) => update({ href: event.target.value })}
      />
      <label className="lme-check">
        <input
          type="checkbox"
          checked={link.target === '_blank'}
          onChange={(event) => update({ target: event.target.checked ? '_blank' : undefined })}
        />
        <span>Open in a new tab</span>
      </label>
      <label className="lme-check">
        <input type="checkbox" checked={rel.includes('nofollow')} onChange={(event) => toggleRel('nofollow', event.target.checked)} />
        <span>Tell search engines not to follow</span>
      </label>
    </div>
  );
}
