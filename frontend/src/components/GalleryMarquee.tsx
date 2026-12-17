import { useEffect, useRef } from 'react';

export interface MarqueeImage { src: string; alt: string; }

function startLoop(root: HTMLDivElement, track: HTMLDivElement) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const { signal } = listeners;
  let frame = 0, last = 0, offset = 0, velocity = 0;
  let visible = false, hovered = root.matches(':hover'), paused = track.matches(':focus-visible');
  let drag: { id: number; x: number; time: number } | null = null;
  // Switch layout and motion together. A native scroller must never be translated.
  offset = -track.scrollLeft;
  track.scrollLeft = 0;
  root.dataset.loop = '';
  track.setAttribute('aria-description','Gunakan tombol panah untuk melihat foto. Tekan spasi untuk menjeda atau melanjutkan animasi.');
  const group = track.firstElementChild!;
  let width = group.getBoundingClientRect().width;

  function paint() {
    if (!width) return;
    offset = ((offset % width) - width) % width;
    track.style.transform = `translate3d(${offset}px,0,0)`;
  }

  function animate(now: number) {
    const elapsed = last ? Math.min(40, now - last) : 16.67;
    last = now;
    if (Math.abs(velocity) > 0.1) {
      offset += velocity * elapsed / 16.67;
      velocity *= Math.pow(0.95, elapsed / 16.67);
    } else {
      offset -= 0.048 * elapsed;
    }
    paint();
    frame = requestAnimationFrame(animate);
  }

  function update() {
    cancelAnimationFrame(frame);
    last = 0;
    if (visible && !paused && !hovered && !drag && !document.hidden && !motion.matches) {
      frame = requestAnimationFrame(animate);
    }
  }

  const resize = new ResizeObserver(() => {
    width = group.getBoundingClientRect().width;
    paint();
  });
  resize.observe(group);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  observer.observe(root);
  document.addEventListener('visibilitychange', update, {signal});
  motion.addEventListener('change', update, {signal});
  root.addEventListener('pointerenter', e => { hovered = e.pointerType === 'mouse'; update(); }, {signal});
  root.addEventListener('pointerleave', () => { hovered = false; update(); }, {signal});
  root.addEventListener('focusin', () => { paused = true; update(); }, {signal});
  root.addEventListener('focusout', () => { paused = false; update(); }, {signal});
  root.addEventListener('keydown', e => {
    if (e.key === ' ') {
      e.preventDefault();
      paused = !paused;
      update();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      velocity = 0;
      offset += e.key === 'ArrowLeft' ? 140 : -140;
      paint();
    }
  }, {signal});
  root.addEventListener('pointerdown', e => {
    if (drag || e.button !== 0) return;
    drag = {id:e.pointerId, x:e.clientX, time:e.timeStamp};
    velocity = 0;
    root.setPointerCapture(e.pointerId);
    root.classList.add('is-dragging');
    update();
  }, {signal});
  root.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    velocity = dx / Math.max(1, e.timeStamp - drag.time) * 16;
    drag.x = e.clientX;
    drag.time = e.timeStamp;
    offset += dx;
    paint();
  }, {signal});
  root.addEventListener('lostpointercapture', e => {
    if (e.pointerId !== drag?.id) return;
    drag = null;
    root.classList.remove('is-dragging');
    update();
  }, {signal});
  paint();

  return () => {
    cancelAnimationFrame(frame);
    listeners.abort();
    resize.disconnect();
    observer.disconnect();
    if (drag && root.hasPointerCapture(drag.id)) root.releasePointerCapture(drag.id);
    root.classList.remove('is-dragging');
    track.style.removeProperty('transform');
    delete root.dataset.loop;
    track.removeAttribute('aria-description');
    track.scrollLeft = -offset;
  };
}

export default function GalleryMarquee({ images }: { images: MarqueeImage[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = viewport.current, strip = track.current;
    if (!root || !strip) return;
    const mouse = matchMedia('(hover:hover) and (pointer:fine)');
    let stop: (() => void) | undefined;
    const sync = () => {
      stop?.();
      stop = mouse.matches ? startLoop(root, strip) : undefined;
    };
    sync();
    mouse.addEventListener('change', sync);
    return () => { mouse.removeEventListener('change', sync); stop?.(); };
  }, []);

  return <div className="home-marquee" ref={viewport}>
      <svg className="marquee-mask marquee-mask-top" viewBox="0 0 1440 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#fff" d="M0 0H1440V50C1440 50 1200 100 720 100C240 100 0 50 0 50V0Z"/></svg>
      <div className="home-marquee-track" ref={track} data-lenis-prevent-horizontal=""
           tabIndex={0} role="region" aria-label="Galeri foto Taman Kopo Indah">
        {[0,1].map(group => <div className="home-marquee-group" key={group} aria-hidden={group === 1 || undefined}>
          {images.map(image => <div className="home-marquee-slide" key={image.src}>
            <img src={image.src} srcSet={image.src.replace('.960.', '.480.')+' 480w, '+image.src+' 960w'}
                 sizes="auto, (max-width:700px) 240px, 320px" alt={group ? '' : image.alt}
                 width="640" height="960" loading="lazy" decoding="async" draggable={false}/>
          </div>)}
        </div>)}
      </div>
      <svg className="marquee-mask marquee-mask-bottom" viewBox="0 0 1440 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#fff" d="M0 100H1440V50C1440 50 1200 0 720 0C240 0 0 50 0 50V100Z"/></svg>
    </div>;
}
