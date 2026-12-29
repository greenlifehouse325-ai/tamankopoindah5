// Stair paths follow the centre of each flight in the original plan (metres).
// Each starts on a walkable landing and ends at the join between two meshes.
// The last coordinate is the view bearing in degrees, measured from +Y.
type Knot = [number,number,number,number];
type Entry = {x:number;y:number;yaw:number;pitch:number};
const paths:Record<string,Knot[]>={
  floor1:[[4.79,3.84,0,-90],[5.35,3.72,.24,-64],[6.03,3.71,.63,-31],[6.4,3.97,.93,-11],[6.4,4.87,1.25,0]],
  floor2:[[5.45,5.53,0,0],[5.45,5.85,-.14,0],[5.45,6.81,-.69,0],[5.45,7.44,-1.03,0]],
  'calista-1':[[3.77,.57,0,-90],[4.51,.57,.142,-67],[5.11,.57,.36,-26],[5.42,.86,.49,-9],[5.42,1.62,.81,0]],
  'calista-2':[[4.69,4.03,0,-90],[5.17,4.03,0,-111],[5.435,3.89,0,-145],[5.435,3.58,-.258,-178],[5.435,2.78,-1.12,-180]],
  'edelweiss-1':[[1.29,.54,0,90],[.894,.54,.27,68],[.592,.84,.41,15],[.592,1.66,.76,0],[.592,2.44,1.11,0]],
  'edelweiss-2':[[1.34,5.58,0,90],[.817,5.58,0,111],[.573,5.34,0,162],[.573,4.97,-.22,180],[.573,3.61,-1.19,180]],
  'peony-1':[[5.61,3.66,0,-90],[6.05,3.66,.27,-68],[6.38,3.88,.39,-17],[6.38,4.38,.59,0],[6.38,5.06,.87,0]],
  'peony-2':[[5.65,6.39,0,-90],[6.15,6.39,0,-107],[6.4,6.18,0,-157],[6.4,5.88,-.12,-180],[6.4,3.87,-1.16,-180]]
};
// Orient the arrival towards the hall rather than the stairwell lining.
const faceHall:Record<string,number>={floor1:-8,floor2:-69,'calista-2':24,'edelweiss-2':-80,'peony-2':54};
const rad=Math.PI/180;
export function stairway(key:string,width:number,depth:number,level:number){
  const route=paths[key];
  if(!route)return;
  const knots=route.map(([x,y,z,angle])=>({x:x-width/2,y:y-depth/2,z,yaw:angle*rad}));
  const foot=knots[0],ax=-Math.sin(foot.yaw),ay=Math.cos(foot.yaw);
  return {
    // Trigger only on a step towards the opening, never from the adjacent room.
    entering(x:number,y:number,dx:number,dy:number){
      const u=x-foot.x,v=y-foot.y;
      const forward=ax*dx+ay*dy;
      return forward>.0001 && Math.abs(u*ay-v*ax)<.253 &&
        u*ax+v*ay+forward>=0 && u*ax+v*ay<.38;
    },
    journey(incoming:boolean,from?:Entry){
      const down=(level===2)!==incoming;
      const path=incoming?knots.slice().reverse():knots.slice();
      if(from){
        // Match the current view on a manual approach, including full revolutions.
        const yaw=from.yaw+Math.round((foot.yaw-from.yaw)/(2*Math.PI))*2*Math.PI;
        path[0]={...from,yaw,z:0};
      }
      const distances=[0];
      for(let i=1;i<path.length;i++){
        const p=path[i-1],q=path[i];
        distances.push(distances[i-1]+Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)+.17*Math.abs(p.yaw-q.yaw));
      }
      const length=distances[distances.length-1];
      let elapsed=0;
      return (dt:number,instant:boolean)=>{
        elapsed+=dt;
        const t=instant?1:Math.min(1,elapsed/(length*560+280));
        const at=length*t*t*(3-2*t);
        let i=1;
        while(i<distances.length-1 && distances[i]<at)i++;
        const f=(at-distances[i-1])/(distances[i]-distances[i-1]);
        // Interpolate the turn and the rise continuously instead of snapping
        // the camera to each tread. Keep the eye level fixed on both landings.
        function interpolate(k:'x'|'y'|'z'|'yaw'){
          const a=path[i-1][k],b=path[i][k];
          const m=(b-path[Math.max(0,i-2)][k])*.5;
          const n=(path[Math.min(path.length-1,i+1)][k]-a)*.5;
          return a+f*(m+f*(3*(b-a)-2*m-n+f*(2*(a-b)+m+n)));
        }
        const rise=interpolate('z');
        const pitch=down ? 1.04 : incoming ? .55 : .75;
        const blend=Math.min(1,(incoming?1-t:t)*3);
        const ground=incoming ? .18 : from?.pitch??(down ? .88 : .56);
        const turn=incoming?Math.max(0,t-.59)/.41:0;
        const landingTurn=faceHall[key]??0;
        return {
          x:interpolate('x'),y:interpolate('y'),rise,
          yaw:interpolate('yaw')+(incoming?Math.PI:0)+turn*turn*(3-2*turn)*landingTurn*rad,
          pitch:ground+(pitch-ground)*blend,done:t===1,incoming
        };
      };
    }
  };
}
