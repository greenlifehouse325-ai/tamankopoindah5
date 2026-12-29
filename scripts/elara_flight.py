"""Continuous Gardenville fly-through. Metres, 24fps. Uses the same import as elara-film.py."""
import bpy
import json
from math import sin,cos,pi,radians
from mathutils import Vector
from random import Random

def build_flight(api):
    box,mesh,lathe,area,finish=[api[k] for k in ('box','mesh','lathe','area','finish')]
    mats,cache,scene=api['mats'],api['cache'],api['s']
    rng=Random(212)
    rand=rng.uniform
    mats['sandstone']=finish('Travertin','e0c5a0',.54,0,'tile',cache/'textures/Tex_Limestone_Wall.png')
    mats['wash']=finish('Kap lampu','fff4d7',glow=2.2)
    mats['darkwood']=finish('Kayu teras','64442d',.38,0,'wood')
    mats['door']=finish('Kayu jati','754325',.32,0,'wood')
    mats['woven']=finish('Linen terracotta','ae6342',.92,0,'cloth')
    mats['piping']=finish('Jahitan gading','d9cbb5',.82,0,'cloth')
    mats['moss']=finish('Tenun zaitun','68744b',.86,0,'cloth')
    mats['pottery']=finish('Keramik bakar','805144',.43,0,'paint')
    mats['gauze']=finish('Kain tipis','f6edd9',.88,0,'cloth')
    mats['paper']=finish('Kertas','f9f2e1',.59)
    mats['edge']=finish('Pinggir batu','9d9386',.74,0,'tile',cache/'textures/Tex_Limestone_Wall_H.png')
    mats['roof']=finish('Genteng basalt','514d4a',.57,0,'roof')
    mats['drive']=finish('Batu sikat','afa498',.71,0,'tile',cache/'pavement_02.jpg')
    mats['paving']=mats['drive']
    mats['antique']=finish('Kuningan satin','c29657',.26,.85)
    mats['linenwhite']=finish('Kain katun','fff5dd',.8,0,'cloth')
    # A view into the living room through low-iron glazing, with reflected sky.
    clear=finish('Kaca teras','b8d8de',.085,.92)
    nodes=clear.node_tree.nodes
    link=clear.node_tree.links.new
    mix=nodes.new('ShaderNodeMixShader')
    trans=nodes.new('ShaderNodeBsdfTransparent')
    fres=nodes.new('ShaderNodeFresnel')
    fres.inputs[0].default_value=1.59
    link(fres.outputs[0],mix.inputs[0])
    link(trans.outputs[0],mix.inputs[1])
    link(nodes.get('Principled BSDF').outputs[0],mix.inputs[2])
    link(mix.outputs[0],nodes.get('Material Output').inputs[0])
    api['street']()
    for o in list(scene.objects):
        if o.name.startswith('/326x13/14') and abs(o.location.x)>1 and o.type=='MESH' and o.data.materials[0]==mats['glass']:
            o.data=o.data.copy()
            o.data.materials[0]=clear
        if o.name.startswith('/326x13/8') and o.type=='MESH' and o.location.length==0 and o.data.materials[0]==mats['glass']:
            o.data=o.data.copy()
            o.data.materials[0]=clear
        if o.name.startswith('Panel') and o.type=='MESH':
            o.data.materials[0]=mats['darkwood']
        if o.name.startswith('Landasan') and o.type=='MESH':
            o.data.materials[0]=mats['sandstone']
    def pot(x,y,z,r,h):
        lathe('Wadah batu',(x,y,z),[(.001,0),(.74*r,0),(.89*r,.11*h),(r,h),(.88*r,h),(.86*r,.83*h),(.001,.83*h)],'stonepot',32)
        lathe('Tanah',(x,y,z+.86*h),[(.001,0),(.9*r,0)],'soil',32)
    def foliage(x,y,z,h,number=24):
        # Tapered helicoidal leaves with folds along the midrib.
        for k in range(4):
            v=[];f=[]
            for i in range(number//4):
                a=rand(0,6.283)
                d=Vector((cos(a),sin(a),0))
                b=Vector((-sin(a),cos(a),0))
                reach=rand(.22,.74)
                height=rand(.82,1.32)
                start=Vector((x,y,z))+d*rand(.015,.08)
                j=len(v)
                for q in range(13):
                    u=q/12.
                    pos=start+h*(d*(u**1.56)*reach+Vector((0,0,height*u-.81*u**3*reach)))
                    w=h*(.001+.073*sin(u*pi)**.79)
                    for side in (-1,0,1):
                        v.append(pos+b*w*side+Vector((0,0,w*(-abs(side)*.41+.27*sin(u*7)*side))))
                    if q:
                        n=j+3*q
                        f.extend([(n-3,n-2,n+1,n),(n-2,n-1,n+2,n+1)])
            mesh('Daun tropis',v,f,'leaf'+str(1+k),smooth=True)

    # Ground cover at the foot of the low walls, with a staggered planting rhythm.
    for k in range(-2,4):
        x=k*6.
        pot(x-2.636,-.873,-2.995,.174,.381)
        foliage(x-2.636,-.873,-2.705,rand(.84,1.15),28)
        # A recessed linear drain and small metal grating along each forecourt.
        box('Kanal',(x-.419,-7.103,-3.469),(4.971,.126,.021),'iron',0)
        api['batch']('Kisi pembuangan',[(x-2.85+i*.061,-7.105,-3.456,.043,.117,.009) for i in range(81)],'edge')
        for q in range(7):
            foliage(x+rand(2.31,2.68),-2.42-q*.495,-3.32,rand(.258,.548),20)
        for q in range(9):
            foliage(x+rand(2.64,2.773),-2.21-q*.422,-3.32,rand(.38,.873),16)
        if k!=0:
            # Warm sheer curtains on neighbouring lots catch grazing light.
            v=[];f=[]
            for j in range(89):
                h=j/88
                for i in range(2):
                    v.append((x+.149+h*1.069,-1.626+.034*sin(h*53+k),-2.932+2.31*i))
                if j:f.append((2*j-2,2*j,2*j+1,2*j-1))
            mesh('Kain lipit',v,f,'gauze',smooth=True)
        # Recessed light and slim letter slot on the party wall.
        box('Profil hitam',(x+1.739,-1.84,-1.43),(.31,.047,.062),'iron')
        box('Celah surat',(x+1.739,-1.866,-1.43),(.262,.018,.024),'black')
        for y in (-6.799,-3.51):
            box('Patok taman',(x+2.31,y,-3.115),(.065,.065,.468),'iron')
            box('Lampu taman',(x+2.31,y,-2.908),(.066,.066,.048),'wash')
            box('Tutup',(x+2.31,y,-2.861),(.069,.069,.046),'iron')
        for zz in (-1.051,-1.529,-2.035,-2.52):
            box('Nat batu',(x+1.901,-1.824,zz),(.552,.005,.006),'walnut')
        for xx in (-2.47,-.52):
            lathe('Bingkai lampu',(xx+x,-.84,.134),[(.059,0),(.071,0),(.075,.009)],'iron',32)

    for x in (-10.45,7.55,19.55):
        lathe('Tiang lampu',(x,-8.62,-3.48),[(.135,0),(.103,.18),(.067,.21),(.042,4.72),(.005,4.73)],'iron',32)
        box('Lengan',(x,-9.084,1.197),(.102,.981,.068),'iron')
        box('Kap',(x,-9.422,1.178),(.298,.679,.058),'iron')
        box('Lampu',(x,-9.422,1.146),(.246,.589,.023),'wash')
    # Hardware, edge band, weather seal and inset glass.
    # Keep the thresholds clear of the handrail throughout the opening.
    box('Gagang balik',(-1.466,.094,-1.794),(.025,.036,.469),'antique',.007)['entry']=True
    for z in (-1.98,-1.616):
        box('Penyangga',(-1.466,.069,z),(.025,.061,.031),'antique')['entry']=True
    for z in (-2.64,-1.777,-.879):
        lathe('Engsel',(-2.201,-.006,z),[(.018,0),(.018,.139)],'antique',24)
    for z in (-1.582,-2.003):
        box('Dudukan',(-1.468,-.026,z),(.032,.054,.03),'antique')['entry']=True
    for x in (-2.206,-1.378):
        box('Seal',(x,.047,-1.769),(.009,.023,2.397),'black')
    for x in (-2.143,-1.54):
        box('Sisipan',(x,-.006,-1.767),(.005,.006,2.346),'antique')['entry']=True
    # The layout source is viewed from the garden, the elevation from the street.
    previous=set(scene.objects)
    api['objects']=json.loads((cache/'elara-1.json').read_text())[1]
    api['inside']()
    # Saucer foot, a fine rim, and loop handles catch light while approaching the table.
    def curve(name,points,radius,material,cyclic=False):
        data=bpy.data.curves.new(name,'CURVE')
        data.dimensions='3D';data.bevel_depth=radius;data.bevel_resolution=2
        spline=data.splines.new('POLY')
        spline.points.add(len(points)-1)
        for q,p in zip(spline.points,points):q.co=(*p,1.)
        spline.use_cyclic_u=cyclic
        data.materials.append(mats[material])
        api['add'](name,data)
    for x,y,e in [(1.119,4.531,-1),(2.073,4.776,1),(1.543,2.692,1)]:
        z=.844 if y>4 else .434
        curve('Gagang keramik',[(x+e*(.043+.031*sin(pi*i/16)),y,z+.031*cos(pi*i/16)) for i in range(17)],.0047,'stonepot')
        lathe('Tepi cangkir',(x,y,z+.048),[(.041,0),(.042,.001),(.046,.001),(.047,0)],'antique')
    for obj in set(scene.objects)-previous:
        if obj.name.startswith('Upholstery') and obj.type=='MESH':
            mat=obj.data.materials[0]
            if mat==mats['clay']:obj.data.materials[0]=mats['woven']
            if mat==mats['olive']:obj.data.materials[0]=mats['moss']
    # Upholstery piping, a turned wooden tray, fine trim and a ribbed vase.
    for center in [2.38,3.15]:
        points=[]
        for i in range(96):
            a=2*pi*i/96
            def squircle(d):return (1 if d>0 else -1)*abs(d)**.279
            points.append((2.345+.323*squircle(cos(a)),center+.369*squircle(sin(a)),.408))
        curve('Lis jok',points,.0037,'piping',True)
    for x,y in [(1.346,2.808),(1.62,4.673)]:
        z=.398 if y<3 else .8
        lathe('Alas kayu',(x,y,z),[(.001,0),(.123,0),(.124,.014),(.119,.017),(.107,.008),(.001,.008)],'walnut')
    # Concealed joinery light against the media wall.
    for k in range(13):
        box('Lis TV',(.149,1.87+k*.029,1.36),(.034,.019,2.473),'walnut')
    area('Bias layar',(.226,2.752,.956),(.12,2.721,1.32),3.5,.57,.054)
    for k in range(4):
        box('Majalah',(.194,3.26,1.673+.034*k),(.149,.251,.028),['walnut','paper','book','paper'][k])
    # Low-angle morning fill under the covered terrace.
    area('Pantulan teras',(.65,1.68,2.36),(2.,4.,.9),32,.69,.56,(.932,.962,1.))
    area('Cahaya taman',(1.26,6.87,2.37),(1.41,4.71,.96),54,1.17,.78,(1.,.913,.82))
    for j in range(3):
        box('Bumbu',(.282,6.687+j*.122,1.017),(.089,.094,.215),'pottery',.018)
        box('Tutup',(.282,6.687+j*.122,1.137),(.09,.094,.024),'darkwood',.008)
    box('Talenan',(.211,6.894,1.163),(.025,.295,.474),'oaklight',.013)
    for i in range(11):
        foliage(.21+.238*i,8.12+rand(0,.316),.025,rand(.47,1.12),20)
    # Entry mat with two woven borders and fine seams.
    box('Keset',(1.806,1.947,.006),(.751,.49,.01),'rug',.004)
    for x in (1.469,2.142):
        box('Jahitan',(x,1.947,.0116),(.012,.474,.002),'linenwhite',0)
    # Keep the entry opening clear. The corridor wall separates the mirrored
    # lounge from the side neighbour whose facade is only seen from outside.
    box('Dinding samping',(2.987,2.378,1.35),(.088,1.54,2.7),'plaster')
    box('Ambang atas',(1.803,1.662,2.545),(.868,.12,.335),'plaster')
    for i in range(14):
        box('Fluting',(2.826,3.88+i*.047,1.40),(.022,.039,2.338),'walnut')
    # Soft sheer panel, stitched seam and gathered folds alongside the glazing.
    for x0 in (.108,1.179):
        v=[];f=[]
        for i in range(15):
            for j in range(46):
                u=j/45
                v.append((x0+.172*u+.017*sin(i*.56)*u,1.738+.04*sin(u*24+.28*sin(i*.249)),.028+i*.176))
                if i*j:
                    k=len(v)-1
                    f.append((k-47,k-46,k,k-1))
        mesh('Voile',v,f,'linenwhite',smooth=True)
    # A continuous quiet wall behind the dining table with framed artwork.
    box('Dinding',(2.976,5.05,1.349),(.099,1.83,2.70),'plaster')
    box('Bingkai seni',(2.816,5.01,1.483),(.047,.732,1.053),'walnut')
    art=finish('Lukisan','e4ddc6',.85)
    ns=art.node_tree.nodes
    img=ns.new('ShaderNodeTexImage')
    img.image=api['load_image'](cache/'textures/Tex_Art_Dining.png')
    tex=ns.new('ShaderNodeTexCoord')
    split=ns.new('ShaderNodeSeparateXYZ')
    combine=ns.new('ShaderNodeCombineXYZ')
    connect=art.node_tree.links.new
    connect(tex.outputs['Generated'],split.inputs[0])
    connect(split.outputs['Y'],combine.inputs['X'])
    connect(split.outputs['Z'],combine.inputs['Y'])
    connect(combine.outputs[0],img.inputs[0])
    connect(img.outputs[0],ns.get('Principled BSDF').inputs[0])
    box('Cetak seni',(2.787,5.01,1.483),(.021,.692,1.016),art)
    box('Lampu lukisan',(2.792,5.01,2.12),(.076,.457,.021),'antique')
    box('Cahaya lukisan',(2.792,5.01,2.105),(.068,.437,.007),'wash')
    area('Sorot',(2.784,5.014,2.092),(2.902,5.016,1.369),2.6,.06,.397)
    # Decorative oak reveals behind the picture and a shadow line above the floor.
    box('Panel makan',(2.851,5.010,1.32),(.034,1.719,2.55),'sandstone')
    box('Lis',(2.799,5.017,.064),(.028,1.81,.127),'darkwood')
    for j in range(6):
        box('Bilah',(2.818,5.47+j*.058,1.31),(.037,.039,2.58),'walnut')
    for ob in set(scene.objects)-previous:
        if ob.type=='LIGHT':
            ob.data.energy*=.68
        # Handedness correction maps the centre of the 82cm entrance exactly.
        ob.scale.x*=-1
        ob.location=(-ob.location.x,ob.location.y-1.61,ob.location.z-2.973)
        ob.rotation_euler.y*=-1
        ob.rotation_euler.z*=-1
    # No camera-facing area lights are visible in glass.
    for ob in scene.objects:
        if ob.type=='LIGHT' and ob.data.type=='AREA':
            ob.visible_glossy=False

# World-space controls: position, heading from the street normal, pitch and lens.
# Uniform cubic B-splines give continuous position, velocity and acceleration.
keys=[
    (-13.6,-14.15,2.48,47,-13,24),
    (-11.6,-13.83,1.61,43,-10,24),
    (-8.38,-13.143,.22,35,-6.5,24),
    (-5.7,-11.91,-.53,24,-5.3,25),
    (-3.44,-10.04,-1.08,13,-2.7,24.5),
    (-2.21,-7.77,-1.346,6,-1.6,23.5),
    (-1.846,-5.486,-1.48,2.8,-2.9,22.5),
    (-1.796,-3.418,-1.525,.4,-4.4,21.8),
    (-1.796,-1.81,-1.552,0,-5.2,21),
    (-1.796,-.584,-1.56,0,-5.6,20.5),
    (-1.797,.19,-1.601,-5,-6,19.5),
    (-1.761,.676,-1.666,-27,-7,18.5),
    (-1.268,.868,-1.741,-59,-7,17.5),
    (-.805,1.06,-1.769,-83,-7,17.8),
    (-.622,1.348,-1.765,-88,-7,18.6),
    (-.701,1.73,-1.727,-70,-6,18.4),
    (-.917,2.031,-1.683,-40,-6,17.5),
    (-1.26,2.042,-1.74,-16,-5.8,18),
    (-1.673,2.097,-1.75,-1,-5.7,18.6),
    (-1.834,2.156,-1.758,3,-5.8,19),
    (-1.838,2.19,-1.72,3,-6.5,19),
]
def path(t):
    i=min(17,int(t))
    a=t-i;b=1.-a
    weights=[b**3/6,(4-6*a*a+3*a**3)/6,(4-6*b*b+3*b**3)/6,a**3/6]
    return [sum(v*w for v,w in zip(axis,weights)) for axis in zip(*keys[i:i+4])]

def animate_flight(api):
    s,cam,hinged,mode=api['s'],api['cam'],api['hinged'],api['mode']
    base=api['stage']/'flight'
    base.mkdir(exist_ok=True)
    def pose(k):
        t=18.*k/431.
        x,y,z,heading,pitch,lens=path(t)
        cam.location=x,y,z
        cam.rotation_euler=(radians(90+pitch),0,-radians(heading))
        cam.data.lens=lens
        cam.data.clip_start=.014
        u=max(0.,min(1.,(t-5.7)/2.477))
        swing=-1.532*u*u*(3.-2.*u)
        for ob,origin in hinged:
            pivot=Vector((-2.205,0.,0.))
            ob.rotation_euler.z=swing
            ob.location=pivot+ob.rotation_euler.to_matrix()@(origin-pivot)
        # Simulate gradual iris adaptation under the porch.
        r=max(0.,min(1.,(t-6.6)/4.))
        s.view_settings.exposure=-.39+.13*r*r*(3.-2.*r)
    if mode=='save':
        for k in range(432):
            pose(k)
            for ob in [cam]+[ob for ob,_ in hinged]:
                for key in ('location','rotation_euler'):
                    ob.keyframe_insert(data_path=key,frame=k+1)
            cam.data.keyframe_insert(data_path='lens',frame=k+1)
            s.keyframe_insert(data_path='view_settings.exposure',frame=k+1)
        for name,t in [('Gardenville',0),('Teras',5.7),('Ambang',8.65),('Ruang keluarga',12),('Ruang makan',17)]:
            s.timeline_markers.new(name,frame=1+round(24*t))
        s.frame_start=1;s.frame_end=432
        s.frame_set(1)
        s.cycles.samples=64
        s.render.filepath='//render/Elara-'
        for screen in bpy.data.screens:
            for panel in screen.areas:
                if panel.type=='VIEW_3D':
                    panel.spaces.active.region_3d.view_perspective='CAMERA'
        bpy.ops.wm.save_as_mainfile(filepath=str(api['root']/'assets/model/Elara-Senja.blend'),compress=True)
        return
    frames=[0,48,100,155,182,201,213,232,252,289,320,344,380,410,431] if mode!='render' else range(432)
    if len(api['args'])>2:frames=[int(i) for i in api['args'][2:]]
    for k in frames:
        out=base/('%s-%04d.png'%(mode,k))
        if mode=='render' and out.exists() and out.stat().st_size>1024:continue
        pose(k)
        s.render.filepath=str(out)
        bpy.ops.render.render(write_still=True)
