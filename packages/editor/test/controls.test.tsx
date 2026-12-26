// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryDataSource, type ControlField } from '@mimicak/pageloom-core';
import { icons } from 'lucide-react';
import { EditorContext, type ControlProps, type EditorEnv } from '../src/context';
import { builtinControls, FieldList, listControlTypes, registerControl, resolveControl } from '../src/controls';
import { toPickerHex } from '../src/controls/color';
import { listIconNames, searchIcons } from '../src/controls/icon';
import { formatBytes } from '../src/controls/media';
import { moveItem, reorderIndex } from '../src/controls/repeater';
import { formatSpacing, parseSpacing, withUnit } from '../src/controls/spacing';
import { iconKey, iconName } from '../src/selectors';
import { testConfig } from './helpers';

afterEach(cleanup);

/** A FieldList wired to local state, like the Content tab wires it to the store. */
function Harness({
  fields,
  initial = {},
  onValues,
  env,
}: {
  fields: Record<string, ControlField>;
  initial?: Record<string, unknown>;
  onValues?: (values: Record<string, unknown>) => void;
  env?: Partial<EditorEnv>;
}) {
  const [values, setValues] = useState(initial);
  const list = (
    <FieldList
      fields={fields}
      values={values}
      idPrefix="t"
      onChange={(name, value) => {
        const next = { ...values };
        if (value === undefined) delete next[name];
        else next[name] = value;
        setValues(next);
        onValues?.(next);
      }}
    />
  );
  return env ? <EditorContext.Provider value={env as EditorEnv}>{list}</EditorContext.Provider> : list;
}

function setup(fields: Record<string, ControlField>, initial?: Record<string, unknown>, env?: Partial<EditorEnv>) {
  const onValues = vi.fn();
  render(<Harness fields={fields} initial={initial} onValues={onValues} env={env} />);
  const last = () => onValues.mock.calls[onValues.mock.calls.length - 1]?.[0] as Record<string, unknown>;
  return { onValues, last };
}

describe('registry', () => {
  it('has a control for every built-in type', () => {
    const types = ['text', 'textarea', 'richtext', 'number', 'slider', 'select', 'toggle', 'color', 'media', 'link', 'icon', 'spacing', 'code', 'repeater', 'group'];
    expect(Object.keys(builtinControls).sort()).toEqual([...types].sort());
    for (const type of types) expect(resolveControl(type)).toBeTypeOf('function');
    expect(listControlTypes()).toEqual(expect.arrayContaining(types));
  });

  it('renders a control registered by the host, and says so when a type is unknown', () => {
    function Stars({ id, value, onChange }: ControlProps<number>) {
      return (
        <button id={id} type="button" onClick={() => onChange((value ?? 0) + 1)}>
          {value ?? 0} stars
        </button>
      );
    }
    const fields = { rating: { type: 'stars', label: 'Rating' }, other: { type: 'mystery' } };
    const first = setup(fields, { rating: 2 });
    expect(screen.getByText(/No control is registered for the type “stars”/)).toBeTruthy();
    cleanup();

    const unregister = registerControl('stars', Stars);
    const second = setup(fields, { rating: 2 });
    fireEvent.click(screen.getByLabelText('Rating'));
    expect(second.last()).toEqual({ rating: 3 });
    expect(screen.getByText(/type “mystery”/)).toBeTruthy();
    unregister();
    expect(resolveControl('stars')).toBeUndefined();
    expect(first.onValues).not.toHaveBeenCalled();
  });

  it('skips malformed fields and contains a control that throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = () => {
      throw new Error('boom');
    };
    const unregister = registerControl('broken', Broken);
    const fields = {
      // A section list spread into a field map leaves entries like this one.
      '0': { id: 'content', title: 'Content', fields: {} },
      bad: { type: 'broken', label: 'Bad one' },
      title: { type: 'text', label: 'Title' },
    } as unknown as Record<string, ControlField>;
    setup(fields, { title: 'Hi' });
    expect(screen.getByText(/The setting “Bad one” could not be shown/)).toBeTruthy();
    expect(screen.getByLabelText('Title')).toBeTruthy();
    expect(warn).toHaveBeenCalled();
    unregister();
    warn.mockRestore();
    error.mockRestore();
  });

  it('prefers the editor’s own controls prop over the global registry', () => {
    const Local = () => <span>local control</span>;
    const Global = () => <span>global control</span>;
    const unregister = registerControl('badge', Global);
    expect(resolveControl('badge', { badge: Local })).toBe(Local);
    expect(resolveControl('badge', {})).toBe(Global);
    setup({ b: { type: 'badge' } }, {}, { controls: { badge: Local }, config: testConfig() });
    expect(screen.getByText('local control')).toBeTruthy();
    unregister();
  });
});

describe('basic controls', () => {
  it('edits text, textarea and code as strings', () => {
    const { last } = setup({
      title: { type: 'text', label: 'Title', placeholder: 'Type here' },
      body: { type: 'textarea', label: 'Body' },
      css: { type: 'code', label: 'CSS' },
    });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Hello' } });
    expect(last()).toEqual({ title: 'Hello' });
    expect((screen.getByLabelText('Title') as HTMLInputElement).placeholder).toBe('Type here');
    fireEvent.change(screen.getByLabelText('Body'), { target: { value: 'Line 1\nLine 2' } });
    fireEvent.change(screen.getByLabelText('CSS'), { target: { value: 'a { }' } });
    expect(last()).toEqual({ title: 'Hello', body: 'Line 1\nLine 2', css: 'a { }' });
  });

  it('stores numbers, removes an emptied number, and clamps on blur', () => {
    const { last } = setup({ size: { type: 'number', label: 'Size', min: 0, max: 10, unit: 'px' } }, { size: 4 });
    const input = screen.getByLabelText('Size') as HTMLInputElement;
    expect(input.value).toBe('4');
    fireEvent.change(input, { target: { value: '7.5' } });
    expect(last()).toEqual({ size: 7.5 });
    fireEvent.change(input, { target: { value: '40' } });
    fireEvent.blur(input);
    expect(last()).toEqual({ size: 10 });
    fireEvent.change(input, { target: { value: '' } });
    expect(last()).toEqual({});
    expect(screen.getByText('px')).toBeTruthy();
  });

  it('keeps the slider and its number field in step', () => {
    const { last } = setup({ gap: { type: 'slider', label: 'Gap', min: 0, max: 50, step: 5 } }, { gap: 10 });
    const range = screen.getByLabelText('Gap') as HTMLInputElement;
    expect(range.type).toBe('range');
    fireEvent.change(range, { target: { value: '25' } });
    expect(last()).toEqual({ gap: 25 });
    fireEvent.change(screen.getByLabelText('Gap as a number'), { target: { value: '80' } });
    expect(last()).toEqual({ gap: 50 });
  });

  it('keeps the type of select option values', () => {
    const { last } = setup(
      {
        columns: {
          type: 'select',
          label: 'Columns',
          options: [
            { label: 'Two', value: 2 },
            { label: 'Three', value: 3 },
            { label: 'Auto', value: true },
          ],
        },
      },
      { columns: 2 },
    );
    const select = screen.getByLabelText('Columns') as HTMLSelectElement;
    expect(select.selectedOptions[0]?.textContent).toBe('Two');
    fireEvent.change(select, { target: { value: '1' } });
    expect(last()).toEqual({ columns: 3 });
    fireEvent.change(select, { target: { value: '2' } });
    expect(last()).toEqual({ columns: true });
  });

  it('toggles a switch', () => {
    const { last } = setup({ open: { type: 'toggle', label: 'Open by default' } });
    const toggle = screen.getByRole('switch', { name: 'Open by default' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(last()).toEqual({ open: true });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(last()).toEqual({ open: false });
  });
});

describe('conditions', () => {
  it('shows a field only while its `when` condition holds', () => {
    setup({
      showLink: { type: 'toggle', label: 'Has a link' },
      url: { type: 'text', label: 'Address', when: { field: 'showLink', truthy: true } },
      kind: { type: 'select', label: 'Kind', options: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] },
      extra: { type: 'text', label: 'Only for B', when: [{ field: 'kind', eq: 'b' }, { field: 'showLink', truthy: true }] },
    });
    expect(screen.queryByLabelText('Address')).toBeNull();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByLabelText('Address')).toBeTruthy();
    expect(screen.queryByLabelText('Only for B')).toBeNull();
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: '1' } });
    expect(screen.getByLabelText('Only for B')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.queryByLabelText('Only for B')).toBeNull();
  });
});

describe('reset to source', () => {
  it('marks stored fields and resets one', () => {
    const onReset = vi.fn();
    render(
      <FieldList
        fields={{ title: { type: 'text', label: 'Title' }, note: { type: 'text', label: 'Note' } }}
        values={{ title: 'Edited', note: 'Source' }}
        stored={{ title: 'Edited' }}
        idPrefix="r"
        onChange={() => {}}
        onReset={onReset}
        resetLabel="Reset to source"
      />,
    );
    const reset = screen.getByRole('button', { name: 'Reset to source: Title' });
    expect(screen.queryByRole('button', { name: 'Reset to source: Note' })).toBeNull();
    fireEvent.click(reset);
    expect(onReset).toHaveBeenCalledWith('title');
  });
});

describe('color', () => {
  it('accepts typed values, the native picker and clears', () => {
    const { last } = setup({ tint: { type: 'color', label: 'Tint' } });
    fireEvent.change(screen.getByLabelText('Tint'), { target: { value: 'rgb(1 2 3)' } });
    expect(last()).toEqual({ tint: 'rgb(1 2 3)' });
    fireEvent.change(screen.getByLabelText('Tint picker'), { target: { value: '#ff0000' } });
    expect(last()).toEqual({ tint: '#ff0000' });
    fireEvent.click(screen.getByRole('button', { name: 'Clear colour' }));
    expect(last()).toEqual({});
  });

  it('offers the config’s colour tokens as swatches', () => {
    const { last } = setup({ tint: { type: 'color', label: 'Tint' } }, {}, { config: testConfig(), controls: {} });
    const swatch = screen.getByRole('button', { name: 'Brand' });
    fireEvent.click(swatch);
    expect(last()).toEqual({ tint: '#0f766e' });
    expect(swatch.getAttribute('aria-pressed')).toBe('true');
  });

  it('feeds the native picker a full hex value', () => {
    expect(toPickerHex('#AbC')).toBe('#aabbcc');
    expect(toPickerHex('#123456')).toBe('#123456');
    expect(toPickerHex('var(--brand)')).toBe('#000000');
    expect(toPickerHex(undefined, '#ffffff')).toBe('#ffffff');
  });
});

describe('spacing', () => {
  it('parses and formats CSS shorthand', () => {
    expect(parseSpacing('10px')).toEqual(['10px', '10px', '10px', '10px']);
    expect(parseSpacing('10px 20px')).toEqual(['10px', '20px', '10px', '20px']);
    expect(parseSpacing('1px 2px 3px')).toEqual(['1px', '2px', '3px', '2px']);
    expect(parseSpacing('1px 2px 3px 4px')).toEqual(['1px', '2px', '3px', '4px']);
    expect(parseSpacing('calc(1px + 2px) 4px')).toEqual(['calc(1px + 2px)', '4px', 'calc(1px + 2px)', '4px']);
    expect(parseSpacing(undefined)).toEqual(['', '', '', '']);
    expect(parseSpacing(8)).toEqual(['8px', '8px', '8px', '8px']);
    expect(formatSpacing(['10px', '10px', '10px', '10px'])).toBe('10px');
    expect(formatSpacing(['10px', '20px', '10px', '20px'])).toBe('10px 20px');
    expect(formatSpacing(['1px', '2px', '3px', '2px'])).toBe('1px 2px 3px');
    expect(formatSpacing(['1px', '2px', '3px', '4px'])).toBe('1px 2px 3px 4px');
    expect(formatSpacing(['', '4px', '', ''])).toBe('0 4px 0 0');
    expect(formatSpacing(['', '', '', ''])).toBeUndefined();
    expect(withUnit('12')).toBe('12px');
    expect(withUnit('1.5', 'rem')).toBe('1.5rem');
    expect(withUnit('0')).toBe('0');
    expect(withUnit('auto')).toBe('auto');
    expect(withUnit('2em')).toBe('2em');
    expect(withUnit(' ')).toBe('');
  });

  it('sets all sides while linked and one side when unlinked', () => {
    const { last } = setup({ padding: { type: 'spacing', label: 'Padding' } }, { padding: '8px' });
    const group = screen.getByRole('group', { name: 'Padding' });
    const inputs = within(group).getAllByRole('textbox') as HTMLInputElement[];
    expect(inputs.map((input) => input.value)).toEqual(['8px', '8px', '8px', '8px']);
    fireEvent.change(inputs[0]!, { target: { value: '16' } });
    expect(last()).toEqual({ padding: '16px' });
    fireEvent.click(within(group).getByRole('button', { name: /linked/i }));
    fireEvent.change(inputs[1]!, { target: { value: '2rem' } });
    expect(last()).toEqual({ padding: '16px 2rem 16px 16px' });
    fireEvent.change(inputs[3]!, { target: { value: '2rem' } });
    expect(last()).toEqual({ padding: '16px 2rem' });
  });
});

describe('link', () => {
  it('builds a link value and drops it when emptied', () => {
    const { last } = setup({ link: { type: 'link', label: 'Link' } });
    fireEvent.change(screen.getByLabelText('Link'), { target: { value: '/pricing' } });
    expect(last()).toEqual({ link: { href: '/pricing' } });
    fireEvent.click(screen.getByLabelText('Open in a new tab'));
    expect(last()).toEqual({ link: { href: '/pricing', target: '_blank' } });
    fireEvent.click(screen.getByLabelText(/not to follow/));
    expect(last()).toEqual({ link: { href: '/pricing', target: '_blank', rel: 'nofollow' } });
    fireEvent.click(screen.getByLabelText('Open in a new tab'));
    fireEvent.click(screen.getByLabelText(/not to follow/));
    fireEvent.change(screen.getByLabelText('Link'), { target: { value: '' } });
    expect(last()).toEqual({});
  });
});

describe('media', () => {
  it('takes a pasted address and alternative text', () => {
    const { last } = setup({ image: { type: 'media', label: 'Image' } });
    fireEvent.change(screen.getByLabelText('Image address'), { target: { value: 'https://example.test/a.png' } });
    expect(last()).toEqual({ image: { url: 'https://example.test/a.png' } });
    fireEvent.change(screen.getByLabelText('Alternative text'), { target: { value: 'A cat' } });
    expect(last()).toEqual({ image: { url: 'https://example.test/a.png', alt: 'A cat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(last()).toEqual({});
  });

  it('picks an asset from the data source and uploads through it', async () => {
    const dataSource = createMemoryDataSource();
    const asset = { id: 'a1', url: '/files/cat.png', name: 'cat.png', mime: 'image/png', size: 2048, width: 640, height: 480, createdAt: '2026-01-01T00:00:00Z' };
    vi.spyOn(dataSource, 'listAssets').mockResolvedValue([asset, { ...asset, id: 'a2', name: 'notes.pdf', mime: 'application/pdf' }]);
    const upload = vi.spyOn(dataSource, 'uploadAsset').mockResolvedValue({ ...asset, id: 'a3', name: 'dog.png', url: '/files/dog.png' });
    const { last } = setup({ image: { type: 'media', label: 'Image' } }, {}, { dataSource, config: testConfig(), controls: {} });

    fireEvent.click(screen.getByRole('button', { name: 'Choose file' }));
    const dialog = await screen.findByRole('dialog', { name: 'Choose a file' });
    await within(dialog).findByText('cat.png');
    // Only images are offered for an image field.
    expect(within(dialog).queryByText('notes.pdf')).toBeNull();
    expect(within(dialog).getByText(/640×480 · 2\.0 KB/)).toBeTruthy();

    const file = new File(['x'], 'dog.png', { type: 'image/png' });
    fireEvent.change(dialog.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await within(dialog).findByText('dog.png');
    expect(upload).toHaveBeenCalledWith(file, 'dog.png');

    fireEvent.click(within(dialog).getByText('cat.png'));
    expect(last()).toEqual({ image: { url: '/files/cat.png', id: 'a1', width: 640, height: 480 } });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('explains a failed asset listing', async () => {
    const dataSource = createMemoryDataSource();
    vi.spyOn(dataSource, 'listAssets').mockRejectedValue(new Error('Forbidden'));
    setup({ image: { type: 'media', label: 'Image' } }, {}, { dataSource, config: testConfig(), controls: {} });
    fireEvent.click(screen.getByRole('button', { name: 'Choose file' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not be loaded. Forbidden/);
  });

  it('formats file sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(150_000)).toBe('146 KB');
    expect(formatBytes(3_500_000)).toBe('3.3 MB');
  });
});

describe('icon', () => {
  it('converts between stored names and icon keys', () => {
    expect(iconKey('arrow-right')).toBe('ArrowRight');
    expect(iconKey('grid-2x2')).toBe('Grid2x2');
    expect(iconName('ArrowRight')).toBe('arrow-right');
    expect(iconName('AArrowDown')).toBe('a-arrow-down');
    expect(iconKey(iconName('Grid2x2'))).toBe('Grid2x2');
    // Every name the picker offers resolves back to an icon of the set.
    const keys = new Set(Object.keys(icons));
    for (const name of listIconNames()) expect(keys.has(iconKey(name)), name).toBe(true);
  });

  it('searches the icon set by words', () => {
    const names = ['arrow-left', 'arrow-right', 'circle-arrow-right', 'mail'];
    expect(searchIcons('arrow right', names)).toEqual(['arrow-right', 'circle-arrow-right']);
    expect(searchIcons('', names)).toEqual(names);
    expect(searchIcons('zebra', names)).toEqual([]);
    expect(listIconNames()).toContain('arrow-right');
  });

  it('picks an icon from the dialog and removes it', async () => {
    const { last } = setup({ icon: { type: 'icon', label: 'Icon' } });
    fireEvent.click(screen.getByLabelText('Icon'));
    const dialog = await screen.findByRole('dialog', { name: 'Choose an icon' });
    fireEvent.change(within(dialog).getByLabelText('Search icons'), { target: { value: 'arrow right' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'arrow-right' }));
    expect(last()).toEqual({ icon: 'arrow-right' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(last()).toEqual({});
  });
});

describe('richtext', () => {
  it('shows the stored HTML, emits sanitised HTML and has a labelled toolbar', () => {
    const { last } = setup({ body: { type: 'richtext', label: 'Body' } }, { body: '<p>Hello <strong>you</strong></p>' });
    const area = screen.getByRole('textbox', { name: 'Body' });
    expect(area.innerHTML).toBe('<p>Hello <strong>you</strong></p>');
    area.innerHTML = '<p onclick="steal()">Hi<script>alert(1)</script></p>';
    fireEvent.input(area);
    const html = last().body as string;
    expect(html).toContain('Hi');
    expect(html).not.toMatch(/script|onclick/);
    const toolbar = screen.getByRole('toolbar', { name: 'Text formatting' });
    for (const name of ['Bold', 'Italic', 'Underline', 'Bulleted list', 'Numbered list', 'Link', 'Clear formatting']) {
      expect(within(toolbar).getByRole('button', { name })).toBeTruthy();
    }
    area.innerHTML = '';
    fireEvent.input(area);
    expect(last()).toEqual({});
  });
});

describe('repeater and group', () => {
  const fields: Record<string, ControlField> = {
    items: {
      type: 'repeater',
      label: 'Tabs',
      itemLabel: 'title',
      fields: { title: { type: 'text', label: 'Title', default: 'New tab' }, body: { type: 'textarea', label: 'Body' } },
    },
  };
  const three = { items: [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }] };
  const titles = () => screen.getAllByRole('button', { expanded: false }).concat(screen.queryAllByRole('button', { expanded: true }));

  it('moves items in an array', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b', 'c'], 1, 99)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
    const rows = [{ top: 0, height: 30 }, { top: 34, height: 30 }, { top: 68, height: 30 }];
    expect(reorderIndex(rows, 5)).toBe(0);
    expect(reorderIndex(rows, 40)).toBe(1);
    expect(reorderIndex(rows, 60)).toBe(2);
    expect(reorderIndex(rows, 200)).toBe(3);
  });

  it('adds a row with the field defaults and edits it', () => {
    const { last } = setup(fields, {});
    expect(screen.getByText('No items yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add tab/i }));
    expect(last()).toEqual({ items: [{ title: 'New tab' }] });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Pricing' } });
    expect(last()).toEqual({ items: [{ title: 'Pricing' }] });
    expect(screen.getByRole('button', { name: 'Pricing', expanded: true })).toBeTruthy();
  });

  it('reorders rows with the move buttons, duplicates and removes', () => {
    const { last } = setup(fields, three);
    expect(titles()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Move One down' }));
    expect(last()).toEqual({ items: [{ title: 'Two' }, { title: 'One' }, { title: 'Three' }] });
    fireEvent.click(screen.getByRole('button', { name: 'Move Three up' }));
    expect((last().items as Array<{ title: string }>).map((item) => item.title)).toEqual(['Two', 'Three', 'One']);
    expect((screen.getByRole('button', { name: 'Move Two up' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Move One down' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Three' }));
    expect((last().items as Array<{ title: string }>).map((item) => item.title)).toEqual(['Two', 'Three', 'Three', 'One']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Two' }));
    expect((last().items as Array<{ title: string }>).map((item) => item.title)).toEqual(['Three', 'Three', 'One']);
  });

  it('edits a group as a nested object', () => {
    const { last } = setup(
      { cta: { type: 'group', label: 'Call to action', fields: { label: { type: 'text', label: 'Label' }, primary: { type: 'toggle', label: 'Primary' } } } },
      { cta: { label: 'Buy' } },
    );
    const group = screen.getByRole('group', { name: 'Call to action' });
    fireEvent.change(within(group).getByLabelText('Label'), { target: { value: 'Buy now' } });
    fireEvent.click(within(group).getByRole('switch', { name: 'Primary' }));
    expect(last()).toEqual({ cta: { label: 'Buy now', primary: true } });
  });
});
