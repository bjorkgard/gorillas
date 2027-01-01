import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  // index.html shows it as %VERSION%.
  define: { 'import.meta.env.VERSION': JSON.stringify(readFileSync('VERSION', 'utf8').trim()) },
});
