/**
 * Resize handles maths. Pure functions, so they can be tested without a browser.
 *
 * Sizes are stored so they stay responsive: the width as a percentage of the parent's
 * content box (with `max-width: 100%`, so an element never overflows its column), and the
 * height as an aspect ratio for pictures (they scale with the screen and crop with
 * `object-fit: cover`) or as a minimum height for everything else. Each breakpoint keeps
 * its own values, because the declarations go to the active style target.
 */

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const RESIZE_EDGES: ResizeEdge[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Width percentages the width snaps to (within `SNAP_TOLERANCE` percentage points). */
export const WIDTH_SNAPS = [25, 100 / 3, 50, 200 / 3, 75, 100];
export const SNAP_TOLERANCE = 1.5;
export const MIN_SIZE = 24;

export interface ResizeStart {
  edge: ResizeEdge;
  /** Element size in canvas px when the drag began. */
  width: number;
  height: number;
  /** Content width of the parent, in canvas px. */
  parentWidth: number;
  /** Natural width / height of a picture, to snap back to its original shape. */
  naturalRatio?: number | null;
}

export interface ResizeModifiers {
  /** Frees the proportions on a corner. */
  free?: boolean;
  /** Turns snapping off. */
  noSnap?: boolean;
}

export interface ResizeResult {
  width: number;
  height: number;
  /** Width as a percentage of the parent. */
  percent: number;
  /** What the size snapped to, for the readout; `null` when it did not snap. */
  snapped: string | null;
}

export const isCorner = (edge: ResizeEdge) => edge.length === 2;
export const changesHeight = (edge: ResizeEdge) => edge !== 'e' && edge !== 'w';

/**
 * The new size for a drag of `dx`/`dy` canvas px. Corners keep the proportions unless
 * `free`; edges change one dimension only. Elements are laid out from their start edge,
 * so dragging the left (or top) edge outwards grows them by the same amount.
 */
export function resizeBox(start: ResizeStart, dx: number, dy: number, modifiers: ResizeModifiers = {}): ResizeResult {
  const horizontal = start.edge.includes('e') ? 1 : start.edge.includes('w') ? -1 : 0;
  const vertical = start.edge.includes('s') ? 1 : start.edge.includes('n') ? -1 : 0;
  const ratio = start.width / Math.max(1, start.height);
  const locked = isCorner(start.edge) && !modifiers.free;
  const parent = Math.max(1, start.parentWidth);

  let width = horizontal ? start.width + horizontal * dx : start.width;
  let height = vertical ? start.height + vertical * dy : start.height;
  if (locked) {
    // Follow whichever axis moved further, in proportion.
    if (Math.abs(horizontal * dx) / ratio >= Math.abs(vertical * dy)) height = width / ratio;
    else width = height * ratio;
  }
  width = Math.min(Math.max(MIN_SIZE, width), parent);
  height = Math.max(MIN_SIZE, locked ? width / ratio : height);

  let percent = (width / parent) * 100;
  let snapped: string | null = null;
  if (!modifiers.noSnap) {
    if (horizontal) {
      const snap = WIDTH_SNAPS.find((value) => Math.abs(percent - value) < SNAP_TOLERANCE);
      if (snap !== undefined) {
        percent = snap;
        width = (snap / 100) * parent;
        if (locked) height = width / ratio;
        snapped = `${Math.round(snap)}%`;
      }
    }
    const natural = start.naturalRatio;
    if (natural && !locked && Math.abs(width / height - natural) < 0.03) {
      height = width / natural;
      snapped = snapped ? `${snapped}, original shape` : 'original shape';
    }
  }
  return { width, height, percent, snapped };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Custom properties the image widget reads (see the react package's base CSS). */
export const pictureVars = (prefix: string) => ({
  ratio: `--${prefix}-img-ratio`,
  width: `--${prefix}-img-w`,
  height: `--${prefix}-img-h`,
  fit: `--${prefix}-img-fit`,
});

/** Every property a resize writes; "reset size" removes these. */
export function sizeProperties(prefix: string): string[] {
  const v = pictureVars(prefix);
  return ['width', 'maxWidth', 'minHeight', v.ratio, v.width, v.height, v.fit];
}

/** The style declarations for a finished resize. */
export function resizeDeclarations(
  result: Pick<ResizeResult, 'width' | 'height' | 'percent'>,
  options: { picture: boolean; heightChanged: boolean; prefix: string },
): Record<string, string> {
  const out: Record<string, string> = { width: `${round1(result.percent)}%`, maxWidth: '100%' };
  if (options.picture) {
    const v = pictureVars(options.prefix);
    out[v.ratio] = `${Math.round(result.width)} / ${Math.round(result.height)}`;
    out[v.width] = '100%';
    out[v.height] = 'auto';
    out[v.fit] = 'cover';
  } else if (options.heightChanged) {
    out.minHeight = `${Math.round(result.height)}px`;
  }
  return out;
}

/** The readout shown next to the handles. */
export function sizeLabel(result: ResizeResult): string {
  return `${Math.round(result.width)} × ${Math.round(result.height)} px · ${round1(result.percent)}% wide${result.snapped ? ` · ${result.snapped}` : ''}`;
}
