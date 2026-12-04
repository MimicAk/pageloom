import type { Condition, ControlField, ControlSchema, ControlSection } from './types';
import { clone, deepEqual, isRecord } from './utils';

/** Always returns sections; a flat field map becomes one section titled "Content". */
export function normalizeControls(schema: ControlSchema | undefined): ControlSection[] {
  if (!schema) return [];
  if (Array.isArray(schema)) return schema;
  return [{ id: 'content', title: 'Content', fields: schema }];
}

function fieldDefaults(fields: Record<string, ControlField>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(fields)) {
    if (!field) continue;
    if (field.default !== undefined) {
      out[name] = clone(field.default);
    } else if (field.type === 'group' && field.fields) {
      const nested = fieldDefaults(field.fields);
      if (Object.keys(nested).length > 0) out[name] = nested;
    }
  }
  return out;
}

/** Default prop values declared by the fields of a schema. */
export function collectDefaults(schema: ControlSchema | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const section of normalizeControls(schema)) Object.assign(out, fieldDefaults(section.fields ?? {}));
  return out;
}

function readField(values: Record<string, unknown>, field: string): unknown {
  if (Object.prototype.hasOwnProperty.call(values, field)) return values[field];
  if (!field.includes('.')) return undefined;
  let current: unknown = values;
  for (const part of field.split('.')) {
    if (!isRecord(current) && !Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/**
 * A missing condition holds. An array holds when every entry does. A rule checks every operator it
 * names (`eq`, `neq`, `in`, `truthy`); a rule with no operator checks that the field is truthy.
 */
export function evaluateCondition(condition: Condition | undefined, values: Record<string, unknown>): boolean {
  if (condition === undefined || condition === null) return true;
  if (Array.isArray(condition)) return condition.every((entry) => evaluateCondition(entry, values));
  const value = readField(values ?? {}, condition.field);
  let checked = false;
  if ('eq' in condition) {
    checked = true;
    if (!deepEqual(value, condition.eq)) return false;
  }
  if ('neq' in condition) {
    checked = true;
    if (deepEqual(value, condition.neq)) return false;
  }
  if (Array.isArray(condition.in)) {
    checked = true;
    if (!condition.in.some((candidate) => deepEqual(value, candidate))) return false;
  }
  if (typeof condition.truthy === 'boolean') {
    checked = true;
    if (Boolean(value) !== condition.truthy) return false;
  }
  return checked ? true : Boolean(value);
}

export function isFieldVisible(field: ControlField, values: Record<string, unknown>): boolean {
  return evaluateCondition(field.when, values);
}
