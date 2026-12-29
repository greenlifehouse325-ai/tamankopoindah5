interface LiveMarketing {
  name: string;
  phone: string;
  is_active?: boolean;
}

interface LiveSite {
  phone?: string;
  phoneHref?: string;
  email?: string;
  address?: string;
  hours?: string[];
  instagram?: string;
  maps?: string;
  marketing?: LiveMarketing[];
}

function safeHttps(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

function cleanTel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^tel:/i, '');
  if (!/^\+?[0-9][0-9 ()-]{5,24}$/.test(cleaned)) return null;
  return cleaned;
}

function replaceTextKeepIcons(el: Element, nextText: string) {
  const textNodes: Text[] = [];
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? '').trim().length > 0) {
      textNodes.push(node as Text);
    }
  }
  if (textNodes.length > 0) {
    const leading = (textNodes[0].nodeValue ?? '').match(/^\s*/)?.[0] ?? '';
    const trailing = (textNodes[0].nodeValue ?? '').match(/\s*$/)?.[0] ?? '';
    textNodes[0].nodeValue = `${leading}${nextText}${trailing}`;
    for (let i = 1; i < textNodes.length; i++) {
      textNodes[i].nodeValue = '';
    }
  } else {
    el.textContent = nextText;
  }
}

function setLines(el: Element, lines: string[]) {
  el.textContent = '';
  lines.forEach((line, idx) => {
    if (idx > 0) el.appendChild(document.createElement('br'));
    el.appendChild(document.createTextNode(line));
  });
}

function updateWhatsAppLinks(marketing: LiveMarketing[]) {
  const active = marketing.filter((m) => m && m.is_active !== false && /^\d{8,18}$/.test(m.phone));
  if (active.length === 0) return;
  const byName = new Map(active.map((m) => [m.name.trim().toLowerCase(), m]));

  for (const anchor of document.querySelectorAll<HTMLAnchorElement>('a[href^="https://wa.me/"]')) {
    if (anchor.closest('astro-island')) continue;
    const rawHref = anchor.getAttribute('href') ?? '';
    let url: URL;
    try {
      url = new URL(rawHref);
    } catch {
      continue;
    }
    const label = (anchor.getAttribute('aria-label') ?? anchor.textContent ?? '').toLowerCase();
    for (const [nameKey, person] of byName.entries()) {
      if (label.includes(nameKey)) {
        const nextUrl = `https://wa.me/${person.phone}${url.search}`;
        if (nextUrl !== rawHref) anchor.setAttribute('href', nextUrl);
        break;
      }
    }
  }
}

export function initializeLiveSync(): () => void {
  const controller = new AbortController();
  const run = async () => {
    try {
      const res = await fetch('/api/site', {
        cache: 'no-cache',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return;
      const ct = res.headers.get('content-type') ?? '';
      if (!ct.includes('application/json')) return;
      const site = (await res.json()) as LiveSite;

      const telHref = cleanTel(site.phoneHref);
      const phoneLabel = typeof site.phone === 'string' && site.phone.trim() ? site.phone.trim() : null;
      if (telHref || phoneLabel) {
        for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]')) {
          if (a.closest('astro-island')) continue;
          if (telHref) a.setAttribute('href', `tel:${telHref}`);
          if (phoneLabel) replaceTextKeepIcons(a, phoneLabel);
        }
      }

      const email = typeof site.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site.email.trim())
        ? site.email.trim()
        : null;
      if (email) {
        for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:"]')) {
          if (a.closest('astro-island')) continue;
          const oldHref = a.getAttribute('href') ?? '';
          const queryIdx = oldHref.indexOf('?');
          const query = queryIdx >= 0 ? oldHref.slice(queryIdx) : '';
          a.setAttribute('href', `mailto:${email}${query}`);
          if ((a.textContent ?? '').includes('@')) {
            replaceTextKeepIcons(a, email);
          }
        }
      }

      const address = typeof site.address === 'string' && site.address.trim() ? site.address.trim() : null;
      if (address) {
        const footerAddr = document.querySelector('.tki-footer-office > p:first-of-type');
        if (footerAddr) footerAddr.textContent = address;
      }

      if (Array.isArray(site.hours) && site.hours.length > 0) {
        const cleanHours = site.hours.filter((h): h is string => typeof h === 'string' && h.trim().length > 0);
        if (cleanHours.length > 0) {
          const footerHours = document.querySelector('.tki-footer-hours');
          if (footerHours) setLines(footerHours, cleanHours);
        }
      }

      const mapsUrl = safeHttps(site.maps);
      if (mapsUrl) {
        const mapsAnchor = document.querySelector<HTMLAnchorElement>('.tki-footer-office > a');
        if (mapsAnchor) mapsAnchor.setAttribute('href', mapsUrl);
      }

      const igUrl = safeHttps(site.instagram);
      if (igUrl) {
        for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href*="instagram.com"]')) {
          if (a.closest('astro-island')) continue;
          a.setAttribute('href', igUrl);
        }
      }

      if (Array.isArray(site.marketing)) {
        updateWhatsAppLinks(site.marketing);
      }
    } catch {
      // Static HTML already contains valid fallback values if API is unreachable.
    }
  };

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(() => void run(), { timeout: 1500 });
  } else {
    win.setTimeout(() => void run(), 250);
  }

  return () => controller.abort();
}
