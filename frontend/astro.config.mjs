// @ts-check
import http from 'node:http';
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';
import { tourData } from './tour-data.mjs';
import { buildPackedMeshes, versionMedia } from './version-media.mjs';

const isServer = process.env.ASTRO_OUTPUT === 'server';
const apiProxyTarget = new URL(process.env.DEV_API_ORIGIN || 'http://127.0.0.1:3000');

/** @returns {import('vite').Plugin} */
function localApiProxy() {
  return {
    name: 'tki-local-api-proxy',
    configureServer(server) {
      return () => {
        server.middlewares.stack.unshift({
          route: '',
          /** @param {http.IncomingMessage} req @param {http.ServerResponse} res @param {() => void} next */
          handle: (req, res, next) => {
            if (!req.url || (!req.url.startsWith('/api/') && req.url !== '/api' && !req.url.startsWith('/api?'))) {
              next();
              return;
            }
            const proxyReq = http.request(
              {
                hostname: apiProxyTarget.hostname,
                port: apiProxyTarget.port || 80,
                path: req.url,
                method: req.method,
                headers: { ...req.headers, host: apiProxyTarget.host },
              },
              (proxyRes) => {
                res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
                proxyRes.pipe(res, { end: true });
              },
            );
            proxyReq.on('error', () => {
              res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ statusCode: 502, error: 'Bad Gateway', message: 'Backend API lokal tidak aktif.' }));
            });
            req.pipe(proxyReq, { end: true });
          },
        });
      };
    },
  };
}

export default defineConfig({
  output: isServer ? 'server' : 'static',
  adapter: isServer ? node({ mode: 'standalone' }) : undefined,
  trailingSlash: 'always',
  // Each HTML document keeps its own CSS even when the active deployment changes.
  build: { inlineStylesheets: 'always' },
  site: process.env.SITE_URL || 'https://tamankopoindah.co.id',
  integrations: [react(), {
    name: 'tki-media',
    hooks: {
      'astro:build:done': ({ dir }) => isServer ? buildPackedMeshes(dir) : versionMedia(dir),
    },
  }],
  devToolbar: { enabled: false },
  server: { host: '127.0.0.1', port: 4321 },
  vite: {
    plugins: [localApiProxy(), tourData()],
    server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  },
});
