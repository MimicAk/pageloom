import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { compileDocumentCss, type EditorBridge, type LoomDocument } from '@mimicak/pageloom-core';
import { PageContext, useLoom, type PageContextValue } from './context';
import { useBridgeDocument, useCanvasEffects } from './bridge';
import { NodeList } from './render';
import { dataAttr, joinClass, safeCss } from './util';

export interface LoomDocumentState {
  /** The document to render, or null while loading / when the page has none. */
  document: LoomDocument | null;
  loading: boolean;
  error: Error | null;
  /** True inside the editor's canvas (the document is then the editor's live one). */
  editing: boolean;
}

interface ResolvedDocument extends LoomDocumentState {
  bridge: EditorBridge | null;
}

interface Fetched {
  key: string;
  document: LoomDocument | null;
  error: Error | null;
}

/**
 * Where a page's document comes from, in order: the editor (edit mode), the
 * `document` prop, the provider's data source.
 */
function useResolvedDocument(pageKey: string, provided: LoomDocument | null | undefined): ResolvedDocument {
  const { dataSource, stage } = useLoom();
  const live = useBridgeDocument(pageKey);
  const [fetched, setFetched] = useState<Fetched | null>(null);

  const fetchKey = `${stage}\n${pageKey}`;
  const shouldFetch = !live && provided === undefined && !!dataSource;

  useEffect(() => {
    if (!shouldFetch || !dataSource) return;
    let cancelled = false;
    dataSource.getDocument(pageKey, stage).then(
      (stored) => {
        if (!cancelled) setFetched({ key: fetchKey, document: stored?.document ?? null, error: null });
      },
      (error: unknown) => {
        if (cancelled) return;
        setFetched({
          key: fetchKey,
          document: null,
          error: error instanceof Error ? error : new Error(String(error)),
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [shouldFetch, dataSource, pageKey, stage, fetchKey]);

  const current = shouldFetch && fetched?.key === fetchKey ? fetched : null;
  return {
    document: live?.document ?? provided ?? current?.document ?? null,
    loading: shouldFetch && !current,
    error: current?.error ?? null,
    editing: !!live,
    bridge: live?.bridge ?? null,
  };
}

/**
 * The document of a page. Inside that page's `<LoomPage>` / `<EditablePage>`
 * it returns the one being rendered; elsewhere it loads it from the provider's
 * data source (or takes the editor's live one in edit mode).
 */
export function useLoomDocument(pageKey: string): LoomDocumentState {
  const page = useContext(PageContext);
  const inPage = page?.pageKey === pageKey;
  // Inside the page nothing is fetched: `null` means "already provided".
  const resolved = useResolvedDocument(pageKey, inPage ? (page?.document ?? null) : undefined);
  if (inPage && page) return { document: page.document, loading: false, error: null, editing: page.editing };
  const { bridge: _bridge, ...state } = resolved;
  return state;
}

function PageStyles({ pageKey, document }: { pageKey: string; document: LoomDocument | null }) {
  const { config } = useLoom();
  const css = useMemo(() => (document ? safeCss(compileDocumentCss(document, config)) : ''), [document, config]);
  if (!document) return null;
  return <style {...{ [dataAttr(config, 'css')]: pageKey }} dangerouslySetInnerHTML={{ __html: css }} />;
}

function usePageValue(pageKey: string, resolved: ResolvedDocument): PageContextValue {
  const { document, editing, bridge } = resolved;
  return useMemo(() => ({ pageKey, document, editing, bridge }), [pageKey, document, editing, bridge]);
}

export interface LoomPageProps {
  /** The page's key in the store. */
  pageKey: string;
  /** Render this document instead of loading it (SSR, static data). `null`: the page has none. */
  document?: LoomDocument | null;
  /** Shown while loading and when the page has no document. */
  fallback?: ReactNode;
  /** Extra class on the wrapper element. */
  className?: string;
  /** Set to false to leave the page CSS out (you add `compileDocumentCss` output yourself). Default true. */
  injectCss?: boolean;
}

/** Renders a page that was built in the editor. */
export function LoomPage({ pageKey, document, fallback = null, className, injectCss = true }: LoomPageProps) {
  const { config } = useLoom();
  const resolved = useResolvedDocument(pageKey, document);
  const value = usePageValue(pageKey, resolved);
  useCanvasEffects(resolved.bridge, pageKey, resolved.editing);

  const doc = resolved.document;
  if (!doc) return <>{fallback}</>;
  return (
    <PageContext.Provider value={value}>
      {injectCss ? <PageStyles pageKey={pageKey} document={doc} /> : null}
      <div {...{ [dataAttr(config, 'root')]: pageKey }} className={joinClass(`${config.classPrefix}-root`, className)}>
        <NodeList nodes={doc.root} emptyTarget="root" />
      </div>
    </PageContext.Provider>
  );
}

export interface EditablePageProps {
  /** The page's key in the store. */
  pageKey: string;
  /** Use this document instead of loading it (SSR, static data). `null`: the page has none. */
  document?: LoomDocument | null;
  /** Set to false to leave the page CSS out. Default true. */
  injectCss?: boolean;
  children?: ReactNode;
}

/**
 * Wraps a hand-written page. The `<Region>`s and `<Editable>`s inside it read
 * their content and overrides from this page's document. Adds no element of its own.
 */
export function EditablePage({ pageKey, document, injectCss = true, children }: EditablePageProps) {
  const resolved = useResolvedDocument(pageKey, document);
  const value = usePageValue(pageKey, resolved);
  useCanvasEffects(resolved.bridge, pageKey, resolved.editing);
  return (
    <PageContext.Provider value={value}>
      {injectCss ? <PageStyles pageKey={pageKey} document={resolved.document} /> : null}
      {children}
    </PageContext.Provider>
  );
}
