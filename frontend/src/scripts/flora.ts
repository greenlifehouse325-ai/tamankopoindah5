// Flora is baked offline. Only the camera, glass reflection and floor shadow change here.
const vertex = `
  attribute vec3 position;
  attribute vec2 uv;
  attribute vec4 colorKind;
  uniform mediump vec3 eye;
  uniform vec3 rightAxis, upAxis, backAxis;
  uniform vec2 scale, offset;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  void main(){
    pos = position * 0.001;
    vec3 delta = pos - eye;
    float d = -dot(delta, backAxis);
    gl_Position = vec4(dot(delta, rightAxis)*scale.x, dot(delta, upAxis)*scale.y, d*1.02-2.02, d);
    gl_Position.xy += offset*d;
    tex = uv;
    tint = colorKind;
  }`;
const fragment = `
  precision mediump float;
  uniform sampler2D light;
  uniform mediump vec3 eye;
  uniform bool floorPass;
  uniform vec2 extent;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  void main(){
    if(floorPass){
      vec2 q = abs(pos.xy - vec2(.44, .7))-(extent-.25);
      float ambient = length(max(q,0.0));
      float contact = length(max(abs(pos.xy)-extent,0.0));
      float opacity = .22*exp(-.64*ambient*ambient)+.27*exp(-2.7*contact);
      gl_FragColor = vec4(.16,.145,.12,opacity);
    }else if(tint.a > .0058){
      vec3 ray = normalize(eye-pos);
      float reflectivity = 1.0 - abs(ray.y);
      float lightLevel = smoothstep(-.12,.2,-ray.z+.05);
      vec3 reflection = mix(vec3(.20,.28,.27),vec3(.67,.79,.89),lightLevel);
      gl_FragColor = vec4(reflection, .25 + .56*reflectivity);
    }else{
      gl_FragColor = tint.a<.002 ? vec4(texture2D(light,tex).rgb,1.) : vec4(tint.rgb,1.);
    }
  }`;

type Assets = { mesh:string; light:string; mobile:string };
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

export async function loadFlora(canvas:HTMLCanvasElement, assets:Assets, signal:AbortSignal, level=0) {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});
  if (!gl) throw new Error('WebGL tidak tersedia');
  const compact=matchMedia('(max-width:760px), (max-height:550px) and (pointer:coarse)').matches
    || gl.getParameter(gl.MAX_TEXTURE_SIZE)<2048;
  const request = async (url:string) => {
    const response = await fetch(url,{signal});
    if (!response.ok) throw new Error('Gagal memuat model Flora');
    return response;
  };
  const image = new Image();
  const [bytes, blob] = await Promise.all([
    request(assets.mesh).then(r=>r.arrayBuffer()),
    request(compact ? assets.mobile : assets.light).then(r=>r.blob())
  ]);
  image.src = URL.createObjectURL(blob);
  try { await image.decode() } finally { URL.revokeObjectURL(image.src) }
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
  const uniforms={eye:loc('eye'),right:loc('rightAxis'),up:loc('upAxis'),back:loc('backAxis'),scale:loc('scale'),offset:loc('offset'),floor:loc('floorPass')};
  gl.uniform2f(loc('extent'),3.44,level===1 ? 3.5 : level===2 ? 3.94 : 6.59);
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);

  // XYZ in millimetres, UV16, RGB8 and a surface flag. Last four vertices form the shadow plane.
  const data=new Uint8Array(count*14+4*14);
  data.set(new Uint8Array(bytes,12,count*14));
  const plane=new Int16Array(data.buffer,count*14);
  for(let k=0;k<4;k++) plane.set([(k%2?1:-1)*16500,(k<2?-1:1)*19000,level===2 ? -3030 : level===1 ? -710 : -4730],k*7);
  const verts=gl.createBuffer(), indices=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,verts);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(bytes,end,solid+glass),gl.STATIC_DRAW);
  function attrib(name:string,size:number,type:number,offset:number){
    const id=gl!.getAttribLocation(program,name);
    gl!.enableVertexAttribArray(id);
    gl!.vertexAttribPointer(id,size,type,offset!==0,14,offset);
  }
  attrib('position',3,gl.SHORT,0);
  attrib('uv',2,gl.UNSIGNED_SHORT,6);
  attrib('colorKind',4,gl.UNSIGNED_BYTE,10);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

  const initial={yaw:level ? -.27 : .29,pitch:level ? 1.06 : .21,zoom:1,x:0,y:0};
  const camera={...initial}, goal={...initial};
  const motion=matchMedia('(prefers-reduced-motion:reduce)');
  let frame=0, arrival=0;
  function render(){
    frame=0;
    let again=false;
    for (const key of ['yaw','pitch','zoom','x','y'] as const){
      const delta=goal[key]-camera[key];
      if (Math.abs(delta)>.00065 && !motion.matches) { camera[key]+=delta*.32; again=true }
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
    const distance=level?20:28;
    // Project the precomputed convex hull. A roof ridge, the water tank and foliage
    // can extend past a rough bounding box, especially on narrow portrait screens.
    let l=Infinity, r=-Infinity, bottom=Infinity, top=-Infinity;
    for(let i=0;i<hull.length;i+=3) {
      const x=hull[i]/1000,y=hull[i+1]/1000,z=hull[i+2]/1000+.12;
      const forward=b*x-a*y;
      const depth=distance-forward*c-z*d;
      const u=(x*a+y*b)/depth, v=(z*c-forward*d)/depth;
      l=Math.min(l,u);r=Math.max(r,u);
      bottom=Math.min(bottom,v);top=Math.max(top,v);
    }
    const scale=1.76*zoom/Math.max(top-bottom,(r-l)/aspect);
    gl!.uniform2f(uniforms.scale,scale/aspect,scale);
    gl!.uniform2f(uniforms.offset,camera.x-(l+r)*scale/(2*aspect),camera.y-(bottom+top)*scale/2);
    gl!.uniform3f(uniforms.eye,distance*b*c,-distance*a*c,distance*d-.12);
    gl!.uniform3f(uniforms.right,a,b,0);
    gl!.uniform3f(uniforms.up,-b*d,a*d,c);
    gl!.uniform3f(uniforms.back,b*c,-a*c,d);
    gl!.clear(gl!.COLOR_BUFFER_BIT|gl!.DEPTH_BUFFER_BIT);
    gl!.enable(gl!.BLEND);
    gl!.uniform1i(uniforms.floor,1);
    gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
    gl!.uniform1i(uniforms.floor,0);
    gl!.disable(gl!.BLEND);
    gl!.drawElements(gl!.TRIANGLES,solid,gl!.UNSIGNED_SHORT,0);
    gl!.enable(gl!.BLEND);
    gl!.drawElements(gl!.TRIANGLES,glass,gl!.UNSIGNED_SHORT,solid*2);
    if (again) draw();
  }
  function draw(){
    if(!frame && !signal.aborted) frame=requestAnimationFrame(render);
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const ratio=Math.min(devicePixelRatio,2,Math.sqrt((compact?850000:1650000)/(w*h||1)));
    canvas.width=Math.max(1,Math.round(w*ratio));
    canvas.height=Math.max(1,Math.round(h*ratio));
    gl!.viewport(0,0,canvas.width,canvas.height);
    draw();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const step=Math.PI/9;
  function adjust(yaw:number,pitch=0,zoom=1){
    if(arrival) {
      Object.assign(goal,camera);
      arrival=0;
    }
    goal.yaw+=yaw;
    goal.pitch=clamp(goal.pitch+pitch,level ? .45 : .028,1.564);
    goal.zoom=clamp(goal.zoom*zoom,.78,level ? 3.25 : 2.5);
    const limit=Math.max(0,goal.zoom-1);
    goal.x=clamp(goal.x,-limit,limit);
    goal.y=clamp(goal.y,-limit,limit);
    draw();
  }
  const controls={
    left:()=>adjust(-step),right:()=>adjust(step),plus:()=>adjust(0,0,1.2),minus:()=>adjust(0,0,1/1.2),
    arrive:()=>{arrival=performance.now();draw()},
    reset:()=>{
      arrival=0;
      Object.assign(goal,initial);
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
    if(goal.zoom>1) {
      goal.x+=(goal.x-x)*(goal.zoom/old-1);
      goal.y+=(goal.y-y)*(goal.zoom/old-1);
      adjust(0);
    }
  },{passive:false,signal});
  canvas.addEventListener('keydown',e=>{
    const keys:Record<string,()=>void>={ArrowLeft:controls.left,ArrowRight:controls.right,ArrowUp:()=>adjust(0,.13),ArrowDown:()=>adjust(0,-.13),'+':controls.plus,'=':controls.plus,'-':controls.minus,Home:controls.reset};
    if(keys[e.key]) { e.preventDefault(); keys[e.key]() }
  },{signal});
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame);
    observer.disconnect();
    gl.deleteBuffer(verts);
    gl.deleteBuffer(indices);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  },{once:true});
  return controls;
}
