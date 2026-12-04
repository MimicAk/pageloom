// Demo host: one Express server that serves the Loom API and the Vite app.
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  createLoomHandler,
  createFileStorage,
  createFileAssetStore,
  toExpress,
} from '@mimicak/pageloom-server';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, '.loom-data');
const port = Number(process.env.PORT ?? 5179);

const loom = createLoomHandler({
  storage: createFileStorage({ dir: path.join(dataDir, 'pages') }),
  assets: createFileAssetStore({ dir: path.join(dataDir, 'assets'), publicUrl: '/api/loom/assets/file' }),
  // DEMO ONLY: everyone may edit. In a real app, check the request's session here
  // and return true only for users who are allowed to perform `action`.
  authorize: () => true,
});

const app = express();
app.use('/api/loom', toExpress(loom));

const vite = await createViteServer({ root, server: { middlewareMode: true }, appType: 'spa' });
app.use(vite.middlewares);

app.listen(port, '127.0.0.1', () => {
  console.log(`Pageloom demo: http://localhost:${port}`);
});
