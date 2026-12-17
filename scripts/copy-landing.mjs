// Copies the static landing page from the repository root into the Worker assets
// (dist/client/landing) so `wrangler dev` and `wrangler deploy` serve it at /landing/.
import { cpSync, mkdirSync } from 'node:fs';

const files = ['index.html', 'styles.css', 'translations.js', 'auth.js'];
const outDir = new URL('../dist/client/landing/', import.meta.url);
mkdirSync(outDir, { recursive: true });
for (const file of files) {
  cpSync(new URL(`../${file}`, import.meta.url), new URL(file, outDir));
}
