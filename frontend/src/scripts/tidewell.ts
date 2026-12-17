// Adapted from D:/Portofolio/src/components/lab/Tidewell.astro.
// Native scrolling drives the original spread / stack / arc / zoom sequence.
const clamp = (value:number) => Math.max(0,Math.min(1,value));
const phase = (progress:number,start:number,end:number) => clamp((progress-start)/(end-start));
const smooth = (value:number) => value*value*(3-2*value);
const mix = (from:number,to:number,progress:number) => from+(to-from)*progress;

export function initializeTidewell(root:HTMLElement) {
  const el = (selector:string) => root.querySelector<HTMLElement>(selector)!;
  const stage=el('.tki-tide-stage'), intro=el('.tki-tide-intro');
  const process=el('.tki-tide-process'), scene=el('.tki-tide-scene');
  const keepsake=el('.tki-tide-keepsake'), finish=el('.tki-tide-finish');
  const line=el('.tki-tide-finish-line'), meter=el('.tki-tide-meter');
  const cards=[...root.querySelectorAll<HTMLElement>('.tki-tide-card')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse), (max-width: 700px)');
  let frame=0, active=false, top=0, extent=0;

  function paint(progress:number) {
    const narrow=innerWidth<innerHeight;
    const expand=smooth(phase(progress,.56,.71));
    const zoom=smooth(phase(progress,.737,.855));
    const deck=smooth(phase(progress,.02,.17));
    const pile=smooth(phase(progress,.18,.28));
    const wheel=smooth(phase(progress,.28,.39));
    const turn=smooth(phase(progress,.39,.56));
    const step=progress<.11?'intro':progress<.18?'spread':progress<.28?'stack':progress<.56?'arc':progress<.737?'scene':progress<.855?'zoom':'finish';
    if (root.dataset.phase!==step) root.dataset.phase=step;
    intro.style.opacity=String(1-phase(progress,.009,.104));
    intro.style.transform=`translateY(${-progress*130}svh)`;
    intro.setAttribute('aria-hidden',String(progress>.104));
    process.style.opacity=String(phase(progress,.11,.17)*(1-phase(progress,.49,.56)));
    process.setAttribute('aria-hidden',String(progress<.11||progress>.56));
    keepsake.style.transform=`rotate(${mix(-16,0,expand)}deg) scale(${1+zoom**3*12})`;
    scene.style.opacity=String(phase(progress,.56,.62));
    scene.style.transform=`scale(${.075+expand*.925})`;
    scene.style.borderRadius=(1-expand)*38+'%';
    finish.style.opacity=String(phase(progress,.81,.862));
    if (finish.inert!==(progress<.84)) finish.inert=progress<.84;
    finish.setAttribute('aria-hidden',String(progress<.84));
    line.style.transform=`translateX(${-extent*phase(progress,.858,.99)}px)`;
    meter.style.transform=`scaleX(${progress})`;
    if(progress>.725)return;
    cards.forEach((card,index)=>{
      const unit=index-5.5, angle=index/12*Math.PI*2;
      const theta=(unit+1.45-turn*3.4)*(narrow?.42:.34);
      let x=mix(unit*6.6,Math.sin(angle)*42,deck);
      let y=mix(18+unit*unit*.53,Math.cos(angle)*36,deck);
      let rotation=mix(unit*6,Math.sin(index*3.7)*24,deck);
      x=mix(x*(1-pile),Math.sin(theta)*64,wheel);
      y=mix(mix(y,29,pile),(1-Math.cos(theta))*85+25,wheel);
      rotation=mix(mix(rotation,unit*1.8,pile),theta*57,wheel);
      card.style.transform=`translate(-50%,-50%) translate3d(${x}vw,${y}svh,0) rotate(${rotation}deg) scale(${1-deck*.31+pile*.18+wheel*.24})`;
    });
  }
  function render() {
    frame=0;
    if(reduced.matches)return;
    const rect=root.getBoundingClientRect();
    paint(clamp((top-rect.top)/Math.max(1,rect.height-stage.offsetHeight)));
  }
  function schedule() { if(!frame&&active&&!reduced.matches)frame=requestAnimationFrame(render); }
  function resize() {
    top=parseFloat(getComputedStyle(stage).top)||0;
    extent=Math.max(0,line.offsetWidth-stage.clientWidth*.88);
    schedule();
  }
  function preference() {
    root.toggleAttribute('data-motion-ready',!reduced.matches);
    finish.inert=!reduced.matches;
    if(reduced.matches) {
      intro.removeAttribute('aria-hidden');finish.removeAttribute('aria-hidden');
      [intro,process,scene,keepsake,finish,line,meter,...cards].forEach(node=>{node.style.transform='';node.style.opacity='';});
    } else { resize();render(); }
  }
  preference();
  const observer=new IntersectionObserver(([entry])=>{
    active=entry.isIntersecting;
    root.toggleAttribute('data-active',active);
    if(active){window.addEventListener('scroll',schedule,{passive:true});schedule();}
    else{window.removeEventListener('scroll',schedule);cancelAnimationFrame(frame);frame=0;}
  },{rootMargin:'100px'});
  observer.observe(root);
  const resizer=new ResizeObserver(resize);resizer.observe(root);resizer.observe(stage);resizer.observe(line);
  window.addEventListener('resize',resize,{passive:true});
  reduced.addEventListener('change',preference);
  return()=>{
    cancelAnimationFrame(frame);observer.disconnect();resizer.disconnect();
    window.removeEventListener('scroll',schedule);window.removeEventListener('resize',resize);
    reduced.removeEventListener('change',preference);root.removeAttribute('data-motion-ready');
    finish.inert=false;
  };
}
