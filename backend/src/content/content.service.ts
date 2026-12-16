import { Injectable, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'node:fs';

export interface UnitRecord { slug: string; [key: string]: unknown; }
export interface ClusterRecord { slug: string; name: string; category: string; units: UnitRecord[]; [key: string]: unknown; }
export interface ArticleRecord { slug: string; title: string; category: string; [key: string]: unknown; }
interface Catalog { site: Record<string, unknown>; clusters: ClusterRecord[]; articles: ArticleRecord[]; facilities: Record<string, unknown>[]; }

@Injectable()
export class ContentService {
  private readonly catalog = JSON.parse(readFileSync(new URL('../../../shared/catalog.json', import.meta.url), 'utf8')) as Catalog;

  getSite() { return this.catalog.site; }
  getFacilities() { return this.catalog.facilities; }
  getClusters(category?: string, query = '') {
    const search = (typeof query === 'string' ? query : '').slice(0,120).toLowerCase();
    return this.catalog.clusters.filter(c => (!category || c.category === category) && c.name.toLowerCase().includes(search));
  }
  getCluster(slug: string) {
    const cluster = this.catalog.clusters.find(c => c.slug === slug);
    if (!cluster) throw new NotFoundException('Cluster tidak ditemukan.');
    return cluster;
  }
  getUnit(slug: string, type: string) {
    const cluster = this.getCluster(slug);
    const unit = cluster.units.find(u => u.slug === type);
    if (!unit) throw new NotFoundException('Tipe hunian tidak ditemukan.');
    return { cluster: { slug: cluster.slug, name: cluster.name }, unit };
  }
  getArticles(category?: string, query = '') {
    const search = (typeof query === 'string' ? query : '').slice(0,120).toLowerCase();
    return this.catalog.articles.filter(a => (!category || a.category === category) && a.title.toLowerCase().includes(search)).map(({blocks: _blocks,...article}) => article);
  }
  getArticle(slug: string) {
    const article = this.catalog.articles.find(a => a.slug === slug);
    if (!article) throw new NotFoundException('Artikel tidak ditemukan.');
    return article;
  }
  hasCluster(slug: string) { return !slug || this.catalog.clusters.some(c => c.slug === slug); }
}
