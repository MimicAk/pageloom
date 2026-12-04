import type { ControlComponent } from '../context';

const builtin = new Map<string, ControlComponent>();
const custom = new Map<string, ControlComponent>();

/** Used once by the package to install the built-in control types. */
export function registerBuiltinControls(controls: Record<string, ControlComponent>): void {
  for (const [type, component] of Object.entries(controls)) builtin.set(type, component);
}

/**
 * Registers a control type for every editor on the page. A field whose `type`
 * equals `type` is rendered with `component`. Registering a built-in type name
 * replaces the built-in control. Returns a function that removes it again.
 */
export function registerControl(type: string, component: ControlComponent): () => void {
  custom.set(type, component);
  return () => {
    if (custom.get(type) === component) custom.delete(type);
  };
}

/** Lookup order: the editor's `controls` prop, `registerControl`, built-ins. */
export function resolveControl(
  type: string,
  local?: Record<string, ControlComponent>,
): ControlComponent | undefined {
  return local?.[type] ?? custom.get(type) ?? builtin.get(type);
}

export function listControlTypes(): string[] {
  return [...new Set([...builtin.keys(), ...custom.keys()])];
}
