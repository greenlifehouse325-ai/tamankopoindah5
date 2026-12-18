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
  let observing = false;
  const observeAfterScroll = () => {
    if (observing) return;
    observing = true;
    elements.forEach(element => {
      if (element.classList.contains('is-reveal-pending')) observer.observe(element);
    });
    window.removeEventListener('scroll', observeAfterScroll);
  };
  // Read a restored scroll position only once layout has settled.
  const initial = new ResizeObserver(() => {
    initial.disconnect();
    if (window.scrollY > 0) observeAfterScroll();
  });
  if (document.querySelector('.page-hero')) {
    window.addEventListener('scroll', observeAfterScroll, { passive: true });
    initial.observe(document.documentElement);
  } else observeAfterScroll();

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
    initial.disconnect();
    window.removeEventListener('scroll', observeAfterScroll);
    document.removeEventListener('focusin', handleFocus);
    motion.removeEventListener('change', handlePreference);
    elements.forEach(element => element.classList.remove('is-reveal-pending'));
  };
}
