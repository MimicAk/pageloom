import type { AriaAttributes, ComponentType, ReactNode } from 'react';
import type { ControlField, LoomConfig, LoomNode, WidgetDefinition } from '@mimicak/pageloom-core';

/** Attributes the renderer builds for a node. Widgets spread them on their root element. */
export type WidgetRootProps = {
  /** nodeClass + widgetClass + meta.className */
  className: string;
  id?: string;
} & { [K in `data-${string}`]?: string } & AriaAttributes;

/** Props of a widget component in `node` mode (all built-in widgets). */
export interface WidgetProps<P = Record<string, unknown>> {
  node: LoomNode;
  /** Stored props merged over the widget's defaults. */
  props: P;
  /** Rendered default slot, or the empty placeholder in edit mode. */
  children: ReactNode;
  /** Rendered named slots. */
  slots: Record<string, ReactNode>;
  /** Must be spread on the widget's root element. */
  rootProps: WidgetRootProps;
  editing: boolean;
}

/** A widget definition whose component is a React component in `node` mode. */
export type LoomWidget<P = Record<string, unknown>> = WidgetDefinition<P, ComponentType<WidgetProps<P>>>;

/** Second argument of a bound component's `mapProps`. */
export interface MapPropsContext {
  node: LoomNode;
  /** True inside the editor's canvas. */
  editing: boolean;
  config: LoomConfig;
  /** Key of the page being rendered, or null outside a page. */
  pageKey: string | null;
}

/**
 * What `bindComponent` returns: a `spread` mode widget definition. `C` is the
 * component's props, `P` the stored props (the same unless `mapProps` is used).
 */
export type BoundWidget<C, P = C> = WidgetDefinition<P, ComponentType<C>> & {
  mapProps?: (props: P, context: MapPropsContext) => Omit<C, 'children'>;
};

/** A control schema whose field names are checked against the props type `P`. */
export type ControlsFor<P> =
  | { [K in keyof P & string]?: ControlField }
  | Array<{
      id?: string;
      title: string;
      fields: { [K in keyof P & string]?: ControlField };
      when?: ControlField['when'];
    }>;

export type FormValue = string | boolean;

/** What a `form` widget hands to the provider's `onFormSubmit`, and posts as JSON to its action URL. */
export interface FormSubmission {
  /** Node id of the form widget. */
  formId: string;
  formName: string;
  pageKey: string | null;
  /** The (sanitised) action URL set on the widget, or '' when none. */
  action: string;
  data: Record<string, FormValue>;
}

/** Return `false` or throw to show the form's error message. */
export type FormSubmitHandler = (submission: FormSubmission) => void | boolean | Promise<void | boolean>;

export interface LoomRuntimeOptions {
  /** Let the `html` widget output its code unsanitised. Off by default. */
  allowRawHtml: boolean;
  onFormSubmit?: FormSubmitHandler;
}
