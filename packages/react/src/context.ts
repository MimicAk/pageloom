import { createContext, useContext } from 'react';
import type { EditorBridge, Stage, LoomConfig, LoomDataSource, LoomDocument } from '@mimicak/pageloom-core';
import type { LoomRuntimeOptions } from './types';

export interface LoomContextValue {
  config: LoomConfig;
  dataSource?: LoomDataSource;
  stage: Stage;
  options: LoomRuntimeOptions;
}

export interface PageContextValue {
  pageKey: string;
  /** The document being rendered: the editor's live one in edit mode. Null while loading or when none exists. */
  document: LoomDocument | null;
  editing: boolean;
  bridge: EditorBridge | null;
}

export const LoomContext = createContext<LoomContextValue | null>(null);
export const PageContext = createContext<PageContextValue | null>(null);

export function useLoom(): LoomContextValue {
  const value = useContext(LoomContext);
  if (!value) throw new Error('@mimicak/pageloom-react: wrap your app (or page) in <LoomProvider config={...}>.');
  return value;
}

/** The enclosing `<LoomPage>` / `<EditablePage>`, or null. */
export function usePage(): PageContextValue | null {
  return useContext(PageContext);
}

/** True when the page is rendered inside the editor's canvas. */
export function useEditing(): boolean {
  return useContext(PageContext)?.editing ?? false;
}
