import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { navigation, booking } from '../data/navigation';

const Brand = () => <a className="home-brand" href="/" aria-label="Taman Kopo Indah - Beranda"><img src="/brand/tki-square.png" width="36" height="40" alt=""/><span className="brand-name">taman kopo<br/>indah <sup>V</sup></span></a>;

export default function HomeNavigation({ currentPath = '/' }: { currentPath?: string }) {
  const [open,setOpen] = useState(false), [closing,setClosing] = useState(false);
  const [scrolled,setScrolled] = useState(false);
  const isActive = (href: string) => href === '/' ? currentPath === '/' : currentPath.startsWith(href);
  const dialog=useRef<HTMLDialogElement>(null), trigger=useRef<HTMLButtonElement>(null), header=useRef<HTMLElement>(null);
  const timer=useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let frame=0, previous=false;
    const update=()=>{
      frame=0;
      const next=scrollY>16;
      if (next!==previous) { previous=next; setScrolled(next); }
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    update();window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);
    return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);};
  },[]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    window.dispatchEvent(new CustomEvent('tki:menu',{detail:true}));
    dialog.current.showModal();
    return () => {
      document.body.style.overflow=previous;dialog.current?.close();
      window.dispatchEvent(new CustomEvent('tki:menu',{detail:false}));
      if(timer.current) clearTimeout(timer.current);
    };
  },[open]);
  const close=() => {
    if(closing)return;setClosing(true);
    timer.current=setTimeout(()=>{
      setOpen(false);setClosing(false);trigger.current?.focus({preventScroll:true});
    },matchMedia('(prefers-reduced-motion: reduce)').matches?0:450);
  };
  return <>
    <header ref={header} className={`home-nav ${scrolled?'is-scrolled':''}`}><Brand/>
      <nav className="home-nav-links" aria-label="Navigasi utama">{navigation.map(({title,href})=><a key={title} href={href} aria-current={isActive(href)?'page':undefined}>{title}</a>)}</nav>
      <div className="home-nav-actions"><a className="home-nav-cta" href={booking} target="_blank" rel="noopener">Atur kunjungan <span aria-hidden="true">↗</span></a><button ref={trigger} className="home-burger" aria-label="Buka menu" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><span>Menu</span><i/><i/></button></div>
    </header>
    <dialog ref={dialog} className={`home-drawer ${closing?'is-closing':''}`} data-lenis-prevent aria-label="Menu navigasi" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right)close();}}>
      <div className="drawer-header"><Brand/><button className="drawer-close" onClick={()=>close()} aria-label="Tutup menu"><i/><i/></button></div>
      <nav className="drawer-links" aria-label="Navigasi ponsel">{navigation.map(({title,href},i)=><a key={title} href={href} aria-current={isActive(href)?'page':undefined} style={{'--delay':`${120+i*45}ms`} as CSSProperties}><small>0{i+1}</small>{title}<span aria-hidden="true">↗</span></a>)}</nav>
      <a className="drawer-cta" href={booking} target="_blank" rel="noopener" onClick={()=>close()}>Atur kunjungan ↗</a>
      <p className="drawer-note">Taman Kopo Indah V<br/>Bandung Selatan</p>
    </dialog>
  </>;
}
