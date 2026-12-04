import {
  SCHEMA_VERSION,
  type NodeMeta,
  type NodeStyle,
  type ValidationIssue,
  type LoomConfig,
  type LoomDocument,
  type LoomNode,
} from './types';
import { isRecord } from './utils';

/**
 * Checks a document's structure and, when a config is given, checks it against the registered
 * widgets and breakpoints. Structural problems are errors (`invalid_document`, `invalid_node`,
 * `duplicate_id`); everything a renderer can live with is a warning (`newer_schema`,
 * `unknown_widget`, `not_a_container`, `unknown_slot`, `child_not_allowed`, `parent_not_allowed`,
 * `unknown_breakpoint`). Never throws, whatever it is given.
 */
export function validateDocument(document: LoomDocument, config?: LoomConfig): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (level: ValidationIssue['level'], code: string, message: string, nodeId?: string) => {
    const issue: ValidationIssue = { level, code, message };
    if (nodeId !== undefined) issue.nodeId = nodeId;
    issues.push(issue);
  };

  const doc: unknown = document;
  if (!isRecord(doc)) {
    add('error', 'invalid_document', 'The document is not an object.');
    return issues;
  }
  if (typeof doc.key !== 'string' || doc.key === '') add('error', 'invalid_document', 'The document has no key.');
  if (typeof doc.schemaVersion !== 'number') {
    add('error', 'invalid_document', 'The document has no schemaVersion.');
  } else if (doc.schemaVersion > SCHEMA_VERSION) {
    add('warning', 'newer_schema', `The document uses schema version ${doc.schemaVersion}; this build supports ${SCHEMA_VERSION}.`);
  }
  if (!Array.isArray(doc.root)) add('error', 'invalid_document', '"root" must be an array of nodes.');
  if (!isRecord(doc.regions)) add('error', 'invalid_document', '"regions" must be an object.');
  if (!isRecord(doc.overrides)) add('error', 'invalid_document', '"overrides" must be an object.');
  if (!isRecord(doc.settings)) add('error', 'invalid_document', '"settings" must be an object.');

  const breakpointIds = config ? new Set(config.breakpoints.map((bp) => bp.id)) : null;
  const checkStyled = (style: NodeStyle | undefined, meta: NodeMeta | undefined, label: string, nodeId?: string) => {
    if (!breakpointIds) return;
    const used = [...Object.keys(isRecord(style?.responsive) ? style.responsive : {}), ...(Array.isArray(meta?.hiddenOn) ? meta.hiddenOn : [])];
    for (const id of used) {
      if (!breakpointIds.has(id)) add('warning', 'unknown_breakpoint', `${label} uses the unknown breakpoint "${id}".`, nodeId);
    }
  };

  const seen = new Set<string>();
  const checkList = (list: unknown, parent: LoomNode | null, slot: string, where: string) => {
    if (!Array.isArray(list)) {
      add('error', 'invalid_node', `${where} must be an array of nodes.`, parent?.id);
      return;
    }
    const parentDefinition = parent && config ? config.registry.get(parent.type) : undefined;
    if (parent && parentDefinition && list.length > 0) {
      if (slot === 'default' && !parentDefinition.container) {
        add('warning', 'not_a_container', `"${parent.type}" does not accept children.`, parent.id);
      } else if (slot !== 'default' && !parentDefinition.slots?.includes(slot)) {
        add('warning', 'unknown_slot', `"${parent.type}" has no slot named "${slot}".`, parent.id);
      }
    }
    for (const item of list as unknown[]) {
      if (!isRecord(item)) {
        add('error', 'invalid_node', `${where} contains something that is not a node.`, parent?.id);
        continue;
      }
      const node = item as unknown as LoomNode;
      const id = typeof node.id === 'string' && node.id !== '' ? node.id : undefined;
      if (id === undefined) add('error', 'invalid_node', `A node in ${where} has no id.`);
      else if (seen.has(id)) add('error', 'duplicate_id', `The node id "${id}" is used more than once.`, id);
      else seen.add(id);
      if (typeof node.type !== 'string' || node.type === '') {
        add('error', 'invalid_node', 'A node has no type.', id);
        continue;
      }
      if (!isRecord(node.props)) add('error', 'invalid_node', 'A node has no props object.', id);

      if (config) {
        const definition = config.registry.get(node.type);
        if (!definition) {
          add('warning', 'unknown_widget', `The widget type "${node.type}" is not registered.`, id);
        } else if (definition.allowedParents && (!parent || !definition.allowedParents.includes(parent.type))) {
          add('warning', 'parent_not_allowed', `"${node.type}" may not be placed ${parent ? `inside "${parent.type}"` : 'at the top level'}.`, id);
        }
        if (parentDefinition?.allowedChildren && !parentDefinition.allowedChildren.includes(node.type)) {
          add('warning', 'child_not_allowed', `"${parent?.type}" does not accept "${node.type}" children.`, id);
        }
      }
      checkStyled(node.style, node.meta, `The node "${id ?? node.type}"`, id);

      if (node.children !== undefined) checkList(node.children, node, 'default', `the children of "${id ?? node.type}"`);
      if (node.slots !== undefined) {
        if (!isRecord(node.slots)) add('error', 'invalid_node', '"slots" must be an object.', id);
        else for (const [name, slotList] of Object.entries(node.slots)) checkList(slotList, node, name, `the slot "${name}" of "${id ?? node.type}"`);
      }
    }
  };

  if (Array.isArray(doc.root)) checkList(doc.root, null, 'default', 'the root');
  if (isRecord(doc.regions)) {
    for (const [regionId, list] of Object.entries(doc.regions)) checkList(list, null, 'default', `the region "${regionId}"`);
  }
  if (isRecord(doc.overrides)) {
    for (const [editableId, override] of Object.entries(doc.overrides)) {
      if (!isRecord(override)) add('error', 'invalid_document', `The override "${editableId}" is not an object.`);
      else checkStyled(override.style as NodeStyle | undefined, override.meta as NodeMeta | undefined, `The override "${editableId}"`);
    }
  }
  return issues;
}
