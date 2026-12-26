import type { APIRoute } from 'astro';
import { articles, articleUrl, clusterUrl, facilities, facilityUrl, homes, shops } from '../data/estate';

export const GET: APIRoute = ({ site }) => {
  const base = (site?.toString() ?? 'https://tamankopoindah.co.id').replace(/\/$/, '');
  const urls = [
    '/',
    '/hunian/',
    '/komersial/',
    '/pengelolaan/',
    '/berita/',
    ...Array.from({length:Math.max(1,Math.ceil(articles.length / 12))}, (_,i) => '/berita/hal/'+(i+1)+'/'),
    '/kontak/',
    '/brosur/',
    '/peta/',
    ...[...homes, ...shops].map((c) => clusterUrl(c)),
    ...facilities.map((f) => facilityUrl(f)),
    ...articles.map((a) => articleUrl(a)),
  ];
  const unique = [...new Set(urls)];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...unique.map((path) => `  <url><loc>${base}${path}</loc></url>`),
    '</urlset>',
  ].join('\n');
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
