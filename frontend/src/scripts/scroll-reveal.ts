/** Reveal lower-page content once, without a scroll loop or animation dependency. */
export function initializeScrollReveals() {
  const elements = [...document.querySelectorAll<HTMLElement>('[data-scroll-reveal]')];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!elements.length || motion.matches) return () => {};

  const reveal = (element: HTMLElement) => {
    element.classList.remove('is-reveal-pending');
    element.classList.add('is-revealed');
    observer.unobserve(element);
  };

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) reveal(entry.target as HTMLElement);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

  for (const element of elements) {
    element.classList.remove('is-revealed');
    element.classList.add('is-reveal-pending');
  }

  // Do not spend a reveal while the visitor is still on the opening screen.
  const waitForScroll = !!document.querySelector('.page-hero');
  let observing = false;
  const observeAfterScroll = () => {
    if (observing || (waitForScroll && window.scrollY <= 0)) return;
    observing = true;
    elements.forEach(element => {
      if (element.classList.contains('is-reveal-pending')) observer.observe(element);
    });
    window.removeEventListener('scroll', observeAfterScroll);
  };
  window.addEventListener('scroll', observeAfterScroll, { passive: true });
  observeAfterScroll();

  // Keyboard navigation must never leave a focused link hidden.
  const handleFocus = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const element = target.closest<HTMLElement>('[data-scroll-reveal]');
    if (element) reveal(element);
  };
  const handlePreference = () => {
    if (motion.matches) elements.forEach(reveal);
  };
  document.addEventListener('focusin', handleFocus);
  motion.addEventListener('change', handlePreference);

  return () => {
    observer.disconnect();
    window.removeEventListener('scroll', observeAfterScroll);
    document.removeEventListener('focusin', handleFocus);
    motion.removeEventListener('change', handlePreference);
    elements.forEach(element => element.classList.remove('is-reveal-pending'));
  };
}
