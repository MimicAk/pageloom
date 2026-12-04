/**
 * Pageloom: shared contracts.
 *
 * Every package (react, editor, server) builds against these types. Changing an
 * exported name or shape here is a cross-package change: note it in
 * docs/CONTRACTS.md under "Contract changes" so the other packages can follow.
 */

export const SCHEMA_VERSION = 1;

/** Default prefix for every class name and data attribute the packages emit. */
export const DEFAULT_CLASS_PREFIX = 'lm';

/** Name of the object the editor exposes on its window for the canvas iframe. */
export const BRIDGE_GLOBAL = '__LM_EDITOR_BRIDGE__';

/** Query parameter the editor adds to the page URL it loads in the canvas iframe. */
export const EDIT_QUERY_PARAM = 'lm-edit';

// ---------------------------------------------------------------------------
// Breakpoints and styles
// ---------------------------------------------------------------------------

export interface BreakpointDef {
  /** 'desktop' is the base breakpoint and must come first. */
  id: string;
  label: string;
  /** Styles for this breakpoint apply at `@media (max-width: <maxWidth>px)`. Omitted on the base. */
  maxWidth?: number;
  /** Canvas width, in px, the editor uses to preview this breakpoint. */
  previewWidth: number;
}

/** camelCase CSS properties (`fontSize`) or custom properties (`--gap`). Numbers are px, except unitless properties. */
export type StyleDeclarations = Record<string, string | number>;

export interface NodeStyle {
  base?: StyleDeclarations;
  hover?: StyleDeclarations;
  /** Keyed by breakpoint id (never the base breakpoint). */
  responsive?: Record<string, StyleDeclarations>;
}

// ---------------------------------------------------------------------------
// Document model
// ---------------------------------------------------------------------------

export interface NodeMeta {
  /** Name shown in the editor's navigator instead of the widget title. */
  label?: string;
  locked?: boolean;
  /** Breakpoint ids on which the node is hidden. */
  hiddenOn?: string[];
  className?: string;
  htmlId?: string;
  attributes?: Record<string, string>;
  /** Raw CSS; the token `selector` is replaced by the node's own class selector. */
  customCss?: string;
}

export interface LoomNode {
  id: string;
  /** Key of a registered widget, e.g. `heading`, or `app/product-card` for a bound component. */
  type: string;
  props: Record<string, unknown>;
  style?: NodeStyle;
  meta?: NodeMeta;
  /** Default slot. Present (possibly empty) on container widgets. */
  children?: LoomNode[];
  /** Named slots, for widgets that declare `slots`. */
  slots?: Record<string, LoomNode[]>;
}

/** A node without ids, used for widget default children and templates. */
export interface NodeTemplate {
  type: string;
  props?: Record<string, unknown>;
  style?: NodeStyle;
  meta?: NodeMeta;
  children?: NodeTemplate[];
  slots?: Record<string, NodeTemplate[]>;
}

/** Stored changes to an `<Editable>` component that lives in a hand-written page. */
export interface EditableOverride {
  props?: Record<string, unknown>;
  style?: NodeStyle;
  meta?: NodeMeta;
}

export interface PageSettings {
  title?: string;
  description?: string;
  customCss?: string;
  [key: string]: unknown;
}

/**
 * One document per page key. A page fully built in the editor uses `root`.
 * A hand-written ("custom developed") page uses `regions` for the builder
 * content dropped into its `<Region>`s and `overrides` for its `<Editable>`s.
 * A page may use all three.
 */
export interface LoomDocument {
  schemaVersion: number;
  /** Stable page key chosen by the host app. May contain `/`. */
  key: string;
  title?: string;
  root: LoomNode[];
  /** Keyed by region id. */
  regions: Record<string, LoomNode[]>;
  /** Keyed by editable id. */
  overrides: Record<string, EditableOverride>;
  settings: PageSettings;
}

/** A top-level list of nodes inside a document. */
export type AreaRef = { kind: 'root' } | { kind: 'region'; regionId: string };

/** Where a node goes: inside a parent node's slot, or at the top level of an area. */
export type Placement =
  | { parentId: string; slot?: string; index: number }
  | { area: AreaRef; index: number };

export interface NodeLocation {
  node: LoomNode;
  /** The area that contains the node, at any depth. */
  area: AreaRef;
  parent: LoomNode | null;
  /** Slot name inside the parent; `default` for `children`. Undefined at the top level. */
  slot?: string;
  index: number;
  /** Ancestor nodes, outermost first. */
  ancestors: LoomNode[];
}

// ---------------------------------------------------------------------------
// Controls (the settings a widget shows in the editor panel)
// ---------------------------------------------------------------------------

/**
 * Built-in control types and the value each one stores in `props`:
 * - text, textarea, code: string
 * - richtext: sanitised HTML string
 * - number, slider: number
 * - select: the option's value
 * - toggle: boolean
 * - color: CSS colour string
 * - media: MediaValue
 * - link: LinkValue
 * - icon: icon name string (lucide icon names in the built-in set)
 * - spacing: CSS shorthand string, e.g. `10px 20px`
 * - repeater: array of objects shaped by `fields`
 * - group: object shaped by `fields`
 * Any other string is a custom control the host registers with the editor.
 */
export type ControlType =
  | 'text'
  | 'textarea'
  | 'richtext'
  | 'number'
  | 'slider'
  | 'select'
  | 'toggle'
  | 'color'
  | 'media'
  | 'link'
  | 'icon'
  | 'spacing'
  | 'code'
  | 'repeater'
  | 'group'
  | (string & {});

export interface MediaValue {
  url: string;
  alt?: string;
  id?: string;
  width?: number;
  height?: number;
}

export interface LinkValue {
  href: string;
  target?: '_blank' | '_self';
  rel?: string;
}

/** A single rule, or an array of rules that must all hold. `field` is a prop name in the same scope. */
export type Condition =
  | { field: string; eq?: unknown; neq?: unknown; in?: unknown[]; truthy?: boolean }
  | Condition[];

export interface ControlField {
  type: ControlType;
  label?: string;
  description?: string;
  placeholder?: string;
  default?: unknown;
  /** select */
  options?: Array<{ label: string; value: string | number | boolean }>;
  /** number, slider */
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** repeater, group */
  fields?: Record<string, ControlField>;
  /** repeater: prop of an item used as its row title. */
  itemLabel?: string;
  /** Show the control only when the condition holds. */
  when?: Condition;
  /** text, textarea, richtext: the value can be edited directly on the canvas. */
  inline?: boolean;
}

export interface ControlSection {
  id?: string;
  title: string;
  fields: Record<string, ControlField>;
  when?: Condition;
}

/** Sections, or a flat map of fields that the editor shows as one "Content" section. */
export type ControlSchema = ControlSection[] | Record<string, ControlField>;

/** Groups of the editor's generic Style tab, which write to `node.style`. */
export type StyleGroupId =
  | 'layout'
  | 'size'
  | 'spacing'
  | 'typography'
  | 'background'
  | 'border'
  | 'shadow'
  | 'effects'
  | 'position';

// ---------------------------------------------------------------------------
// Widgets and configuration
// ---------------------------------------------------------------------------

/**
 * A widget is anything the editor can place: a built-in element or a host
 * component bound with `bindComponent` from `@mimicak/pageloom-react`.
 *
 * `C` is the framework component type; core never calls it.
 */
export interface WidgetDefinition<P = Record<string, unknown>, C = unknown> {
  /** Unique key. Host components should use a namespace, e.g. `app/product-card`. */
  type: string;
  title: string;
  description?: string;
  /** Icon name (lucide) shown in the palette. */
  icon?: string;
  /** Palette category id; unknown ids get their own group. */
  category?: string;
  keywords?: string[];
  component: C;
  controls?: ControlSchema;
  defaultProps?: Partial<P>;
  defaultStyle?: NodeStyle;
  defaultChildren?: NodeTemplate[];
  /** Accepts child nodes in the default slot. */
  container?: boolean;
  /** Named slots, in addition to the default slot when `container` is true. */
  slots?: string[];
  /** Widget types allowed as direct children. Omitted: any. */
  allowedChildren?: string[];
  /** Widget types this widget may be placed in directly. Omitted: any, and the top level. */
  allowedParents?: string[];
  /**
   * How the renderer calls the component.
   * - `node` (built-ins): one props object `{ node, props, children, slots, rootProps, editing }`;
   *   the component spreads `rootProps` on its root element.
   * - `spread` (bound host components): the stored props are spread as the
   *   component's own props, and the renderer supplies the wrapper element.
   */
  propsMode?: 'node' | 'spread';
  /** `spread` mode only: wrapper element tag. Default `div`. */
  wrapper?: string;
  /** Style groups offered in the Style tab. Omitted: all. `false`: no Style tab. */
  styleGroups?: StyleGroupId[] | false;
  /** Registered and renderable, but not offered in the palette. */
  hidden?: boolean;
}

export interface WidgetCategory {
  id: string;
  title: string;
}

export interface DesignTokens {
  colors?: Array<{ id: string; label: string; value: string }>;
  fonts?: Array<{ id: string; label: string; value: string }>;
}

export interface WidgetRegistry {
  register(definition: WidgetDefinition<any, any>): void;
  get(type: string): WidgetDefinition<any, any> | undefined;
  has(type: string): boolean;
  list(): WidgetDefinition<any, any>[];
  /** Removes a widget. Returns whether it was registered. */
  unregister(type: string): boolean;
  /**
   * Calls `listener` after every register and unregister, so widgets can be
   * added while the app is running (lazy-loaded modules, plugins). Returns the
   * function that stops listening.
   */
  subscribe(listener: () => void): () => void;
  /** Changes on every register and unregister. Usable as a `useSyncExternalStore` snapshot. */
  getVersion(): number;
}

/**
 * A ready-made piece of page (a hero, a pricing row, a footer) that the editor
 * offers next to the widgets. Inserting it adds `template` as ordinary nodes
 * that can then be edited like any others.
 */
export interface BlockDefinition {
  id: string;
  title: string;
  description?: string;
  /** Group shown in the editor's block library, e.g. `Hero`, `Features`, `Pricing`. */
  category?: string;
  /** Icon name (lucide). */
  icon?: string;
  keywords?: string[];
  /** One node, or several that are inserted one after another. */
  template: NodeTemplate | NodeTemplate[];
}

export interface LoomConfigInput {
  classPrefix?: string;
  breakpoints?: BreakpointDef[];
  widgets?: WidgetDefinition<any, any>[];
  categories?: WidgetCategory[];
  tokens?: DesignTokens;
  blocks?: BlockDefinition[];
}

export interface LoomConfig {
  classPrefix: string;
  breakpoints: BreakpointDef[];
  registry: WidgetRegistry;
  categories: WidgetCategory[];
  tokens: DesignTokens;
  blocks: BlockDefinition[];
}

// ---------------------------------------------------------------------------
// Storage (implemented by @mimicak/pageloom-server, called through a data source)
// ---------------------------------------------------------------------------

export type Stage = 'draft' | 'published';

export interface StoredDocument {
  document: LoomDocument;
  stage: Stage;
  /** Increases by one on every draft save. Used for conflict detection. */
  version: number;
  /** ISO 8601 */
  updatedAt: string;
  publishedAt?: string;
}

export interface DocumentSummary {
  key: string;
  title?: string;
  updatedAt: string;
  publishedAt?: string;
  /** The draft differs from what is published (or nothing is published yet). */
  hasUnpublishedChanges: boolean;
}

export interface RevisionSummary {
  id: string;
  createdAt: string;
  author?: string;
  /** `publish` revisions are created on publish, `draft` ones on save. */
  kind: 'draft' | 'publish';
}

export interface AssetRecord {
  id: string;
  url: string;
  name: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
  createdAt: string;
}

export interface SaveOptions {
  /** Version the edit started from. The save is rejected with a `conflict` error when it is stale. */
  baseVersion?: number;
}

/** What the renderer and the editor use to load and save. `createHttpDataSource` talks to @mimicak/pageloom-server. */
export interface LoomDataSource {
  getDocument(key: string, stage?: Stage): Promise<StoredDocument | null>;
  listDocuments(): Promise<DocumentSummary[]>;
  saveDraft(key: string, document: LoomDocument, options?: SaveOptions): Promise<StoredDocument>;
  publish(key: string): Promise<StoredDocument>;
  deleteDocument(key: string): Promise<void>;
  listRevisions(key: string): Promise<RevisionSummary[]>;
  restoreRevision(key: string, revisionId: string): Promise<StoredDocument>;
  listAssets(): Promise<AssetRecord[]>;
  uploadAsset(file: Blob, name: string): Promise<AssetRecord>;
  deleteAsset(id: string): Promise<void>;
}

export type LoomErrorCode =
  | 'not_found'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'invalid'
  | 'too_large'
  | 'unsupported'
  | 'internal';

// ---------------------------------------------------------------------------
// Editor bridge (editor window <-> page rendered in the canvas iframe)
// ---------------------------------------------------------------------------

export type Selection = { kind: 'node'; id: string } | { kind: 'editable'; id: string } | null;

export interface EditorBridgeState {
  pageKey: string;
  /** The live, unsaved document the canvas must render. */
  document: LoomDocument;
  selection: Selection;
  /** Active breakpoint id. */
  breakpoint: string;
}

/** Sent by an `<Editable>` when it mounts inside the canvas. */
export interface EditableRegistration {
  id: string;
  title?: string;
  controls?: ControlSchema;
  /** The props written in the page's source, before overrides. */
  defaultProps: Record<string, unknown>;
  styleGroups?: StyleGroupId[] | false;
}

/** Sent by a `<Region>` when it mounts inside the canvas. */
export interface RegionRegistration {
  id: string;
  title?: string;
  allowedChildren?: string[];
}

/**
 * The editor sets `window[BRIDGE_GLOBAL]` to one of these. The canvas iframe is
 * same-origin, so the page runtime reads it from `window.parent`. The editor
 * finds elements by data attribute in the iframe document and attaches its own
 * pointer listeners there; the runtime only has to render what `getState()`
 * returns and register its regions and editables.
 */
export interface EditorBridge {
  version: 1;
  getState(): EditorBridgeState;
  subscribe(listener: () => void): () => void;
  registerEditable(registration: EditableRegistration): () => void;
  registerRegion(registration: RegionRegistration): () => void;
  /** Called once the page has rendered the bridge's document for the first time. */
  canvasReady(info: { pageKey: string }): void;
}

// ---------------------------------------------------------------------------
// Validation and history
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
}

export interface History<T> {
  readonly present: T;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Records a new state. `mergeKey`: consecutive pushes with the same key within a short time replace each other. */
  push(state: T, mergeKey?: string): History<T>;
  undo(): History<T>;
  redo(): History<T>;
}
