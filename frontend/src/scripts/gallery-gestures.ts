// Adaptasi lab-gestures dan Field Notes. Gestur vertikal tetap milik browser.
export function galleryGestures(root: HTMLElement, surface: HTMLElement, step: (n:number)=>void) {
  const [prev,next] = root.querySelectorAll<HTMLButtonElement>('button[data-step]');
  if (!prev || !next) return;
  prev.onclick = () => step(-1);
  next.onclick = () => step(1);
  root.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('video')) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    }
  });
  let start:PointerEvent | undefined;
  surface.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('a,button')) return;
    start = e;
    surface.setPointerCapture(e.pointerId);
  });
  surface.addEventListener('pointercancel', () => { start = undefined; });
  surface.addEventListener('pointerup', e => {
    if (start?.pointerId !== e.pointerId) return;
    const dx=e.clientX-start.clientX, dy=e.clientY-start.clientY;
    start=undefined;
    if (Math.abs(dx)>38 && Math.abs(dx)>Math.abs(dy)*1.35) step(dx<0 ? 1 : -1);
    else if (Math.hypot(dx,dy)<7) step(1);
  });
}
export const loop = (n:number,count:number) => count <= 0 ? 0 : (n%count+count)%count;
