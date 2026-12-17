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
  if (!track) return;
  const mouse = matchMedia('(hover:hover) and (pointer:fine)');
  let nearby = false;
  async function start() {
    if (!nearby || !mouse.matches) return;
    observer.disconnect();
    mouse.removeEventListener('change', start);
    const hydrate = await load();
    await hydrate();
  }
  const observer = new IntersectionObserver(([entry]) => {
    nearby = entry.isIntersecting;
    void start();
  }, { rootMargin:'100px' });
  mouse.addEventListener('change', start);
  observer.observe(track);
};
export default gallery;
