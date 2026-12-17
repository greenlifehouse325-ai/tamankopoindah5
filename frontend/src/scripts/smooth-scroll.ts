export function initializeSmoothScroll() {
  const desktop = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  if (!desktop.matches) return () => {};
  let disposed = false;
  let lenis: import('lenis').default | undefined;
  function handleMenu() {
    if (document.querySelector('dialog[open]')) lenis?.stop();
    else lenis?.start();
  }
  void import('lenis').then(({ default: Lenis }) => {
    if (disposed) return;
    lenis = new Lenis({
      autoRaf: true,
      lerp: 0.09,
      anchors: { duration: 1.05, lerp: 0 },
      respectReducedMotion: true,
    });
    handleMenu();
    window.addEventListener('tki:menu', handleMenu);
  });
  return () => {
    disposed = true;
    window.removeEventListener('tki:menu', handleMenu);
    lenis?.destroy();
  };
}
