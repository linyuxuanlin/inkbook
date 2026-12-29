import { defineConfig } from 'vite';
import { cpSync, createReadStream, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { renderPage } from './src/site.mjs';

const require = createRequire(import.meta.url);
const pdf = resolve(require.resolve('pdfjs-dist/package.json'), '..');
const resources = ['cmaps', 'standard_fonts', 'wasm'];

export default defineConfig({
  build: {
    rollupOptions: { input: ['index.html', 'zh.html', 'guide.html', 'quality.html'] },
  },
  plugins: [
    {
      name: 'inkbook-pages',
      transformIndexHtml: { order: 'pre', handler: renderPage },
    },
    {
      name: 'local-pdfjs-resources',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const match = req.url?.match(/^\/pdf-resources\/(cmaps|standard_fonts|wasm)\/([^/?]+)$/);
          if (!match) return next();
          const file = resolve(pdf, match[1], match[2]);
          if (!file.startsWith(resolve(pdf, match[1]) + '/') || !existsSync(file)) return next();
          res.setHeader('Content-Type', match[2].endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
          createReadStream(file).pipe(res);
        });
      },
      closeBundle() {
        for (const dir of resources) cpSync(resolve(pdf, dir), resolve('dist/pdf-resources', dir), { recursive: true });
      },
    },
  ],
});
