import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ["src/index.ts", "src/server.ts"],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // Both entries must share one copy of the React contexts, in CJS as well as ESM.
  splitting: true,
  sourcemap: true,
  external: [/^@pageloom\//, 'react', 'react-dom', 'react/jsx-runtime'],
});
