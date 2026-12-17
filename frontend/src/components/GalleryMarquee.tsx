import { useEffect, useRef, useState } from 'react';
export interface MarqueeImage { src: string; alt: string; }

export default function GalleryMarquee({images}:{images:MarqueeImage[]}) {
  const viewport=useRef<HTMLDivElement>(null),track=useRef<HTMLDivElement>(null);
  const offset=useRef(0),width=useRef(1),velocity=useRef(0);
  const pointer=useRef({active:false,start:0,offset:0,last:0,time:0});
  const [dragging,setDragging]=useState(false),[paused,setPaused]=useState(false),[hovered,setHovered]=useState(false);
  const paint=()=>{if(!track.current)return;offset.current=((offset.current%width.current)-width.current)%width.current;track.current.style.transform=`translate3d(${offset.current}px,0,0)`;};
  useEffect(()=>{
    const root=viewport.current,element=track.current;if(!root||!element)return;
    let frame=0,last=0,visible=false;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const resize=new ResizeObserver(()=>{width.current=element.scrollWidth/2;paint();});resize.observe(element);
    const animate=(now:number)=>{
      const delta=last?Math.min(40,now-last):16.67;last=now;
      if(!pointer.current.active){if(Math.abs(velocity.current)>.1){offset.current+=velocity.current*delta/16.67;velocity.current*=Math.pow(.95,delta/16.67);}else{velocity.current=0;offset.current-=.8*delta/16.67;}}
      paint();frame=requestAnimationFrame(animate);
    };
    const update=()=>{cancelAnimationFrame(frame);last=0;if(visible&&!paused&&!hovered&&!document.hidden&&!reduced.matches)frame=requestAnimationFrame(animate);};
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update();});observer.observe(root);
    document.addEventListener('visibilitychange',update);reduced.addEventListener('change',update);
    return()=>{cancelAnimationFrame(frame);resize.disconnect();observer.disconnect();document.removeEventListener('visibilitychange',update);reduced.removeEventListener('change',update);};
  },[paused,hovered]);
  const release=(e:React.PointerEvent<HTMLDivElement>)=>{pointer.current.active=false;setDragging(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);};
  return <div className={`home-marquee ${dragging?'is-dragging':''}`} ref={viewport} role="region" aria-label="Galeri foto Taman Kopo Indah" aria-description="Gunakan tombol panah untuk melihat foto. Tekan spasi untuk menjeda atau melanjutkan animasi." tabIndex={0} onPointerEnter={e=>{if(e.pointerType==='mouse')setHovered(true);}} onPointerLeave={()=>setHovered(false)} onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)} onKeyDown={e=>{if(e.key===' '){e.preventDefault();setPaused(value=>!value);}if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();velocity.current=0;offset.current+=e.key==='ArrowLeft'?140:-140;paint();}}} onPointerDown={e=>{if(e.button!==0)return;pointer.current={active:true,start:e.clientX,offset:offset.current,last:e.clientX,time:performance.now()};velocity.current=0;e.currentTarget.setPointerCapture(e.pointerId);setDragging(true);}} onPointerMove={e=>{const p=pointer.current;if(!p.active)return;const now=performance.now();velocity.current=(e.clientX-p.last)/Math.max(1,now-p.time)*16;p.last=e.clientX;p.time=now;offset.current=p.offset+e.clientX-p.start;paint();}} onPointerUp={release} onPointerCancel={release}>
      <svg className="marquee-mask marquee-mask-top" viewBox="0 0 1440 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#fff" d="M0 0H1440V50C1440 50 1200 100 720 100C240 100 0 50 0 50V0Z"/></svg>
      <div className="home-marquee-track" ref={track}>{[0,1].map(group=><div className="home-marquee-group" key={group} aria-hidden={group===1?true:undefined}>{images.map(image=><div className="home-marquee-slide" key={image.src}><img src={image.src} srcSet={image.src.replace('.960.', '.480.')+' 480w, '+image.src+' 960w'} sizes="auto, (max-width:700px) 240px, 320px" alt={group?'':image.alt} width="640" height="960" loading="lazy" decoding="async" draggable={false}/></div>)}</div>)}</div>
      <svg className="marquee-mask marquee-mask-bottom" viewBox="0 0 1440 100" preserveAspectRatio="none" aria-hidden="true"><path fill="#fff" d="M0 100H1440V50C1440 50 1200 0 720 0C240 0 0 50 0 50V100Z"/></svg>
    </div>;
}
