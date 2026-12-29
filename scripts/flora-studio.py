"""Run on the prepared Flora ground floor in Blender, from MCP or the batch exporter.
All distances in metres. Does not modify the web mesh or import external assets.
"""
import bpy
from mathutils import Vector
from math import radians, sin, cos, pi

scene = bpy.context.scene
assert scene.get("source") == "Gardenville / Flora / floor1.json"
scene.render.engine = "CYCLES"
scene.render.resolution_x, scene.render.resolution_y = 1600, 1200
scene.render.resolution_percentage = 100
scene.cycles.samples = 64
scene.cycles.max_bounces = 9
scene.cycles.diffuse_bounces = 5
scene.cycles.use_denoising = True
scene.cycles.sample_clamp_indirect = 8
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -0.28
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (.72, .85, 1., 1.)
bg.inputs[1].default_value = .5

for ob in list(scene.objects):
    if ob.get("studio"):
        bpy.data.objects.remove(ob, do_unlink=True)

def new(name, data, at):
    ob = bpy.data.objects.new(name, data)
    scene.collection.objects.link(ob)
    ob.location = at
    ob['studio'] = True
    return ob

def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat('-Z','Y').to_euler()

def camera(name, at, target, focal, shift):
    cam = new(name, bpy.data.cameras.new(name), at)
    cam.data.lens = focal
    cam.data.shift_y = shift
    cam.data.clip_start = .025
    aim(cam, target)
    return cam

def panel(name, at, target, w, h, power, color):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = power
    data.color = color
    data.shape = 'RECTANGLE'
    data.size, data.size_y = w, h
    ob = new(name, data, at)
    aim(ob, target)
    return ob

def finish(key, tint, profile):
    name = "Flora | " + key + " | " + profile
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    def node(kind,x,y):
        n = nodes.new('ShaderNode' + kind)
        n.location = (x,y)
        return n
    def link(source, dest):
        mat.node_tree.links.new(source, dest)
    out = node('OutputMaterial', 540, 0)
    if key == 'glass':
        link(node("BsdfTransparent",280,0).outputs[0], out.inputs[0])
        return mat
    bs = node('BsdfPrincipled', 200, 80)
    link(bs.outputs[0], out.inputs[0])
    inp = bs.inputs
    tint = {'cream':'e3d6c3','wool':'c6b7a8','plaster':'eee6d9','tile':'d9cebf',
            'walnut':'775036','oaklight':'be9771','brass':'e5b478','iron':'363433',
            'rug':'a1927f', 'metal':'b9b8b5', 'screen':'151416'}.get(key, tint)
    base = tuple((int(tint[i:i+2],16)/255)**2.2 for i in (0,2,4))
    mat.diffuse_color = (*base,1)
    inp['Base Color'].default_value = (*base,1)
    inp['Roughness'].default_value = .51
    if key=='screen':
        inp['Specular IOR Level'].default_value = .18
        inp['Roughness'].default_value = .245
        inp['Coat Weight'].default_value = .05
    if key == 'light':
        inp['Emission Color'].default_value = (1.,.583,.235,1.)
        inp['Emission Strength'].default_value = {'globe':2.2,'cove':4.3,'ring':6.7}.get(profile,4.)
        return mat
    if key in ('brass','metal','iron'):
        inp['Metallic'].default_value = .9
        inp['Roughness'].default_value = .27
    if key in ('ceramic','porcelain','stonepot','screen'):
        inp['Roughness'].default_value = .18
        inp['Coat Weight'].default_value = .31
    if key.startswith("leaf"):
        inp['Roughness'].default_value = .37
        inp['Subsurface Weight'].default_value = .07
    if profile not in ('timber','cloth','stone','paint','carpet','leaves'):
        return mat
    tex = node('NewGeometry',-1080,80)
    scale = node('VectorMath',-888,80)
    scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = {'timber':(5,5,.48),'cloth':(1,1,1),
        'stone':(.69,1.,1.4),'paint':(1,1,1),'carpet':(1.45,1.,1.2),'leaves':(1,1,1)}[profile]
    link(tex.outputs['Position'],scale.inputs[0])
    a = node('TexNoise', -681, 145)
    link(scale.outputs[0],a.inputs[0])
    a.inputs['Scale'].default_value = {'timber':9,'cloth':88,'stone':2.9,'paint':7,'carpet':245,'leaves':21}[profile]
    a.inputs['Detail'].default_value = 5.
    a.inputs['Roughness'].default_value = .62
    a.inputs['Distortion'].default_value = .41 if profile=='timber' else .18
    ramp = node('ValToRGB',-385,180)
    amp = {'timber':.54,'cloth':.24,'stone':.275,'paint':.054,'carpet':.82,'leaves':.8}[profile]
    for el, pos, k in zip(ramp.color_ramp.elements,(.27,.72),(1-amp,1+amp*.7)):
        el.position = pos + (.02 if profile=='stone' else 0.)
        el.color = tuple(min(1,c*k) for c in base)+(1,)
    if profile=='stone':
        for pos, k in ((.34,.91),(.376,.58),(.39,.95),(.68,1.075)):
            ramp.color_ramp.elements.new(pos).color = tuple(c*k for c in base)+(1,)
        inp['Roughness'].default_value = .162
        inp['Coat Weight'].default_value = .22
    if profile in ('cloth','carpet'):
        inp['Sheen Weight'].default_value = .32
        inp['Roughness'].default_value = .84
    if profile=='timber':
        inp['Roughness'].default_value = .38
    if profile=='paint':
        inp['Roughness'].default_value = .78
    link(a.outputs[0],ramp.inputs[0])
    link(ramp.outputs[0],inp['Base Color'])
    b = node('TexNoise',-681,-218)
    link(scale.outputs[0],b.inputs[0])
    b.inputs['Scale'].default_value = {'cloth':520,'timber':45,'paint':280,'carpet':370,'stone':133,'leaves':240}[profile]
    b.inputs['Detail'].default_value = 2
    bump = node('Bump', -111,-234)
    bump.inputs['Strength'].default_value = {'cloth':.57,'timber':.32,'paint':.18,'carpet':.73,'stone':.10,'leaves':.32}[profile]
    bump.inputs['Distance'].default_value = .0013
    link(b.outputs[0],bump.inputs['Height'])
    link(bump.outputs[0],inp['Normal'])
    return mat

mats = {}
for ob in scene.objects:
    if 'finish' not in ob:
        continue
    key, kind = ob['finish'], ob['kind']
    if kind == "Doors" and not ob.get("adjusted"):
        # The cutaway expands the whole panel. The handle stays a metre above the floor.
        if key == 'brass':
            ob.location.z -= 1.02
        elif key == 'walnut':
            for vert in ob.data.vertices:
                vert.co.z = min(vert.co.z,2.30)
        ob['adjusted'] = True
    if kind == "Cutlery":
        ob.hide_render = True
    profile = 'plain'
    if key in ('walnut','laminate','oaklight'):
        profile = 'timber'
    if key in ('plaster','sand','wool'):
        profile = 'paint'
    if key.startswith('leaf'):
        profile = 'leaves'
    if key == 'rug':
        profile = 'carpet'
    if key == 'tile' or kind == 'Worktop':
        profile = 'stone'
    if kind in ('Upholstery', 'Throw', 'Tartan','Curtains') or key=='linenfold':
        profile = 'cloth'
    if key == 'light':
        mid=sum(p[2] for p in ob.bound_box)*.125
        profile='globe' if 1.24<mid<1.54 else 'ring' if 1.74<mid<2.1 else 'cove'
    if (key,profile) not in mats:
        mats[key,profile] = finish(key,ob['tint'],profile)
    ob.data.materials.clear()
    ob.data.materials.append(mats[key,profile])
    if kind in ('Upholstery','Throw','Tartan','Turned oak','Tableware','Garden pot','Pottery','Cups','Curtains'):
        for poly in ob.data.polygons:
            poly.use_smooth = True
    if len(ob.data.vertices)==8 and key not in ('light','glass') and kind not in ('Walls','Floor','Section line'):
        bevel = ob.modifiers.get("Soft edge") or ob.modifiers.new("Soft edge",'BEVEL')
        bevel.width = .0025
        bevel.segments = 3
        bevel.harden_normals = True

def plane(name, verts, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(0,1,2,3)])
    mesh.materials.append(mat)
    return new(name,mesh,(0,0,0))

plane('Plafon',[(0,.48,2.72),(0,7.12,2.72),(7,7.12,2.72),(7,.48,2.72)],mats['plaster','paint'])
plane('Teras', [(-6,-12,-.13),(14,-12,-.13),(14,.1,-.13),(-6,.1,-.13)],mats['tile','stone'])
sky = (.81,.91,1.)
gold = (1.,.68,.401)
panel('Cahaya jendela', (1.16,.36,1.56),(2.2,3.2,.81),1.66,2.32,88,sky)
panel('Pintu depan', (2.90,.31,1.6),(2.3,4.,.5),.84,2.32,52,sky)
panel('Taman belakang', (3.63,5.88,2.33),(1.8,3.1,.68),2.28,1.78,77,sky)
panel('Cahaya ruang makan', (1.85,4.19,1.88),(1.85,4.19,.46),.71,.48,6,gold)
panel('Cahaya dapur', (1.28,6.61,1.524),(1.28,6.58,.83),1.98,.034,5,gold)
for y in (1.06,2.98,5.09):
    panel('Lampu dinding',(.59,y,2.675),(.15,y,1.55),.14,.14,4.4,gold)
panel('Lampu ruang keluarga',(2.4,2.,2.68),(2.7,1.6,.1),.79,.78,6,gold)
sun = bpy.data.lights.new('Matahari','SUN')
sun.energy = 1.75
sun.angle = radians(6.)
sun.color = (1.,.856,.664)
aim(new('Matahari',sun,(-2,-6,4)),(1,1,0))
scene.camera = camera("Ruang makan",(3.69,3.04,1.30),(1.17,4.60,1.30),20.,-.022)
camera('Ruang keluarga',(2.58,5.44,1.37),(1.78,1.88,1.37),21.,.021)

# Trim and accessories are separate from the simplified real-time floor.
def detail(name, center, size, mat, radius=.002):
    x,y,z = [k*.5 for k in size]
    verts = [(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),
             (-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    mesh.materials.append(mat)
    ob = new(name,mesh,center)
    if radius:
        b = ob.modifiers.new('Radius','BEVEL')
        b.width = radius
        b.segments = 3
        b.harden_normals = True
    return ob

def lathe(name, at, profile, mat):
    mesh = bpy.data.meshes.new(name)
    count = 64
    verts = [(r*cos(i*2*pi/count),r*sin(i*2*pi/count),z) for r,z in profile for i in range(count)]
    faces = []
    for j in range(len(profile)-1):
        for i in range(count):
            a = j*count+i
            b = j*count+(i+1)%count
            faces.append((a,b,b+count,a+count))
    mesh.from_pydata(verts,[],faces)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(mat)
    return new(name,mesh,at)

wood = mats['walnut','timber']
brass = mats['brass','plain']
charcoal = mats['iron','plain']
linen = mats['cream','cloth']
paint = mats['plaster','paint']
detail("Siku kabinet",(.172,5.90,2.075),(.045,1.4,1.071),mats['wool','paint'])
detail("Kabinet dapur",(.394,5.816,2.08),(.444,1.47,1.056),wood)
for i in range(3):
    detail("Pintu kabinet",(.627,5.321+i*.491,2.082),(.025,.483,1.052),mats['wool','paint'])
    detail("Tarikan",(.642,5.321+i*.491,1.58),(.009,.454,.011),brass)
detail("Ambalan",(.45,4.842,1.947),(.61,.696,.046),wood)
detail("Panel samping",(.437,5.205,1.94),(.59,.034,1.356),wood)
detail("Penyekat",(.435,4.492,1.287),(.59,.031,2.57),wood)
detail("Penyekat atas",(.45,4.842,2.568),(.61,.696,.046),wood)
detail("Lampu ambalan",(.68,4.831,2.537),(.034,.634,.018),mats['light','cove'])
detail("Lampu meja kerja",(.59,5.912,1.542),(.023,1.24,.015),mats['light','cove'])
panel('Cahaya wastafel',(.58,5.84,1.51),(.282,5.84,.96),.058,1.13,3.5,gold)
for i, (y,w,h) in enumerate([(4.72,.09,.26),(4.96,.073,.146)]):
    lathe("Keramik",(.49,y,1.97),[(.001,0),(.62*w,0),(w,h*.23),(.98*w,h*.49),(.42*w,h*.78),(.4*w,h),(.32*w,h),(.32*w,h*.66),(.001,h*.2)],charcoal if i else linen)
detail("List kayu",(.153,3.91,.054),(.027,1.15,.108),wood)
detail("List plafon",(.166,3.845,2.656),(.05,1.51,.127),paint)
detail("Ambang", (2.87,.557,2.53),(1.02,.127,.38),paint)
for x in (2.386,3.367):
    detail("Kusen",(x,.62,1.173),(.056,.17,2.346),wood)
detail("Kusen atas",(2.87,.62,2.339),(1.036,.17,.061),wood)
for i in range(2):
    board = detail("Talenan",(.37+i*.23,6.888-i*.031,1.064-i*.03),(.226,.028,.318-i*.056),wood if i==0 else mats['oaklight','timber'],.012)
    board.rotation_euler[0] = -.101
detail("Gagang talenan",(.37,6.918,1.237),(.054,.022,.13),wood)
for i in range(2):
    lathe("Bumbu",(.893+i*.097,6.835,.908),[(.001,0),(.041,.001),(.043,.011),(.043,.143),(.039,.148),(.001,.148)],linen)
    lathe("Tutup",(.893+i*.097,6.835,1.054),[(.001,0),(.044,0),(.043,.012),(.001,.012)],wood)
for i in range(3):
    detail("Panel kayu",(.155,3.795+.29*i,1.375),(.036,.288,2.36),mats['oaklight','timber'])
detail("Bingkai",(.191,3.992,1.468),(.051,.651,.901),wood)
detail("Kanvas",(.219,3.992,1.468),(.011,.618,.866),linen)
for i,(y,z,r,mat) in enumerate([(3.933,1.58,.182,mats['leather','plain']),(4.028,1.353,.187,mats['wool','paint']),(4.026,1.308,.143,wood)]):
    medallion = lathe("Relief",(.226+.003*i,y,z),[(.0001,0),(r,0),(r,.002),(.0001,.002)],mat)
    medallion.rotation_euler[1] = pi/2
for x in (1.49,2.225):
    for y in (3.942,4.438):
        lathe("Lis piring",(x,y,.836),[(.113,-.002),(.118,-.001),(.118,0),(.114,0)],brass)
        lathe("Lis mangkuk",(x,y,.861),[(.071,-.001),(.074,0),(.074,.001),(.071,.001)],brass)
lathe("Nampan",(1.85,4.192,.815),[(.001,0),(.158,0),(.161,.022),(.157,.023),(.151,.006),(.001,.006)],brass)
for i in range(2):
    x,y = (1.755,4.121) if i else (1.97,4.209)
    lathe("Lilin",(x,y,.821),[(.001,0),(.034,0),(.034,.066),(.031,.066),(.031,.053),(.001,.053)],charcoal)
    lathe("Lilin putih",(x,y,.875),[(.001,0),(.031,0),(.03,.002),(.001,.002)],linen)
    lathe("Sumbu",(x,y,.875),[(.001,0),(.001,.01)],charcoal)

for x in (1.49,2.225):
    for y,sign in ((3.942,1),(4.438,-1)):
        for side in (1,-1):
            at=x+sign*side*.14
            detail("Sendok garpu",(at,y-.032*sign,.824),(.012,.124,.004),mats['metal','plain'],.0018)
            if side==-1:
                detail("Garpu",(at,y+.039*sign,.825),(.019,.028,.004),mats['metal','plain'])
                for j in range(4):
                    detail("Gigi garpu",(at+(j-1.5)*.005,y+.069*sign,.826),(.0023,.035,.002),mats['metal','plain'],.0007)
            else:
                detail("Pisau",(at-.004*sign,y+.063*sign,.824),(.019,.071,.002),mats['metal','plain'],.00085)
if scene.get("facade"):
    exterior = finish('facade','ffffff','plain')
    nodes = exterior.node_tree.nodes
    img = nodes.new('ShaderNodeTexImage')
    img.image = bpy.data.images[scene['facade']]
    emission = nodes.new('ShaderNodeEmission')
    emission.inputs[1].default_value = 2.7
    exterior.node_tree.links.new(img.outputs[0],emission.inputs[0])
    exterior.node_tree.links.new(emission.outputs[0],nodes.get('Material Output').inputs[0])
    street = plane('Gardenville',[(-11,-8,-1.79),(9,-8,-1.79),(9,-8,9.31),(-11,-8,9.31)],exterior)
    street.visible_shadow = False
    street.visible_diffuse = False
    uv = street.data.uv_layers.new()
    for loop,xy in zip(uv.data,((1,0),(0,0),(0,1),(1,1))):
        loop.uv = xy
bpy.context.view_layer.update()
print('Flora studio', len(scene.objects),len(mats),scene.camera.name)
