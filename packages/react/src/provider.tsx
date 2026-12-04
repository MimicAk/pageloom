import { useMemo, type ReactNode } from 'react';
import type { Stage, LoomConfig, LoomDataSource } from '@mimicak/pageloom-core';
import { LoomContext, type LoomContextValue } from './context';
import { getBaseCss } from './base-css';
import { dataAttr, safeCss } from './util';
import type { FormSubmitHandler } from './types';

export interface LoomProviderProps {
  config: LoomConfig;
  /** Where pages load their documents from when no `document` prop is given. */
  dataSource?: LoomDataSource;
  /** Which stage to load. Default `published`. */
  stage?: Stage;
  /** Let the `html` widget output its code unsanitised (scripts included). Default false. */
  allowRawHtml?: boolean;
  /** Receives every `form` widget submission. Without it, forms post JSON to their action URL. */
  onFormSubmit?: FormSubmitHandler;
  /** Set to false when you add `getBaseCss(config)` to your own stylesheet. Default true. */
  injectBaseCss?: boolean;
  children?: ReactNode;
}

export function LoomProvider({
  config,
  dataSource,
  stage = 'published',
  allowRawHtml = false,
  onFormSubmit,
  injectBaseCss = true,
  children,
}: LoomProviderProps) {
  const value = useMemo<LoomContextValue>(
    () => ({ config, dataSource, stage, options: { allowRawHtml, onFormSubmit } }),
    [config, dataSource, stage, allowRawHtml, onFormSubmit],
  );
  const baseCss = useMemo(() => (injectBaseCss ? safeCss(getBaseCss(config)) : ''), [config, injectBaseCss]);
  return (
    <LoomContext.Provider value={value}>
      {injectBaseCss ? (
        <style {...{ [dataAttr(config, 'base')]: '' }} dangerouslySetInnerHTML={{ __html: baseCss }} />
      ) : null}
      {children}
    </LoomContext.Provider>
  );
}
