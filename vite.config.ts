import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  // public/ also holds Laravel's index.php, and nginx serves it directly.
  build: { copyPublicDir: false },
  // index.html shows it as %VERSION%.
  define: { 'import.meta.env.VERSION': JSON.stringify(readFileSync('VERSION', 'utf8').trim()) },
});
