import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ["src/index.ts"],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  external: [/^@pageloom\//, 'react', 'react-dom', 'react/jsx-runtime'],
});
