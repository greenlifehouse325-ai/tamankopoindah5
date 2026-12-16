import Lenis from 'lenis';

export function initializeSmoothScroll() {
  const lenis = new Lenis({
    autoRaf: true,
    lerp: 0.09,
    smoothWheel: true,
    syncTouch: false,
    anchors: { duration: 1.05, lerp: 0 },
    respectReducedMotion: true,
  });
  const handleMenu = (event: Event) => {
    if ((event as CustomEvent<boolean>).detail) lenis.stop();
    else lenis.start();
  };
  window.addEventListener('tki:menu', handleMenu);
  return () => {
    window.removeEventListener('tki:menu', handleMenu);
    lenis.destroy();
  };
}
