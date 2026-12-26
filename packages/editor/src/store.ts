import {
  canPlace,
  cloneNode,
  createEmptyDocument,
  createHistory,
  createNode,
  duplicateNode as coreDuplicate,
  instantiateTemplate,
  insertNode,
  moveNode as coreMove,
  normalizeDocument,
  removeNode as coreRemove,
  setStyleValue,
  updateNode,
  updateNodeProps,
  updateOverride,
  walkDocument,
  type EditableOverride,
  type EditableRegistration,
  type History,
  type NodeLocation,
  type NodeMeta,
  type NodeStyle,
  type NodeTemplate,
  type PageSettings,
  type Placement,
  type RegionRegistration,
  type Selection,
  type LoomConfig,
  type LoomDataSource,
  type LoomDocument,
  type LoomNode,
} from '@mimicak/pageloom-core';

export interface EditorProblem {
  /** `conflict`: someone else saved a newer draft (HTTP 409). */
  kind: 'error' | 'conflict';
  action: 'load' | 'save' | 'publish' | 'restore';
  message: string;
}

export interface EditorState {
  pageKey: string;
  status: 'loading' | 'ready' | 'error';
  /** The live document. Every change produces a new object. */
  document: LoomDocument;
  /** The document as last saved or loaded; `null` when the page does not exist on the server yet. */
  savedDocument: LoomDocument | null;
  version: number | undefined;
  canUndo: boolean;
  canRedo: boolean;
  selection: Selection;
  hover: Selection;
  breakpoint: string;
  /** Which state the Style tab edits. */
  styleState: 'normal' | 'hover';
  preview: boolean;
  busy: 'idle' | 'saving' | 'publishing';
  problem: EditorProblem | null;
  lastSavedAt: number | null;
  /** The draft has changes that are not published. */
  unpublished: boolean;
  regions: Record<string, RegionRegistration>;
  editables: Record<string, EditableRegistration>;
  canvasReady: boolean;
  /** Whether the canvas page renders the document's root area (false on a hand-written page with regions only). */
  hasRootArea: boolean;
  clipboard: LoomNode | null;
}

export interface EditorStoreOptions {
  config: LoomConfig;
  dataSource: LoomDataSource;
  pageKey: string;
  title?: string;
}

export interface EditorStore {
  readonly config: LoomConfig;
  readonly dataSource: LoomDataSource;
  getState(): EditorState;
  subscribe(listener: () => void): () => void;

  load(): Promise<void>;
  save(options?: { overwrite?: boolean }): Promise<boolean>;
  publish(): Promise<boolean>;
  restoreRevision(revisionId: string): Promise<boolean>;
  dismissProblem(): void;

  select(selection: Selection): void;
  setHover(selection: Selection): void;
  selectParent(): void;
  setBreakpoint(id: string): void;
  setStyleState(state: 'normal' | 'hover'): void;
  setPreview(preview: boolean): void;

  canPlaceAt(type: string, placement: Placement): boolean;
  /** Inserts a new widget. Without a placement it goes after the selection. Returns the new node id. */
  insertWidget(type: string, placement?: Placement): string | null;
  /**
   * Moves a node. `placement.index` is the position among the target list's current children
   * (as seen on screen, the moved node included when it is already in that list).
   */
  moveNode(id: string, placement: Placement): boolean;
  /** Whether `moveNode` with the same arguments would change the document. */
  canMoveTo(id: string, placement: Placement): boolean;
  removeNode(id: string): void;
  duplicateNode(id: string): string | null;
  renameNode(id: string, label: string): void;
  toggleHidden(id: string): void;
  toggleLocked(id: string): void;
  /** Where a new node of `type` would go without an explicit placement (after the selection, else the end of the page). */
  defaultPlacement(type: string): Placement | null;
  /**
   * Inserts one or several templates (a block) as one undo step, one after the other from
   * `placement` (default: after the selection). Returns the new top-level node ids, or `null`
   * when a template's type is not registered or may not go there.
   */
  insertTemplate(template: NodeTemplate | NodeTemplate[], placement?: Placement): string[] | null;
  /** Whether `insertTemplate` with the same arguments would succeed. */
  canInsertTemplate(template: NodeTemplate | NodeTemplate[], placement?: Placement): boolean;
  /** Moves a node one place up (`-1`) or down (`1`) among its siblings. */
  moveBy(id: string, delta: -1 | 1): boolean;
  canMoveBy(id: string, delta: -1 | 1): boolean;
  /** Puts the node inside a new container that takes its place. Returns the container's id. */
  wrapInContainer(id: string, containerType?: string): string | null;
  canWrapInContainer(id: string, containerType?: string): boolean;

  /** Sets one prop on a node or an editable override. `undefined` removes it. */
  setProp(target: Selection, name: string, value: unknown, mergeKey?: string): void;
  /** Sets one style declaration. `styleTarget` is `base`, `hover` or a breakpoint id. */
  setStyle(target: Selection, styleTarget: string, property: string, value: string | number | undefined): void;
  /**
   * Several declarations in one undo step. Quick edits of the same properties merge into
   * one step; pass a `mergeKey` to choose what merges (a fresh key per gesture, such as
   * one resize drag, gives every gesture its own step).
   */
  setStyles(target: Selection, styleTarget: string, declarations: Record<string, string | number | undefined>, mergeKey?: string): void;
  setMeta(target: Selection, patch: Partial<NodeMeta>, mergeKey?: string): void;
  /** Removes an editable's override, or just one prop of it. */
  resetOverride(editableId: string, prop?: string): void;
  updateSettings(patch: Partial<PageSettings>, mergeKey?: string): void;
  setTitle(title: string): void;
  /** Title and settings in one undo step. Empty strings remove a setting. */
  updatePage(patch: { title?: string; settings?: Partial<PageSettings> }): void;

  copy(id?: string): boolean;
  paste(): string | null;
  undo(): void;
  redo(): void;

  registerRegion(registration: RegionRegistration): () => void;
  registerEditable(registration: EditableRegistration): () => void;
  setCanvasReady(ready: boolean, info?: { hasRootArea?: boolean }): void;
}

// ---------------------------------------------------------------------------
// Document index: one walk per document object, shared by every reader.
// ---------------------------------------------------------------------------

const indexCache = new WeakMap<LoomDocument, Map<string, NodeLocation>>();

export function indexDocument(document: LoomDocument): Map<string, NodeLocation> {
  let index = indexCache.get(document);
  if (!index) {
    const built = new Map<string, NodeLocation>();
    walkDocument(document, (node, location) => {
      built.set(node.id, { ...location, ancestors: [...location.ancestors] });
    });
    index = built;
    indexCache.set(document, index);
  }
  return index;
}

export function locate(document: LoomDocument, id: string): NodeLocation | null {
  return indexDocument(document).get(id) ?? null;
}

export const isDirty = (state: EditorState): boolean => state.document !== state.savedDocument;

/** `default` and `undefined` both mean the `children` slot. */
export function slotName(slot: string | undefined): string | undefined {
  return slot === undefined || slot === 'default' ? undefined : slot;
}

export function placementAt(location: NodeLocation, index: number): Placement {
  return location.parent
    ? { parentId: location.parent.id, slot: slotName(location.slot), index }
    : { area: location.area, index };
}

function samePlacementList(a: Placement, location: NodeLocation): boolean {
  if ('parentId' in a) {
    return location.parent?.id === a.parentId && slotName(location.slot) === slotName(a.slot);
  }
  if (location.parent) return false;
  if (a.area.kind === 'root') return location.area.kind === 'root';
  return location.area.kind === 'region' && location.area.regionId === a.area.regionId;
}

export function childrenOf(node: LoomNode, slot?: string): LoomNode[] {
  const name = slotName(slot);
  return (name ? node.slots?.[name] : node.children) ?? [];
}

function describeError(error: unknown, action: EditorProblem['action']): EditorProblem {
  const e = error as { code?: unknown; status?: unknown; message?: unknown } | null;
  const conflict = e?.code === 'conflict' || e?.status === 409;
  let message = typeof e?.message === 'string' && e.message ? e.message : 'Unknown error';
  if (e?.code === 'unauthorized' || e?.code === 'forbidden') {
    message = 'You are not allowed to do this. Check that you are still signed in.';
  }
  return { kind: conflict ? 'conflict' : 'error', action, message };
}

const CLIPBOARD_KEY = 'lme-clipboard';

function readStoredClipboard(): LoomNode | null {
  try {
    const raw = globalThis.localStorage?.getItem(CLIPBOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoomNode;
    return parsed && typeof parsed.type === 'string' && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function createEditorStore(options: EditorStoreOptions): EditorStore {
  const { config, dataSource, pageKey } = options;
  const baseBreakpoint = config.breakpoints[0]?.id ?? 'desktop';
  const listeners = new Set<() => void>();

  const initialDocument = createEmptyDocument(pageKey, options.title);
  let history: History<LoomDocument> = createHistory(initialDocument);
  let loadToken = 0;

  let state: EditorState = {
    pageKey,
    status: 'loading',
    document: initialDocument,
    savedDocument: null,
    version: undefined,
    canUndo: false,
    canRedo: false,
    selection: null,
    hover: null,
    breakpoint: baseBreakpoint,
    styleState: 'normal',
    preview: false,
    busy: 'idle',
    problem: null,
    lastSavedAt: null,
    unpublished: false,
    regions: {},
    editables: {},
    canvasReady: false,
    hasRootArea: true,
    clipboard: null,
  };

  function set(patch: Partial<EditorState>): void {
    let changed = false;
    for (const key of Object.keys(patch) as Array<keyof EditorState>) {
      if (!Object.is(state[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  }

  function sameSelection(a: Selection, b: Selection): boolean {
    return a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);
  }

  /** Drops a selection whose target no longer exists. */
  function validSelection(document: LoomDocument, selection: Selection): Selection {
    if (!selection) return null;
    if (selection.kind === 'node') return locate(document, selection.id) ? selection : null;
    return selection;
  }

  function commit(document: LoomDocument, mergeKey?: string, selection?: Selection): void {
    if (document === state.document) {
      if (selection !== undefined) store.select(selection);
      return;
    }
    history = history.push(document, mergeKey);
    const nextSelection = validSelection(document, selection !== undefined ? selection : state.selection);
    set({
      document,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
      selection: sameSelection(nextSelection, state.selection) ? state.selection : nextSelection,
      hover: validSelection(document, state.hover),
    });
  }

  function travel(next: History<LoomDocument>): void {
    if (next.present === state.document) return;
    history = next;
    set({
      document: history.present,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
      selection: validSelection(history.present, state.selection),
      hover: null,
    });
  }

  function resetTo(document: LoomDocument, patch: Partial<EditorState>): void {
    history = createHistory(document);
    set({
      document,
      canUndo: false,
      canRedo: false,
      selection: validSelection(document, state.selection),
      hover: null,
      ...patch,
    });
  }

  function regionAllows(type: string, placement: Placement): boolean {
    if (!('area' in placement) || placement.area.kind !== 'region') return true;
    const allowed = state.regions[placement.area.regionId]?.allowedChildren;
    return !allowed || allowed.includes(type);
  }

  function canPlaceAt(type: string, placement: Placement): boolean {
    if (!config.registry.has(type)) return false;
    if (!regionAllows(type, placement)) return false;
    try {
      return canPlace(config, state.document, type, placement);
    } catch {
      return false;
    }
  }

  /** Where a new node of `type` goes when the user did not point at a place. */
  function defaultPlacement(type: string): Placement | null {
    const document = state.document;
    const candidates: Placement[] = [];
    if (state.selection?.kind === 'node') {
      const location = locate(document, state.selection.id);
      if (location) {
        const selected = location.node;
        const definition = config.registry.get(selected.type);
        const inside: Placement = { parentId: selected.id, index: childrenOf(selected).length };
        const isEmptyContainer = !!definition?.container && childrenOf(selected).length === 0;
        if (isEmptyContainer) candidates.push(inside);
        candidates.push(placementAt(location, location.index + 1));
        if (definition?.container && !isEmptyContainer) candidates.push(inside);
        for (let i = location.ancestors.length - 1; i >= 0; i--) {
          const ancestor = location.ancestors[i];
          const ancestorLocation = ancestor && locate(document, ancestor.id);
          if (ancestorLocation) candidates.push(placementAt(ancestorLocation, ancestorLocation.index + 1));
        }
      }
    }
    if (state.hasRootArea) candidates.push({ area: { kind: 'root' }, index: document.root.length });
    for (const regionId of Object.keys(state.regions)) {
      candidates.push({
        area: { kind: 'region', regionId },
        index: (document.regions[regionId] ?? []).length,
      });
    }
    return candidates.find((placement) => canPlaceAt(type, placement)) ?? null;
  }

  /**
   * Checks a move and returns the placement for core's `moveNode` (which, like this store, takes
   * the index among the list's current children), or `null` when the move is not possible or
   * would change nothing.
   */
  function resolveMove(id: string, placement: Placement): Placement | null {
    const location = locate(state.document, id);
    if (!location || location.node.meta?.locked) return null;
    if ('parentId' in placement) {
      if (placement.parentId === id) return null;
      const target = locate(state.document, placement.parentId);
      if (!target || target.ancestors.some((ancestor) => ancestor.id === id)) return null;
    }
    if (samePlacementList(placement, location)) {
      // Same list: dropping right before or right after itself changes nothing.
      if (placement.index === location.index || placement.index === location.index + 1) return null;
    }
    if (!regionAllows(location.node.type, placement)) return null;
    try {
      return canPlace(config, state.document, location.node.type, placement) ? placement : null;
    } catch {
      return null;
    }
  }

  function isEmptyOverride(value: EditableOverride): boolean {
    return (
      Object.keys(value.props ?? {}).length === 0 &&
      Object.keys(value.style ?? {}).length === 0 &&
      Object.keys(value.meta ?? {}).length === 0
    );
  }

  /** Applies a patch to an editable's override and drops the override once nothing is left in it. */
  function writeOverride(id: string, patch: EditableOverride, mergeKey?: string): void {
    let next = updateOverride(state.document, id, patch);
    const result = next.overrides[id];
    if (result && isEmptyOverride(result)) {
      // Nothing stored before and nothing to store now: not a change.
      if (!state.document.overrides[id]) return;
      next = updateOverride(next, id, null);
    }
    commit(next, mergeKey);
  }

  const orUndefined = <T extends object>(value: T): T | undefined =>
    Object.keys(value).length > 0 ? value : undefined;

  function override(id: string) {
    return state.document.overrides[id] ?? {};
  }

  function withoutKey<T extends Record<string, unknown>>(object: T | undefined, key: string): T {
    const next = { ...(object ?? {}) } as Record<string, unknown>;
    delete next[key];
    return next as T;
  }

  function cleanMeta(meta: NodeMeta): NodeMeta {
    const next: Record<string, unknown> = { ...meta };
    for (const key of Object.keys(next)) {
      const value = next[key];
      if (
        value === undefined ||
        value === '' ||
        value === false ||
        (Array.isArray(value) && value.length === 0) ||
        (typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0)
      ) {
        delete next[key];
      }
    }
    return next as NodeMeta;
  }

  function templatePlacement(templates: NodeTemplate[], placement?: Placement): Placement | null {
    const first = templates[0];
    if (!first) return null;
    const fits = (target: Placement | null): target is Placement =>
      !!target && templates.every((template) => canPlaceAt(template.type, target));
    if (placement) return fits(placement) ? placement : null;
    // A full-width section belongs at the top level of the page, not inside the
    // column that happens to be selected: put it after the selection's outermost ancestor.
    if (first.type === 'section' && state.selection?.kind === 'node') {
      const location = locate(state.document, state.selection.id);
      const outermost = location && (location.ancestors[0] ?? location.node);
      const top = outermost && locate(state.document, outermost.id);
      const after = top ? placementAt(top, top.index + 1) : null;
      if (fits(after)) return after;
    }
    const target = defaultPlacement(first.type);
    return fits(target) ? target : null;
  }

  function stepPlacement(id: string, delta: -1 | 1): Placement | null {
    const location = locate(state.document, id);
    if (!location) return null;
    // Indexes are positions among the current siblings, the moved node included.
    const index = delta < 0 ? location.index - 1 : location.index + 2;
    if (index < 0) return null;
    return placementAt(location, index);
  }

  /** The container type to wrap `id` in, when wrapping is possible. */
  function wrapperFor(id: string, containerType?: string): string | null {
    const location = locate(state.document, id);
    if (!location || location.node.meta?.locked) return null;
    const type =
      containerType ??
      (config.registry.get('container')?.container
        ? 'container'
        : config.registry
            .list()
            .find((d) => d.container && !d.hidden && !d.allowedChildren && !d.allowedParents)?.type);
    if (!type) return null;
    const wrapper = config.registry.get(type);
    if (!wrapper?.container) return null;
    if (wrapper.allowedChildren && !wrapper.allowedChildren.includes(location.node.type)) return null;
    const allowedParents = config.registry.get(location.node.type)?.allowedParents;
    if (allowedParents && !allowedParents.includes(type)) return null;
    return canPlaceAt(type, placementAt(location, location.index)) ? type : null;
  }

  const store: EditorStore = {
    config,
    dataSource,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async load() {
      const token = ++loadToken;
      set({ status: 'loading', problem: null });
      try {
        const stored = await dataSource.getDocument(pageKey, 'draft');
        if (token !== loadToken) return;
        if (stored) {
          const document = normalizeDocument(stored.document, pageKey);
          resetTo(document, {
            status: 'ready',
            savedDocument: document,
            version: stored.version,
            unpublished: stored.stage === 'draft',
            selection: null,
          });
        } else {
          const document = createEmptyDocument(pageKey, options.title);
          resetTo(document, {
            status: 'ready',
            savedDocument: null,
            version: undefined,
            unpublished: true,
            selection: null,
          });
        }
      } catch (error) {
        if (token !== loadToken) return;
        set({ status: 'error', problem: describeError(error, 'load') });
      }
    },

    async save(saveOptions = {}) {
      if (state.busy !== 'idle' || state.status !== 'ready') return false;
      const document = state.document;
      set({ busy: 'saving', problem: null });
      try {
        const useBase = !saveOptions.overwrite && state.version !== undefined;
        const stored = await dataSource.saveDraft(
          pageKey,
          document,
          useBase ? { baseVersion: state.version } : undefined,
        );
        set({
          busy: 'idle',
          savedDocument: document,
          version: stored.version,
          lastSavedAt: Date.now(),
          unpublished: true,
        });
        return true;
      } catch (error) {
        set({ busy: 'idle', problem: describeError(error, 'save') });
        return false;
      }
    },

    async publish() {
      if (state.busy !== 'idle' || state.status !== 'ready') return false;
      if (isDirty(state) && !(await store.save())) return false;
      set({ busy: 'publishing', problem: null });
      try {
        await dataSource.publish(pageKey);
        let version = state.version;
        try {
          // The draft's version after a publish is the server's business: ask instead of guessing.
          const fresh = await dataSource.getDocument(pageKey, 'draft');
          if (fresh) version = fresh.version;
        } catch {
          /* keep the version we have */
        }
        set({ busy: 'idle', unpublished: false, version, lastSavedAt: Date.now() });
        return true;
      } catch (error) {
        set({ busy: 'idle', problem: describeError(error, 'publish') });
        return false;
      }
    },

    async restoreRevision(revisionId) {
      if (state.busy !== 'idle') return false;
      set({ busy: 'saving', problem: null });
      try {
        const stored = await dataSource.restoreRevision(pageKey, revisionId);
        const document = normalizeDocument(stored.document, pageKey);
        history = history.push(document);
        set({
          busy: 'idle',
          document,
          savedDocument: document,
          version: stored.version,
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          selection: null,
          hover: null,
          unpublished: true,
          lastSavedAt: Date.now(),
        });
        return true;
      } catch (error) {
        set({ busy: 'idle', problem: describeError(error, 'restore') });
        return false;
      }
    },

    dismissProblem() {
      set({ problem: null });
    },

    select(selection) {
      const next = validSelection(state.document, selection);
      if (!sameSelection(next, state.selection)) set({ selection: next });
    },

    setHover(selection) {
      if (!sameSelection(selection, state.hover)) set({ hover: selection });
    },

    selectParent() {
      const selection = state.selection;
      if (!selection) return;
      if (selection.kind === 'node') {
        const parent = locate(state.document, selection.id)?.parent;
        set({ selection: parent ? { kind: 'node', id: parent.id } : null });
      } else {
        set({ selection: null });
      }
    },

    setBreakpoint(id) {
      if (config.breakpoints.some((b) => b.id === id)) set({ breakpoint: id });
    },

    setStyleState(styleState) {
      set({ styleState });
    },

    setPreview(preview) {
      set({ preview, hover: null });
    },

    canPlaceAt,

    insertWidget(type, placement) {
      const target = placement ?? defaultPlacement(type);
      if (!target || !canPlaceAt(type, target)) return null;
      const node = createNode(config, type);
      commit(insertNode(state.document, node, target), undefined, { kind: 'node', id: node.id });
      return node.id;
    },

    canMoveTo(id, placement) {
      return resolveMove(id, placement) !== null;
    },

    moveNode(id, placement) {
      const target = resolveMove(id, placement);
      if (!target) return false;
      const next = coreMove(state.document, id, target);
      if (next === state.document) return false;
      commit(next, undefined, { kind: 'node', id });
      return true;
    },

    removeNode(id) {
      const location = locate(state.document, id);
      if (!location || location.node.meta?.locked) return;
      let selection: Selection | undefined;
      const selected = state.selection;
      const affectsSelection =
        selected?.kind === 'node' &&
        (selected.id === id ||
          !!locate(state.document, selected.id)?.ancestors.some((ancestor) => ancestor.id === id));
      if (affectsSelection) {
        const siblings = location.parent
          ? childrenOf(location.parent, location.slot)
          : location.area.kind === 'root'
            ? state.document.root
            : (state.document.regions[location.area.regionId] ?? []);
        const neighbour = siblings[location.index + 1] ?? siblings[location.index - 1] ?? location.parent;
        selection = neighbour ? { kind: 'node', id: neighbour.id } : null;
      }
      commit(coreRemove(state.document, id), undefined, selection);
    },

    duplicateNode(id) {
      const location = locate(state.document, id);
      if (!location) return null;
      if (!canPlaceAt(location.node.type, placementAt(location, location.index + 1))) return null;
      const result = coreDuplicate(state.document, id);
      commit(result.document, undefined, { kind: 'node', id: result.newId });
      return result.newId;
    },

    renameNode(id, label) {
      store.setMeta({ kind: 'node', id }, { label: label.trim() || undefined });
    },

    toggleHidden(id) {
      const node = locate(state.document, id)?.node;
      if (!node) return;
      const all = config.breakpoints.map((b) => b.id);
      const hidden = all.every((b) => node.meta?.hiddenOn?.includes(b));
      store.setMeta({ kind: 'node', id }, { hiddenOn: hidden ? [] : all });
    },

    toggleLocked(id) {
      const node = locate(state.document, id)?.node;
      if (!node) return;
      store.setMeta({ kind: 'node', id }, { locked: !node.meta?.locked });
    },

    defaultPlacement,

    canInsertTemplate(template, placement) {
      return templatePlacement(Array.isArray(template) ? template : [template], placement) !== null;
    },

    insertTemplate(template, placement) {
      const templates = Array.isArray(template) ? template : [template];
      const target = templatePlacement(templates, placement);
      if (!target) return null;
      let document = state.document;
      const ids: string[] = [];
      templates.forEach((item, offset) => {
        const node = instantiateTemplate(config, item);
        ids.push(node.id);
        document = insertNode(document, node, { ...target, index: target.index + offset });
      });
      commit(document, undefined, { kind: 'node', id: ids[0]! });
      return ids;
    },

    canMoveBy(id, delta) {
      const placement = stepPlacement(id, delta);
      return !!placement && resolveMove(id, placement) !== null;
    },

    moveBy(id, delta) {
      const placement = stepPlacement(id, delta);
      return !!placement && store.moveNode(id, placement);
    },

    canWrapInContainer(id, containerType) {
      return wrapperFor(id, containerType) !== null;
    },

    wrapInContainer(id, containerType) {
      const type = wrapperFor(id, containerType);
      const location = locate(state.document, id);
      if (!type || !location) return null;
      const wrapper = createNode(config, type, { children: [] });
      wrapper.children = [location.node];
      const placement = placementAt(location, location.index);
      commit(insertNode(coreRemove(state.document, id), wrapper, placement), undefined, { kind: 'node', id: wrapper.id });
      return wrapper.id;
    },

    setProp(target, name, value, mergeKey) {
      if (!target) return;
      if (target.kind === 'node') {
        if (!locate(state.document, target.id)) return;
        commit(updateNodeProps(state.document, target.id, { [name]: value }), mergeKey);
        return;
      }
      writeOverride(target.id, { props: { [name]: value } }, mergeKey);
    },

    setStyle(target, styleTarget, property, value) {
      store.setStyles(target, styleTarget, { [property]: value });
    },

    setStyles(target, styleTarget, declarations, customKey) {
      if (!target) return;
      const properties = Object.keys(declarations);
      if (properties.length === 0) return;
      const mergeKey = customKey ?? `style:${target.kind}:${target.id}:${styleTarget}:${properties.join(',')}`;
      const apply = (style: NodeStyle | undefined): NodeStyle => {
        let next: NodeStyle = style ?? {};
        for (const property of properties) next = setStyleValue(next, styleTarget, property, declarations[property]);
        return next;
      };
      if (target.kind === 'node') {
        const node = locate(state.document, target.id)?.node;
        if (!node) return;
        commit(updateNode(state.document, target.id, { style: orUndefined(apply(node.style)) }), mergeKey);
        return;
      }
      writeOverride(target.id, { style: orUndefined(apply(override(target.id).style)) }, mergeKey);
    },

    setMeta(target, patch, mergeKey) {
      if (!target) return;
      if (target.kind === 'node') {
        const node = locate(state.document, target.id)?.node;
        if (!node) return;
        commit(updateNode(state.document, target.id, { meta: orUndefined(cleanMeta({ ...node.meta, ...patch })) }), mergeKey);
        return;
      }
      writeOverride(target.id, { meta: orUndefined(cleanMeta({ ...override(target.id).meta, ...patch })) }, mergeKey);
    },

    resetOverride(editableId, prop) {
      if (prop === undefined) {
        if (state.document.overrides[editableId]) commit(updateOverride(state.document, editableId, null));
        return;
      }
      store.setProp({ kind: 'editable', id: editableId }, prop, undefined);
    },

    updateSettings(patch, mergeKey) {
      const settings: PageSettings = { ...state.document.settings, ...patch };
      for (const key of Object.keys(settings)) {
        if (settings[key] === undefined || settings[key] === '') delete settings[key];
      }
      commit({ ...state.document, settings }, mergeKey);
    },

    setTitle(title) {
      const next = { ...state.document };
      if (title.trim()) next.title = title.trim();
      else delete next.title;
      if (next.title !== state.document.title) commit(next, 'page-title');
    },

    updatePage(patch) {
      const next: LoomDocument = { ...state.document };
      if (patch.title !== undefined) {
        if (patch.title.trim()) next.title = patch.title.trim();
        else delete next.title;
      }
      if (patch.settings) {
        const settings: PageSettings = { ...state.document.settings, ...patch.settings };
        for (const key of Object.keys(settings)) {
          if (settings[key] === undefined || settings[key] === '') delete settings[key];
        }
        next.settings = settings;
      }
      const unchanged =
        next.title === state.document.title &&
        JSON.stringify(next.settings) === JSON.stringify(state.document.settings);
      if (!unchanged) commit(next);
    },

    copy(id) {
      const nodeId = id ?? (state.selection?.kind === 'node' ? state.selection.id : undefined);
      const node = nodeId ? locate(state.document, nodeId)?.node : undefined;
      if (!node) return false;
      set({ clipboard: node });
      try {
        globalThis.localStorage?.setItem(CLIPBOARD_KEY, JSON.stringify(node));
      } catch {
        /* storage is optional */
      }
      return true;
    },

    paste() {
      const source = state.clipboard ?? readStoredClipboard();
      if (!source) return null;
      const placement = defaultPlacement(source.type);
      if (!placement) return null;
      const node = cloneNode(source);
      commit(insertNode(state.document, node, placement), undefined, { kind: 'node', id: node.id });
      return node.id;
    },

    undo() {
      if (history.canUndo) travel(history.undo());
    },

    redo() {
      if (history.canRedo) travel(history.redo());
    },

    registerRegion(registration) {
      set({ regions: { ...state.regions, [registration.id]: registration } });
      return () => {
        if (state.regions[registration.id] !== registration) return;
        set({ regions: withoutKey(state.regions, registration.id) });
      };
    },

    registerEditable(registration) {
      set({ editables: { ...state.editables, [registration.id]: registration } });
      return () => {
        if (state.editables[registration.id] !== registration) return;
        const editables = withoutKey(state.editables, registration.id);
        const selected = state.selection;
        set({
          editables,
          selection: selected?.kind === 'editable' && selected.id === registration.id ? null : selected,
        });
      };
    },

    setCanvasReady(ready, info) {
      set({ canvasReady: ready, hasRootArea: info?.hasRootArea ?? state.hasRootArea });
    },
  };

  return store;
}

/**
 * Saves the draft after `delayMs` without changes. Stops while a conflict or
 * error is showing, so it never repeats a failing request in a loop.
 */
export function attachAutosave(store: EditorStore, delayMs: number): () => void {
  if (!(delayMs > 0)) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastDocument = store.getState().document;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      const state = store.getState();
      if (state.status !== 'ready' || !isDirty(state) || state.problem) return;
      if (state.busy !== 'idle') {
        schedule();
        return;
      }
      void store.save();
    }, delayMs);
  };
  const unsubscribe = store.subscribe(() => {
    const state = store.getState();
    if (state.document === lastDocument) return;
    lastDocument = state.document;
    if (state.status === 'ready' && isDirty(state)) schedule();
  });
  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
  };
}
