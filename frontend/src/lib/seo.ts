import type { Article, Cluster } from '../data/estate';
import type { SiteData } from '../data/source';

/**
 * Serialize JSON-LD with strict HTML/script-breakout escaping so DB-sourced strings
 * containing `</script>` or `<!--` can never break out of `<script type="application/ld+json">`.
 */
export function safeJsonLd(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildBaseGraph(siteUrl: string, siteInfo: SiteData, pathname: string, pageTitle: string) {
  const origin = siteUrl.replace(/\/$/, '');
  const orgId = `${origin}/#organization`;
  const webId = `${origin}/#website`;

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'RealEstateAgent',
      '@id': orgId,
      name: siteInfo.name || 'Taman Kopo Indah V',
      url: `${origin}/`,
      logo: `${origin}/brand/tki-mark.webp`,
      image: `${origin}/heroes/beranda.1920.webp`,
      telephone: siteInfo.phoneHref || siteInfo.phone,
      email: siteInfo.email,
      address: {
        '@type': 'PostalAddress',
        streetAddress: siteInfo.address,
        addressLocality: 'Bandung',
        addressRegion: 'Jawa Barat',
        addressCountry: 'ID',
      },
      ...(siteInfo.office_lat != null && siteInfo.office_lng != null
        ? {
            geo: {
              '@type': 'GeoCoordinates',
              latitude: siteInfo.office_lat,
              longitude: siteInfo.office_lng,
            },
          }
        : {}),
      sameAs: [siteInfo.instagram, siteInfo.maps].filter(Boolean),
    },
    {
      '@type': 'WebSite',
      '@id': webId,
      url: `${origin}/`,
      name: 'Taman Kopo Indah V',
      inLanguage: 'id-ID',
      publisher: { '@id': orgId },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/katalog/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];

  if (pathname !== '/' && pathname !== '/404.html' && pathname !== '/404/') {
    const segments = pathname.split('/').filter(Boolean);
    const items: Record<string, unknown>[] = [
      { '@type': 'ListItem', position: 1, name: 'Beranda', item: `${origin}/` },
    ];
    const sectionMap: Record<string, [string, string]> = {
      hunian: ['Hunian', '/hunian/'],
      komersial: ['Komersial', '/komersial/'],
      katalog: ['Katalog Properti', '/katalog/'],
      promo: ['Promo & Program', '/promo/'],
      pengelolaan: ['Pengelolaan', '/pengelolaan/'],
      berita: ['Berita', '/berita/'],
      brosur: ['Brosur', '/brosur/'],
      peta: ['Peta Kawasan', '/peta/'],
      galeri: ['Galeri Kawasan', '/galeri/'],
      faq: ['Tanya Jawab', '/faq/'],
      kontak: ['Kontak', '/kontak/'],
    };
    if (segments[0] === 'cluster' && segments.length >= 2) {
      items.push({ '@type': 'ListItem', position: 2, name: 'Katalog Properti', item: `${origin}/katalog/` });
      items.push({ '@type': 'ListItem', position: 3, name: pageTitle, item: `${origin}${pathname}` });
    } else if (segments[0] && sectionMap[segments[0]]) {
      const [secName, secHref] = sectionMap[segments[0]];
      items.push({ '@type': 'ListItem', position: 2, name: secName, item: `${origin}${secHref}` });
      if (segments.length >= 2) {
        items.push({ '@type': 'ListItem', position: 3, name: pageTitle, item: `${origin}${pathname}` });
      }
    }
    if (items.length > 1) {
      graph.push({
        '@type': 'BreadcrumbList',
        itemListElement: items,
      });
    }
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function buildClusterJsonLd(siteUrl: string, place: Cluster, coverUrl: string) {
  const origin = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': place.category === 'commercial' ? 'Place' : 'Residence',
    name: `${place.name} - Taman Kopo Indah V`,
    description: place.description || place.tagline,
    url: `${origin}/cluster/${place.slug}/`,
    image: coverUrl,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Margaasih, Kabupaten Bandung',
      addressRegion: 'Jawa Barat',
      addressCountry: 'ID',
    },
    amenityFeature: (place.features ?? []).map((f) => ({
      '@type': 'LocationFeatureSpecification',
      name: f,
      value: true,
    })),
  };
}

export function buildArticleJsonLd(siteUrl: string, article: Article, imageUrl: string) {
  const origin = siteUrl.replace(/\/$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: article.excerpt,
    datePublished: `${article.date}T00:00:00+07:00`,
    image: [imageUrl],
    inLanguage: 'id-ID',
    mainEntityOfPage: `${origin}/berita/${article.slug}/`,
    author: {
      '@type': 'Organization',
      name: 'Taman Kopo Indah V',
      url: `${origin}/`,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Taman Kopo Indah V',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/brand/tki-mark.webp`,
      },
    },
  };
}

export function buildFaqJsonLd(items: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}
