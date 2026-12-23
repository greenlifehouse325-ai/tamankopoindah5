# Blender 5.1, run on the converted Flora 7 x 12 file (never overwrite the source).
import bpy, json, math, sys, random
from mathutils import Vector
from math import sin,cos,pi
from pathlib import Path
ROOT = Path.cwd()
tmp = ROOT/'.astro/site-tests/flora'
tmp.mkdir(exist_ok=True,parents=True)
rnd=random.Random(71)
scene=bpy.context.scene
# Keep the original architectural shell, entrance, roof tiles, window profiles and terraces.
colors={
 'chalk':'eae7df','limestone':'d1c4b2','smoke':'857768','iron':'353539','trim':'554f4a',
 'glass':'87a8b9','soffit':'ede2ce','roof':'4c5056','stone':'a49c93','paving':'c0b8ae',
 'lawn':'709037','border':'ded7c9','soil':'584c34','bark':'62482e','trunk':'72624a',
 'curtain':'fff0cf','light':'fff0be','umber':'70462f','oak':'976041','teak':'a86b48',
 'door':'493831','stucco':'ebe5da','metal':'696861','charcoal':'302e2b','interior':'e0ceba',
 'plinth':'837b71','linen':'fff4d8','recess':'6f5640','brass':'ceac6d',
 'leaf1':'669534','leaf2':'95b747','leaf3':'415f24','leaf4':'53792e','leaf5':'b7c754'
}
sys.path.insert(0,str(ROOT/'scripts'))
from flora_interiors import furnish, palette
colors.update(palette)
mats={}
for name,col in colors.items():
 m=bpy.data.materials.new('Flora / '+name)
 rgb=[(int(col[j:j+2],16)/255)**2.2 for j in (0,2,4)]
 m.diffuse_color=(*rgb,0.32 if name=='glass' else 1)
 mats[name]=m
def assign(obj,mat):
 obj.data.materials.clear()
 obj.data.materials.append(mats[mat])
for ob in list(scene.objects):
 if ob.type!='MESH':
  bpy.data.objects.remove(ob,do_unlink=True)
  continue
 mat=ob.material_slots[0].name if ob.material_slots else 'Default'
 name=ob.name
 vb=[ob.matrix_world@Vector(v) for v in ob.bound_box]
 x,y,z=[min(a) for a in zip(*vb)]
 X,Y,Z=[max(a) for a in zip(*vb)]
 # Remove heavy hardware & interior fittings that cannot be seen from outside.
 if ((max(X-x,Y-y,Z-z)<.31 and len(ob.data.polygons)>34) or
      (y>9.6 and max(X-x,Y-y,Z-z)<.58 and len(ob.data.polygons)>55) or
      len(ob.data.polygons)>420 or name.startswith('Component_mesh17') and y<8.1 or
      (y>9.62 and Y<14.45 and Z<7.84 and x>.23 and X<6.925 and Z-z<2.96) or
      (y>15.99 and Z-z<.15) or (y>14 and Z<6 and max(X-x,Y-y,Z-z)<.27) or
      (y>14 and z>7 and Z<8 and name.startswith('Component') and X-x<.3) or
      name=='Component.294'):
  bpy.data.objects.remove(ob,do_unlink=True)
  continue
 c='chalk'
 if 'Glass Gray' in mat or mat in ('KACA','*'):c='glass'
 elif mat in ('genteng flat',):c='roof'
 elif mat in ('LANTAI CARPORT',): c='paving'
 elif mat=='rumput': c='lawn'
 elif mat=='Material7 copy': c='umber'
 elif mat=='expose_3':c='limestone'
 elif mat in ('*14','*15','<Charcoal>','[0136_Charcoal]','[Color_009]1','kusen hitam','ABU TUA'):c='iron'
 elif 'Steel' in mat or 'Metal' in mat or 'Aluminum' in mat:c='metal'
 elif 'Gray' in mat or 'M03' in mat:c='smoke'
 elif mat in ('*13','LANTAI TERAS'):c='border'
 elif mat in ('*24','[Color_B01]'):c='metal'
 elif mat=='go vang':c='oak'
 elif y>=9.5 and Y<14.48 and Z<7.85:c='interior'
 if name=='Group.196':c='door'
 elif name in ('Group_mesh169','Group_mesh228'):c='stucco'
 elif name in ('Group_mesh167','Group_mesh171'):c='iron'
 elif name in ('Group_mesh145','Group_mesh87'):c='plinth'
 elif name=='Group_mesh234':c='iron'
 if ob.data.users>1:ob.data=ob.data.copy()
 assign(ob,c)
# Added geometry is kept in named groups in the editable file.
meshes={}
def shape(name,mat,verts,faces):
 v,f=meshes.setdefault((name,mat),([],[]))
 k=len(v)
 v.extend(verts)
 f.extend([tuple(k+i for i in face) for face in faces])
def box(name,mat,x,y,z,X,Y,Z):
 shape(name,mat,[(a,b,c) for c in(z,Z) for b in(y,Y) for a in(x,X)],
       [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)])
def branch(a,b,r1,r2,mat='bark',n=6):
 a,b=Vector(a),Vector(b)
 d=(b-a).normalized()
 u=d.orthogonal().normalized()
 v=d.cross(u).normalized()
 shape('Garden',mat,[tuple(p+(u*cos(i*2*pi/n)+v*sin(i*2*pi/n))*r) for p,r in ((a,r1),(b,r2)) for i in range(n)],
  [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)])
# Vertical timber battens, recessed facade, door, lights and reveal profiles from Flora brochure.
for left,right in ((.238,1.891),(3.562,4.743)):
 n=round((right-left)/.088)
 for i in range(n):
  X=left+i*(right-left)/n
  box('Timber screen',rnd.choice(['oak','teak','oak']),X,7.927,4.652,X+(right-left)/n-.009,7.971,7.389)
box('Window surround','iron',.23,7.405,4.533,4.817,7.97,4.652)
box('Window surround','iron',.23,7.405,7.386,4.817,7.97,7.5)
box('Window surround','iron',4.742,7.405,4.53,4.817,7.971,7.50)
box('Window surround','iron',.23,7.43,4.652,.298,7.972,7.386)
box('Canopy trim','trim',.232,7.459,4.012,6.926,7.479,4.096)
box('Eaves','trim',.225,7.058,7.90,6.934,7.188,8.062)
for x,y,z in ((2.72,7.74,7.376),(5.47,7.76,7.54),(1.91,8.02,3.974),(5.26,8.02,3.974),(2.93,9.08,3.97)):
 box('Spotlights','light',x-.065,y-.065,z-.027,x+.065,y+.065,z+.022)
box('Sconce','light',4.121,8.942,2.753,4.41,8.977,2.792)
box('Sconce','light',4.121,8.942,3.18,4.41,8.977,3.206)
box('Entrance','door',2.457,9.508,.815,3.343,9.526,3.127)
for k in range(1,9):
 z=.815+k*.255
 box('Entrance','charcoal',2.457,9.5,z,3.343,9.512,z+.008)
box('Entrance','brass',2.531,9.44,1.693,2.57,9.514,2.211)
for x in (4.02,5.67):
 box('Panel joints','smoke',x,8.96,.675,x+.017,8.977,3.98)
box('Panel joints','smoke',4,8.96,1.62,5.69,8.977,1.633)
# Sheers behind the glass and a softly lit internal wall. No invented changes to the layout.
for x,X,y,z,Z in [(1.91,3.53,8.18,4.66,7.4),(4.92,6.1,8.18,4.66,7.4),(.345,2.149,9.73,.8,3.59),(5.685,6.878,9.2,.8,3.59)]:
 for a,b in ((x,x+(X-x)*.21),(X-(X-x)*.22,X)):
  box('Sheers','curtain',a,y,z,b,y+.05,Z)
 box('Room glow','linen',max(.25,x-.32),y+1.35,z-.02,min(6.9,X+.32),y+1.4,Z+.18)
 box('Panelling','oak',x+.032,y+1.29,z,x+.12,y+1.35,Z)
# Curb, ground plane and path
box('Foundation','plinth',.078,2.55,.013,7.072,16.103,.408)
box('Curb','border',.141,2.618,.408,.183,3.995,.54)
box('Curb','border',1.062,2.618,.408,1.114,3.995,.54)
box('Curb','border',.145,2.618,.408,1.113,2.672,.54)
box('Groundcover','lawn',.22,4.055,.49,1.174,8.476,.66)
box('Groundcover','soil',.222,4.066,.425,1.175,8.47,.63)
# A little planting at the street edge and by the shared garden wall
def leaf(p,angle,rise,width,length):
 d=Vector((cos(angle),sin(angle),rise))
 t=Vector((-d.y,d.x,0))*width
 q=p+d*length*.55
 shape('Garden',rnd.choice(['leaf1','leaf2','leaf3','leaf4','leaf5']),[tuple(a) for a in (p,q-t,q+t,p+d*length-Vector((0,0,.08*length)))],[(0,1,3,2)])
for i in range(90):
 y=rnd.uniform(2.75,3.89) if i<27 else rnd.uniform(4.2,8.29)
 p=Vector((rnd.uniform(.34,.983),y,.526 if y<4 else .647))
 for j in range(7):leaf(p,rnd.random()*pi*2,rnd.uniform(.35,2.1),.033,rnd.uniform(.085,.235))
p=Vector((.62,3.42,.52))
branch(p,(.69,3.44,3.06),.069,.028,'trunk',9)
for j in range(21):
 a=j*2.4
 z=1.91+j*.058
 r=rnd.uniform(.42,.95)*(1-.32*j/21)
 p=Vector((.64,3.44,z))
 q=p+Vector((r*cos(a),r*sin(a),rnd.uniform(.62,1.03)))
 branch(p,q,.022,.006)
 for k in range(3):
  b=q+Vector((rnd.uniform(-.22,.22),rnd.uniform(-.22,.22),rnd.uniform(.06,.42)))
  branch(q,b,.008,.002)
  for h in range(13):
   pos=b+Vector((rnd.uniform(-.195,.195),rnd.uniform(-.19,.19),rnd.uniform(-.17,.18)))
   leaf(pos,rnd.random()*2*pi,rnd.uniform(-.6,1.15),rnd.uniform(.043,.085),rnd.uniform(.11,.22))
for (name,mat),(v,f) in meshes.items():
 data=bpy.data.meshes.new(name)
 data.from_pydata(v,[],f)
 data.update()
 ob=bpy.data.objects.new(name+' / '+mat,data)
 scene.collection.objects.link(ob)
 assign(ob,mat)
out=[]
for o in scene.objects:
 if o.type!='MESH':continue
 me=o.data
 me.calc_loop_triangles()
 out.append([o.name,me.materials[0].name.split(' / ')[-1],[[round(a,5) for a in (o.matrix_world@v.co)] for v in me.vertices],[list(t.vertices) for t in me.loop_triangles]])
with open(tmp/'model.json','w') as file: json.dump([colors,out],file)
print('triangles',sum(len(o[3]) for o in out),len(out))
# Keep furnished, cutaway views independently editable in Blender.
scene.name='Flora - Eksterior'
for level in [1,2]:
 meshes.clear()
 floor=bpy.data.scenes.new('Flora - Lantai '+str(level))
 furnish(level,box,shape)
 out=[]
 for (name,mat),(v,f) in meshes.items():
  data=bpy.data.meshes.new(name)
  data.from_pydata(v,[],f)
  data.update()
  ob=bpy.data.objects.new(name+' / '+mat,data)
  floor.collection.objects.link(ob)
  assign(ob,mat)
  data.calc_loop_triangles()
  out.append([ob.name,mat,v,[list(t.vertices) for t in data.loop_triangles]])
 with open(tmp/('floor'+str(level)+'.json'),'w') as file: json.dump([colors,out],file)
 print(floor.name,sum(len(o[3]) for o in out),'triangles')
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   space=area.spaces.active
   space.region_3d.view_location=(3.5,9.33,4.72)
   space.region_3d.view_rotation=Vector((-.29,.94,-.26)).to_track_quat('-Z','Y')
   space.region_3d.view_distance=19.5
   space.shading.color_type='MATERIAL'
   space.shading.show_cavity=True
   space.overlay.show_overlays=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=str(tmp/'Flora-Gardenville.blend'),compress=True)

