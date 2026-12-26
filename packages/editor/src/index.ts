/**
 * @mimicak/pageloom-editor: the visual editor UI.
 *
 *   import { LoomEditor } from '@mimicak/pageloom-editor';
 *   import '@mimicak/pageloom-editor/styles.css';
 */
export { LoomEditor, buildCanvasUrl, type LoomEditorProps } from './LoomEditor';

// Custom controls
export {
  AssetPicker,
  builtinControls,
  ColorInput,
  FieldList,
  listControlTypes,
  registerControl,
  resolveControl,
  SidesInput,
  type FieldListProps,
} from './controls';
export {
  useEditor,
  useEditorOptional,
  useEditorState,
  useShell,
  type ContextMenuRequest,
  type ControlComponent,
  type ControlProps,
  type EditorEnv,
} from './context';

// Building blocks, for hosts that assemble their own editor shell or test against the editor.
export {
  attachAutosave,
  createEditorStore,
  isDirty,
  type EditorProblem,
  type EditorState,
  type EditorStore,
  type EditorStoreOptions,
} from './store';
export { createBridge, installBridge } from './bridge';
export { canvasAttrs, type CanvasAttrs } from './dom';

// Editor chrome: dialogs, toasts, zoom, and store operations that give feedback (toasts, undo).
export {
  createActions,
  createShell,
  type EditorActions,
  type LeftTab,
  type Overlay,
  type Shell,
  type ShellState,
  type Toast,
  type Zoom,
} from './shell';

// Block library: the user's own blocks, kept in this browser.
export {
  addUserBlock,
  deleteUserBlock,
  exportUserBlocks,
  importUserBlocks,
  layoutTemplate,
  listUserBlocks,
  nodeToTemplate,
  renameUserBlock,
  USER_BLOCK_CATEGORY,
  USER_BLOCKS_KEY,
  type ImportResult,
  type LayoutId,
  type UserBlock,
} from './blocks';

// Size input with a unit picker, for custom controls.
export { formatLength, parseLength, parseLengthInput, stepLength, UnitInput, UNITS, type Length, type Unit } from './controls/unit';
export { placeToolbar, type BarPlacement } from './canvas/placement';
// Resize handles maths, for hosts that build their own size controls.
export {
  RESIZE_EDGES,
  resizeBox,
  resizeDeclarations,
  sizeProperties,
  pictureVars,
  type ResizeEdge,
  type ResizeStart,
  type ResizeResult,
  type ResizeModifiers,
} from './canvas/resize';
