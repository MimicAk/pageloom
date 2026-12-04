// Module-scoped on purpose: the package is also compiled without Node's types.
declare const process: { env: { NODE_ENV?: string } };

/** False only when the bundler (or Node) says this is a production build. */
export function isDev(): boolean {
  try {
    return process.env.NODE_ENV !== 'production';
  } catch {
    return true;
  }
}

export function devWarn(message: string): void {
  if (isDev() && typeof console !== 'undefined') console.warn(`@mimicak/pageloom-react: ${message}`);
}
