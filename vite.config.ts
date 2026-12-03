import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Dev-only helper: lets the running game save canvas screenshots into ./screenshots
function screenshotSink(): Plugin {
  return {
    name: 'screenshot-sink',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__screenshot', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            const { name, data } = JSON.parse(body) as { name: string; data: string };
            const safe = name.replace(/[^a-z0-9_-]/gi, '_');
            const dir = path.resolve(import.meta.dirname, 'screenshots');
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, `${safe}.png`), Buffer.from(data.split(',')[1], 'base64'));
            res.end('ok');
          } catch (e) {
            res.statusCode = 400; res.end(String(e));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [screenshotSink()],
  server: { port: 5173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
