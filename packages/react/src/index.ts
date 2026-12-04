// @mimicak/pageloom-react: page runtime. See docs/CONTRACTS.md and this package's README.
export { LoomProvider, type LoomProviderProps } from './provider';
export {
  LoomPage,
  EditablePage,
  useLoomDocument,
  type LoomPageProps,
  type EditablePageProps,
  type LoomDocumentState,
} from './page';
export { useEditing, useLoom, usePage, type LoomContextValue, type PageContextValue } from './context';
export { NodeRenderer, NodeList } from './render';
export { Region, type RegionProps } from './region';
export {
  Editable,
  editable,
  EditableText,
  EditableImage,
  useEditable,
  type EditableProps,
  type EditableOptions,
  type EditableTextProps,
  type EditableImageProps,
  type UseEditableOptions,
  type EditableBinding,
  type EditableRootProps,
} from './editable';
export {
  bindComponent,
  bindLazyComponent,
  defineWidget,
  type BoundDefinition,
  type LazyBoundWidget,
  type LazyComponentLoader,
  type LazyOptions,
  type MapPropsOption,
  type MappedProps,
} from './bind';
export { registerWidget, unregisterWidget, useRegisteredWidgets } from './registry';
export { definePlugin, registerPlugin, withPlugins, type LoomPlugin } from './plugins';
export { linkProps, mediaProps, mediaSrc, type LinkAttrs, type MediaProps } from './util';
export { getBaseCss } from './base-css';
export { getBridge } from './bridge';
export * from './widgets';
export { builtinBlocks, builtinBlockCategories, builtinPlugin } from './blocks';
export type {
  BoundWidget,
  ControlsFor,
  MapPropsContext,
  FormSubmission,
  FormSubmitHandler,
  FormValue,
  LoomRuntimeOptions,
  LoomWidget,
  WidgetProps,
  WidgetRootProps,
} from './types';
