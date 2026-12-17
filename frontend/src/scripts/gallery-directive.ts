import type { ClientDirective } from 'astro';

declare global {
  namespace Astro {
    interface ClientDirectives { 'client:gallery'?: boolean }
  }
}

// The static markup already supports touch scrolling. Desktop dragging
// and animation only need React when the gallery approaches the screen.
const gallery: ClientDirective = (load, _options, island) => {
  const track = island.querySelector('.home-marquee');
  if (!track || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  const observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    const hydrate = await load();
    await hydrate();
  }, { rootMargin:'100px' });
  observer.observe(track);
};
export default gallery;
