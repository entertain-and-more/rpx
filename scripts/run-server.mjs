import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const rootDir = path.resolve(import.meta.dirname, '..');
const builtEntry = path.join(rootDir, 'dist-server', 'server.mjs');

if (!fs.existsSync(builtEntry)) {
  console.error(
    'Production server bundle dist-server/server.mjs is missing. Run "npm run build" or "bun run build" first.'
  );
  process.exit(1);
}

const mod = await import(pathToFileURL(builtEntry).href);
if (typeof mod.startServer !== 'function') {
  console.error('Built server bundle does not export startServer().');
  process.exit(1);
}

const inst = await mod.startServer();
for (const line of mod.startupLines(inst)) console.log(line);
