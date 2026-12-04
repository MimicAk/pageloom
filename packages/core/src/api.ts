/**
 * Core API surface: the names and signatures the other packages compile against.
 * The implementations live in the modules re-exported here; `index.ts` exports all of it.
 */

// --- ids and documents -----------------------------------------------------
export {
  createId,
  createEmptyDocument,
  normalizeDocument,
  createNode,
  instantiateTemplate,
  cloneNode,
} from './document';

// --- reading and changing the tree (changes return a new document; the input is never mutated) ---
export {
  getArea,
  findNode,
  walkDocument,
  canPlace,
  insertNode,
  moveNode,
  removeNode,
  duplicateNode,
  updateNodeProps,
  updateNode,
  updateOverride,
  setStyleValue,
} from './tree';

// --- controls --------------------------------------------------------------
export { normalizeControls, collectDefaults, evaluateCondition, isFieldVisible } from './controls';

// --- class names and CSS ---------------------------------------------------
export {
  nodeClass,
  widgetClass,
  editableClass,
  declarationsToCss,
  compileStyle,
  compileDocumentCss,
  sanitizeCss,
} from './css';

// --- validation, history, sanitising ---------------------------------------
export { validateDocument } from './validate';
export { createHistory } from './history';
export { sanitizeHtml, sanitizeUrl } from './sanitize';

// --- data source -----------------------------------------------------------
export { LoomError } from './errors';
export { createHttpDataSource, createMemoryDataSource, type HttpDataSourceOptions } from './data-source';

// --- importing pages from the existing PHP builder --------------------------
export { importLegacyBuilderData, type LegacyImportResult } from './import-legacy';
