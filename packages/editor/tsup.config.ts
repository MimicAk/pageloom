import { copyFile, mkdir } from 'node:fs/promises';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  external: [/^@pageloom\//, 'react', 'react-dom', 'react/jsx-runtime', 'lucide-react'],
  // The stylesheet is plain CSS and ships as it is: package.json exports it as "./styles.css".
  async onSuccess() {
    await mkdir('dist', { recursive: true });
    await copyFile('src/styles.css', 'dist/styles.css');
  },
});
