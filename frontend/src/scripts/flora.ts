// Flora is baked offline. Only the camera, glass reflection and floor shadow change here.
const vertex = `
  attribute vec3 position;
  attribute vec2 uv;
  attribute vec4 colorKind;
  uniform mediump vec3 eye;
  uniform vec3 rightAxis, upAxis, backAxis;
  uniform vec2 scale, offset, instance;
  uniform bool floorPass, walkthrough;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  void main(){
    pos = position * 0.001;
    pos.x = pos.x*instance.x+instance.y;
    if(walkthrough){
      float kind=floor(colorKind.a*255.+.5);
      if(floorPass) pos.z=2.29;
      else if(kind==9. || kind==10. || kind==2.) pos.z+=1.49*clamp((pos.z+.32)/1.1,0.,1.);
    }
    vec3 delta = pos - eye;
    float d = -dot(delta, backAxis);
    gl_Position = vec4(dot(delta, rightAxis)*scale.x, dot(delta, upAxis)*scale.y, d*1.02-2.02, d);
    if(colorKind.a>.0255 && colorKind.a<.0294) gl_Position.xy += (uv-.5)*1.7*scale;
    if(walkthrough) gl_Position.z=d*1.002-.064;
    gl_Position.xy += offset*d;
    tex = uv;
    tint = colorKind;
  }`;
const fragment = `
  precision mediump float;
  uniform sampler2D light, illumination, ground, foliage;
  uniform vec2 period;
  uniform mediump vec3 eye;
  uniform bool floorPass, inside, walkthrough;
  uniform vec2 extent;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  void main(){
    float late=period.x, night=period.y;
    float evening=.34*late+night;
    vec3 amber=vec3(1.,.655,.32);
    if(floorPass){
      if(walkthrough){
        vec2 grid=fract(pos.xy*.53+.25)-.5;
        float pin=1.-smoothstep(.021,.039,length(grid));
        float pool=exp(-6.*dot(grid,grid));
        vec3 plaster=mix(vec3(.93,.88,.81),vec3(.36,.328,.30),night);
        gl_FragColor=vec4(plaster+amber*(pin+pool*(.082+.23*evening)),1.);
        return;
      }
      vec2 xy=pos.xy;
      if(extent.x>20.) xy.y+=4.35;
      vec2 q = abs(xy - vec2(.44, .7))-(extent-.25);
      float ambient = length(max(q,0.0));
      float contact = length(max(abs(xy)-extent,0.0));
      float opacity = .22*exp(-.64*ambient*ambient)+.27*exp(-2.7*contact);
      gl_FragColor = vec4(.105,.11,.12,opacity*(1.+.82*night));
      return;
    }
    float mat=floor(255.*tint.a+.5);
    bool partition=mat>8.5;
    if(partition) mat-=9.;
    if(mat>6.5 && mat<7.5) {
      float radius=length(tex-.5);
      gl_FragColor=vec4(1.,.77,.44,evening*(.73*exp(-radius*18.)+.23*exp(-radius*6.))*(1.-smoothstep(.35,.5,radius)));
      return;
    }
    if(mat>1.5 && mat<2.5) {
      vec3 ray=normalize(eye-pos);
      float fresnel=1.-abs(ray.y);
      float sky=smoothstep(-.18,.19,-ray.z+.05);
      vec3 reflection=mix(vec3(.13,.24,.22),vec3(.65,.81,.94),sky);
      reflection=mix(reflection,mix(vec3(.36,.21,.15),vec3(1.,.72,.47),sky),late);
      reflection=mix(reflection,vec3(.075,.135,.235)+sky*.115,night);
      gl_FragColor=vec4(reflection,.26+.48*fresnel-.11*evening);
      return;
    }
    bool mapped=mat<.5 || (mat>2.5 && mat<3.5);
    vec3 base=mapped?texture2D(light,tex).rgb:tint.rgb;
    vec3 mask=mapped?texture2D(illumination,tex).rgb:vec3(.0,.28,.84);
    if(mat>4.5 && mat<5.5) base=texture2D(ground,tex).rgb;
    if(mat>7.5) {
      vec4 leaves=texture2D(foliage,tex);
      if(leaves.a<.48) discard;
      base*=.42+1.21*leaves.r;
    }
    if(mat>4.5){
      // Localised light from the streetlamps and garden bollards.
      float dx=mod(pos.x+6.,12.)-6.;
      float dy=pos.y+9.52;
      mask.r=.86*exp(-.135*(dx*dx+dy*dy));
      float path=pos.y+16.9;
      mask.r+=.47*exp(-.36*(dx*dx+path*path));
      if(mat>5.5 && mat<6.5) mask.r*=.23;
      mask.g=.57;
    }
    if(mat>3.5 && mat<4.5) {
      gl_FragColor=vec4(mix(base,vec3(1.,.92,.64),evening),1.);
      return;
    }
    float room=inside?1.:0.;
    vec3 color=base*vec3(1.025,1.012,1.);
    vec3 sunset=base*(vec3(.90,.747,.70)+mask.g*vec3(.59,.33,.09));
    vec3 moon=base*(vec3(.175,.251,.397)+mask.b*vec3(.051,.072,.101)+.06*room);
    float intensity=mask.r;
    if(mat>2.5 && mat<3.5) {
      float unit=extent.x>20.?floor((pos.x+24.)/6.):0.;
      intensity=(.87+.13*cos(unit*2.3))*(.95+.05*sin(pos.z*2.));
      moon=base*vec3(.21,.16,.095);
    }
    color=mix(color,sunset,late);
    color=mix(color,moon,night);
    color+=evening*intensity*amber*(.24+base*(.95-.07*room));
    if(walkthrough) {
      // Soft wall washers, a timber skirting and a recessed line under the ceiling.
      float z=pos.z+.43;
      if(partition && base.r>.34 && abs(base.r-base.b)<.135){
        float axis=pos.x+pos.y;
        float panel=abs(fract(axis*.78)-.5);
        float glow=exp(-2.*(z-2.07)*(z-2.07)-6.*panel*panel);
        float trim=1.-smoothstep(.076,.089,z);
        float joint=.04*(1.-smoothstep(.001,.005,panel));
        vec3 bounce=vec3(1.,.904,.751)*(.145+.084*glow);
        color+=bounce*(1.-night*.46)+glow*evening*amber*.27;
        color*=vec3(1.-joint);
        color=mix(color,color*vec3(.59,.485,.37),trim);
        color+=amber*exp(-135.*abs(z-2.58))*(.08+.48*evening);
      }
      float attenuation=smoothstep(1.,7.2,length(pos-eye));
      color=mix(color,vec3(.87,.79,.65)-night*.5,.045*attenuation);
    }
    gl_FragColor=vec4(color,1.);
  }`;

type Assets = { mesh:string; light:string; mobile:string; mood:string; street?:{mesh:string;map:string;small:string;leaves:string} };
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

export async function loadFlora(canvas:HTMLCanvasElement, assets:Assets, signal:AbortSignal, framing:HTMLElement, level:number, mode:()=>number) {
  const street=!!assets.street;
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});
  if (!gl) throw new Error('WebGL tidak tersedia');
  // Closing the tour or switching types can cancel a fetch before the first draw.
  const release=()=>{ if(!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext() };
  signal.addEventListener('abort',release,{once:true});
  const compact=matchMedia('(max-width:760px), (max-height:550px) and (pointer:coarse)').matches
    || gl.getParameter(gl.MAX_TEXTURE_SIZE)<2048;
  const request = async (url:string) => {
    const response = await fetch(url,{signal});
    if (!response.ok) throw new Error('Gagal memuat model Flora');
    return response;
  };
  const decode=async(url:string)=>{
    const image=new Image();
    image.src=URL.createObjectURL(await (await request(url)).blob());
    try { await image.decode(); return image } finally { URL.revokeObjectURL(image.src) }
  };
  const [bytes,image,mood,road,surface,leaves]=await Promise.all([
    request(assets.mesh).then(r=>r.arrayBuffer()),
    decode(compact ? assets.mobile : assets.light),
    decode(assets.mood),
    assets.street && request(assets.street.mesh).then(r=>r.arrayBuffer()),
    assets.street && decode(compact?assets.street.small:assets.street.map),
    assets.street && decode(assets.street.leaves)
  ]);
  if(signal.aborted) return;
  const [count, solid, glass] = new Uint32Array(bytes,0,3);
  const end=12+count*14;
  const hullOffset=end+(solid+glass)*2;
  if (!count || !solid || hullOffset>=bytes.byteLength || (bytes.byteLength-hullOffset)%6) throw new Error('Model Flora tidak lengkap');
  const hull=new Int16Array(bytes,hullOffset);
  const program=gl.createProgram()!;
  function compile(type:number,src:string) {
    const shader=gl!.createShader(type)!;
    gl!.shaderSource(shader,src);
    gl!.compileShader(shader);
    if(!gl!.getShaderParameter(shader,gl!.COMPILE_STATUS)) throw new Error(gl!.getShaderInfoLog(shader) || 'Shader');
    gl!.attachShader(program,shader);
    gl!.deleteShader(shader);
  }
  compile(gl.VERTEX_SHADER,vertex);
  compile(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)||'WebGL');
  gl.useProgram(program);
  const loc=(name:string)=>gl.getUniformLocation(program,name);
  const uniforms={eye:loc('eye'),right:loc('rightAxis'),up:loc('upAxis'),back:loc('backAxis'),scale:loc('scale'),instance:loc('instance'),offset:loc('offset'),floor:loc('floorPass'),period:loc('period'),walk:loc('walkthrough')};
  let lowest=0,halfX=0,halfY=0;
  for(let j=0;j<hull.length;j+=3) {
    halfX=Math.max(halfX,hull[j]/1000);
    halfY=Math.max(halfY,hull[j+1]/1000);
    lowest=Math.min(lowest,hull[j+2]);
  }
  gl.uniform2f(loc('extent'),street?26.4:halfX-.07,street?14.55:halfY-.06);
  gl.uniform1i(loc('inside'),level>0?1:0);
  const textures:WebGLTexture[]=[];
  function upload(name:string,source:HTMLImageElement,slot:number){
    const texture=gl!.createTexture()!;
    textures.push(texture);
    gl!.activeTexture(gl!.TEXTURE0+slot);
    gl!.bindTexture(gl!.TEXTURE_2D,texture);
    const format=name==='foliage'?gl!.RGBA:gl!.RGB;
    gl!.texImage2D(gl!.TEXTURE_2D,0,format,format,gl!.UNSIGNED_BYTE,source);
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_MIN_FILTER,gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_S,gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_T,gl!.CLAMP_TO_EDGE);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.uniform1i(loc(name),slot);
  }
  upload('light',image,0);
  upload('illumination',mood,1);
  if(surface) upload('ground',surface,2);
  if(leaves) upload('foliage',leaves,3);

  // XYZ in millimetres, UV16, RGB8 and a surface flag. Last four vertices form the shadow plane.
  const data=new Uint8Array(count*14+4*14);
  data.set(new Uint8Array(bytes,12,count*14));
  const plane=new Int16Array(data.buffer,count*14);
  for(let k=0;k<4;k++) plane.set([(k%2?1:-1)*(street?32000:16500),street?(k<2?-24900:16600):(k<2?-1:1)*19000,street?-4055:lowest-12],k*7);
  const attributes=['position','uv','colorKind'].map(name=>gl.getAttribLocation(program,name));
  for(const slot of attributes) gl.enableVertexAttribArray(slot);
  const buffers:WebGLBuffer[]=[];
  function geometry(data:Uint8Array,order:Uint16Array) {
    const verts=gl!.createBuffer()!,indices=gl!.createBuffer()!;
    buffers.push(verts,indices);
    gl!.bindBuffer(gl!.ARRAY_BUFFER,verts);
    gl!.bufferData(gl!.ARRAY_BUFFER,data,gl!.STATIC_DRAW);
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER,indices);
    gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER,order,gl!.STATIC_DRAW);
    return ()=>{
      gl!.bindBuffer(gl!.ARRAY_BUFFER,verts);
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER,indices);
      gl!.vertexAttribPointer(attributes[0],3,gl!.SHORT,false,14,0);
      gl!.vertexAttribPointer(attributes[1],2,gl!.UNSIGNED_SHORT,true,14,6);
      gl!.vertexAttribPointer(attributes[2],4,gl!.UNSIGNED_BYTE,true,14,10);
    };
  }
  const house=geometry(data,new Uint16Array(bytes,end,solid+glass));
  const [nRoad,roadCount,halos]=road?new Uint32Array(road,0,3):[0,0,0];
  const verge=road && geometry(new Uint8Array(road,12,nRoad*14),new Uint16Array(road,12+nRoad*14,roadCount+halos));
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

  const portrait=street && canvas.clientWidth<canvas.clientHeight*.8;
  const initial={yaw:portrait ? -1.05 : street ? -.56 : level===3 ? -.53 : level ? -.27 : .29,pitch:portrait ? .76 : street ? .37 : level===3 ? .55 : level ? 1.06 : .21,zoom:1,x:0,y:0};
  const camera={...initial}, goal={...initial};
  let room:{x:number;y:number;yaw:number;pitch:number} | undefined;
  const motion=matchMedia('(prefers-reduced-motion:reduce)');
  const dusk=(value:number)=>[value===1?1:0,value===2?1:0];
  let target=dusk(mode()),startLight=[...target],lit=[...target],change=0;
  let frame=0, arrival=0, lastFrame=0;
  let fitWidth=1,fitHeight=1,centerX=0,centerY=0;
  function render(){
    frame=0;
    const now=performance.now();
    const dt=clamp(now-lastFrame,1,35);
    lastFrame=now;
    const ease=1-Math.exp(-dt*.0145);
    let again=false;
    if(change){
      const t=motion.matches?1:clamp((now-change)/780,0,1);
      lit=target.map((n,i)=>startLight[i]+(n-startLight[i])*t*t*(3.-2.*t));
      if(t<1) again=true;
      else change=0;
    }
    gl!.uniform2f(uniforms.period,lit[0],lit[1]);
    for (const key of ['yaw','pitch','zoom','x','y'] as const){
      const delta=goal[key]-camera[key];
      if (Math.abs(delta)>.00065 && !motion.matches) { camera[key]+=delta*ease; again=true }
      else camera[key]=goal[key];
    }
    if(arrival && !motion.matches){
      const t=clamp((performance.now()-arrival)/930,0,1);
      camera.pitch=initial.pitch+.88*(1-t)**3;
      camera.yaw=initial.yaw-.48*(1-t)**3;
      if(t<1) again=true;
      else arrival=0;
    }
    const {yaw,pitch,zoom}=camera;
    const a=Math.cos(yaw),b=Math.sin(yaw), c=Math.cos(pitch),d=Math.sin(pitch);
    const aspect=canvas.width/canvas.height;
    const distance=street?68:level?20:28;
    // Project the precomputed convex hull. A roof ridge, the water tank and foliage
    // can extend past a rough bounding box, especially on narrow portrait screens.
    let l=Infinity, r=-Infinity, bottom=Infinity, top=-Infinity;
    for(let i=0;i<(street?8:hull.length/3);i++) {
      const x=street?(i&1?26.4:-26.4):hull[i*3]/1000;
      const y=street?(i&2?10.2:-18.9):hull[i*3+1]/1000;
      const z=(street?(i&4?4.7:-4.04):hull[i*3+2]/1000)+.12;
      const forward=b*x-a*y;
      const depth=distance-forward*c-z*d;
      const u=(x*a+y*b)/depth, v=(z*c-forward*d)/depth;
      l=Math.min(l,u);r=Math.max(r,u);
      bottom=Math.min(bottom,v);top=Math.max(top,v);
    }
    const scale=(street?1.94:1.83)*zoom/Math.max((top-bottom)/fitHeight,(r-l)/(aspect*fitWidth));
    gl!.uniform2f(uniforms.scale,scale/aspect,scale);
    gl!.uniform2f(uniforms.offset,centerX+camera.x-(l+r)*scale/(2*aspect),centerY+camera.y-(bottom+top)*scale/2);
    gl!.uniform3f(uniforms.eye,distance*b*c,-distance*a*c,distance*d-.12);
    gl!.uniform1i(uniforms.walk,room?1:0);
    if(room) {
      const focus=zoom*clamp(1.06*aspect,.82,1.61);
      gl!.uniform2f(uniforms.scale,focus/aspect,focus);
      gl!.uniform2f(uniforms.offset,0,0);
      gl!.uniform3f(uniforms.eye,room.x,room.y,.89);
    }
    gl!.uniform3f(uniforms.right,a,b,0);
    gl!.uniform3f(uniforms.up,-b*d,a*d,c);
    gl!.uniform3f(uniforms.back,b*c,-a*c,d);
    gl!.clear(gl!.COLOR_BUFFER_BIT|gl!.DEPTH_BUFFER_BIT);
    gl!.enable(gl!.BLEND);
    gl!.uniform2f(uniforms.instance,1,0);
    gl!.uniform1i(uniforms.floor,1);
    house();
    gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
    gl!.uniform1i(uniforms.floor,0);
    // Elara contains eight alternating 6 m lots. Reuse one vertex buffer and one atlas.
    for(let k=0;k<(street?8:1);k++) {
      if(street) gl!.uniform2f(uniforms.instance,k%2 ? 1 : -1,(k-3.5)*6);
      gl!.disable(gl!.BLEND);
      gl!.drawElements(gl!.TRIANGLES,solid,gl!.UNSIGNED_SHORT,0);
      gl!.enable(gl!.BLEND);
      gl!.drawElements(gl!.TRIANGLES,glass,gl!.UNSIGNED_SHORT,solid*2);
    }
    if(verge){
      verge();
      gl!.uniform2f(uniforms.instance,1,0);
      gl!.disable(gl!.BLEND);
      gl!.drawElements(gl!.TRIANGLES,roadCount,gl!.UNSIGNED_SHORT,0);
      if(lit[0]+lit[1]>.001){
        gl!.enable(gl!.BLEND);
        gl!.drawElements(gl!.TRIANGLES,halos,gl!.UNSIGNED_SHORT,roadCount*2);
      }
    }
    if (again) draw();
  }
  function draw(){
    if(!frame && !signal.aborted) frame=requestAnimationFrame(render);
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h || signal.aborted) return;
    // Only the initial camera fit uses the safe region. Zoom and pan cover the entire viewport.
    fitWidth=framing.clientWidth/w || 1;
    fitHeight=framing.clientHeight/h || 1;
    centerX=2*framing.offsetLeft/w+fitWidth-1;
    centerY=1-2*framing.offsetTop/h-fitHeight;
    const ratio=Math.min(devicePixelRatio,2,Math.sqrt((compact?870000:2300000)/(w*h)));
    canvas.width=Math.max(1,Math.round(w*ratio));
    canvas.height=Math.max(1,Math.round(h*ratio));
    gl!.viewport(0,0,canvas.width,canvas.height);
    draw();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(framing);
  resize();
  const step=Math.PI/9;
  function adjust(yaw:number,pitch=0,zoom=1){
    if(arrival) {
      Object.assign(goal,camera);
      arrival=0;
    }
    goal.yaw+=yaw;
    goal.pitch=clamp(goal.pitch+pitch,room?-.79:level ? .36 : .028,room?1.09:1.564);
    goal.zoom=clamp(goal.zoom*zoom,.78,level ? 3.25 : 2.5);
    canvas.classList.toggle('zoomed',!room && goal.zoom>1.14);
    const limit=Math.max(0,goal.zoom-1);
    goal.x=clamp(goal.x,-limit,limit);
    goal.y=clamp(goal.y,-limit,limit);
    draw();
  }
  const controls={
    look:(point?:number[])=>{
      arrival=0;
      const [x,y,tx,ty,pitch]=point || [];
      room=point?{x,y,yaw:Math.atan2(x-tx,ty-y),pitch}:undefined;
      Object.assign(camera,initial,room?{pitch:room.pitch,yaw:room.yaw}:null);
      Object.assign(goal,camera);
      canvas.classList.remove('zoomed');
      draw();
    },
    setTime:(value:number)=>{
      const next=dusk(value);
      if(next[0]===target[0] && next[1]===target[1]) return;
      startLight=[...lit];target=next;change=performance.now();draw();
    },
    left:()=>adjust(-step),right:()=>adjust(step),plus:()=>adjust(0,0,1.2),minus:()=>adjust(0,0,1/1.2),
    arrive:()=>{arrival=performance.now();draw()},
    reset:()=>{
      arrival=0;
      canvas.classList.remove('zoomed');
      Object.assign(goal,initial,room?{pitch:room.pitch,yaw:room.yaw}:null);
      goal.yaw+=Math.round((camera.yaw-initial.yaw)/(2*Math.PI))*2*Math.PI;
      draw();
    },
  };
  const points=new Map<number,PointerEvent>();
  const gap=()=>{
    const [a,b]=points.values();
    return Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
  };
  canvas.addEventListener('pointerdown',event=>{
    if (event.button!==0 || points.size>=2) return;
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId,event);
    canvas.focus({preventScroll:true});
  },{signal});
  canvas.addEventListener('pointermove',event=>{
    const prev=points.get(event.pointerId);
    if(!prev) return;
    const before=points.size===2?gap():0;
    points.set(event.pointerId,event);
    if(before) adjust(0,0,gap()/before);
    else if(event.shiftKey && goal.zoom>1) {
      goal.x+=2*(event.clientX-prev.clientX)/canvas.clientWidth;
      goal.y-=2*(event.clientY-prev.clientY)/canvas.clientHeight;
      adjust(0);
    } else adjust((prev.clientX-event.clientX)*.009,(event.clientY-prev.clientY)*.005);
  },{signal});
  for(const type of ['lostpointercapture','pointerup','pointercancel'] as const)
    canvas.addEventListener(type,e=>points.delete(e.pointerId),{signal});
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    const rect=canvas.getBoundingClientRect();
    const x=2*(e.clientX-rect.left)/rect.width-1;
    const y=1-2*(e.clientY-rect.top)/rect.height;
    const old=goal.zoom;
    adjust(0,0,Math.exp(-clamp(e.deltaY,-120,120)*.0018));
    if(!room && goal.zoom>1) {
      goal.x+=(goal.x-x)*(goal.zoom/old-1);
      goal.y+=(goal.y-y)*(goal.zoom/old-1);
      adjust(0);
    }
  },{passive:false,signal});
  canvas.addEventListener('keydown',e=>{
    const keys:Record<string,()=>void>={ArrowLeft:controls.left,ArrowRight:controls.right,ArrowUp:()=>adjust(0,.13),ArrowDown:()=>adjust(0,-.13),'+':controls.plus,'=':controls.plus,'-':controls.minus,Home:controls.reset};
    if(keys[e.key]) { e.preventDefault(); keys[e.key]() }
  },{signal});
  signal.removeEventListener('abort',release);
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    buffers.forEach(buffer=>gl.deleteBuffer(buffer));
    textures.forEach(texture=>gl.deleteTexture(texture));
    gl.deleteProgram(program);
    release();
  },{once:true});
  // Wait for a successful first draw and a paint opportunity before lifting the clouds.
  await new Promise<void>(resolve=>{
    signal.addEventListener('abort',()=>resolve(),{once:true});
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
  });
  if(signal.aborted) return;
  if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw new Error('Render 3D terhenti');
  return controls;
}
