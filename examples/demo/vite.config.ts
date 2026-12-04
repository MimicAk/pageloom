import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const pkg = (name: string, file: string) =>
  fileURLToPath(new URL(`../../packages/${name}/src/${file}`, import.meta.url));

// The demo runs the packages from source so edits show up without a rebuild.
// A real project installs the built packages and needs none of these aliases.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@pageloom/editor/styles.css', replacement: pkg('editor', 'styles.css') },
      { find: '@pageloom/react/server', replacement: pkg('react', 'server.ts') },
      { find: '@pageloom/core', replacement: pkg('core', 'index.ts') },
      { find: '@pageloom/react', replacement: pkg('react', 'index.ts') },
      { find: '@pageloom/editor', replacement: pkg('editor', 'index.ts') },
    ],
  },
});
