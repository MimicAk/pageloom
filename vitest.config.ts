import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const src = (pkg: string, file = 'index.ts') =>
  fileURLToPath(new URL(`./packages/${pkg}/src/${file}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: '@mimicak/pageloom-react/server', replacement: src('react', 'server.ts') },
      { find: '@mimicak/pageloom-core', replacement: src('core') },
      { find: '@mimicak/pageloom-react', replacement: src('react') },
      { find: '@mimicak/pageloom-editor', replacement: src('editor') },
      { find: '@mimicak/pageloom-server', replacement: src('server') },
    ],
  },
  test: {
    // DOM tests opt in per file with a `// @vitest-environment jsdom` comment on the first line.
    // The DOM suites render every widget; give them room when all packages run together.
    testTimeout: 120000,
    include: ['packages/*/src/**/*.test.{ts,tsx}', 'packages/*/test/**/*.test.{ts,tsx}'],
  },
});
