import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..');
const frontendDir = path.join(appDir, 'frontend');

await rm(frontendDir, { recursive: true, force: true });
await mkdir(frontendDir, { recursive: true });

for (const entry of ['index.html', 'css', 'js']) {
  await cp(path.join(rootDir, entry), path.join(frontendDir, entry), { recursive: true });
}
