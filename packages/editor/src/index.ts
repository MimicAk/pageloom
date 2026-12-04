/**
 * @pageloom/editor: the visual editor UI.
 *
 *   import { LoomEditor } from '@pageloom/editor';
 *   import '@pageloom/editor/styles.css';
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
