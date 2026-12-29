import floors from 'virtual:tki-grids';
import { stairway } from './stairs';

type Point = {x:number; y:number};
type Plan = (typeof floors)[keyof typeof floors];
const cellsPerMetre=40;

function surface(plan:Plan){
  const {width,height,depth,rows}=plan;
  const cells=new Uint8Array(width*height);
  let row=0;
  for(const [lines,...edges] of rows){
    for(let j=0;j<lines;j++,row++){
      for(let a=0;a<edges.length;a+=2) cells.fill(1,row*width+edges[a],row*width+edges[a+1]);
    }
  }
  const left=width/2, bottom=depth*cellsPerMetre/2;
  function free(x:number,y:number){
    const ix=Math.floor(x*cellsPerMetre+left),iy=Math.floor(y*cellsPerMetre+bottom);
    return ix>=0 && ix<width && iy>=0 && iy<height && !!cells[iy*width+ix];
  }
  function start(x:number,y:number){
    if(free(x,y)) return {x,y};
    // Some preview cameras are right up against a kitchen island.
    let distance=Infinity,best={x,y};
    for(let i=0;i<cells.length;i++){
      if(!cells[i])continue;
      const a=(i%width+.5-left)/cellsPerMetre,b=(Math.floor(i/width)+.5-bottom)/cellsPerMetre;
      const d=(x-a)**2+(y-b)**2;
      if(d<distance){best={x:a,y:b};distance=d}
    }
    return best;
  }
  // In plan view a wall blocks a continuous interval of directions.
  // Test the two sides independently so the street is skipped in enclosed
  // rooms. Work with the same scratch array throughout a walk.
  const spans=new Float32Array(plan.walls.length*2);
  function visible(x:number,y:number,dir:number,bearing:number,halfAngle:number){
    let lo=Math.max(-Math.PI/2,bearing-halfAngle);
    const hi=Math.min(Math.PI/2,bearing+halfAngle);
    if(lo>=hi)return false;
    let length=0;
    for(let j=0;j<plan.walls.length;j++){
      const rect=plan.walls[j];
      const near=dir*((dir>0?rect[1]:rect[3])-y);
      const far=dir*((dir>0?rect[3]:rect[1])-y);
      if(far<=0)continue;
      const dx0=rect[0]-x,dx1=rect[2]-x;
      const left=Math.atan2(dx0,dx0<0?Math.max(0,near):far);
      const right=Math.atan2(dx1,dx1>0?Math.max(0,near):far);
      if(right<=lo || left>=hi)continue;
      spans[length++]=left;
      spans[length++]=right;
    }
    while(lo<hi){
      let end=lo;
      for(let i=0;i<length;i+=2){
        if(spans[i]<=lo+1e-6) end=Math.max(end,spans[i+1]);
      }
      if(end===lo)return true;
      lo=end;
    }
    return false;
  }
  return {free,start,visible};
}

export function roomWalk(mesh:string,canvas:HTMLCanvasElement,signal:AbortSignal,draw:()=>void,level:number,onEnter:()=>void){
  const key=mesh.split('/').pop()!.split('.')[0] as keyof typeof floors;
  const plan=floors[key];
  const dialog=canvas.closest('dialog');
  const stick=dialog?.querySelector<HTMLElement>('.move-stick');
  if(!plan || !dialog || !stick) return;
  const area=surface(plan);
  const stairs=stairway(key,plan.width/cellsPerMetre,plan.depth,level);
  let position:Point|undefined;
  let active:number|undefined;
  const keys=new Set<string>();
  let x=0,y=0,vx=0,vy=0,originX=0,originY=0,reach=1;
  const release=()=>{
    active=undefined;
    x=y=0;
    stick.style.removeProperty('--dx');
    stick.style.removeProperty('--dy');
    stick.classList.remove('engaged');
  };
  const stop=()=>{
    keys.clear();vx=vy=0;release();
  };
  const begin=(point?:Point)=>{
    stop();
    position=point?area.start(point.x,point.y):undefined;
  };
  const steer=(event:PointerEvent)=>{
    if(active!==event.pointerId)return;
    const u=event.clientX-originX,v=originY-event.clientY;
    const size=Math.max(reach,Math.hypot(u,v));
    x=u/size;y=v/size;
    stick.style.setProperty('--dx',x*reach+'px');
    stick.style.setProperty('--dy',-y*reach+'px');
    draw();
  };
  stick.addEventListener('pointerdown',e=>{
    if(!position || e.button!==0 || active!==undefined)return;
    const rect=stick.getBoundingClientRect();
    originX=rect.x+rect.width/2;originY=rect.y+rect.height/2;reach=rect.width*.305;
    stick.setPointerCapture(e.pointerId);
    active=e.pointerId;
    stick.classList.add('engaged');
    steer(e);
  },{signal});
  stick.addEventListener('pointermove',steer,{signal});
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)
    stick.addEventListener(name,e=>{if(active===e.pointerId)release()},{signal});
  const codes=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown'];
  dialog.addEventListener('keydown',e=>{
    if(!position || e.altKey || e.metaKey || e.ctrlKey || !codes.includes(e.code))return;
    if(e.repeat && !keys.has(e.code))return;
    keys.add(e.code);e.preventDefault();draw();
  },{signal});
  window.addEventListener('keyup',e=>keys.delete(e.code),{signal});
  window.addEventListener('blur',stop,{signal});
  document.addEventListener('visibilitychange',stop,{signal});
  signal.addEventListener('abort',stop,{once:true});
  function step(dt:number,yaw:number){
    if(!position)return false;
    const side=x+Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
    const forward=y+Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
    const speed=1.46/Math.max(1,Math.hypot(side,forward));
    const ease=1-Math.exp(-dt*.023);
    vx+=(speed*side-vx)*ease;vy+=(speed*forward-vy)*ease;
    if(Math.abs(vx)+Math.abs(vy)<.004)return false;
    const a=Math.cos(yaw),b=Math.sin(yaw);
    const steps=Math.ceil(dt/10);
    const dx=(vx*a-vy*b)*dt*.001/steps,dy=(vx*b+vy*a)*dt*.001/steps;
    for(let i=0;i<steps;i++){
      if(stairs?.entering(position.x,position.y,dx,dy)){
        stop();
        queueMicrotask(()=>{if(!signal.aborted)onEnter()});
        return false;
      }
      if(area.free(position.x+dx,position.y))position.x+=dx;
      if(area.free(position.x,position.y+dy))position.y+=dy;
    }
    return true;
  }
  return {begin,step,stairs,visible:area.visible,get position(){return position}};
}
