import { randomBytes } from 'node:crypto';
import type {
  DocumentSummary,
  RevisionSummary,
  SaveOptions,
  Stage,
  StoredDocument,
  LoomDocument,
} from '@mimicak/pageloom-core';

export interface WriteMeta {
  /** Recorded on the revision the write creates. */
  author?: string;
}

export interface SaveDraftOptions extends SaveOptions, WriteMeta {}

/**
 * Where pages live. All three built-in storages follow the same rules, and a
 * custom one should too (`runStorageConformance` in this package's tests is the
 * executable version of this list):
 *
 * - `saveDraft` sets the draft's `version` to the previous version plus one
 *   (1 for a new page) and records a `draft` revision. With `baseVersion` set
 *   and different from the current draft version (0 when the page does not
 *   exist) it throws `LoomError('conflict', …, 409)` and writes nothing.
 * - `publish` copies the current draft to published, keeps the draft, records
 *   a `publish` revision, and throws `not_found` when there is no draft.
 * - `getDocument(key, 'draft')` falls back to the published document when no
 *   draft exists. `getDocument(key, 'published')` never returns a draft.
 * - `restoreRevision` writes the revision's document as a new draft (version
 *   plus one). Unknown ids throw `not_found`.
 * - `deleteDocument` removes the draft, the published copy and every revision,
 *   and succeeds when the page does not exist.
 * - `listRevisions` returns the newest first.
 * - Returned objects are copies: changing them does not change what is stored.
 */
export interface StorageAdapter {
  getDocument(key: string, stage: Stage): Promise<StoredDocument | null>;
  listDocuments(): Promise<DocumentSummary[]>;
  saveDraft(key: string, document: LoomDocument, options?: SaveDraftOptions): Promise<StoredDocument>;
  publish(key: string, options?: WriteMeta): Promise<StoredDocument>;
  deleteDocument(key: string): Promise<void>;
  listRevisions(key: string): Promise<RevisionSummary[]>;
  restoreRevision(key: string, revisionId: string, options?: WriteMeta): Promise<StoredDocument>;
}

export interface RevisionLimits {
  /** How many `draft` revisions to keep per page. Default 20. 0 keeps none. */
  maxDraftRevisions?: number;
  /** How many `publish` revisions to keep per page. Default 50. */
  maxPublishRevisions?: number;
}

export const DEFAULT_MAX_DRAFT_REVISIONS = 20;
export const DEFAULT_MAX_PUBLISH_REVISIONS = 50;

export function resolveLimits(limits: RevisionLimits): Record<RevisionSummary['kind'], number> {
  const clean = (value: number | undefined, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
  return {
    draft: clean(limits.maxDraftRevisions, DEFAULT_MAX_DRAFT_REVISIONS),
    publish: clean(limits.maxPublishRevisions, DEFAULT_MAX_PUBLISH_REVISIONS),
  };
}

/** Sortable by sequence, unguessable suffix, safe as a file name on every platform. */
export function makeRevisionId(seq: number, kind: RevisionSummary['kind']): string {
  return `${String(seq).padStart(10, '0')}-${kind === 'draft' ? 'd' : 'p'}-${randomBytes(8).toString('hex')}`;
}

export const REVISION_ID_PATTERN = /^\d{10}-[dp]-[a-f0-9]{16}$/;

export function documentTitle(document: LoomDocument): string | undefined {
  const title = document.title ?? document.settings?.title;
  return typeof title === 'string' && title.length > 0 ? title.slice(0, 500) : undefined;
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}
