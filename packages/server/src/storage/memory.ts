import type { DocumentSummary, RevisionSummary, StoredDocument, LoomDocument } from '@mimicak/pageloom-core';
import { loomError } from '../errors';
import { assertValidKey } from '../keys';
import { clone, documentTitle, makeRevisionId, resolveLimits } from './types';
import type { RevisionLimits, StorageAdapter } from './types';

interface Revision extends RevisionSummary {
  document: LoomDocument;
}

interface Entry {
  draft: { document: LoomDocument; version: number; updatedAt: string };
  published?: { document: LoomDocument; version: number; publishedAt: string };
  /** Oldest first. */
  revisions: Revision[];
  seq: number;
}

/** Keeps everything in the process. For tests, demos and previews; data is gone on restart. */
export function createMemoryStorage(options: RevisionLimits = {}): StorageAdapter {
  const limits = resolveLimits(options);
  const entries = new Map<string, Entry>();

  const draftOf = (entry: Entry): StoredDocument => ({
    document: clone(entry.draft.document),
    stage: 'draft',
    version: entry.draft.version,
    updatedAt: entry.draft.updatedAt,
    ...(entry.published ? { publishedAt: entry.published.publishedAt } : {}),
  });

  const publishedOf = (published: NonNullable<Entry['published']>): StoredDocument => ({
    document: clone(published.document),
    stage: 'published',
    version: published.version,
    updatedAt: published.publishedAt,
    publishedAt: published.publishedAt,
  });

  const addRevision = (
    entry: Entry,
    kind: RevisionSummary['kind'],
    document: LoomDocument,
    createdAt: string,
    author: string | undefined,
  ) => {
    entry.seq += 1;
    if (limits[kind] === 0) return;
    entry.revisions.push({
      id: makeRevisionId(entry.seq, kind),
      kind,
      createdAt,
      ...(author ? { author } : {}),
      document: clone(document),
    });
    let extra = entry.revisions.filter((r) => r.kind === kind).length - limits[kind];
    if (extra > 0) {
      entry.revisions = entry.revisions.filter((r) => r.kind !== kind || extra-- <= 0);
    }
  };

  const writeDraft = (key: string, document: LoomDocument, baseVersion: number | undefined, author?: string) => {
    const existing = entries.get(key);
    const current = existing?.draft.version ?? 0;
    if (baseVersion !== undefined && baseVersion !== current) {
      throw loomError('conflict', 'The page was changed by someone else since it was loaded.');
    }
    const now = new Date().toISOString();
    const entry: Entry = existing ?? { draft: { document, version: 0, updatedAt: now }, revisions: [], seq: 0 };
    entry.draft = { document: { ...clone(document), key }, version: current + 1, updatedAt: now };
    entries.set(key, entry);
    addRevision(entry, 'draft', entry.draft.document, now, author);
    return draftOf(entry);
  };

  return {
    async getDocument(key, stage) {
      assertValidKey(key);
      const entry = entries.get(key);
      if (!entry) return null;
      if (stage === 'draft') return draftOf(entry);
      return entry.published ? publishedOf(entry.published) : null;
    },

    async listDocuments() {
      const items: DocumentSummary[] = [];
      for (const [key, entry] of entries) {
        const title = documentTitle(entry.draft.document);
        items.push({
          key,
          ...(title ? { title } : {}),
          updatedAt: entry.draft.updatedAt,
          ...(entry.published ? { publishedAt: entry.published.publishedAt } : {}),
          hasUnpublishedChanges: !entry.published || entry.published.version !== entry.draft.version,
        });
      }
      return items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    },

    async saveDraft(key, document, saveOptions = {}) {
      assertValidKey(key);
      return writeDraft(key, document, saveOptions.baseVersion, saveOptions.author);
    },

    async publish(key, meta = {}) {
      assertValidKey(key);
      const entry = entries.get(key);
      if (!entry) throw loomError('not_found', 'There is no draft to publish.');
      const now = new Date().toISOString();
      entry.published = { document: clone(entry.draft.document), version: entry.draft.version, publishedAt: now };
      addRevision(entry, 'publish', entry.draft.document, now, meta.author);
      return publishedOf(entry.published);
    },

    async deleteDocument(key) {
      assertValidKey(key);
      entries.delete(key);
    },

    async listRevisions(key) {
      assertValidKey(key);
      const entry = entries.get(key);
      if (!entry) return [];
      return entry.revisions
        .map(({ document: _document, ...summary }) => summary)
        .reverse();
    },

    async restoreRevision(key, revisionId, meta = {}) {
      assertValidKey(key);
      const revision = entries.get(key)?.revisions.find((r) => r.id === revisionId);
      if (!revision) throw loomError('not_found', 'The revision does not exist.');
      return writeDraft(key, revision.document, undefined, meta.author);
    },
  };
}
