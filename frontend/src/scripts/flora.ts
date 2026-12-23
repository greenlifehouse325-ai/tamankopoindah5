// Keep the lighting and furniture baked. The street and room cameras share the same buffers.
const vertex = `
  attribute vec3 position;
  attribute vec2 uv;
  attribute vec4 colorKind;
  uniform mediump vec3 eye;
  uniform vec3 rightAxis, upAxis, backAxis;
  uniform vec2 scale, offset;
  attribute vec2 instance;
  uniform bool backdrop, inside;
  uniform bool floorPass, walkthrough;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  void main(){
    pos = position * 0.001;
    pos.x = pos.x*instance.x+instance.y;
    if(backdrop){
      vec2 corner=sign(position.xy);
      pos=rightAxis*(corner.x/scale.x)+upAxis*(corner.y/scale.y)-backAxis;
      gl_Position=vec4(corner,.99999,1.);
      return;
    }
    float kind=floor(colorKind.a*255.+.5);
    // Hide the upper cabinetry, pendants and wall art in the cutaway.
    if(!walkthrough && kind>=11. && kind<=13.){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    if(walkthrough && inside){
      if(floorPass) pos.z=2.29;
      else if(kind==9. || kind==10. || kind==2.) pos.z+=1.49*clamp((pos.z+.32)/1.1,0.,1.);
    }
    vec3 delta = pos - eye;
    float d = -dot(delta, backAxis);
    gl_Position = vec4(dot(delta, rightAxis)*scale.x, dot(delta, upAxis)*scale.y, d*1.02-2.02, d);
    if(colorKind.a>.0255 && colorKind.a<.0294) gl_Position.xy += (uv-.5)*1.7*scale;
    if(walkthrough) gl_Position.z=d*1.0008-.064;
    gl_Position.xy += offset*d;
    tex = uv;
    tint = colorKind;
  }`;
const fragment = `
  precision mediump float;
  uniform sampler2D light, illumination, ground, foliage, grain, relief, skyTexture;
  uniform bool hasSky;
  uniform vec2 period;
  uniform float windowLevel;
  uniform mediump vec3 eye;
  uniform bool floorPass, inside, walkthrough, backdrop;
  uniform vec2 extent;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  // The probe covers the upper 9/16 of an equirectangular environment.
  // Azimuth follows the direction of the light baked into the street map.
  vec3 daylight(vec3 dir,float late,float night){
    vec2 uv=vec2(.94+atan(dir.y,dir.x)*.159155,.88889-.565884*asin(clamp(dir.z,-1.,1.)));
    vec3 morning=texture2D(skyTexture,uv).rgb;
    float low=1.-smoothstep(-.01,.56,dir.z);
    morning.g+=.255*(morning.b-morning.g);
    morning=mix(morning,vec3(.73,.85,.94),.18*low);
    vec3 afternoon=morning*mix(vec3(1.24,.84,.6),vec3(.84,.77,.94),1.-low)+low*vec3(.12,.057,.013);
    vec3 moon=morning*vec3(.125,.182,.285)+vec3(.031,.055,.118)*low;
    vec3 day=mix(morning,afternoon,late);
    vec3 land=mix(vec3(.23,.28,.165),vec3(.34,.26,.155),late);
    return mix(mix(land,vec3(.04,.064,.088),night),mix(day,moon,night),smoothstep(-.135,-.052,dir.z));
  }
  // A distant ridgeline beyond the site. Evaluate only on exposed background pixels.
  vec3 horizon(vec3 ray,float late,float night){
    if(hasSky){
      vec3 sky=daylight(ray,late,night);
      // Carry the planted verge beyond the ends of the scale model. Project a
      // distant treeline at eye level, so it stays put as the visitor moves.
      if(ray.z>.31) return sky;
      float end=(39.-sign(ray.x)*eye.x)/max(.01,abs(ray.x));
      float farSide=(31.+eye.y)/max(.01,-ray.y);
      float depth=min(min(end,farSide),80.);
      vec3 at=eye+ray*depth;
      float s=end<farSide?at.y:at.x;
      float h=at.z+3.60;
      float rise=.51+.24*sin(s*.592)+.2*sin(1.41*s+.6);
      float jitter=texture2D(grain,vec2(.073*s,.057*h)).r;
      vec2 tree=vec2(s*.14+.06*sin(s*.71),h*.132);
      vec4 leaf=texture2D(foliage,vec2(fract(tree.x),clamp(tree.y-.18*rise,0.,1.)));
      float crown=1.-smoothstep(2.3,4.7,h-2.7*rise-.72*jitter);
      crown=max(crown,leaf.a);
      float shade=.48+.45*smoothstep(0.,4.8,h)+.20*rise;
      vec3 grove=mix(vec3(.28,.39,.215),vec3(.42,.43,.195),late)*shade;
      grove*=.77+.51*leaf.r+.28*jitter;
      float hedge=1.-smoothstep(.42,1.03,h-.45*jitter);
      grove=mix(grove,grove*1.13+vec3(.067,.062,.016),hedge);
      grove=mix(grove,vec3(.62,.665,.66),.16);
      vec3 bed=mix(vec3(.44,.435,.41),vec3(.445,.352,.267),late);
      float fade=smoothstep(.18,.31,ray.z);
      vec3 distant=mix(bed,grove,smoothstep(-.16,.07,h))*(1.-night*.76);
      return mix(sky,distant,crown*(1.-fade));
    }
    float h=ray.z;
    // Project the existing Gardenville render onto the opposite facade.
    // Its position follows the window sightline, including on the upper floor.
    vec3 facade=vec3(0.);
    float coverage=0.;
    if(windowLevel>0. && abs(ray.y)>.16){
      float depth=(12.-sign(ray.y)*eye.y)/abs(ray.y);
      float u=eye.x+ray.x*depth;
      float v=.577+(windowLevel-1.)*.292-ray.z*depth*.094;
      if(v>.09){
        vec2 st=vec2(.172+.457*fract(.54+u/11.9),clamp(v,.045,.995));
        vec2 dx=vec2(.003,0.),dy=vec2(0.,.006);
        vec3 view=(texture2D(ground,st-dx).rgb+texture2D(ground,st+dx).rgb+
          texture2D(ground,st-dy).rgb+texture2D(ground,st+dy).rgb)*.25;
        vec2 yard=ray.xy/max(.12,-ray.z);
        float clumps=texture2D(grain,yard*.036).r+.34*texture2D(grain,yard*.27).r;
        vec3 lawn=vec3(.34,.41,.216)*(.77+.38*clumps);
        lawn*=mix(1.,.62,smoothstep(1.11,1.59,v));
        view=mix(view,lawn,smoothstep(.933+clumps*.038,1.015,v));
        view=mix(view*1.14+vec3(.075,.08,.087),view*vec3(1.21,.945,.78),late);
        view=mix(view,view*vec3(.235,.313,.442),night);
        coverage=smoothstep(.09,.232,v)*smoothstep(.16,.38,abs(ray.y));
        if(coverage>=1.) return view;
        facade=view;
      }
    }
    float f=dot(ray.xy,vec2(.86,.51));
    float detail=texture2D(grain,ray.xy*.51).r-.5;
    float mountain=.044+.032*sin(f*8.)+.014*sin(f*21.)+.006*sin(f*51.)+.022*detail;
    float canopy=texture2D(grain,ray.xy*1.76+ray.z*.31).r-.5;
    float ridge=mountain*.43+.007*sin(f*42.)+.01*canopy;
    float fade=smoothstep(-.025,.58,h);
    vec3 sky=mix(vec3(.94,.955,.925),vec3(.22,.55,.84),fade);
    sky=mix(sky,mix(vec3(1.,.778,.52),vec3(.29,.44,.70),fade),late);
    sky=mix(sky,mix(vec3(.26,.34,.50),vec3(.022,.046,.12),fade),night);
    vec2 uv=ray.xy/(max(h,0.)+.20);
    float cloud=texture2D(grain,uv*.035).r*.53+texture2D(grain,uv*.099).r*.27+
      texture2D(grain,uv*.231).r*.14+texture2D(grain,uv*.68).r*.06;
    sky=mix(sky,mix(vec3(1.),vec3(1.,.81,.63),late),
      smoothstep(.51,.78,cloud)*smoothstep(.07,.27,h)*(.61-.58*night));
    float sun=max(0.,dot(ray,vec3(-.891,.425,.157)));
    sky+=vec3(1.,.74,.47)*(1.-night)*(.37*pow(sun,22.)+.85*pow(sun,780.));
    vec3 hills=mix(vec3(.49,.609,.605),vec3(.54,.432,.376),late)*(1.-night*.76);
    sky=mix(sky,hills,.62*(1.-smoothstep(mountain-.003,mountain+.005,h)));
    sky=mix(sky,hills*(.83+.075*detail),1.-smoothstep(ridge-.002,ridge+.004,h));
    float line=.005+.008*sin(107.*f)+.005*cos(325.*f)+.019*detail+.012*canopy;
    vec3 verge=mix(vec3(.266,.365,.239),vec3(.055,.097,.122),night);
    verge*=1.+.26*detail+.17*canopy+.08*cloud;
    sky=mix(sky,verge,1.-smoothstep(line-.002,line+.004,h));
    vec3 groundHaze=mix(vec3(.45,.458,.401),vec3(.086,.102,.129),night);
    sky=mix(sky,groundHaze,1.-smoothstep(-.093,-.033,h));
    return mix(sky,facade,coverage);
  }
  void main(){
    float late=period.x, night=period.y;
    float evening=.34*late+night;
    vec3 amber=vec3(1.,.655,.32);
    if(backdrop){
      gl_FragColor=vec4(horizon(normalize(pos),late,night),1.);
      return;
    }
    if(floorPass){
      if(walkthrough){
        if(any(greaterThan(abs(pos.xy),extent+vec2(.08)))) discard;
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
    bool fabric=mat>13.5;
    bool throwRug=mat>14.5;
    bool partition=mat>8.5 && mat<10.5;
    if(fabric) mat=1.;
    else if(mat>12.5) mat=4.;
    else if(mat>10.5) mat-=11.;
    if(partition) mat-=9.;
    if(mat>6.5 && mat<7.5) {
      float radius=length(tex-.5);
      gl_FragColor=vec4(1.,.77,.44,evening*(.73*exp(-radius*18.)+.23*exp(-radius*6.))*(1.-smoothstep(.35,.5,radius)));
      return;
    }
    if(mat>1.5 && mat<2.5) {
      vec3 ray=normalize(eye-pos);
      float edge=1.-abs(ray.y);
      float fresnel=edge*edge*(.6+.4*edge);
      vec2 projected=vec2(ray.x,-ray.z);
      float variation=texture2D(grain,projected*.61).r-.5;
      float ridge=.052+.028*sin(ray.x*14.)+.017*sin(ray.x*44.)+.042*variation;
      float trees=smoothstep(ridge-.04,ridge+.02,-ray.z);
      float sky=smoothstep(-.12,.41,-ray.z+.035*variation);
      vec3 reflection=mix(vec3(.22,.315,.289),vec3(.65,.82,.95),sky);
      reflection=mix(reflection,mix(vec3(.36,.24,.17),vec3(1.,.72,.47),sky),late);
      reflection=mix(reflection,vec3(.075,.135,.235)+sky*.115,night);
      reflection*=mix(vec3(.57,.75,.68),vec3(1.1),trees);
      if(extent.x>20.){
        if(hasSky) reflection=mix(reflection,daylight(vec3(-ray.x,ray.y,-ray.z),late,night),.63);
        // Project a reflection of the planted verge across adjacent panes.
        float depth=(17.5+pos.y)/max(.18,abs(ray.y));
        vec2 mirror=pos.xz-ray.xz*depth;
        float offset=mod(mirror.x+6.57,12.85)-6.425;
        vec2 crown=vec2(offset,mirror.y-.11)/5.+.5;
        float leaf=texture2D(foliage,clamp(crown,.0,1.)).a;
        float shadow=smoothstep(.04,.63,leaf);
        reflection*=mix(vec3(1.),vec3(.39,.56,.36),shadow);
        reflection+=vec3(.052,.067,.079)*sky*(1.-shadow)*(1.-night);
      }
      reflection+=vec3(.23,.23,.21)*fresnel*(1.-night);
      float alpha=inside?.108+.32*fresnel:.39+.37*fresnel;
      gl_FragColor=vec4(reflection,alpha*(1.-.43*evening));
      return;
    }
    bool mapped=mat<.5 || (mat>2.5 && mat<3.5);
    vec3 base=mapped?texture2D(light,tex).rgb:tint.rgb;
    vec3 mask=mapped?texture2D(illumination,tex).rgb:vec3(.0,.28,.84);
    if(inside && !mapped && !fabric && tex.y>.99){
      vec3 view=normalize(eye-pos);
      float band=abs(dot(view,vec3(.53,-.62,.21)));
      float sheen=exp(-44.*(band-.41)*(band-.41));
      float brushed=texture2D(relief,vec2(pos.z*1.7,(pos.x+pos.y)*.044)).r;
      base=base*vec3(.94,.988,1.)+vec3(.04+.16*sheen+.11*view.z+.088*(brushed-.5));
    }
    if(inside && !mapped && !fabric && mat==1.){
      if(tex.x>.99 && tex.y<.001){
        // Light filtering through a pleated fabric shade.
        float threads=texture2D(relief,vec2(pos.x+pos.y,pos.z)*3.).g;
        gl_FragColor=vec4(base*vec3(1.03,.957,.864)+amber*(.062+evening*.255)+.11*(threads-.5),1.);
        return;
      }
      if(tex.y>.08 && tex.y<.92){
        float across=abs(tex.x*2.1845-1.);
        float rib=1.-smoothstep(.01,.076,across);
        float veins=sin(73.*tex.y-across*7.);
        base*=.87+.28*rib+.068*veins+.12*tex.y;
        base+=vec3(.034,.054,.014)*smoothstep(.14,.97,tex.y);
      }
    }
    if(mat>4.5 && mat<5.5) base=texture2D(ground,tex).rgb;
    if(mat>7.5) {
      vec4 leaves=texture2D(foliage,tex);
      if(leaves.a<.48) discard;
      base*=.37+1.13*leaves.r;
      base=base*vec3(.97,.978,1.04)+vec3(.006,.016,.027);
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
    // Direct light is baked through the glazing with full-height walls. The
    // unused cushion UVs carry exposure without a second geometry pass.
    if(inside){
      if(fabric) mask.gb=tex.yx;
      float morning=(mapped || fabric)?mask.b:0.;
      color+=morning*(base*vec3(.28,.231,.177)+vec3(.063,.056,.045));
      mask.b=.75;
    }
    vec3 sunset=base*(vec3(.90,.747,.70)+mask.g*vec3(.59,.33,.09));
    vec3 moon=base*(vec3(.175,.251,.397)+mask.b*vec3(.051,.072,.101)+.06*room);
    float intensity=mask.r;
    if(mat>2.5 && mat<3.5) {
      float unit=extent.x>20.?floor((pos.x+24.)/6.):0.;
      intensity=(.87+.13*cos(unit*2.3))*(.95+.05*sin(pos.z*2.));
      float folds=.5+.5*cos(49.*pos.x+.77*sin(pos.x*9.+unit)+.4*pos.z);
      float shade=.78+.14*folds+.08*sin(3.4*pos.x+unit);
      color*=shade;
      sunset*=shade;
      intensity*=.77+.21*folds;
      moon=base*vec3(.21,.16,.095);
    }
    color=mix(color,sunset,late);
    color=mix(color,moon,night);
    color+=evening*intensity*amber*(.24+base*(.95-.07*room));
    if(fabric) {
      // The detailed fabric normals were integrated during export.
      float falloff=smoothstep(-.36,.24,pos.z);
      vec2 fabricUV=vec2(pos.x+.72*pos.z,pos.y-.63*pos.z);
      float warp=texture2D(relief,fabricUV*1.32).g;
      float weft=texture2D(relief,vec2(pos.x-pos.y,pos.z+pos.y)*1.85).g;
      color*=.815+.188*falloff+.135*(warp+weft-1.);
      if(throwRug) {
        vec2 thread=abs(fract(fabricUV*vec2(7.25,9.))-.5);
        float stripe=1.-smoothstep(.016,.056,min(thread.x,thread.y));
        color*=vec3(.815,.898,.824)*(.947+.106*stripe+.15*(warp-.5));
      }
      color+=evening*(.18+falloff*.32)*base*vec3(1.,.8,.57);
    }
    if(walkthrough && inside) {
      // Soft wall washers, a timber skirting and a recessed line under the ceiling.
      float z=pos.z+.43;
      if(partition){
        float plaster=smoothstep(.28,.42,base.r)*(1.-smoothstep(.135,.237,abs(base.r-base.b)));
        float axis=pos.x+pos.y;
        float panel=abs(fract(axis*.78)-.5);
        float glow=exp(-2.*(z-2.07)*(z-2.07)-6.*panel*panel);
        float trim=1.-smoothstep(.076,.089,z);
        float joint=.04*(1.-smoothstep(.001,.005,panel));
        vec3 bounce=vec3(1.,.921,.788)*(.041+.055*glow+.041*smoothstep(.04,.92,z));
        color+=plaster*(bounce*(1.-night*.46)+glow*evening*amber*.25);
        color*=vec3(1.-joint*plaster);
        color=mix(color,color*vec3(.59,.485,.37),trim*plaster);
        color+=plaster*amber*exp(-135.*abs(z-2.58))*(.08+.48*evening);
      }
      // Mapped surfaces carry their material and dominant normal axis in
      // the otherwise unused vertex colour. This keeps grain off white paint.
      if(mapped){
        float surface=floor(tint.r*255.+.5);
        float axis=floor(tint.g*255.+.5);
        vec2 uv=axis==0.?pos.yz:(axis==1.?pos.xz:pos.xy);
        if(surface==1.){
          vec2 board=axis==2.?uv.yx:uv;
          vec3 micro=texture2D(relief,board*vec2(1.45,.53)).rgb;
          float drift=texture2D(relief,board*vec2(.65,.27)).r;
          color*=1.+.29*(micro.r-.5)+.12*(drift-.5);
          color+=vec3(1.,.88,.65)*max(0.,micro.r-.47)*.045;
        }else if(surface==3.){
          float fibre=texture2D(relief,uv*2.24).g;
          float knot=texture2D(relief,uv*.86).g;
          color*=.96+.4*(fibre-.5)+.21*(knot-.5);
        }else if(surface==2. || surface==5.){
          float finish=texture2D(relief,uv*.94).b;
          color*=1.+(finish-.5)*(surface==5.?.072:.103);
        }else if(surface==4.){
          color*=.92+.31*(texture2D(relief,uv*1.82).b-.5);
        }
      }
      if(!mapped && !fabric) color+=evening*base*vec3(.35,.245,.135);
      // Indirect lamplight and a soft sheen on the ceramic floor.
      float floorLight=1.-smoothstep(.003,.012,abs(z));
      vec2 lamps=fract(pos.xy*.53+.25)-.5;
      float pool=exp(-6.5*dot(lamps,lamps));
      color+=vec3(1.,.84,.68)*floorLight*(.021+.10*pool)*(.52+evening);
      if(floorLight>.01){
        // A broad reflected highlight from the ceiling downlights.
        vec3 sight=normalize(eye-pos);
        vec2 reflected=fract((pos.xy-2.72*sight.xy/max(.18,sight.z))*.53+.25)-.5;
        float shine=exp(-34.*dot(reflected,reflected));
        color+=vec3(1.,.86,.68)*shine*.131*floorLight*(.45+evening);
      }
      color+=night*vec3(.117,.09,.061)*base;
      float attenuation=smoothstep(1.,7.2,length(pos-eye));
      color=mix(color,vec3(.87,.79,.65)-night*.5,.028*attenuation);
      // Compress only the highlights. Sunlit linen keeps its weave while
      // the shaded timber and fabric retain their contrast.
      vec3 high=max(color-.79,vec3(0.));
      color+=high/(1.+high*3.6)-high;
      color*=vec3(1.,.984,.961);
    }
    if(!inside){
      vec3 sunTint=vec3(1.,.83,.60);
      color=mix(color,(color-.44)*1.063+.42,.85-night*.6);
      // A gentle shoulder keeps the sunlit plaster from clipping to white.
      color-=max(color-.85,vec3(0.))*.28*(1.-night);
      color+=sunTint*late*.048*mask.g;
      if(extent.x>20. && mapped && pos.z< -3.155 && pos.y< -1.9){
        // Dapple the stone under the front trees. The planting strips
        // occupy opposite ends of each mirrored pair of lots.
        float strip=abs(mod(pos.x+6.,12.)-6.);
        float shade=1.-smoothstep(.28,1.74,length(vec2(strip-.37,pos.y+5.23)));
        vec2 projectedLeaf=vec2(strip-.37,pos.y+5.23);
        float leaves=texture2D(foliage,clamp(.5+projectedLeaf*.302,0.,1.)).a;
        leaves=.25+leaves*.71+texture2D(grain,pos.xy*.102).r*.28;
        float stem=exp(-3.9*max(.0,strip-.81));
        color*=1.-(.28*shade*(.28+leaves)+.21*stem)*(1.-.77*night);
      }
      if(mat>4.5 && mat<5.5){
        float speck=texture2D(relief,pos.xy*.84).b;
        float aggregate=texture2D(relief,pos.xy*.246).b;
        color*=.98+.256*(speck-.5)+.144*(aggregate-.5);
      }
      if(walkthrough) {
        float haze=smoothstep(8.,41.,distance(eye,pos));
        color=mix(color,mix(vec3(.79,.82,.79),vec3(.18,.24,.34),night),haze*.25);
      }
    }
    gl_FragColor=vec4(color,1.);
  }`;

type Assets = { relief:string; mesh:string; light:string; mobile:string; mood:string; surroundings?:string; street?:{mesh:string;map:string;small:string;leaves:string;sky:string;skySmall:string} };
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
  const mesh=async(url:string)=>{
    if(import.meta.env.PROD && typeof DecompressionStream!=='undefined'){
      try {
        const res=await request(url.replace(/\.bin(?=\?|$)/,'.packed.bin'));
        if(res.body){
          const decoded=res.body.pipeThrough(new DecompressionStream('gzip'));
          return await new Response(decoded).arrayBuffer();
        }
      } catch(error) {
        if(signal.aborted) throw error;
        // A stale CDN entry should never prevent opening the original model.
      }
    }
    return (await request(url)).arrayBuffer();
  };
  const decode=async(url:string)=>{
    const image=new Image();
    image.src=URL.createObjectURL(await (await request(url)).blob());
    try { await image.decode(); return image } finally { URL.revokeObjectURL(image.src) }
  };
  const [bytes,image,mood,road,surface,leaves]=await Promise.all([
    mesh(assets.mesh),
    decode(compact ? assets.mobile : assets.light),
    decode(assets.mood),
    assets.street && mesh(assets.street.mesh),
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
  const uniforms={eye:loc('eye'),right:loc('rightAxis'),up:loc('upAxis'),back:loc('backAxis'),scale:loc('scale'),backdrop:loc('backdrop'),offset:loc('offset'),floor:loc('floorPass'),period:loc('period'),walk:loc('walkthrough')};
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
    // WebGL 1 requires a power-of-two image for mipmaps.
    const mip=(source.width&(source.width-1))===0 && (source.height&(source.height-1))===0;
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_MIN_FILTER,mip?gl!.LINEAR_MIPMAP_LINEAR:gl!.LINEAR);
    const wrap=name==='relief'?gl!.REPEAT:gl!.CLAMP_TO_EDGE;
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_S,name==='skyTexture'?gl!.REPEAT:wrap);
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_T,wrap);
    if(mip) gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.uniform1i(loc(name),slot);
  }
  upload('light',image,0);
  upload('illumination',mood,1);
  if(surface) upload('ground',surface,2);
  if(leaves) upload('foliage',leaves,3);
  // A single repeatable 16 KiB tile for cloth, asphalt, and the sky. No extra request.
  {
    const grain=gl.createTexture()!;
    textures.push(grain);
    const noise=new Uint8Array(128*128);
    let seed=431;
    for(let i=0;i<noise.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      noise[i]=seed>>>24;
    }
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D,grain);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,128,128,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,noise);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(loc('grain'),4);
    gl.uniform1i(loc('relief'),4);
  }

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
  // Eight mirrored houses share one immutable mesh and two instanced draws.
  const instancing=street?gl.getExtension('ANGLE_instanced_arrays'):null;
  const instance=gl.getAttribLocation(program,'instance');
  const lots=new Float32Array(16);
  for(let i=0;i<8;i++) lots.set([i%2?1:-1,(i-3.5)*6],i*2);
  const lotBuffer=instancing && gl.createBuffer();
  if(lotBuffer){
    buffers.push(lotBuffer);
    gl.bindBuffer(gl.ARRAY_BUFFER,lotBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,lots,gl.STATIC_DRAW);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);

  function drawHouses(n:number,offset:number){
    if(!n) return;
    if(lotBuffer && instancing){
      instancing.drawElementsInstancedANGLE(gl!.TRIANGLES,n,gl!.UNSIGNED_SHORT,offset,8);
    }else {
      for(let k=0;k<(street?8:1);k++) {
        if(street) gl!.vertexAttrib2f(instance,lots[2*k],lots[2*k+1]);
        gl!.drawElements(gl!.TRIANGLES,n,gl!.UNSIGNED_SHORT,offset);
      }
    }
  }
  function useLots(enable:boolean){
    if(lotBuffer && instancing){
      if(enable){
        gl!.bindBuffer(gl!.ARRAY_BUFFER,lotBuffer);
        gl!.enableVertexAttribArray(instance);
        gl!.vertexAttribPointer(instance,2,gl!.FLOAT,false,0,0);
      } else gl!.disableVertexAttribArray(instance);
      instancing.vertexAttribDivisorANGLE(instance,enable?1:0);
    }
    if(!enable) gl!.vertexAttrib2f(instance,1,0);
  }

  const portrait=street && canvas.clientWidth<canvas.clientHeight*.8;
  const initial={yaw:portrait ? -1.05 : street ? -.56 : level===3 ? -.53 : level ? -.27 : .29,pitch:portrait ? .76 : street ? .37 : level===3 ? .55 : level ? 1.06 : .21,zoom:1,x:0,y:0};
  const camera={...initial}, goal={...initial};
  let room:{x:number;y:number;yaw:number;pitch:number} | undefined;
  let travel:{fromX:number;fromY:number;start:number}|undefined;
  const motion=matchMedia('(prefers-reduced-motion:reduce)');
  const dusk=(value:number)=>[value===1?1:0,value===2?1:0];
  let target=dusk(mode()),startLight=[...target],lit=[...target],change=0;
  let frame=0, arrival=0, lastFrame=0;
  let fitWidth=1,fitHeight=1,centerX=0,centerY=0;
  let fullWidth=0,fullHeight=0,slowFrames=0,fullResolution=true;
  function setResolution(full:boolean){
    const factor=full?1:.72;
    fullResolution=full;
    const w=Math.max(1,Math.round(fullWidth*factor)),h=Math.max(1,Math.round(fullHeight*factor));
    if(canvas.width===w && canvas.height===h) return;
    canvas.width=w;
    canvas.height=h;
    gl!.viewport(0,0,w,h);
  }
  function render(){
    frame=0;
    const now=performance.now();
    // Reduce pixel load on sustained slow frames only. Always settle at full resolution.
    const elapsed=now-lastFrame;
    slowFrames=elapsed>23 && elapsed<250 ? slowFrames+1 : 0;
    const dt=clamp(elapsed,1,48);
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
    if(fullResolution && slowFrames>=4 && (again || travel) && fullWidth*fullHeight>280000) setResolution(false);
    const aspect=fullWidth/fullHeight;
    if(!room){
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
    }
    gl!.uniform1i(uniforms.walk,room?1:0);
    if(room) {
      const focus=zoom*clamp(1.06*aspect,.82,street?1.42:1.61);
      gl!.uniform2f(uniforms.scale,focus/aspect,focus);
      gl!.uniform2f(uniforms.offset,0,0);
      let {x,y}=room;
      if(travel){
        const t=motion.matches?1:clamp((now-travel.start)/850,0,1);
        const amount=t*t*(3.-2.*t);
        x=travel.fromX+(x-travel.fromX)*amount;
        y=travel.fromY+(y-travel.fromY)*amount;
        if(t<1) again=true;
        else travel=undefined;
      }
      gl!.uniform3f(uniforms.eye,x,y,street?-1.96:.89);
    }
    if(!again && !fullResolution){
      slowFrames=0;
      setResolution(true);
    }
    gl!.uniform3f(uniforms.right,a,b,0);
    gl!.uniform3f(uniforms.up,-b*d,a*d,c);
    gl!.uniform3f(uniforms.back,b*c,-a*c,d);
    gl!.clear(gl!.COLOR_BUFFER_BIT|gl!.DEPTH_BUFFER_BIT);
    gl!.disable(gl!.BLEND);
    gl!.vertexAttrib2f(instance,1,0);
    house();
    if(!room || !street){
      if(!room) gl!.enable(gl!.BLEND);
      gl!.uniform1i(uniforms.floor,1);
      gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
      gl!.uniform1i(uniforms.floor,0);
      gl!.disable(gl!.BLEND);
    }
    useLots(true);
    drawHouses(solid,0);
    if(room){
      useLots(false);
      gl!.uniform1i(uniforms.backdrop,1);
      gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
      gl!.uniform1i(uniforms.backdrop,0);
      useLots(true);
    }
    gl!.enable(gl!.BLEND);
    drawHouses(glass,solid*2);
    useLots(false);
    if(verge){
      verge();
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
    fullWidth=Math.max(1,Math.round(w*ratio));
    fullHeight=Math.max(1,Math.round(h*ratio));
    setResolution(true);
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
      const previous=room;
      room=point?{x,y,yaw:Math.atan2(x-tx,ty-y),pitch}:undefined;
      Object.assign(goal,initial,room?{pitch:room.pitch,yaw:room.yaw}:null);
      if(street && previous && room && !motion.matches){
        const now=performance.now();
        const t=travel?clamp((now-travel.start)/850,0,1):1;
        const remain=1-t*t*(3-2*t);
        travel={fromX:previous.x+((travel?.fromX??previous.x)-previous.x)*remain,
          fromY:previous.y+((travel?.fromY??previous.y)-previous.y)*remain,start:now};
        goal.yaw+=Math.round((camera.yaw-goal.yaw)/(2*Math.PI))*2*Math.PI;
      }else{
        travel=undefined;
        Object.assign(camera,goal);
      }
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
      goal.yaw+=Math.round((camera.yaw-goal.yaw)/(2*Math.PI))*2*Math.PI;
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
  // Keep first paint independent of the shared material texture.
  void decode(assets.relief).then(source=>{
    if(signal.aborted || gl.isContextLost()) return;
    upload('relief',source,5);
    draw();
  }).catch(()=>{ /* The procedural grain is already bound as a fallback. */ });
  if(assets.street){
    void decode(compact?assets.street.skySmall:assets.street.sky).then(source=>{
      if(signal.aborted || gl.isContextLost()) return;
      upload('skyTexture',source,6);
      gl.uniform1i(loc('hasSky'),1);
      draw();
    }).catch(()=>{ /* Keep the procedural sky. */ });
  }
  // Optional backdrop shares the street texture slot. Leave the procedural
  // skyline in place on a slow or failed request, without delaying the tour.
  if(assets.surroundings && !street){
    void decode(assets.surroundings).then(source=>{
      if(signal.aborted || gl.isContextLost()) return;
      upload('ground',source,2);
      gl.uniform1f(loc('windowLevel'),level);
      if(room) draw();
    }).catch(()=>{ /* Sky fallback remains available. */ });
  }
  // Wait for a successful first draw and a paint opportunity before lifting the clouds.
  await new Promise<void>(resolve=>{
    signal.addEventListener('abort',()=>resolve(),{once:true});
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
  });
  if(signal.aborted) return;
  if (gl.isContextLost() || gl.getError()!==gl.NO_ERROR) throw new Error('Render 3D terhenti');
  return controls;
}
