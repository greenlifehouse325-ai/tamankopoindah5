// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { versionMedia } from './version-media.mjs';

export default defineConfig({
  output: 'static',
  // Each HTML document keeps its own CSS even when the active deployment changes.
  build: { inlineStylesheets: 'always' },
  site: process.env.SITE_URL || 'https://tamankopoindah.co.id',
  integrations: [react(), {
    name: 'tki-media',
    hooks: { 'astro:build:done': ({dir}) => versionMedia(dir) },
  }, {
    name: 'tki-gallery',
    hooks: {
      'astro:config:setup'({ addClientDirective }) {
        addClientDirective({ name:'gallery', entrypoint:new URL('./src/scripts/gallery-directive.ts', import.meta.url) });
      },
    },
  }],
  devToolbar: { enabled: false },
  server: { host: '127.0.0.1', port: 4321 },
  vite: { server: { proxy: { '/api': 'http://127.0.0.1:3000' } } },
});
