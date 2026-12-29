import { readMesh } from './mesh';
import { roomWalk } from './room-walk';

// Keep the lighting and furniture baked. The street and room cameras share the same buffers.
// Project along the sun onto a plane below the houses. Morning and evening
// share the same RG texture. Neither depends on camera position.
const projection = `
  #ifdef STREET
  uniform mediump float shadowPhase;
  #else
  const float shadowPhase=0.;
  #endif
  #ifdef EXTERIOR
  const bool inside=false;
  #else
  uniform bool inside;
  #endif
  uniform mediump vec4 wind;
  vec2 sunlightUV(vec3 p, float phase){
    vec2 slope=mix(vec2(-.705,-1.136),vec2(1.88,-1.18),phase);
    return (p.xy-(p.z+3.48)*slope+vec2(0.,4.))/vec2(56.,32.)+.5;
  }`;
const vertex = `
  ${projection}
  attribute vec3 position;
  attribute vec2 uv;
  attribute vec4 colorKind;
  uniform mediump vec3 eye;
  uniform vec3 rightAxis, upAxis, backAxis;
  uniform vec2 scale, offset;
  attribute vec2 instance;
  uniform bool backdrop, mirrorPass;
  uniform float rowDirection;
  uniform mediump float windowLevel;
  uniform bool lawnPass;
  uniform bool floorPass, walkthrough;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  varying mediump vec3 clothNormal;
  void main(){
    pos = position * 0.001;
    pos.x = pos.x*instance.x+instance.y;
    if(backdrop){
      vec2 corner=sign(position.xy);
      pos=rightAxis*(corner.x/scale.x)+upAxis*(corner.y/scale.y)-backAxis;
      if(mirrorPass) pos.z=-pos.z;
      gl_Position=vec4(corner,.99999,1.);
      return;
    }
    float kind=floor(colorKind.a*255.+.5);
    // Rotate around the planted root in the mirrored Elara lots. This also
    // runs when baking shadow maps, before any wind displacement.
    if(kind>=20. && instance.y!=0.){
      vec3 pivot=vec3(instance.y+instance.x*2.427,-5.897,-3.371);
      float angle=instance.y*2.13;
      vec3 local=pos-pivot;
      local.xy=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*local.xy;
      pos=pivot+local*vec3(.9,.9,.967+.082*sin(angle));
    }
    if(shadowPhase>0.){
      gl_Position=vec4(2.*sunlightUV(pos,shadowPhase-1.)-1.,-pos.z*.167,1.);
      tex=uv;
      tint=colorKind;
      return;
    }
    if((kind>=20. || kind==8.) && wind.w>0.){
      // Position is shared at each fork. Apply coherent, slow bending there,
      // then increasingly flexible motion from petiole to the tip of a spray.
      float h=max(0.,pos.z+3.48);
      float stiffness=min(h*h*.035,1.3);
      float phase=dot(pos.xy,vec2(.49,.28));
      float sway=stiffness*(wind.x+.018*wind.w*sin(wind.z*2.4-phase));
      float tip=kind==20.?0.:kind==8.?.26:(1.-uv.y);
      float wave=sin(wind.z*5.3-phase+pos.z*1.87);
      float flutter=sin(wind.z*12.7+pos.y*7.16-pos.x*3.37+pos.z*4.32);
      float bend=tip*wind.w*(.023*wave+.009*flutter);
      pos.xy+=vec2(sway+bend,.41*sway+stiffness*wind.y-.31*bend);
      pos.z+=bend*.78-.17*abs(sway);
    }
    // Hide the upper cabinetry, pendants and wall art in the cutaway.
    if(!walkthrough && kind>=11. && kind<=13.){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    if(walkthrough && inside){
      if(lawnPass) pos.z=-.605-(windowLevel-1.)*3.08;
      else if(floorPass) pos.z=2.29;
      else if(kind==9. || kind==10. || kind==2.) pos.z+=1.49*clamp((pos.z+.32)/1.1,0.,1.);
    }
    vec3 delta = pos - eye;
    // Rotate the opposite row by half a turn in its own local space.
    if(rowDirection<0.) delta.xy=-delta.xy;
    // Mirror across the floor. Retain original world coordinates for shading.
    if(mirrorPass) delta.z=-.86-pos.z-eye.z;
    float d = -dot(delta, backAxis);
    gl_Position = vec4(dot(delta, rightAxis)*scale.x, dot(delta, upAxis)*scale.y, d*1.02-2.02, d);
    if(colorKind.a>.0255 && colorKind.a<.0294) gl_Position.xy += (uv-.5)*1.7*scale;
    if(walkthrough) gl_Position.z=d*1.0008-.064;
    gl_Position.xy += offset*d;
    tex = uv;
    tint = colorKind;
    if(inside && (kind==14. || kind==15.)){
      // Unpack before interpolation. Each UV stores one light factor and one
      // component of the octahedral normal, so no extra vertex buffer is needed.
      vec2 packedUV=floor(uv*65535.+.5);
      vec2 hi=floor(packedUV/256.);
      tex=(packedUV-256.*hi)/255.;
      vec2 o=hi/127.5-1.;
      vec3 n=vec3(o,1.-abs(o.x)-abs(o.y));
      if(n.z<0.)n.xy=(1.-abs(n.yx))*sign(n.xy);
      clothNormal=normalize(n);
    }
  }`;
const fragment = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  ${projection}
  uniform sampler2D light, illumination, ground, foliage, grain, relief, skyTexture;
  uniform bool hasSky, mirrorPass, polished, hasGarden;
  uniform sampler2D reflectionMap;
  uniform vec2 viewport;
  uniform vec2 period;
  uniform mediump float windowLevel;
  uniform bool lawnPass;
  uniform bool hasBump;
  uniform mediump vec3 eye;
  uniform bool floorPass, walkthrough, backdrop;
  uniform vec2 extent;
  uniform vec4 foundation;
  uniform float plinth, entryRecess;
  varying mediump vec3 pos;
  varying mediump vec2 tex;
  varying mediump vec4 tint;
  varying mediump vec3 clothNormal;
  #ifdef STREET
  uniform mediump float shadowStep;
  #else
  const float shadowStep=0.;
  #endif
  float blocked(vec2 uv, float phase, float z){
    vec2 depth=texture2D(reflectionMap,uv).rg;
    float h=mix(depth.r,depth.g,phase)*12.-6.;
    return smoothstep(.072,.215,h-z);
  }
  float occlusion(vec3 p, float phase) {
    // Only the moving foliage over the asphalt offsets the cached shadow.
    // Keep wall, lamp, car and kerb silhouettes fixed.
    float lane=smoothstep(-14.92,-14.1,p.y)*(1.-smoothstep(-10.95,-9.8,p.y));
    p.xy-=lane*vec2(wind.x,.37*wind.x+wind.y);
    vec2 st=sunlightUV(p,phase);
    if(any(greaterThan(abs(st-.5),vec2(.498)))) return 0.;
    vec2 pixel=shadowStep*vec2(.58,1.16);
    return .25*(blocked(st+pixel,phase,p.z)+blocked(st-pixel,phase,p.z)
         +blocked(st+vec2(pixel.x,-pixel.y),phase,p.z)
         +blocked(st-vec2(pixel.x,-pixel.y),phase,p.z));
  }
  // One sampler holds three alpha-cut twig variants, bark, three paving
  // materials and a scanned leaf. Inset each tile to keep mip edges clean.
  vec4 garden(vec2 st,float column,float row){
    return texture2D(foliage,(vec2(column,row)+.008+.984*st)*vec2(.25,.5));
  }
  vec3 turf(vec2 p){
    vec3 blades=garden(fract(p*.35),1.,1.).rgb;
    float field=garden(fract(p.yx*vec2(.103,.089)),1.,1.).g;
    return clamp(vec3(.92,.95,.916)+1.59*(blades-vec3(.592,.515,.349))+.63*(field-.51),.32,1.52);
  }
  float leafTile(float flag){return flag==8.?0.:flag-20.;}
  // Each atlas quadrant carries the two components of the normal map
  // and a material-specific albedo variation. Leave a small seam gutter.
  vec3 physicalSample(vec2 uv, vec2 quadrant){
    if(!hasBump)return vec3(0.);
    return texture2D(grain,quadrant+(.00390625+.4921875*fract(uv))).rgb-.5;
  }
  vec3 mineral(vec2 st, float axis, vec3 view, float late, float night, bool render){
    vec2 q=render?vec2(0.,.5):vec2(.5,.5);
    vec3 fine=physicalSample(st*1.12,q);
    vec3 wash=physicalSample(st*.312+vec2(.41,.07),q);
    vec2 slope=fine.rg+.46*wash.rg;
    vec3 normal=axis==0.?vec3(sign(view.x),slope):axis==1.?vec3(slope.x,sign(view.y),slope.y):vec3(slope,1.);
    vec3 sun=normalize(mix(vec3(.49,-1.,.65),vec3(-.68,-1.,.41),late));
    float directional=dot(normalize(normal),sun);
    float baseline=axis==0.?sun.x*sign(view.x):axis==1.?sun.y*sign(view.y):sun.z;
    float roughness=.077*fine.b+.081*wash.b;
    float bump=(directional-baseline)*(.238-.095*night);
    float skim=abs(axis==0.?view.x:axis==1.?view.y:view.z);
    roughness+=.058*wash.b*(1.-skim);
    float grazing=pow(max(0.,1.-abs(dot(normalize(normal),view))),3.);
    return vec3(1.+roughness+bump)+vec3(.039,.038,.037)*grazing;
  }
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
      if(inside)return sky;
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
      vec4 leaf=garden(vec2(fract(tree.x),1.-clamp(tree.y-.18*rise,0.,1.)),0.,0.);
      float crown=1.-smoothstep(2.3,4.7,h-2.7*rise-.72*jitter);
      float top=1.-smoothstep(.82,.96,tree.y-.18*rise);
      crown=max(crown,leaf.a*top);
      vec4 understory=garden(vec2(fract(s*.42+.21*sin(s*.88)),clamp(.74-.30*h+.13*rise,0.,1.)),0.,0.);
      float shade=.43+.45*smoothstep(0.,4.8,h)+.20*rise;
      vec3 grove=mix(vec3(.28,.39,.215),vec3(.42,.43,.195),late)*shade;
      grove*=.58+.73*leaf.g+.18*jitter;
      float branches=understory.a*(1.-smoothstep(1.9,2.76,h));
      grove=mix(grove,understory.rgb*.53+vec3(.034,.051,.046),branches*.68);
      float hedge=1.-smoothstep(.42,1.03,h-.45*jitter);
      grove=mix(grove,grove*1.13+vec3(.067,.062,.016),hedge);
      grove=mix(grove,vec3(.58,.635,.69),.19);
      vec3 distantRidge=texture2D(skyTexture,vec2(.94+atan(ray.y,ray.x)*.159155,.88-.76*(ray.z-.087))).rgb;
      grove=mix(grove,distantRidge,.24*smoothstep(.0,1.9,h)*(1.-smoothstep(2.1,4.75,h)));
      vec3 bed=mix(vec3(.44,.435,.41),vec3(.445,.352,.267),late);
      float fade=smoothstep(.172,.297,ray.z);
      vec3 distant=mix(bed,grove,smoothstep(-.16,.07,h))*(1.-night*.76);
      return mix(sky,distant,crown*(1.-fade));
    }
    float h=ray.z;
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
    return sky;
  }
  // One material sample set serves the counter, media panel and porcelain.
  // Warp stone veins in metres. Fade the hairline at a pixel footprint.
  vec3 limestone(vec2 uv,float pixel){
    vec3 slab=texture2D(relief,uv*.267).rgb-.5;
    float warp=texture2D(relief,uv*.818).b-.5;
    float cut=dot(uv,vec2(.712,-.396))+.12*slab.b+.043*warp;
    float nearVein=abs(fract(cut)-.5);
    float fine=1.-smoothstep(.0008,.0025+pixel,nearVein);
    float soft=1.-smoothstep(.0,.038,nearVein);
    return vec3(1.013,.995,.961)*(.998+.058*slab.b+.038*warp-.067*soft-.138*fine*.0025/(.0025+pixel));
  }
  void main(){
    float late=period.x, night=period.y;
    float evening=.34*late+night;
    vec3 amber=vec3(1.,.655,.32);
    if(shadowPhase>0.){
      float material=floor(255.*tint.a+.5);
      if((material==8. || material>20.5) && garden(tex,leafTile(material),0.).a<.42) discard;
      gl_FragColor=vec4(.5+pos.z/12.);
      return;
    }
    if(lawnPass){
      // The forecourt ends at the hedge. Writing its true depth hides the
      // cut edge of the street mesh from both storeys.
      float width=abs(pos.x);
      float distanceToFacade=abs(pos.y)-extent.y;
      if(distanceToFacade>3.80 || distanceToFacade<-.46 || width>15.)discard;
      vec2 p=fract(pos.xy*1.72);
      float edge=min(min(p.x,p.y),min(1.-p.x,1.-p.y));
      float roughness=texture2D(relief,pos.xy*.84).b;
      vec3 slab=vec3(.72,.698,.65)*(.83+.32*roughness-.16*(1.-smoothstep(.001,.014,edge)));
      float grass=smoothstep(-.04,.01,abs(pos.x+.56)-1.09);
      vec3 patio=mix(slab,vec3(.355,.452,.208)*(.574+.91*roughness),grass);
      patio*=mix(vec3(1.),turf(pos.xy),grass);
      float penumbra=texture2D(grain,pos.xy*.066).b;
      patio*=.61+.43*smoothstep(-.28,1.46,distanceToFacade-.7*penumbra);
      gl_FragColor=vec4(patio*mix(vec3(1.),vec3(1.02,.79,.57),late)*(1.-night*.79),1.);
      return;
    }
    if(backdrop){
      gl_FragColor=vec4(horizon(normalize(pos),late,night),1.);
      return;
    }
    if(floorPass){
      if(walkthrough){
        if(any(greaterThan(abs(pos.xy),extent+vec2(.08)))) discard;
        vec2 grid=fract(pos.xy*.53+.25)-.5;
        float pin=1.-smoothstep(.021,.039,length(grid));
        float pool=exp(-9.*dot(grid,grid));
        vec2 edges=extent-abs(pos.xy);
        float rim=min(edges.x,edges.y);
        float cove=exp(-8.*abs(rim-.205));
        vec3 plaster=mix(vec3(.899,.868,.811),vec3(.396,.356,.32),night);
        float joint=1.-smoothstep(.002,.009,abs(rim-.267));
        vec3 edge=vec3(1.,.71,.409)*(.19+.38*evening)*cove;
        gl_FragColor=vec4(plaster*(.991-.135*joint)+edge+amber*(pin+pool*(.068+.18*evening)),1.);
        return;
      }
      // Two penumbras: tight contact at the slab, diffuse sky occlusion
      // displaced by the direction of the sun. Foliage doesn't widen the slab.
      vec2 xy=pos.xy-foundation.xy;
      vec2 edge=abs(xy)-foundation.zw;
      float contact=length(max(edge+.09,0.));
      vec2 shift=mix(vec2(.29,.46),vec2(-.6,.57),late)*(1.-night);
      vec2 delta=max(abs(xy-shift)-foundation.zw+.38,0.);
      float spread=dot(delta,delta);
      if(entryRecess>.0){
        // Elara's left bay stops at the porch. The foyer and the projecting
        // bedroom cast a concave shadow at that corner.
        vec2 corner=vec2(0.,entryRecess-foundation.w)-xy;
        contact=max(contact,min(corner.x,corner.y)+.09);
        float gap=max(0.,min(corner.x+shift.x,corner.y+shift.y)+.38);
        spread=max(spread,gap*gap);
      }
      float shade=exp(-1.03*spread);
      float opacity=.29*exp(-5.6*contact)+.165*shade+.066*exp(-1.25*contact);
      gl_FragColor=vec4(.078,.091,.068,opacity*(1.+.53*night));
      return;
    }
    float mat=floor(255.*tint.a+.5);
    if(mirrorPass && pos.z<-.426) discard;
    if(mat==8. || mat>=20.){
      vec3 view=normalize(eye-pos);
      float depth=length(eye-pos);
      vec3 lighting;
      if(mat==20.){
        vec3 grainColor=garden(tex,3.,0.).rgb;
        lighting=tint.rgb*(.195+1.37*grainColor);
        lighting*=.94+.21*texture2D(relief,pos.xz*1.94+pos.y*.37).b;
        lighting*=.76+.24*smoothstep(-3.5,-3.16,pos.z);
      }else{
        vec4 sampleLeaf=garden(tex,leafTile(mat),0.);
        // Preserve the thin branches when the mip pyramid averages cutouts.
        float clip=mix(.47,.285,smoothstep(3.,31.,depth));
        if(sampleLeaf.a<clip)discard;
        vec3 sun=normalize(mix(vec3(-.705,-1.136,1.),vec3(1.88,-1.18,1.),late));
        float backlight=pow(max(0.,-dot(view,sun)),3.);
        float thin=smoothstep(.08,.64,1.-tex.y);
        vec3 pigment=sampleLeaf.rgb;
        lighting=tint.rgb*(.34+1.33*pigment);
        float value=dot(lighting,vec3(.26,.62,.12));
        lighting=mix(vec3(value),lighting,.75)*vec3(.91,.81,.94);
        lighting*=.84+.18*smoothstep(.3,.9,sampleLeaf.a);
        lighting+=vec3(.118,.096,.013)*thin*backlight*(.34+pigment.g);
        lighting+=vec3(.016,.025,.047)*(1.-tint.g);
        // Warm, translucent tips against a cooler core. Reuse the street's
        // baked sun projection so branches also shade one another.
        if(shadowStep>0. && night<.99){
          float shade=0.;
          if(late<.999)shade+=(1.-late)*blocked(sunlightUV(pos,0.),0.,pos.z);
          if(late>.001)shade+=late*blocked(sunlightUV(pos,1.),1.,pos.z);
          lighting*=mix(vec3(1.121,1.122,.993),vec3(.661,.767,.835),shade*(1.-night));
          lighting+=vec3(.058,.049,.008)*thin*(1.-shade);
        }
      }
      if(extent.x>20. && shadowStep>0. && mat==20. && night<.999){
        float canopyShade=mix(blocked(sunlightUV(pos,0.),0.,pos.z),blocked(sunlightUV(pos,1.),1.,pos.z),late);
        lighting*=1.-canopyShade*.29*(1.-night);
      }
      lighting=mix(lighting,lighting*vec3(1.14,.749,.47)+vec3(.024,.019,.02),late);
      lighting=mix(lighting,lighting*vec3(.205,.292,.445)+vec3(.011,.016,.032),night);
      vec2 fromLamp=vec2(mod(pos.x+6.,12.)-6.,pos.y+9.46);
      float lamp=exp(-.31*dot(fromLamp,fromLamp));
      float gardenLight=exp(-.68*(pos.y+16.93)*(pos.y+16.93)-1.19*abs(pos.z+2.83));
      lighting+=evening*(lamp+gardenLight)*amber*(.05+.39*tint.rgb);
      if(walkthrough) lighting=mix(lighting,mix(vec3(.79,.82,.79),vec3(.18,.24,.34),night),.23*smoothstep(9.,44.,depth));
      gl_FragColor=vec4(lighting,1.);
      return;
    }
    if(mat>15.5) {
      // Octahedral vertex normals on parked cars. The reflections move with the eye.
      vec2 o=tex*2.-1.;
      vec3 normal=vec3(o,1.-abs(o.x)-abs(o.y));
      if(normal.z<0.) normal.xy=(1.-abs(normal.yx))*sign(normal.xy);
      normal=normalize(normal);
      vec3 view=normalize(eye-pos);
      vec3 r=reflect(-view,normal);
      float facing=abs(dot(normal,view));
      float lightness=clamp(dot(normal,normalize(vec3(-.52,-1.,.96))),0.,1.);
      vec3 illumination=mix(vec3(.49,.54,.60),vec3(1.13,1.04,.95),.4+.28*normal.z+.32*lightness);
      vec3 env=hasSky?daylight(r,late,night):vec3(.57,.68,.79);
      env=mix(vec3(.21,.24,.19)*(1.-night*.7),env,smoothstep(-.1,.24,r.z));
      float coat=mat<16.5?.19:mat<17.5?.62:mat<18.5?.39:.045;
      float spec=pow(max(0.,dot(r,normalize(vec3(-.52,-1.,.96)))),92.);
      vec3 c=tint.rgb*illumination*mix(vec3(1.),vec3(1.,.72,.46),late)*(1.-night*.72);
      c=mix(c,env,coat+(1.-facing)*(1.-facing)*.28);
      c+=spec*coat*vec3(2.,1.8,1.5)*(1.-night);
      gl_FragColor=vec4(c*smoothstep(-3.61,-3.13,pos.z),1.);
      return;
    }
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
        vec2 rel=mirror.xy;
        float roof=1.-smoothstep(.63,.69,rel.y);
        float pane=abs(fract((rel.x+.62)/6.)-.5);
        float dark=1.-smoothstep(.19,.201,pane);
        vec3 facade=mix(vec3(.54,.53,.486),vec3(.139,.189,.202),dark);
        facade=mix(facade,vec3(.128,.146,.151),smoothstep(-.59,-.54,rel.y));
        reflection=mix(reflection,facade*(1.-night*.85),roof*.71);
        float leaf=garden(clamp(crown,.0,1.),0.,0.).a*(1.-smoothstep(.43,.5,max(abs(crown.x-.5),abs(crown.y-.5))));
        float shadow=smoothstep(.04,.63,leaf);
        reflection*=mix(vec3(1.),vec3(.39,.56,.36),shadow);
        reflection+=vec3(.052,.067,.079)*sky*(1.-shadow)*(1.-night);
      }
      if(!inside && extent.x<20.){
        // The sky band and silhouettes move continuously with the camera
        // across each pane even when the rest of the street isn't loaded.
        vec2 scene=pos.xz-7.5*ray.xz/max(.22,abs(ray.y));
        float ridgeLine=.24+.33*variation+.18*abs(fract(scene.x*.16)-.5);
        float roofLine=1.-smoothstep(ridgeLine-.11,ridgeLine+.12,scene.y);
        float post=smoothstep(.39,.45,abs(fract(scene.x*.36)-.5));
        reflection=mix(reflection,vec3(.42,.445,.435)*(.78-.34*post),roofLine*.57*(1.-night));
        reflection+=vec3(.086,.126,.154)*(1.-night)*(1.-roofLine);
      }
      reflection+=vec3(.23,.23,.21)*fresnel*(1.-night);
      float alpha=inside?.08+.32*fresnel:.445+.389*fresnel;
      gl_FragColor=vec4(reflection,alpha*(1.-.43*evening));
      return;
    }
    bool mapped=mat<.5 || (mat>2.5 && mat<3.5);
    vec3 base=mapped?texture2D(light,tex).rgb:tint.rgb;
    vec3 mask=mapped?texture2D(illumination,tex).rgb:vec3(.0,.28,.84);
    if(inside && !mapped && !fabric && mat==1. && tex.y>.9899){
      vec3 view=normalize(eye-pos);
      // The steep bend of a tap, the sink rim and the flat fridge door all
      // reflect the same luminous opening, along their own surface normals.
      vec2 o=vec2(tex.x,(tex.y-.99031)*129.52)*2.-1.;
      vec3 n=vec3(o,1.-abs(o.x)-abs(o.y));
      if(n.z<0.)n.xy=(1.-abs(n.yx))*sign(n.xy);
      n=tex.y>.999?vec3(0.,-1.,0.):normalize(n);
      vec3 r=reflect(-view,n);
      float band=dot(r,vec3(.53,-.62,.21));
      float sheen=exp(-29.*(band-.44)*(band-.44));
      float brushed=texture2D(relief,vec2(pos.z*2.7,(pos.x+pos.y)*.076)).r;
      float card=smoothstep(.71,.944,-r.y)*smoothstep(-.32,.14,r.z);
      vec3 steel=mix(vec3(.17,.145,.113),vec3(.64,.672,.69),smoothstep(-.11,.33,r.z));
      base=base*.57+steel*.49+.19*sheen+.083*(brushed-.5)+.22*card;
      base+=vec3(1.,.88,.76)*pow(max(0.,dot(r,normalize(vec3(-.16,.22,.94)))),28.)*.29;
    }
    if(inside && !mapped && !fabric && mat==1.){
      if(tex.y>.913 && tex.y<.98){
        bool ceramic=tex.y<.945;
        vec2 slope=vec2((tex.x-.5)/.49,(tex.y-(ceramic?.927:.965))/.013);
        vec3 n=normalize(vec3(slope,sqrt(max(.001,1.-dot(slope,slope)))));
        vec3 v=normalize(eye-pos);
        vec3 h=normalize(v+normalize(vec3(.63,-1.,.94)));
        float reflection=pow(max(.0,dot(n,h)),ceramic?48.:18.);
        base+=vec3(.94,.88,.81)*reflection*(ceramic?.26:.18);
        if(!ceramic){
          float rings=texture2D(relief,vec2(pos.z*3.6,(pos.x+pos.y)*.48)).r-.5;
          base*=vec3(.91,.88,.85)*(1.+.43*rings);
        }else base*=.96+.04*cos(486.*pos.z);
      }
      if(tex.x>.99 && tex.y<.001){
        // Light filtering through a pleated fabric shade.
        float threads=texture2D(relief,vec2(pos.x+pos.y,pos.z)*3.).g;
        gl_FragColor=vec4(base*vec3(1.03,.957,.864)+amber*(.062+evening*.255)+.11*(threads-.5),1.);
        return;
      }
      if(tex.y>.08 && tex.y<.905){
        float across=abs(tex.x*2.1845-1.);
        float rib=1.-smoothstep(.01,.076,across);
        float veins=sin(73.*tex.y-across*7.);
        if(hasGarden){
          vec2 uv=vec2(.5+(tex.x-.458)*.61, .82-.72*tex.y);
          vec4 leaf=garden(uv,3.,1.);
          base*=mix(vec3(1.),.63+1.09*leaf.rgb,smoothstep(.3,.95,leaf.a));
        }
        base*=.83+.28*rib+.042*veins+.12*tex.y;
        base+=vec3(.034,.054,.014)*smoothstep(.14,.97,tex.y);
      }
    }
    if(mat==5.){
      base=texture2D(ground,tex).rgb;
      bool verge=pos.y< -16.61 || pos.y> -7.25;
      bool lane=pos.y> -14.74 && pos.y< -9.06;
      if(verge)base*=turf(pos.xy);
      else if(lane){
        // Break up repetition using a second, rotated wavelength. Preserve
        // the baked tyre wear and contact shadows at the drain.
        vec2 local=pos.xy*.228;
        float grainA=garden(fract(local),0.,1.).g;
        float grainB=garden(fract(vec2(.7*local.x+.68*local.y,.68*local.x-.7*local.y)*2.86),0.,1.).g;
        base*=clamp(.992+1.06*(grainA-.35)+.78*(grainB-.35),.54,1.51);
        float kerb=abs(abs(pos.y+11.9)-3.04);
        base*=vec3(.963,.983,1.)*(1.-.26*exp(-3.*kerb));
        float skim=1.-abs(normalize(eye-pos).z);
        base+=vec3(.044,.057,.071)*skim*skim*skim*(.66+grainB);
      }else{
        float grit=garden(fract(pos.xy*.28),2.,1.).g;
        base*=.985+.59*(grit-.5);
      }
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
      if(inside && tex.y>.99){
        float t=tex.x;
        float ribs=.94+.06*sin(t*113.);
        vec3 shade=vec3(1.,.853,.64)*(.72+.38*sin(t*3.14159))*ribs;
        gl_FragColor=vec4(shade+vec3(.11,.097,.067)*evening,1.);
        return;
      }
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
      color+=morning*(base*vec3(.596,.504,.382)+vec3(.137,.115,.086));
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
      // Cloth picks up a soft sheen along its silhouette and the crests of folds.
      float falloff=smoothstep(-.36,.24,pos.z);
      vec2 fabricUV=vec2(pos.x+.72*pos.z,pos.y-.63*pos.z);
      float warp=texture2D(relief,fabricUV*1.32).g;
      float weft=texture2D(relief,vec2(pos.x-pos.y,pos.z+pos.y)*1.85).g;
      color*=.772+.208*falloff+.146*(warp+weft-1.);
      if(walkthrough && hasBump){
        vec3 linen=physicalSample(fabricUV*1.55,vec2(.5,0.));
        float threads=.253*linen.b+.151*dot(linen.xy,vec2(.7,-.69));
        vec3 look=normalize(eye-pos);
        vec3 weave=normalize(clothNormal+.145*vec3(linen.xy,linen.x-linen.y));
        if(dot(weave,look)<0.)weave=-weave;
        vec3 lightDir=normalize(mix(vec3(.49,-1.,.66),vec3(-.68,-1.,.41),late));
        float cosine=max(0.,dot(weave,look));
        float edge=1.-min(1.,cosine);
        float sheen=edge*edge*(.33+.67*edge);
        float diffuse=dot(weave,lightDir);
        float wrap=clamp((diffuse+.43)/1.43,0.,1.);
        color*=(.854+.137*wrap+.078*weave.z+threads)*vec3(.965,.987,1.);
        color+=vec3(.115,.111,.105)*sheen*(.49+wrap)*(.95-.56*night);
        color+=.033*wrap*pow(1.-abs(dot(weave,normalize(look+lightDir))),2.)*base;
      }
      if(throwRug) {
        vec2 warpUV=vec2(pos.y+.09*pos.z,pos.z-.09*pos.y);
        vec2 thread=abs(fract((tint.g>tint.r?warpUV*21.:fabricUV*vec2(7.25,9.)))-.5);
        float stripe=1.-smoothstep(.016,.056,min(thread.x,thread.y));
        stripe*=.76;
        if(tint.g>tint.r){
          float check=smoothstep(.21,.29,thread.x)+smoothstep(.21,.29,thread.y);
          float fade=1.-smoothstep(4.,10.,distance(eye,pos));
          color=color*(.95+fade*(.121*check-.122))+.073*stripe*fade;
        }else color*=vec3(.815,.898,.824)*(.947+.106*stripe+.15*(warp-.5));
      }
      color+=evening*(.18+falloff*.32)*base*vec3(1.,.8,.57);
    }
    if(inside && mapped && floor(tint.r*255.+.5)==11.){
      if(tint.b>.002){
        // Large, polished stone tiles on both floors of the Flora show house.
        vec2 coord=pos.xy/vec2(1.2,.6);
        vec2 cell=fract(coord);
        float footprint=clamp(distance(eye,pos)/max(1.,viewport.y),.0008,.024);
        vec2 seam=min(cell,1.-cell)*vec2(1.2,.6);
        float joint=1.-smoothstep(.0003,.0017+footprint,min(seam.x,seam.y));
        float offset=fract(dot(floor(coord),vec2(.472,.327)));
        color*=limestone(pos.xy+offset*2.3,footprint)*(.959+.035*offset-.225*joint*.002/(.002+footprint));
      }else{
        // Quarter-sawn oak boards in staggered lengths, sharing the original sun map.
        float row=floor(pos.x*5.4);
        float shift=fract(row*.38196);
        vec2 board=vec2(pos.x*5.4,pos.y*.574+shift);
        vec2 planks=fract(board);
        vec2 joint=min(planks,1.-planks)*vec2(.185,1.74);
        // Widen subpixel seams while reducing their strength in the cutaway.
        float footprint=clamp(distance(eye,pos)/max(1.,viewport.y),.001,.024);
        float gap=(1.-smoothstep(0.,.0028+footprint,min(joint.x,joint.y)))*.0037/(.0028+footprint);
        float drift=fract(shift*4.62+floor(board.y)*.286);
        float fibres=texture2D(relief,pos.xy*vec2(1.13,.32)+vec2(shift,drift)).r;
        float vein=texture2D(relief,pos.xy*vec2(2.83,.54)+drift).r;
        float grainValue=.955+.115*drift+.34*(fibres-.5)+.2*(vein-.5);
        color*=vec3(.841,.672,.506)*grainValue*(1.-.46*gap);
        color*=.946+.081*drift;
        if(walkthrough){
          vec3 oak=physicalSample(pos.xy*vec2(1.12,.56)+shift,vec2(0.));
          vec3 gaze=normalize(eye-pos);
          vec3 reflected=reflect(-gaze,normalize(vec3(.18*oak.xy,1.)));
          float windowSheen=smoothstep(.54,1.,abs(reflected.y))*smoothstep(.06,.45,reflected.z);
          color*=1.+.217*oak.b+.155*oak.g;
          color+=vec3(.105,.109,.12)*windowSheen*(1.-night);
        }
      }
    }
    // The open model uses the same material palette at a lower frequency.
    // Preserve the baked illumination on furniture and the cut tops of walls.
    if(inside && !walkthrough && mapped){
      float finish=floor(tint.r*255.+.5);
      float axis=floor(tint.g*255.+.5);
      vec2 uv=axis==0.?pos.yz:axis==1.?pos.xz:pos.xy;
      if(finish==1.){
        float grain=texture2D(relief,uv*vec2(1.45,.42)).r-.5;
        color*=vec3(1.02,.986,.948)*(1.+.38*grain);
      }else if(finish==5. && axis!=2.){
        float baseboard=1.-smoothstep(.08,.33,pos.z+.43);
        color*=vec3(1.018,.998,.971)*(1.-.133*baseboard);
      }
    }
    if(walkthrough && inside) {
      vec3 view=normalize(eye-pos);
      // Soft wall washers, a timber skirting and a recessed line under the ceiling.
      float z=pos.z+.43;
      if(partition){
        float plaster=smoothstep(.28,.42,base.r)*(1.-smoothstep(.135,.237,abs(base.r-base.b)));
        float axis=pos.x+pos.y;
        float panel=abs(fract(axis*.78)-.5);
        float glow=exp(-2.*(z-2.07)*(z-2.07)-6.*panel*panel);
        float trim=1.-smoothstep(.076,.089,z);
        float joint=.012*(1.-smoothstep(.001,.005,panel));
        vec3 bounce=vec3(1.,.914,.765)*(.029+.034*glow+.038*smoothstep(.04,.92,z));
        color+=plaster*(bounce*(1.-night*.46)+glow*evening*amber*.25);
        color*=vec3(1.-joint*plaster);
        color=mix(color,color*vec3(.59,.485,.37),trim*plaster);
        color+=plaster*amber*exp(-135.*abs(z-2.58))*(.08+.48*evening);
      }
      // Mapped surfaces carry their material and dominant normal axis in
      // the otherwise unused vertex colour. This keeps grain off white paint.
      if(mapped){
        float surface=floor(tint.r*255.+.5); // material code
        float axis=floor(tint.g*255.+.5);
        vec2 uv=axis==0.?pos.yz:(axis==1.?pos.xz:pos.xy);
        if(surface==1.){
          vec2 board=axis==2.?uv.yx:uv;
          vec3 micro=texture2D(relief,board*vec2(1.45,.53)).rgb;
          float drift=texture2D(relief,board*vec2(.65,.27)).r;
          vec3 timber=physicalSample(board*vec2(1.54,.48),vec2(0.));
          float grainShade=.246*timber.z+.175*timber.x+.122*timber.y;
          color*=vec3(.865,.891,.909)*(1.+.211*(micro.r-.5)+.19*(drift-.5)+grainShade);
          float grazing=1.-abs(axis==0.?view.x:axis==1.?view.y:view.z);
          color+=vec3(.094,.085,.07)*grazing*grazing*(1.-.62*night);
          color+=vec3(1.,.88,.65)*max(0.,micro.r-.47)*.045;
        }else if(surface==3.){
          float fibre=texture2D(relief,uv*2.24).g;
          float knot=texture2D(relief,uv*.86).g;
          vec2 weave=abs(fract(uv*vec2(3.1,2.64))-.5);
          float motif=smoothstep(.389,.43,length(weave))*(1.-smoothstep(.43,.468,length(weave)));
          color*=vec3(.91,.955,.993)*(.91+.38*(fibre-.5)+.18*(knot-.5)+.17*motif);
        }else if(surface==2. || surface==5.){
          float finish=texture2D(relief,uv*.94).b;
          color*=1.+(finish-.5)*(surface==5.?.088:.094);
          if(surface==5.){
            // The wall near the floor picks up warm bounce from the oak.
            float spill=exp(-2.6*max(0.,z));
            color*=vec3(.989,.997,1.)-spill*vec3(.043,.064,.089);
            color*=1.-.196*exp(-18.*max(.0,z-.085));
          }
          if(hasBump)color*=mix(vec3(1.),mineral(uv,axis,view,late,night,surface==5.),surface==5.?.32:.61);
          if(surface==5.){
            // Light grazing smooth limewash from the concealed LED at wall height.
            float distanceToCove=max(0.,2.55-z);
            float wash=exp(-distanceToCove*5.3);
            float grazing=1.-abs(axis==0.?view.x:axis==1.?view.y:view.z);
            float aggregate=texture2D(relief,uv*.29).b-.5;
            color*=vec3(1.037,1.025,.998)*(1.+.075*aggregate+.153*(finish-.5)*grazing);
            color+=vec3(1.,.719,.426)*wash*(.105+.22*evening);
          }
        }else if(surface==4.){
          color*=.92+.31*(texture2D(relief,uv*1.82).b-.5);
          if(hasGarden)color*=turf(uv);
        }else if(surface==8.){
          // Satin enamel reflects a broad band of daylight across the doors.
          vec3 normal=axis==0.?vec3(sign(view.x),0.,0.):axis==1.?vec3(0.,sign(view.y),0.):vec3(0.,0.,1.);
          vec3 ray=reflect(-view,normal);
          float grazing=1.-abs(dot(normal,view));
          float band=1.-smoothstep(.02,.55,abs(ray.z+.17));
          float light=band*(.19+.81*smoothstep(.2,.94,-ray.y));
          color+=vec3(.075,.081,.092)*light*(1.-night)+vec3(.039,.033,.029)*grazing;
        }else if(surface==6. || surface==7.){
          // Dark glass and honed stone pick up the ceiling at grazing angles.
          vec3 normal=axis==0.?vec3(sign(view.x),0.,0.):axis==1.?vec3(0.,sign(view.y),0.):vec3(0.,0.,1.);
          vec3 ray=reflect(-view,normal);
          float edge=1.-abs(dot(view,normal));
          float window=smoothstep(.57,.9,-ray.y)*smoothstep(-.46,.05,ray.z);
          vec2 above=fract((pos.xy+ray.xy*(2.29-pos.z)/max(.13,ray.z))*.53+.25)-.5;
          float pin=exp(-89.*dot(above,above))*smoothstep(.16,.39,ray.z);
          if(surface==6.){
            color*=.66;
            color+=vec3(.137,.166,.21)*(.21+edge*edge+.74*window)*(1.-night*.65);
            color+=vec3(.243,.226,.174)*pin;
          }else{
            vec3 stone=physicalSample(uv*.77,vec2(.5));
            float fleck=texture2D(relief,uv*2.13).b-.5;
            color*=limestone(uv,.0015)*(.99+.094*stone.b+.06*fleck);
            color+=vec3(.18,.146,.096)*smoothstep(.8,1.,abs(ray.y))*(1.-night);
            color+=vec3(.091,.083,.072)*(edge*edge+pin+.54*window);
          }
        }
      }
      if(!mapped && !fabric) color+=evening*base*vec3(.35,.245,.135);
      // Indirect lamplight and a soft sheen on the finished floor.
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
      // A smaller fraction of the actual fixture mask remains on in daylight.
      color+=max(0.,1.-night-.35*late)*intensity*vec3(.062,.036,.009)*(.32+base);
      color+=night*vec3(.117,.09,.061)*base;
      if(polished && floorLight>.8 && mapped && floor(tint.r*255.+.5)==11.){
        vec2 st=gl_FragCoord.xy/viewport;
        bool honed=tint.b>.002;
        vec2 blur=honed?vec2(.0017,.004):vec2(.0034,.008);
        vec2 wobble=texture2D(relief,pos.xy*.36).gb-.5;
        st+=wobble*vec2(.002,.012);
        vec3 reflected=texture2D(reflectionMap,st).rgb*.32;
        reflected+=texture2D(reflectionMap,st+blur).rgb*.17;
        reflected+=texture2D(reflectionMap,st-blur).rgb*.17;
        reflected+=texture2D(reflectionMap,st+vec2(blur.x,-blur.y)).rgb*.17;
        reflected+=texture2D(reflectionMap,st-vec2(blur.x,-blur.y)).rgb*.17;
        float grazing=1.-normalize(eye-pos).z;
        float fresnel=.095+.257*grazing*grazing;
        if(honed)fresnel+=.086;
        color=mix(color,reflected*vec3(1.,.97,.92),fresnel);
      }
      float attenuation=smoothstep(1.,7.2,length(pos-eye));
      color=mix(color,vec3(.87,.79,.65)-night*.5,.028*attenuation);
      // Compress only the highlights. Sunlit linen keeps its weave while
      // the shaded timber and fabric retain their contrast.
      vec3 high=max(color-.79,vec3(0.));
      color+=high/(1.+high*5.3)-high;
      // A slightly cooler, quieter indirect component in shaded areas.
      float indirect=1.-smoothstep(.18,.78,dot(color,vec3(.25,.65,.1)));
      color*=mix(vec3(1.),vec3(.963,.982,1.025),indirect*(1.-night));
      color=max(vec3(0.),(color-.39)*1.109+.386);
      color*=mix(vec3(1.02,1.008,.99),vec3(1.,.984,.95),min(1.,night+late));
      // A gentle lens falloff that does not darken the floor reflection twice.
      if(!mirrorPass){
        vec2 film=gl_FragCoord.xy/viewport-.5;
        color*=1.021-.199*dot(film,film);
      }
    }
    if(!inside){
      vec3 sunTint=vec3(1.,.83,.60);
      if(mapped){
        float type=floor(tint.r*255.+.5);
        float axis=floor(tint.g*255.+.5);
        vec2 uv=axis==0.?pos.yz:axis==1.?pos.xz:pos.xy;
        vec3 detail=texture2D(relief,uv*.83).rgb-.5;
        float macro=texture2D(relief,uv*.22).b-.5;
        if(type==6. || type==7. || type==10.){
          // Fine stucco, formwork joints and a warm bounced light at the plinth.
          float y=pos.z-(extent.x>20.?-3.48:plinth);
          float grime=1.-smoothstep(.0,.52,y+macro*.22);
          float ripple=texture2D(relief,uv*1.68).b-.5;
          color*=1.+.123*detail.b+.076*ripple+.093*macro;
          // A gentle wash at the foot of each plaster wall. Keep the
          // concrete trims separate from the finer painted stucco.
          float run=texture2D(relief,vec2(uv.x*1.67,uv.y*.136)).b;
          color*=1.+.069*(run-.5)*(.58+grime);
          if(type==6.)color*=vec3(.942,.96,.985);
          if(hasBump && distance(eye,pos)<13.)color*=mineral(uv,axis,normalize(eye-pos),late,night,type==6.);
          if(axis!=2.){
            vec2 tile=fract(uv*vec2(.834,.409)+vec2(.147,.18));
            vec2 joint=min(tile,1.-tile)*vec2(1.,2.);
            float seam=1.-smoothstep(.0008,.004,min(joint.x,joint.y));
            float closeup=1.-smoothstep(6.,15.,distance(eye,pos));
            color*=1.-.087*seam*closeup;
            float foot=1.-smoothstep(.0,.115,y);
            // Warm paving bounce close to the ground; cooler side elevations.
            color*=1.-.148*grime-.13*foot;
            color*=mix(vec3(1.),vec3(1.028,.997,.952),grime*(1.-night));
            if(axis==0.) color*=mix(vec3(.918,.936,.968),vec3(.991,.967,.942),late);
            if(type==6.)color*=vec3(.958,.943,.922);
          }
        }else if(type==8.){
          vec2 grout=abs(fract(uv*2.+.5)-.5);
          float joint=1.-smoothstep(.002,.018,min(grout.x,grout.y));
          float speck=garden(fract(uv*.37),2.,1.).g;
          color*=(1.+.25*detail.b+.142*macro+.276*(speck-.5))*(1.-.14*joint);
          if(hasBump)color*=mineral(uv,axis,normalize(eye-pos),late,night,false);
          if(extent.x>20.){
            vec2 car=abs(vec2(pos.x-(pos.x<0.?-8.83:9.23),pos.y+4.77));
            float contact=length(max(vec2(0.),car-vec2(.72,1.82)));
            float projectedShade=length(max(vec2(0.),abs(vec2(pos.x-(pos.x<0.?-8.47:9.59),pos.y+4.17))-vec2(.81,1.87)));
            color*=1.-.55*exp(-contact*6.4)-.23*exp(-projectedShade*8.)*(1.-night);
          }
        }else if(type==1.){
          vec3 wood=physicalSample(uv*vec2(1.17,.47),vec2(0.));
          color*=1.+.35*detail.r+.15*(texture2D(relief,uv*vec2(1.6,.45)).r-.5)+.22*wood.z+.114*wood.x;
        }else if(type==9.){
          vec2 tile=vec2(pos.x*3.6,(pos.y-7.009)*4.126);
          float rib=fract(tile.y);
          float roll=cos(6.283*tile.x);
          float fade=1.-smoothstep(14.,52.,distance(eye,pos));
          float joint=1.-smoothstep(.02,.13,rib);
          float clay=fract(dot(floor(tile),vec2(.273,.781)));
          // Raised front lips with a thin highlight and an overlap shadow.
          float bevel=smoothstep(.78,.97,rib)*(1.-night);
          float side=abs(fract(tile.x)-.5);
          float groove=smoothstep(.433,.5,side);
          color*=1.+.16*detail.b+.088*macro+fade*(.084*roll-.215*joint+.116*(clay-.5)+.118*bevel-.102*groove);
          color+=vec3(.037,.043,.052)*(1.-night);
        }
      }
      color=mix(color,(color-.44)*1.063+.42,.85-night*.6);
      // A gentle shoulder keeps the sunlit plaster from clipping to white.
      color-=max(color-.79,vec3(0.))*.46*(1.-night);
      color+=sunTint*late*.048*mask.g;
      if(extent.x>20. && mapped && pos.z< -3.155 && pos.y< -1.9){
        // Dapple the stone under the front trees. The planting strips
        // occupy opposite ends of each mirrored pair of lots.
        float strip=abs(mod(pos.x+6.,12.)-6.);
        float shade=1.-smoothstep(.28,1.74,length(vec2(strip-.37,pos.y+5.23)));
        vec2 projectedLeaf=vec2(strip-.37,pos.y+5.23);
        float leaves=garden(clamp(.5+projectedLeaf*.302,0.,1.),0.,0.).a;
        leaves=.25+leaves*.71+texture2D(grain,pos.xy*.102).r*.28;
        float stem=exp(-3.9*max(.0,strip-.81));
        color*=1.-(.41*shade*(.28+leaves)+.21*stem)*(1.-.77*night);
      }
      if(mat>4.5 && mat<5.5){
        float speck=texture2D(relief,pos.xy*.84).b;
        float aggregate=texture2D(relief,pos.xy*.246).b;
        color*=.98+.256*(speck-.5)+.144*(aggregate-.5);
      }
      if(shadowStep>0. && night<.998 && mat<7.5){
        float shadow=0.;
        if(late<.999) shadow+=(1.-late)*occlusion(pos,0.);
        if(late>.001) shadow+=late*occlusion(pos,1.);
        // Keep the cool skylight in shade and let the warm light reach
        // individual driveways even though their geometry is instanced.
        float daylightMix=(1.-night)*(mat==5.?.93:1.);
        color*=mix(vec3(1.),mix(vec3(1.066,1.044,1.016),vec3(.672,.726,.797),shadow),daylightMix);
      }
      if(walkthrough) {
        float haze=smoothstep(8.,41.,distance(eye,pos));
        color=mix(color,mix(vec3(.79,.82,.79),vec3(.18,.24,.34),night),haze*.19);
        color=(color-.42)*1.048+.419;
        vec2 film=gl_FragCoord.xy/viewport-.5;
        color*=1.025-.183*dot(film,film);
      }
    }
    gl_FragColor=vec4(color,1.);
  }`;

type Street = {mesh:string;map:string;small:string;sky:string;skySmall:string};
type Assets = {
  leaves:string; leavesSmall:string;
  relief:string; surface:string; surfaceSmall:string;
  mesh:string; light:string; mobile:string; mood:string;
  street?:Street;
  neighborhood?:Street & {house:string; light:string; mood:string};
};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

export async function loadFlora(canvas:HTMLCanvasElement, assets:Assets, signal:AbortSignal, framing:HTMLElement, level:number, mode:()=>number, onStair:(event:'enter'|'cross'|'land')=>void) {
  const street=!!assets.street;
  const handset=matchMedia('(max-width:760px), (pointer:coarse) and (max-height:900px)').matches;
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:handset?'low-power':'default'});
  if (!gl) throw new Error('WebGL tidak tersedia');
  // Closing the tour or switching types can cancel a fetch before the first draw.
  const release=()=>{ if(!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext() };
  signal.addEventListener('abort',release,{once:true});
  const compact=handset || gl.getParameter(gl.MAX_TEXTURE_SIZE)<2048;
  const anisotropy=compact?null:gl.getExtension('EXT_texture_filter_anisotropic');
  const maxAnisotropy=anisotropy?Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1;
  const request = async (url:string) => {
    const response = await fetch(url,{signal});
    if (!response.ok) throw new Error('Gagal memuat model Flora');
    return response;
  };
  const mesh=async(url:string,streetGeometry=false)=>{
    if(import.meta.env.PROD && typeof DecompressionStream!=='undefined'){
      try {
        const res=await request(url.replace(/\.bin(?=\?|$)/,'.packed.bin'));
        return await readMesh(res,true,streetGeometry);
      } catch(error) {
        if(signal.aborted) throw error;
        // A stale CDN entry should never prevent opening the original model.
      }
    }
    return readMesh(await request(url),false,streetGeometry);
  };
  const decode=async(url:string)=>{
    const image=new Image();
    image.src=URL.createObjectURL(await (await request(url)).blob());
    try { await image.decode(); return image } finally { URL.revokeObjectURL(image.src) }
  };
  const program=gl.createProgram()!;
  function compile(type:number,src:string) {
    const shader=gl!.createShader(type)!;
    // Discard the indoor shading paths in the overview and standalone houses.
    const flags = (street?'#define STREET\n':'')+(level===0?'#define EXTERIOR\n':'');
    gl!.shaderSource(shader,flags+src);
    gl!.compileShader(shader);
    gl!.attachShader(program,shader);
    gl!.deleteShader(shader);
  }
  const parallel=gl.getExtension('KHR_parallel_shader_compile');
  compile(gl.VERTEX_SHADER,vertex);
  compile(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  const [bytes,image,mood,road,surface,leaves]=await Promise.all([
    mesh(assets.mesh),
    decode(compact ? assets.mobile : assets.light),
    decode(assets.mood),
    assets.street && mesh(assets.street.mesh,true),
    assets.street && decode(compact?assets.street.small:assets.street.map),
    level===0 && decode(compact?assets.leavesSmall:assets.leaves)
  ]);
  if(signal.aborted) return;
  const [count, solid, glass] = new Uint32Array(bytes,0,3);
  const end=12+count*14;
  const hullOffset=end+(solid+glass)*2;
  if (!count || !solid || hullOffset>=bytes.byteLength || (bytes.byteLength-hullOffset)%6) throw new Error('Model Flora tidak lengkap');
  // Keep only the small framing hull after GPU upload, not the entire mesh buffer.
  const hull=new Int16Array(bytes,hullOffset).slice();
  if(parallel){
    while(!signal.aborted && !gl.isContextLost() && !gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR))
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    if(signal.aborted)return;
  }
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    const log=gl.getAttachedShaders(program)?.map(shader=>gl!.getShaderInfoLog(shader)).filter(Boolean).join('\n');
    throw new Error(log || gl.getProgramInfoLog(program) || 'WebGL');
  }
  gl.useProgram(program);
  const loc=(name:string)=>gl.getUniformLocation(program,name);
  const uniforms={eye:loc('eye'),right:loc('rightAxis'),up:loc('upAxis'),back:loc('backAxis'),scale:loc('scale'),backdrop:loc('backdrop'),offset:loc('offset'),floor:loc('floorPass'),period:loc('period'),walk:loc('walkthrough')};
  let lowest=0,halfX=0,halfY=0;
  for(let j=0;j<hull.length;j+=3) {
    halfX=Math.max(halfX,hull[j]/1000);
    halfY=Math.max(halfY,hull[j+1]/1000);
    lowest=Math.min(lowest,hull[j+2]);
  }
  // Extract the load-bearing footprint from the bottom of the hull. The
  // upstairs model includes a suspended stair below its main floor.
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity,leftFront=Infinity;
  for(let j=0;j<hull.length;j+=3) {
    if(level!==2 && hull[j+2]>lowest+52) continue;
    west=Math.min(west,hull[j]); east=Math.max(east,hull[j]);
    south=Math.min(south,hull[j+1]); north=Math.max(north,hull[j+1]);
    if(hull[j]<0) leftFront=Math.min(leftFront,hull[j+1]);
  }
  if (street) gl.uniform4f(loc('foundation'),0,-4.35,26.4,14.55);
  else gl.uniform4f(loc('foundation'),(east+west)/2000,(north+south)/2000,
    (east-west)/2000,(north-south)/2000);
  gl.uniform1f(loc('entryRecess'),level===1 && Number.isFinite(leftFront)?(leftFront-south)/1000:0);
  gl.uniform1f(loc('plinth'),lowest/1000+.28);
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
    const wrap=name==='relief' || name==='grain'?gl!.REPEAT:gl!.CLAMP_TO_EDGE;
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_S,name==='skyTexture'?gl!.REPEAT:wrap);
    gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_T,wrap);
    if(mip) gl!.generateMipmap(gl!.TEXTURE_2D);
    // Keep the kerb, wood and foliage detailed at oblique desktop angles.
    if(mip && anisotropy && ['ground','grain','relief','foliage'].includes(name)){
      gl!.texParameterf(gl!.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,maxAnisotropy);
    }
    gl!.uniform1i(loc(name),slot);
    if(name==='foliage') gl!.uniform1i(loc('hasGarden'),1);
    return texture;
  }
  const mainLight=upload('light',image,0);
  const mainMood=upload('illumination',mood,1);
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
  const instancing=street || assets.neighborhood?gl.getExtension('ANGLE_instanced_arrays'):null;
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

  let otherRow=false;
  // Lot centres are sorted along local X, so the intersection with both
  // side planes is an interval. Include roof edges, rotated crowns and wind.
  let firstLot=0, endLot=8;
  let planeX=0,planeY=0,otherX=0,otherY=0;
  function selectLots(x:number,y:number,dir:number){
    firstLot=0;
    endLot=8;
    if(!room)return;
    const nx=dir*planeX,ny=dir*planeY,ox=dir*otherX,oy=dir*otherY;
    const nearEdge=ny*y-4.1*Math.abs(nx)-7.7*Math.abs(ny);
    const farEdge=oy*y-4.1*Math.abs(ox)-7.7*Math.abs(oy);
    while(firstLot<endLot){
      const dx=lots[2*firstLot+1]-x;
      if(dx*nx>=nearEdge && dx*ox>=farEdge)break;
      firstLot++;
    }
    while(endLot>firstLot){
      const dx=lots[2*endLot-1]-x;
      if(dx*nx>=nearEdge && dx*ox>=farEdge)break;
      endLot--;
    }
  }
  function drawHouses(n:number,offset:number){
    const row=street || otherRow;
    if(!n || (row && firstLot===endLot)) return;
    if(lotBuffer && instancing && row){
      instancing.drawElementsInstancedANGLE(gl!.TRIANGLES,n,gl!.UNSIGNED_SHORT,offset,endLot-firstLot);
    }else {
      for(let k=row?firstLot:0;k<(row?endLot:1);k++) {
        if(row) gl!.vertexAttrib2f(instance,lots[2*k],lots[2*k+1]);
        gl!.drawElements(gl!.TRIANGLES,n,gl!.UNSIGNED_SHORT,offset);
      }
    }
  }
  function useLots(enable:boolean){
    enable=enable && (street || otherRow) && firstLot<endLot;
    if(lotBuffer && instancing){
      if(enable){
        gl!.bindBuffer(gl!.ARRAY_BUFFER,lotBuffer);
        gl!.enableVertexAttribArray(instance);
        gl!.vertexAttribPointer(instance,2,gl!.FLOAT,false,0,firstLot*8);
      } else gl!.disableVertexAttribArray(instance);
      instancing.vertexAttribDivisorANGLE(instance,enable?1:0);
    }
    if(!enable) gl!.vertexAttrib2f(instance,1,0);
  }

  const lawnPass=loc('lawnPass');
  const rowDirection=loc('rowDirection'), interior=loc('inside'), bounds=loc('extent');
  const bindLighting=(map:WebGLTexture,lighting:WebGLTexture)=>{
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D,map);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D,lighting);
  };
  type Row={walls:()=>void;solid:number;glass:number;verge?:()=>void;indices:number;
    light:WebGLTexture;mood:WebGLTexture};
  // Cars are stored last in the verge. Draw just those parked on the far row.
  let carIndex=roadCount;
  if(road){
    const order=new Uint16Array(road,12+nRoad*14,roadCount);
    const data=new Uint8Array(road,12,nRoad*14);
    while(carIndex>=3 && data[order[carIndex-3]*14+13]>=16)carIndex-=3;
  }
  let block:Row|undefined=street?{walls:house,solid,glass,verge,indices:roadCount-carIndex,light:mainLight,mood:mainMood}:undefined;
  // Reuse the Elara geometry rather than a flat rendering behind the glazing.
  // Opaque interior surfaces have already written depth. Only the pixels
  // visible through doors and windows need exterior shading.
  function drawRow(x:number,y:number,z:number,dir:number){
    if(!block)return;
    otherRow=true;
    const localX=dir*x+(street?0:3.85);
    const localY=dir*y-(street?26.15:halfY+22.68);
    const localZ=z-(street?0:2.875-(level-1)*3.08);
    gl!.uniform1f(rowDirection,dir);
    gl!.uniform3f(uniforms.eye,localX,localY,localZ);
    if(!street){
      gl!.uniform1i(interior,0);
      gl!.uniform2f(bounds,26.4,14.55);
      bindLighting(block.light,block.mood);
    }
    const savedFirst=firstLot,savedEnd=endLot;
    selectLots(localX,localY,dir);
    block.walls();
    useLots(true);
    drawHouses(block.solid,0);
    gl!.enable(gl!.BLEND);
    drawHouses(block.glass,block.solid*2);
    gl!.disable(gl!.BLEND);
    useLots(false);
    firstLot=savedFirst;
    endLot=savedEnd;
    if(block.verge){
      block.verge();
      gl!.drawElements(gl!.TRIANGLES,block.indices,gl!.UNSIGNED_SHORT,street?carIndex*2:0);
    }
    otherRow=false;
    gl!.uniform1f(rowDirection,0);
    gl!.uniform3f(uniforms.eye,x,y,z);
    if(!street){
      gl!.uniform1i(interior,1);
      gl!.uniform2f(bounds,halfX-.07,halfY-.06);
      bindLighting(mainLight,mainMood);
    }
    house();
  }

  // Bake the whole street from both sun directions once. Slot 7 is shared
  // with the floor reflections, which are never used in the street scene.
  function prepareStreetShadows(){
    if(!verge || !gl) return;
    const width=compact?1024:2048,height=width/2;
    if(Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))<width)return;
    const texture=gl.createTexture(),depth=gl.createRenderbuffer(),buffer=gl.createFramebuffer();
    if(texture && depth && buffer){
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,width,height);
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE){
        const phase=loc('shadowPhase');
        gl.viewport(0,0,width,height);
        for(let i=0;i<2;i++){
          gl.colorMask(i===0,i===1,false,false);
          gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
          gl.uniform1f(phase,i+1);
          house();
          useLots(true);
          drawHouses(solid,0);
          useLots(false);
          verge();
          gl.drawElements(gl.TRIANGLES,roadCount,gl.UNSIGNED_SHORT,0);
        }
        gl.colorMask(true,true,true,true);
        gl.uniform1f(phase,0);
        gl.uniform1f(loc('shadowStep'),1/width);
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        textures.push(texture);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    if(texture && !textures.includes(texture))gl.deleteTexture(texture);
    gl.deleteFramebuffer(buffer);
    gl.deleteRenderbuffer(depth);
  }

  // Only the walkthrough needs a floor reflection. The small offscreen target
  // reuses the same vertex buffers, camera and light maps at a lower resolution.
  const mirrorTex=level===1 || level===2?gl.createTexture():null;
  const mirrorBuffer=mirrorTex && gl.createFramebuffer();
  const mirrorDepth=mirrorBuffer && gl.createRenderbuffer();
  const mirrorPass=loc('mirrorPass'),polished=loc('polished'),viewSize=loc('viewport');
  let probeWidth=0,probeHeight=0,probeOK=false;
  if(mirrorTex) textures.push(mirrorTex);
  gl.uniform1i(loc('reflectionMap'),7);
  prepareStreetShadows();
  function renderMirror(){
    if(!mirrorBuffer || !mirrorDepth || !mirrorTex || !room) return false;
    const w=fullWidth,h=fullHeight;
    const factor=Math.min(.55,Math.sqrt((compact?55000:276000)/(w*h)));
    const mw=Math.ceil(w*factor),mh=Math.ceil(h*factor);
    gl!.activeTexture(gl!.TEXTURE7);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER,mirrorBuffer);
    if(mw!==probeWidth || mh!==probeHeight){
      probeWidth=mw;probeHeight=mh;
      gl!.bindTexture(gl!.TEXTURE_2D,mirrorTex);
      gl!.texImage2D(gl!.TEXTURE_2D,0,gl!.RGBA,mw,mh,0,gl!.RGBA,gl!.UNSIGNED_BYTE,null);
      gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_MIN_FILTER,gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_T,gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D,gl!.TEXTURE_WRAP_S,gl!.CLAMP_TO_EDGE);
      gl!.bindRenderbuffer(gl!.RENDERBUFFER,mirrorDepth);
      gl!.renderbufferStorage(gl!.RENDERBUFFER,gl!.DEPTH_COMPONENT16,mw,mh);
      gl!.framebufferRenderbuffer(gl!.FRAMEBUFFER,gl!.DEPTH_ATTACHMENT,gl!.RENDERBUFFER,mirrorDepth);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER,gl!.COLOR_ATTACHMENT0,gl!.TEXTURE_2D,mirrorTex,0);
      probeOK=gl!.checkFramebufferStatus(gl!.FRAMEBUFFER)===gl!.FRAMEBUFFER_COMPLETE;
    }
    if(probeOK){
      gl!.bindTexture(gl!.TEXTURE_2D,null);
      gl!.viewport(0,0,mw,mh);
      gl!.clear(gl!.COLOR_BUFFER_BIT|gl!.DEPTH_BUFFER_BIT);
      gl!.uniform1i(mirrorPass,1);
      gl!.uniform1i(polished,0);
      drawHouses(solid,0);
      gl!.uniform1i(uniforms.backdrop,1);
      gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
      gl!.uniform1i(uniforms.backdrop,0);
      gl!.uniform1i(mirrorPass,0);
      gl!.viewport(0,0,canvas.width,canvas.height);
    }
    gl!.bindFramebuffer(gl!.FRAMEBUFFER,null);
    gl!.bindTexture(gl!.TEXTURE_2D,mirrorTex);
    return probeOK;
  }
  const walk=level===1 || level===2 ? roomWalk(assets.mesh,canvas,signal,draw,level,()=>onStair('enter')):undefined;
  const stairs=walk?.stairs;
  let passage:ReturnType<NonNullable<typeof stairs>['journey']>|undefined;
  const portrait=street && canvas.clientWidth<canvas.clientHeight*.8;
  const initial={yaw:portrait ? -1.05 : street ? -.56 : level===3 ? -.53 : level ? -.27 : .227,pitch:portrait ? .76 : street ? .37 : level===3 ? .55 : level ? 1.06 : .172,zoom:1,x:0,y:0};
  const camera={...initial}, goal={...initial};
  let room:{x:number;y:number;yaw:number;pitch:number} | undefined;
  let travel:{fromX:number;fromY:number;start:number}|undefined;
  const motion=matchMedia('(prefers-reduced-motion:reduce)');
  const dusk=(value:number)=>[value===1?1:0,value===2?1:0];
  let target=dusk(mode()),startLight=[...target],lit=[...target],change=0;
  let frame=0, arrival=0, lastFrame=0;
  let fitWidth=1,fitHeight=1,centerX=0,centerY=0;
  let fullWidth=0,fullHeight=0,pressure=0,detail=0,restoreTimer=0;
  let moving=false;
  function setResolution(tier:number){
    detail=tier;
    const factor=tier===0?1:tier===1?.76:.57;
    const w=Math.max(1,Math.round(fullWidth*factor)),h=Math.max(1,Math.round(fullHeight*factor));
    if(canvas.width===w && canvas.height===h) return;
    canvas.width=w;
    canvas.height=h;
    gl!.viewport(0,0,w,h);
  }
  // Two damped oscillators drive the flexible crown. Integrate in small
  // steps even at phone cadence. The roots remain fixed in the vertex shader.
  const airflow=loc('wind');
  let sway=0,speed=0,cross=0,crossSpeed=0,windTime=0,windTimer=0;
  let windFrame=false,visible=true;
  function breeze(dt:number){
    if(motion.matches || document.hidden || !visible || !room){
      gl!.uniform4f(airflow,0,0,0,0);
      return;
    }
    const steps=Math.ceil(dt/12),step=dt*.001/steps;
    for(let i=0;i<steps;i++){
      windTime+=step;
      const pressure=.54+.29*Math.sin(1.41*windTime)+.14*Math.sin(3.16*windTime+.4);
      speed+=step*(36*(.091*pressure*pressure-sway)-5.3*speed);
      crossSpeed+=step*(62*(.026*pressure*Math.sin(windTime*4.17)-cross)-6.7*crossSpeed);
      sway+=step*speed;
      cross+=step*crossSpeed;
    }
    gl!.uniform4f(airflow,sway,cross,windTime,.43+Math.min(1,sway*8));
  }
  function render(){
    frame=0;
    const now=performance.now();
    const elapsed=now-lastFrame;
    const onlyWind=windFrame;
    // Ignore stationary wind, first paint, and pauses between gestures.
    // Track missed deadlines across alternating short and long frames too.
    if(moving && !onlyWind && elapsed<250){
      pressure=clamp(pressure+(elapsed>36?2:elapsed>23?1:-.65),0,6);
    }else pressure=0;
    breeze(clamp(elapsed,1,86));
    windFrame=false;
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
    const stair=passage?.(dt,motion.matches);
    if(stair){
      const {x,y,pitch,yaw}=stair;
      room={x,y,pitch,yaw};
      Object.assign(goal,{pitch,yaw,zoom:1,x:0,y:0});
      Object.assign(camera,goal);
      if(!stair.done)again=true;
      else {
        passage=undefined;
        if(stair.incoming)walk?.begin(room);
        queueMicrotask(()=>{if(!signal.aborted)onStair(stair.incoming?'land':'cross')});
      }
    }
    const {yaw,pitch,zoom}=camera;
    if(room && walk?.step(dt,yaw)) again=true;
    const a=Math.cos(yaw),b=Math.sin(yaw), c=Math.cos(pitch),d=Math.sin(pitch);
    moving=again || points.size>0;
    if(moving){
      window.clearTimeout(restoreTimer);
      restoreTimer=0;
      if(pressure>=4 && detail<(compact?2:1) && canvas.width*canvas.height>280000){
        setResolution(detail+1);
        pressure=0;
      }
    }else if(detail && !restoreTimer){
      // Do not reallocate the drawing buffer twice between nearby touch events.
      restoreTimer=window.setTimeout(()=>{
        restoreTimer=0;
        if(signal.aborted || gl!.isContextLost())return;
        setResolution(0);
        wake();
      },115);
    }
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
    let roomX=0,roomY=0;
    const roomZ=street?-1.96:.89+(stair?.rise??0);
    const focus=zoom*clamp(1.06*aspect,.82,street?1.42:1.495);
    const cone=!room || focus*c<=Math.abs(d)?Math.PI*2:Math.atan2(aspect,focus*c-Math.abs(d))+.055;
    if(room) {
      // Enclose the projected view even when the visitor looks up or down.
      const s=cone<Math.PI/2?Math.sin(cone):0,k=cone<Math.PI/2?Math.cos(cone):0;
      planeX=-b*s+a*k;planeY=a*s+b*k;
      otherX=-b*s-a*k;otherY=a*s-b*k;
      gl!.uniform2f(uniforms.scale,focus/aspect,focus);
      gl!.uniform2f(uniforms.offset,0,0);
      let {x,y}=walk?.position ?? room;
      if(travel){
        const t=motion.matches?1:clamp((now-travel.start)/850,0,1);
        const amount=t*t*(3.-2.*t);
        x=travel.fromX+(x-travel.fromX)*amount;
        y=travel.fromY+(y-travel.fromY)*amount;
        if(t<1) again=true;
        else travel=undefined;
      }
      roomX=x;roomY=y;
      gl!.uniform3f(uniforms.eye,x,y,roomZ);
    }
    gl!.uniform3f(uniforms.right,a,b,0);
    gl!.uniform3f(uniforms.up,-b*d,a*d,c);
    gl!.uniform3f(uniforms.back,b*c,-a*c,d);
    gl!.clear(gl!.COLOR_BUFFER_BIT|gl!.DEPTH_BUFFER_BIT);
    gl!.disable(gl!.BLEND);
    gl!.vertexAttrib2f(instance,1,0);
    house();
    gl!.uniform2f(viewSize,canvas.width,canvas.height);
    // This pass contains only the static room. Reuse it for wind-only frames.
    const mirror=!stair && detail===0 && (onlyWind && probeOK || renderMirror());
    gl!.uniform1i(polished,mirror?1:0);
    if(!room || !street){
      if(!room) gl!.enable(gl!.BLEND);
      gl!.uniform1i(uniforms.floor,1);
      gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
      gl!.uniform1i(uniforms.floor,0);
      gl!.disable(gl!.BLEND);
    }
    if(street)selectLots(roomX,roomY,1);
    useLots(true);
    drawHouses(solid,0);
    let treesVisible=street;
    if(room){
      useLots(false);
      if(block){
        if(!street){
          gl!.uniform1i(lawnPass,1);
          gl!.drawArrays(gl!.TRIANGLE_STRIP,count,4);
          gl!.uniform1i(lawnPass,0);
        }
        // Cull the opposite half of the neighborhood as the visitor turns.
        if(street){
          if(Math.abs(Math.atan2(-b,-a))<Math.PI/2+cone)drawRow(roomX,roomY,-1.96,-1);
        }else{
          for(let dir=-1;dir<=1;dir+=2){
            if(!walk || walk.visible(roomX,roomY,dir,Math.atan2(-b,a*dir),cone)){
              treesVisible=true;
              drawRow(roomX,roomY,roomZ,dir);
            }
          }
        }
      }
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
    if(again)draw();
    // Keep the overview, cutaway and rooms with no visible exterior asleep.
    // The limited wind cadence never throttles camera or lighting events.
    else if(room && treesVisible && !motion.matches && visible && !document.hidden && !gl!.isContextLost()){
      const wait=(compact?62:39)-(performance.now()-now);
      windTimer=window.setTimeout(()=>draw(true),Math.max(6,wait-8));
    }
  }
  function draw(idle=false){
    window.clearTimeout(windTimer);
    if(!frame && !signal.aborted){
      windFrame=idle;
      frame=requestAnimationFrame(render);
    }else if(!idle)windFrame=false;
  }
  function wake(){
    window.clearTimeout(windTimer);
    if(visible && !document.hidden)draw();
  }
  const presence=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;wake()});
  presence.observe(canvas);
  document.addEventListener('visibilitychange',wake,{signal});
  motion.addEventListener('change',wake,{signal});
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w || !h || signal.aborted) return;
    // Only the initial camera fit uses the safe region. Zoom and pan cover the entire viewport.
    fitWidth=framing.clientWidth/w || 1;
    fitHeight=framing.clientHeight/h || 1;
    centerX=2*framing.offsetLeft/w+fitWidth-1;
    centerY=1-2*framing.offsetTop/h-fitHeight;
    const density=compact?devicePixelRatio:Math.max(1.2,devicePixelRatio);
    const ratio=Math.min(density,2,Math.sqrt((compact?870000:3100000)/(w*h)));
    fullWidth=Math.max(1,Math.round(w*ratio));
    fullHeight=Math.max(1,Math.round(h*ratio));
    setResolution(0);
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
    stairs:(incoming:boolean,manual:boolean)=>{
      if(!stairs || !walk)return false;
      const current=walk.position;
      passage=stairs.journey(incoming,manual && current ? {...current,yaw:camera.yaw,pitch:camera.pitch}:undefined);
      walk.begin();
      arrival=0;
      if(assets.neighborhood)loadNeighborhood(assets.neighborhood);
      draw();
      return true;
    },
    look:(point?:number[])=>{
      passage=undefined;
      arrival=0;
      const [x,y,tx,ty,pitch]=point || [];
      const previous=room;
      room=point?{x,y,yaw:Math.atan2(x-tx,ty-y),pitch}:undefined;
      Object.assign(goal,initial,room?{pitch:room.pitch,yaw:room.yaw}:null);
      walk?.begin(room);
      if(room && assets.neighborhood) loadNeighborhood(assets.neighborhood);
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
      walk?.begin(room);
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
    window.clearTimeout(restoreTimer);
    restoreTimer=0;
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
    canvas.addEventListener(type,e=>{
      if(points.delete(e.pointerId) && !points.size && detail)draw();
    },{signal});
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
    if(room && walk && (e.key==='ArrowUp' || e.key==='ArrowDown')) return;
    const keys:Record<string,()=>void>={ArrowLeft:controls.left,ArrowRight:controls.right,ArrowUp:()=>adjust(0,.13),ArrowDown:()=>adjust(0,-.13),'+':controls.plus,'=':controls.plus,'-':controls.minus,Home:controls.reset};
    if(keys[e.key]) { e.preventDefault(); keys[e.key]() }
  },{signal});
  signal.removeEventListener('abort',release);
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame);
    window.clearTimeout(restoreTimer);
    window.clearTimeout(windTimer);
    presence.disconnect();
    observer.disconnect();
    buffers.forEach(buffer=>gl.deleteBuffer(buffer));
    gl.deleteFramebuffer(mirrorBuffer);
    gl.deleteRenderbuffer(mirrorDepth);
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
  // Texture unit four starts as noise. Replace it with actual surface
  // normals without taking a ninth sampler on WebGL 1 devices.
  void decode(compact?assets.surfaceSmall:assets.surface).then(source=>{
    if(signal.aborted || gl.isContextLost())return;
    upload('grain',source,4);
    gl.uniform1i(loc('hasBump'),1);
    draw();
  }).catch(()=>{ /* Flat normal and existing diffuse texture remain usable. */ });
  function loadSky(sky:string){
    if(!gl)return;
    void decode(sky).then(source=>{
      if(signal.aborted || gl.isContextLost()) return;
      upload('skyTexture',source,6);
      gl.uniform1i(loc('hasSky'),1);
      draw();
    }).catch(()=>{ /* Keep the procedural sky. */ });
  }
  if(assets.street) loadSky(compact?assets.street.skySmall:assets.street.sky);
  let loadingNeighborhood=false;
  function loadNeighborhood(neighborhood:NonNullable<Assets['neighborhood']>){
    if(!gl || loadingNeighborhood || block || signal.aborted)return;
    loadingNeighborhood=true;
    loadSky(compact?neighborhood.skySmall:neighborhood.sky);
    // Load the view independently of the interior. Use the same URLs as the
    // map and the smaller textures at this distance, even on desktop.
    void Promise.all([mesh(neighborhood.house),mesh(neighborhood.mesh,true),
      decode(neighborhood.light),decode(neighborhood.mood),decode(neighborhood.small),
      decode(compact?assets.leavesSmall:assets.leaves)]).then(async ([unit,land,bake,lights,ground,trees])=>{
      if(signal.aborted || gl.isContextLost())return;
      const [nv,ns,ng]=new Uint32Array(unit,0,3);
      const [nl,ni]=new Uint32Array(land,0,2);
      if(!nv || !nl || 12+nv*14+(ns+ng)*2>unit.byteLength || 12+nl*14+ni*2>land.byteLength)throw new Error('Model kawasan tidak lengkap');
      // Split large texture uploads over separate frames on phones. Keep the
      // room's light maps bound until both exterior buffers are ready.
      upload('ground',ground,2);
      if(compact)await new Promise<number>(requestAnimationFrame);
      if(signal.aborted || gl.isContextLost())return;
      upload('foliage',trees,3);
      if(compact)await new Promise<number>(requestAnimationFrame);
      if(signal.aborted || gl.isContextLost())return;
      block={
        walls:geometry(new Uint8Array(unit,12,nv*14),new Uint16Array(unit,12+nv*14,ns+ng)),
        solid:ns,glass:ng,
        verge:geometry(new Uint8Array(land,12,nl*14),new Uint16Array(land,12+nl*14,ni)),
        indices:ni,light:upload('light',bake,0),mood:upload('illumination',lights,1)
      };
      bindLighting(mainLight,mainMood);
      gl.uniform1f(loc('windowLevel'),level);
      if(room)draw();
    }).catch(()=>{ loadingNeighborhood=false; /* Retry on the next room selection. */ });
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
