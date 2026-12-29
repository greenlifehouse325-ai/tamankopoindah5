"""Elara architectural film. Run from the repository root with Blender 5.1.

Uses the imported Gardenville meshes (elara.json and elara-1.json) and original
texture files in .astro/site-tests/flora. The projects in assets/model
include packed images and animation, so they can be opened without that cache.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/elara-film.py -- exterior preview

Continuous Elara flight: pass "fly preview", "fly save" or "fly render".
The final sequence uses flight/render-0000.png through render-0431.png.
Run node scripts/elara-encode.mjs to package it with the Elara-Senja.wav score.

Additional modes (exterior or interior):
  preview  Three stills per shot for composition checks.
  save     Pack the editable model, lights, camera path and timeline markers.
  hd       Native 1920x1080 production sequence, in elara-film/hd.
  render   Resume the numbered PNG sequence. Use a fresh elara-film directory
           if modifying the scene. Optionally pass the zero-based shot number.
  gallery  Interior only. Render the three 4:3 plates for the interactive tour.

After gallery, run node scripts/elara-encode.mjs --gallery to compress the stills.
WebGL export uses python scripts/bake-flora.py 36 elara, then the same command
with 28 elara-1, followed by node scripts/elara-textures.mjs.
"""
import bpy
from mathutils import Vector
from math import sin, cos, pi, radians
from pathlib import Path
import json, sys, random

root = Path.cwd()
sys.path.insert(0,str(root/'scripts'))
from elara_details import facade, furnishings, light_trays, DOWNLIGHTS
cache = root / '.astro/site-tests/flora'
stage = cache / 'elara-film'
stage.mkdir(exist_ok=True)
args = sys.argv[sys.argv.index('--')+1:]
side, mode = args[:2]
fly = side=='fly'
outside = side=='exterior' or fly
src = 'elara' if outside else 'elara-1'
palette, objects = json.loads((cache / (src+'.json')).read_text())
rng = random.Random(431)
rand = rng.uniform
s = bpy.context.scene
assert not bpy.data.filepath and bpy.app.background
for ob in list(s.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
s.name = 'Elara | '+side
s.render.engine = 'CYCLES'
s.render.resolution_x, s.render.resolution_y = 1280,720
s.render.resolution_percentage = 75 if mode=='preview' else 100
s.render.fps = 24
s.render.image_settings.file_format = 'PNG'
s.render.image_settings.color_mode = 'RGB'
s.render.image_settings.compression = 12
s.render.use_persistent_data = True
s.render.threads_mode = 'FIXED'
s.render.threads = 8
s.cycles.samples = 5 if outside else 8
s.cycles.max_bounces = 5
s.cycles.diffuse_bounces = 3
s.cycles.glossy_bounces = 2
s.cycles.transparent_max_bounces = 5
s.cycles.use_denoising = True
s.cycles.denoiser = 'OPENIMAGEDENOISE'
s.cycles.denoising_prefilter = 'FAST'
s.cycles.sample_clamp_indirect = 5
s.cycles.use_animated_seed = False
s.cycles.use_adaptive_sampling = False
if mode=='hd':
    stage=stage/'hd'
    stage.mkdir(exist_ok=True)
    s.render.resolution_x,s.render.resolution_y=1920,1080
    s.cycles.samples=12 if outside else 18
    s.cycles.use_adaptive_sampling=True
    s.cycles.adaptive_min_samples=6 if outside else 9
    s.cycles.adaptive_threshold=.045 if outside else .033
    s.cycles.filter_width=1.1
    s.cycles.denoising_prefilter='ACCURATE'
    s.cycles.max_bounces=4
if fly:
    s.render.resolution_percentage=100
    s.render.resolution_x,s.render.resolution_y=(1920,1080) if mode in ('render','save','quality') else (640,360)
    s.cycles.use_adaptive_sampling=True
    s.cycles.adaptive_min_samples=5
    s.cycles.adaptive_threshold=.042
    s.cycles.samples=16 if mode!='preview' else 3
    s.cycles.filter_width=1.13
    s.cycles.max_bounces=4
    s.cycles.denoising_prefilter='FAST'
    s.cycles.use_light_tree=True
    s.render.threads=6
s.view_settings.view_transform = 'AgX'
s.view_settings.look = 'AgX - Medium High Contrast'
s.view_settings.exposure = -.27 if outside else -.18
opts = bpy.context.preferences.addons['cycles'].preferences
for backend in (('OPTIX','CUDA','METAL','HIP') if fly else ('CUDA','METAL','HIP')):
    try:
        opts.compute_device_type = backend
        opts.get_devices()
    except TypeError:
        continue
    if any(d.type==backend for d in opts.devices):
        for d in opts.devices:
            d.use=d.type==backend
        s.cycles.device='GPU'
        break

def add(name, data, at=(0,0,0)):
    ob = bpy.data.objects.new(name,data)
    s.collection.objects.link(ob)
    ob.location=at
    return ob

def look(ob, target):
    ob.rotation_euler = (Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()

def area(name, at, target, power, w, h, color=(1,.61,.32)):
    d=bpy.data.lights.new(name,'AREA')
    d.color=color
    d.energy=power
    d.shape='RECTANGLE'
    d.size=w
    d.size_y=h
    ob=add(name,d,at)
    look(ob,target)
    return ob

def load_image(file):
    img=bpy.data.images.load(str(file),check_existing=True)
    if not img.packed_file:img.pack()
    return img

s.world.use_nodes=True
world=s.world.node_tree
bg=world.nodes.get('Background')
if outside:
    env=world.nodes.new('ShaderNodeTexEnvironment')
    env.image=load_image(cache/'kloofendal.hdr')
    world.links.new(env.outputs[0],bg.inputs[0])
    bg.inputs[1].default_value=.83
else:
    bg.inputs[0].default_value=(.71,.845,1,1)
    bg.inputs[1].default_value=.54
sun=bpy.data.lights.new('Cahaya pagi','SUN')
sun.energy=3.3 if outside else 1.55
sun.angle=radians(1.65 if fly else 3.7)
sun.color=(1,.813,.605)
look(add('Matahari',sun,(-6.2,-9,5.7)),(0,0,0)) if fly else look(add('Matahari',sun,(-5,-9,4.5)),(0,0,0))

def color(hexcode):
    return tuple((int(hexcode[i:i+2],16)/255.)**2.2 for i in (0,2,4))

def finish(name,hexcode,rough=.51,metal=0,profile='',image=None,glow=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nodes=m.node_tree.nodes
    link=m.node_tree.links.new
    p=nodes.get('Principled BSDF')
    base=color(hexcode)
    m.diffuse_color=base+(1,)
    p.inputs['Base Color'].default_value=base+(1,)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    if glow:
        p.inputs['Emission Color'].default_value=base+(1,)
        p.inputs['Emission Strength'].default_value=glow
    if profile=='cloth':
        p.inputs['Sheen Weight'].default_value=.33
    if fly and profile in ('wood','floor'):
        p.inputs['Coat Weight'].default_value=.18
        p.inputs['Coat Roughness'].default_value=.26
    if profile=='leaf':
        p.inputs['Roughness'].default_value=.41
        translucent=nodes.new('ShaderNodeBsdfTranslucent')
        translucent.inputs[0].default_value=tuple(v*1.48 for v in base)+(1,)
        mix=nodes.new('ShaderNodeMixShader')
        mix.inputs[0].default_value=.29
        link(p.outputs[0],mix.inputs[1])
        link(translucent.outputs[0],mix.inputs[2])
        link(mix.outputs[0],nodes.get('Material Output').inputs[0])
    if profile=='clear':
        t=nodes.new('ShaderNodeBsdfTransparent')
        link(t.outputs[0],nodes.get('Material Output').inputs[0])
    if profile in ('glass','clear','leaf',''):
        return m
    coords=nodes.new('ShaderNodeNewGeometry')
    scale=nodes.new('ShaderNodeVectorMath')
    scale.operation='MULTIPLY'
    scale.inputs[1].default_value={'wood':(7,7,.53),'floor':(6,.32,1),'asphalt':(.24,.24,.24),'tile':(.46,.46,.46)}.get(profile,(1.,1.,1.))
    link(coords.outputs['Position'],scale.inputs[0])
    tex=nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value={'cloth':110.,'wood':7.,'floor':8.,'paint':8.,'roof':48.,'asphalt':125.,'tile':8.}.get(profile,24.)
    tex.inputs['Detail'].default_value=4.
    tex.inputs['Roughness'].default_value=.58
    tex.inputs['Distortion'].default_value=.32
    link(scale.outputs[0],tex.inputs[0])
    ramp=nodes.new('ShaderNodeValToRGB')
    contrast={'cloth':.32,'wood':.65,'floor':.47,'paint':.063,'roof':.48}.get(profile,.24)
    for el,v,k in zip(ramp.color_ramp.elements,(.24,.73),(1.-contrast,1.+contrast*.78)):
        el.position=v
        el.color=tuple(b*k for b in base)+(1,)
    link(tex.outputs[0],ramp.inputs[0])
    link(ramp.outputs[0],p.inputs[0])
    noise=nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value={'wood':68.,'roof':280.,'cloth':580.,'paint':185.}.get(profile,127.)
    noise.inputs['Detail'].default_value=2.
    link(scale.outputs[0],noise.inputs[0])
    bump=nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value=.0018 if profile!='asphalt' else .022
    bump.inputs['Strength'].default_value={'cloth':.52,'paint':.24,'tile':.09,'roof':.37}.get(profile,.21)
    link(noise.outputs[0],bump.inputs['Height'])
    if fly and profile in ('paint','wood','floor','roof','cloth'):
        # Make both the colour and the specular lobe respond to the surface.
        remap=nodes.new('ShaderNodeMapRange')
        remap.inputs[3].default_value=max(.12,rough-.21)
        remap.inputs[4].default_value=min(.94,rough+.24)
        link(noise.outputs[0],remap.inputs[0])
        link(remap.outputs[0],p.inputs['Roughness'])
    link(bump.outputs[0],p.inputs['Normal'])
    if image:
        im=nodes.new('ShaderNodeTexImage')
        im.image=load_image(image)
        im.projection='BOX'
        im.projection_blend=.22
        link(scale.outputs[0],im.inputs[0])
        mix=nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=.84 if profile=='asphalt' else .47
        link(ramp.outputs[0],mix.inputs[1])
        link(im.outputs[0],mix.inputs[2])
        link(mix.outputs[0],p.inputs[0])
        if profile=='asphalt':link(im.outputs[0],bump.inputs['Height'])
    return m

mats={}
for key,t in palette.items():
    code={'chalk':'e5ded1','plaster':'eee7d9','iron':'302c29','oak':'a07550','walnut':'7c5035','door':'885739',
        'wood':'a27750','roof':'46474a','glass':'8d9697','paving':'b4aa98','curtain':'eacda2','linenfold':'ead8bb',
        'leaf1':'698737','leaf2':'577c31','leaf3':'304e1d','leaf4':'497729','leaf5':'809544','light':'ffd091',
        'metal':'b7b7b4','brass':'cba877','tile':'b68f6f','wool':'c8b8a4','sand':'c4ab8a','grass':'527535','lawn':'546531'}.get(key,t)
    prof='plain'
    rough=.59
    metal=glow=0.
    if key in ('chalk','plaster','limestone','stucco'):prof='paint'
    if key in ('iron','metal','brass'):rough,metal=.29,.84
    if key in ('walnut','door','oak','oaklight','laminate','trunk','bark'):prof,rough='wood',.34
    if key=='roof':prof='roof'
    if key=='screen':prof,rough='',.22
    if key=='glass':prof,rough,metal=('glass' if outside else 'clear'),.072,.91
    if key=='tile':prof,rough='floor',.28
    if key in ('porcelain','ceramic','stonepot'):prof,rough='',.19
    if key in ('cream','linenbed','linenfold','wool','cushion','rug','sage','sand','curtain'):prof,rough='cloth',.83
    if key.startswith('leaf'):prof,rough='leaf',.46
    if key=='light':prof,glow='',5.2
    mats[key]=finish(key,code,rough,metal,prof,glow=glow)
mats['asphalt']=finish('Aspal','c0bbaf',.82,0,'asphalt',cache/'asphalt_02.jpg')
mats['stonework']=finish('Batu alam','d3bfab',.39,0,'tile',cache/'pavement_02.jpg')
mats['marble']=finish('Calacatta','faf4ea',.19,0,'tile',cache/'textures/Tex_Calacatta_Slab.png')
mats['led']=finish('Lampu','ffc579',glow=9.)
mats['black']=finish('Graphite','191917',.3,.35)
mats['sheer']=finish('Tirai','d0b895',.82,0,'cloth',glow=.18)
def mesh(name,verts,faces,mat,bevel=0,at=(0,0,0),smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.materials.append(mats[mat] if isinstance(mat,str) else mat)
    ob=add(name,data,at)
    if smooth:data.shade_smooth()
    if bevel:
        b=ob.modifiers.new('Eased edges','BEVEL')
        b.width=bevel
        b.segments=3
        b.harden_normals=True
    return ob

cube=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def box(name,pos,whd,mat,r=.002):
    x,y,z=[v*.5 for v in whd]
    return mesh(name,[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],cube,mat,r,pos)

def batch(name,cells,mat):
    verts=[];faces=[]
    for x,y,z,w,h,d in cells:
        a,b,c=w*.5,h*.5,d*.5
        offset=len(verts)
        verts.extend((x+u,y+v,z+t) for u,v,t in ((-a,-b,-c),(a,-b,-c),(a,b,-c),(-a,b,-c),(-a,-b,c),(a,-b,c),(a,b,c),(-a,b,c)))
        faces.extend(tuple(k+offset for k in f) for f in cube)
    return mesh(name,verts,faces,mat)

def tree(name,base,height,spread,seed):
    # A continuous tapered branch mesh with folded, individually angled blades.
    rnd=random.Random(seed).uniform
    verts=[];faces=[];leaves=[([],[]) for _ in range(4)]
    origin=Vector(base)
    def rod(a,b,r0,r1):
        j=len(verts)
        axis=(b-a).normalized()
        u=axis.orthogonal().normalized()
        v=axis.cross(u)
        for p,r in [(a,r0),(b,r1)]:
            for k in range(6):
                ang=k*pi/3.
                verts.append(p+r*(cos(ang)*u+sin(ang)*v))
        for i in range(6):
            k=(i+1)%6
            faces.append((j+i,j+k,j+k+6,j+i+6))
    def spray(point,angle,scale):
        for i in range(22):
            a=angle+i*2.4+rnd(-.5,.5)
            along=Vector((cos(a),sin(a),rnd(-.44,.91)))
            tip=point+(along*rnd(.015,.19)+Vector((0,0,rnd(-.15,.14))))*scale
            dx=along*rnd(.09,.21)*scale
            dy=Vector((-sin(a),cos(a),rnd(-.94,.94)))*rnd(.025,.047)*scale
            mid=tip+dx*.47
            p,q=leaves[int(rnd(0,3.999))]
            j=len(p)
            if fly and name=='Pohon tepi':
                # Smaller lanceolate blades, with a curl and a raised midrib.
                for t in (0.,.28,.54,.82,1.):
                    w=sin(pi*t)**.68
                    pos=tip+dx*t+Vector((0,0,.022*w-.017*t*t))
                    p.extend((pos-dy*.63*w,pos+Vector((0,0,.006*w)),pos+dy*.63*w))
                for n in range(4):
                    for a in [j+3*n,j+3*n+1]:q.append((a,a+1,a+4,a+3))
                continue
            p.extend([tip,mid+dy,tip+dx,mid-dy,mid+Vector((0,0,.017*scale))])
            q.extend([(j+4,j+1,j),(j+4,j+2,j+1),(j+4,j+3,j+2),(j+4,j,j+3)])
    k=height/3
    top=origin+Vector((.085,.04,height*.9))
    rod(origin,top,k*.062,k*.016)
    for i in range(17):
        a=i*2.4+rnd(-.28,.28)
        t=i/17
        start=origin.lerp(top,.36+.61*t)
        radius=spread*(1.-t*.56)*rnd(.74,1.)
        direction=Vector((cos(a)*radius,sin(a)*radius,height*rnd(.14,.247)*(1.-.59*t)))
        elbow=start+direction*.45+Vector((0,0,.092*k))
        rod(start,elbow,k*.023,k*.011)
        for j in range(4):
            f=(j+1)/4
            end=elbow+direction*(f*.58)+Vector((-sin(a)*(-1)**j*.195*k,cos(a)*(-1)**j*.195*k,rnd(-.09,.156)*k))
            rod(elbow,end,.009*k,.003*k)
            spray(end,a,k)
            spray(end+direction*.123,a+.36,k)
    mesh(name,verts,faces,'bark',smooth=True)
    for i,(v,f) in enumerate(leaves):
        mesh('Tajuk',v,f,'leaf'+str(i+1))

def street():
    start=set(s.objects)
    for name,mat,v,f in objects:
        if mat.startswith('leaf') or mat in ('trunk','bark','curtain','brass'):continue
        if name=='Surface' and mat=='iron':continue
        if not f:continue
        mesh(name,v,f,mat,.006 if mat in ('chalk','door','limestone') else 0)
    # Thin paving joints pick up shadows at the foot of the facade.
    joints=batch('Nat carport',[(x*.6,-4.618,-3.478,.009,5.2,.004) for x in range(-4,4)]+
          [(-.44,-7.22+i*.59,-3.478,5.02,.009,.004) for i in range(9)],'plinth')
    for v in joints.data.vertices:v.co.z+=(v.co.y+7.25153)*.056339
    facade(box,batch)
    # The actual surface slope comes from the imported roof courses.
    cells=[]
    for i in range(22):
        y=-1.46+i*.231
        for j in range(20):
            x=-2.816+j*.285+.11*(i%2)
            if x>2.82 or (x>-.06 and y<-.65):continue
            cells.append((x,y,1.45+.68*(y-.034)-.018,.019,.232,.121))
    batch('Genteng',cells,'roof')
    tufts=[];faces=[]
    for i in range(1360):
        x=rand(2.18,2.85);y=rand(-6.22,-2.23);z=-3.36
        a=rand(0,6.28);h=rand(.08,.32);r=rand(.03,.16)
        j=len(tufts)
        tufts.extend([(x-.012,y,z),(x+.012,y,z),(x+r*cos(a),y+r*sin(a),z+h)])
        faces.append((j,j+1,j+2))
    mesh('Rumput',tufts,faces,'leaf4')
    house=[ob for ob in s.objects if ob not in start]
    for i in range(-5,6):
        if i:
            for ob in house:
                dup=ob.copy()
                s.collection.objects.link(dup)
                dup.location.x+=6*i
        data=bpy.data.curves.new('Nomor','FONT')
        data.body='B '+str(12+i)
        data.align_x='CENTER'
        data.align_y='CENTER'
        data.size=.147
        data.extrude=.003
        data.materials.append(mats['brass'])
        num=add('Papan nomor',data,(6*i+1.80,-1.882,-.352))
        num.rotation_euler.x=pi*.5
        if abs(i)<=3:
            area('Sambutan',(6*i-1.43,-.8,.125),(6*i-1.52,0,-2.16),36,1.84,.24)
            area('Lampu taman',(6*i+1.8,-1.94,-.53),(6*i+1.8,-1.8,-1.6),4,.32,.075)
        if fly:
            tree('Pohon tepi',(6*i+2.56,-5.84,-3.4),rand(2.94,3.8),rand(.73,.96),712+i)
        else:tree('Pohon tepi',(6*i+2.434,-5.84,-3.4),rand(2.92,3.95),rand(.67,.95),712+i)
    box('Aspal',(0,-13.11,-3.58),(75,13,.17),'asphalt')
    box('Trotoar',(0,-8.033,-3.473),(74,1.53,.106),'stonework')
    batch('Kanstin',[(i*.608,-8.86,-3.465,.597,.182,.149) for i in range(-60,61)],'limestone')
    batch('Nat',[(i*.609,-8.033,-3.418,.008,1.53,.004) for i in range(-60,61)],'plinth')
    box('Bahu jalan',(0,-16.27,-3.44),(75,1.9,.19),'lawn')
    for i in range(-4,5):
        tree('Peneduh',(i*6.13,-18.45 if fly else -15.86,-3.42),rand(5.95,7.83),rand(2.36,3.24),i+421)
        tree('Tajuk belakang',(i*6.1,7.67,-3.4),rand(9.4,12.8),rand(2.4,3.66),i+67)
    for i in range(-5,6):
        for ob in house:
            if ob.name.startswith('/326') and ob.data.materials[0].name in ('chalk','glass','roof','door','iron'):
                dup=ob.copy()
                dup.rotation_euler.z=pi
                s.collection.objects.link(dup)
                dup.location=(6*i,-23.5,0)
    # Independently articulated entrance for the main villa.
    for ob in house:
        if ob.name.startswith('/326x13/6/0') or ob.name.startswith('Alur pintu') or ob.name.startswith('Gagang') or ob.name=='Surface' and ob.data.materials[0].name=='iron':
            ob['entry']=True
    if fly:
        # Retain only the street-facing shell of the central house. Other
        # instances keep the original meshes and their window treatments.
        for ob in house:
            if ob.name.startswith('/326x13') and ob.type=='MESH':
                data=ob.data
                if ob.name.startswith('/326x13/10/'):continue
                if min(v.co.y for v in data.vertices)>.15:
                    ob.hide_render=ob.hide_viewport=True
                elif ob.data.materials[0].name=='chalk' and len(data.vertices)>200:
                    vertices=[tuple(v.co) for v in data.vertices]
                    faces=[list(f.vertices) for f in data.polygons if f.center.y<.115 or
                           abs(f.center.x)>2.82 or f.center.z>.16 or f.center.z<-3.]
                    ob.hide_render=ob.hide_viewport=True
                    mesh('Fasad utama',vertices,faces,'chalk',.004)
        return
    box('Dinding dalam',(-1.46,3.65,-1.57),(2.91,.12,2.85),'plaster')
    box('Plafon dalam',(-1.46,1.89,-.109),(2.91,3.85,.087),'plaster')
    area('Lampu ruang',(-1.46,2.2,-.2),(-1.44,2.1,-2.98),35,.9,.5)
    for i in range(9):
        box('Panel masuk',(-2.43+i*.062,3.57,-1.49),(.048,.034,2.72),'walnut')
    box('Kabinet',(-1.62,3.38,-2.648),(1.97,.38,.5),'oak')
    box('Cahaya kabinet',(-1.62,3.34,-2.909),(1.88,.24,.012),'led')
    box('Bingkai',(-1.33,3.56,-1.42),(1.12,.06,1.28),'walnut')
    box('Lukisan',(-1.33,3.512,-1.42),(1.04,.036,1.20),'marble')
    box("Pot",(-.98,3.33,-2.34),(.17,.17,.20),"ceramic",.026)
    for i in range(4):
        box('Buku',(-1.89,3.35,-2.38+.032*i),(.31,.21,.03),['slate','book','cream','walnut'][i])
    tree('Tanaman',(-.98,3.33,-2.386),.72,.23,54)

def lathe(name, at, path, mat, count=52):
    verts=[(r*cos(2*pi*i/count),r*sin(2*pi*i/count),z) for r,z in path for i in range(count)]
    faces=[]
    for j in range(len(path)-1):
        for i in range(count):
            a=j*count+i
            b=j*count+(i+1)%count
            faces.append((a,b,b+count,a+count))
    return mesh(name,verts,faces,mat,at=at,smooth=True)

def inside():
    for name,mat,v,f in objects:
        kind=name.split(' / ')[0]
        if not f or kind in ('Section line','Tableware'):continue
        if fly:
            # The two sources share the same entry but have opposite handedness.
            if min(p[0] for p in v)>3.08 and min(p[1] for p in v)<3.76:continue
            if kind in ('Window','Curtains','Walls') and max(p[1] for p in v)<1.72:continue
            if kind=='Window' and mat=='glass':continue
            if kind=='Doors' and mat=='brass':
                for p in v:p[2]+=.04
        if kind in ('Doors','Window','Walls','Curtains'):
            for point in v:
                if kind=='Doors' and mat=='brass':point[2]+=.112
                else:point[2]+=1.49*min(1.,max(0.,(point[2]-.11)/1.1))
        if kind=='Dining table' or kind=='Worktop':mat='marble'
        if kind=='Carpet':mat='rug'
        if kind=='Floor':mat='tile'
        if kind=='Garden leaves' and any(abs(v[0][1]-y)<.21 for y in (4.673,2.807)) and v[0][0]<1.99:continue
        if kind=='Kitchen' and mat=='oaklight':mat='walnut'
        if kind=='Doors' and max(p[1] for p in v)<2.38:continue
        bevel=.002 if len(v)==8 and mat not in ('glass','light') and kind!='Walls' else 0
        smooth=kind in ('Upholstery','Throw','Tartan','Garden pot','Pottery','Tableware','Curtains','Coffee table','Dining table','Chair','Sofa')
        ob=mesh(name,v,f,mat,bevel,smooth=smooth)
        if smooth and kind in ('Upholstery','Throw','Tartan') and len(v)>48:
            sub=ob.modifiers.new('Cushion','SUBSURF')
            sub.render_levels=1
    def bouquet(x,y,z,h):
        # Small cut branches with pointed leaves. Modelled at real-world scale.
        for k in range(9):
            a=2.4*k
            dx,dy=cos(a),sin(a)
            length=h*rand(.47,1.)
            spread=.24+.48*k/9
            verts=[];faces=[]
            def point(t):
                return Vector((x+dx*spread*t*length,y+dy*spread*t*length,z+length*(t-.21*t*t)))
            for i in range(7):
                for j in range(5):
                    angle=j*pi*.4
                    verts.append(point(i/6)+Vector((.0017*cos(angle),.0017*sin(angle),0)))
                    if i:
                        b=i*5+j
                        c=i*5+(j+1)%5
                        faces.append((b-5,c-5,c,b))
            mesh("Tangkai",verts,faces,'leaf3')
            verts=[];faces=[]
            for i in range(16):
                a1=i*2.399+a
                u=Vector((cos(a1),sin(a1),rand(-.15,.83)))
                wide=Vector((-sin(a1),cos(a1),rand(-.42,.48)))*rand(.011,.019)
                start=point(.18+.052*i)
                tip=start+u*rand(.044,.099)
                p=start.lerp(tip,.5)+Vector((0,0,.009))
                offset=len(verts)
                verts.extend([start,p+wide,tip,p-wide,p+Vector((0,0,.003))])
                faces.extend([(offset+n,offset+(n+1)%4,offset+4) for n in range(4)])
            mesh("Daun zaitun",verts,faces,'leaf'+str(1+k%4),smooth=True)
    bouquet(1.62,4.673,.894,.408)
    bouquet(1.346,2.808,.48,.319)
    # Staggered oak boards and a recessed edge detail at the skirting.
    for i in range(33):
        x=.097+i*.184
        start=1.55 if x<3 else .0
        shift=rand(.55,1.97)
        while start<8.89:
            end=min(8.89,start+shift)
            if end-start>.01:
                box('Parket',(x,(end+start)/2,.0002),(.182,end-start-.0015,.001),'tile',0)
            start=end
            shift=1.87
    # Ceiling tray with a continuous, indirect light source.
    box("Plafon",(3.,3.894,2.754),(6.,7.81,.068),'plaster',0)
    box("Plafon belakang",(4.46,8.37,2.754),(3.12,1.33,.068),"plaster",0)
    if not fly:
        box("Lantai luar",(2.65,-4.07,-.184),(15.,11.48,.088),"stonework",0)
        box("Pagar luar",(2.7,-6.04,.38),(21.,.2,1.84),"chalk",0)
        for i in range(6):tree("Taman",(-3.+i*2.61,-5.48,-.15),4.7,1.4,i+62)
    light_trays(box)
    for x,y in DOWNLIGHTS:
        lathe("Lampu tanam",(x,y,2.717),[(.001,0),(.053,0),(.054,.016)],'black')
        lathe("Lampu",(x,y,2.716),[(.001,0),(.046,0),(.047,.004)],'led')
        area("Lampu sorot",(x,y,2.675),(x,y,.45),4.5,.106,.106)
    furnishings(box,lathe)
    area("Lampu meja",(.486,6.668,1.62),(.32,6.618,.91),4.6,.053,1.23)
    for x in (1.319,1.921):
        for y in (4.482,4.864):
            lathe("Alas",(x,y,.801),[(.001,0),(.138,0),(.14,.004),(.001,.004)],'leather')
            lathe("Piring",(x,y,.806),[(.001,0),(.077,0),(.11,.012),(.112,.017),(.106,.018),(.082,.009),(.001,.008)],'porcelain')
            lathe("Mangkuk",(x,y,.814),[(.001,0),(.033,0),(.046,.008),(.067,.041),(.065,.043),(.054,.024),(.032,.008),(.001,.007)],'ceramic')
            lathe("Lis emas",(x,y,.855),[(.064,-.002),(.067,0),(.065,.001)],'brass')
            box('Garpu',(x-.128,y,.81),(.011,.153,.006),'metal')
            box('Pisau',(x+.128,y,.81),(.011,.166,.006),'metal')
    for x,y in [(1.119,4.531),(2.073,4.776),(1.543,2.692)]:
        lathe("Cangkir",(x,y,.8 if y>4 else .39),[(0,0),(.046,0),(.047,.006),(.046,.092),(.041,.092),(.041,.011),(.001,.011)],'stonepot')
        lathe("Kopi",(x,y,.877 if y>4 else .467),[(.001,0),(.044,0)],'black')
    for i in range(3):
        box('Buku',(1.339,2.538,.426+.022*i),(.216,.146,.021),['walnut','cream','book'][i]).rotation_euler.z=i*.074
    for i in range(2):
        lathe('Stoples',(.267,6.239+.156*i,.911),[(.001,0),(.065,0),(.067,.011),(.067,.186),(.062,.198),(.001,.198)],'ceramic')
        lathe('Penutup',(.267,6.239+.156*i,1.102),[(.001,0),(.069,0),(.067,.016),(.001,.016)],'walnut')
    # Soft daylight and thin highlights on the frames and shelf edges.
    for y in (2.05,3.27):
        area("Lampu rak",(2.52,y,2.48),(2.83,y,1.24),3.5,.12,.2)
    area('Jendela depan',(.768,1.45,1.56),(1.91,3.23,.72),79,1.27,2.13,(.814,.9,1.))
    area('Pintu',(1.88,1.365,1.54),(1.52,3.96,.46),42,.775,2.19,(.85,.912,1.))
    area('Pintu belakang',(1.42,7.564,2.05),(1.17,5.06,.94),53,1.78,1.15,(.8,.89,1.))
    area('Lampu meja makan',(1.63,4.65,1.75),(1.63,4.6,.7),5.,.416,.376)
    area('Jendela kamar',(4.27,-.11,1.87),(5.12,1.47,.71),123,.72,1.66,(.817,.925,1.))
    area('Lampu tidur',(5.552,2.758,.776),(5.741,2.925,.91),2.64,.146,.139)
    area('Lampu ranjang',(5.6,1.87,2.487),(5.84,1.42,1.15),5.5,.15,1.53)
    if fly:
        tree('Taman belakang',(.84,8.483,0),2.54,.72,72)
        box('Pagar taman',(1.41,8.93,1.5),(3,.15,3.1),'plaster',0)
        return
    # Fine fabric at each side of the bedroom glazing.
    for idx in (0,1):
        verts=[];faces=[]
        for j in range(9):
            for i in range(85):
                verts.append((3.39+idx*.954+i*.009,.275+.042*sin(i*.58+j*.071)+.005*cos(i*.92),.017+.312*j))
                if i and j:
                    k=j*85+i
                    faces.append((k-86,k-85,k,k-1))
        mesh("Tirai",verts,faces,'sheer',smooth=True)
    tree('Pohon luar',(4.29,-2.254,-.13),3.4,1.12,52)
    tree('Pohon luar',(.281,.14,-.14),2.47,.7,56)
    tree('Taman belakang',(.71,8.591,0),2.62,.65,72)
    box("Pagar taman",(1.41,8.93,1.3),(3,.15,2.61),'plaster',0)
    # Open out of the field of view of the lounge camera.
    box("Pintu utama",(1.4,1.174,1.145),(.04,.794,2.29),'walnut')
    box("Gagang pintu",(1.437,.872,1.06),(.054,.026,.341),'brass')
    box("Kusen pintu",(1.802,1.604,2.343),(.86,.116,.13),'walnut')
    box("Ambang",(1.802,1.61,2.562),(.88,.122,.315),'plaster')
    for x in (1.389,2.216):
        box("Kusen pintu",(x,1.604,1.158),(.054,.116,2.316),'walnut')
if fly:
    from elara_flight import build_flight, animate_flight
    build_flight(globals())
elif outside:street()
else:inside()
cam=add('Gardenville | Elara',bpy.data.cameras.new('Film'))
s.camera=cam
cam.data.clip_start=.03
cam.data.clip_end=180
cam.data.sensor_width=36
# Position, aim and focal length are all animated in world space.
shots=[
    ((-12.7,-14.26,.19),(-7.24,-13.08,-1.09),(.11,-2.54,-.39),(1.1,-2.41,-.33),27,29),
    ((-2.17,-9.31,-1.55),(-1.795,-.51,-1.51),(-.43,-.12,-1.02),(-1.79,.5,-1.54),26,24),
    ((.567,2.47,1.13),(.54,3.841,1.18),(2.43,2.99,.984),(2.3,2.627,.952),16.8,18.5),
    ((.783,3.133,1.227),(1.952,3.244,1.28),(1.571,5.48,1.081),(1.296,5.64,1.207),17.5,18.3),
    ((3.668,3.515,1.32),(3.628,2.602,1.234),(5.18,1.7,1.06),(5.42,1.5,1.12),19,22)
]
def frame(index,u):
    a,b,c,d,f,g=shots[index]
    t=u*.45+.55*u*u*(3.-2.*u)
    cam.location=Vector(a).lerp(Vector(b),t)
    look(cam,Vector(c).lerp(Vector(d),t))
    cam.data.lens=f+(g-f)*t
    if outside:
        cam.data.shift_y=.004
        slide=min(1.,max(0.,(t-.48)/.423)) if index==1 else 0.
        angle=1.46*(slide*slide*(3.-2.*slide))
        for ob,origin in hinged:
            hinge=Vector((-2.205,0,0))
            ob.rotation_euler.z=angle
            ob.location=hinge+ob.rotation_euler.to_matrix()@(origin-hinge)

hinged=[(o,o.location.copy()) for o in s.objects if o.get('entry')]
first,last=(0,2) if outside else (2,5)
frame(first,.12)
print('Built',s.name,len(s.objects),len(hinged),flush=True)
counts=[66,82,66,60,54]
if fly:
    animate_flight(globals())
elif mode=='gallery':
    assert not outside
    s.render.resolution_x,s.render.resolution_y=1440,1080
    s.cycles.samples=28
    s.cycles.denoising_prefilter='ACCURATE'
    s.cycles.use_adaptive_sampling=True
    s.cycles.adaptive_threshold=.028
    for index,ratio,room in [(2,.51,'keluarga'),(3,.44,'makan'),(4,.079,'kamar')]:
        frame(index,ratio)
        s.render.filepath=str(stage/('elara-'+room+'.png'))
        bpy.ops.render.render(write_still=True)
elif mode=='save':
    k=1
    names=['Jalan utama','Teras','Ruang keluarga','Meja makan','Kamar tidur']
    for index in range(first,last):
        s.timeline_markers.new(names[index],frame=k)
        for i in range(counts[index]):
            frame(index,i/(counts[index]-1))
            for ob in [cam]+[o for o,_ in hinged]:
                for key in ('location','rotation_euler'):
                    ob.keyframe_insert(data_path=key,frame=k)
            cam.data.keyframe_insert(data_path='lens',frame=k)
            k+=1
    s.frame_start=1
    s.frame_end=k-1
    s.frame_set(1)
    s.cycles.samples=64
    s.render.filepath='//render/'+side+'-'
    for screen in bpy.data.screens:
        for panel in screen.areas:
            if panel.type=='VIEW_3D':
                panel.spaces.active.region_3d.view_perspective='CAMERA'
    path=root/'assets/model'/('Elara-Gardenville-'+('Eksterior' if outside else 'Interior')+'.blend')
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
else:
    for index in range(first,last):
        if mode=='preview':timeline=[(i,u) for i,u in enumerate([.03,.63,.98])]
        else:
            if len(args)>2 and index!=int(args[2]):continue
            count=counts[index]
            timeline=[(i,i/(count-1)) for i in range(count)]
        for i,u in timeline:
            if mode=='hd' and index==0 and i<10:continue
            path=stage/(('test' if mode=='preview' else 'film')+str(index)+'-%04d.png'%i)
            if mode!='preview' and path.exists():continue
            frame(index,u)
            s.render.filepath=str(path)
            bpy.ops.render.render(write_still=True)
