"""Bake local BlenderKit objects to small material groups used within the furnished scenes."""
from pathlib import Path
import bpy, numpy as np, json
root=Path.home()/'blenderkit_data'/'models'
stage=Path('.astro/site-tests/flora')
stage.mkdir(exist_ok=True,parents=True)
def export(prefix,key,budget):
 path=next(root.glob(prefix+'*/*.blend'))
 bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
 objects=[]
 for ob in list(bpy.context.scene.objects):
  if ob.type!='MESH' or ob.hide_render or 'logo' in ob.name.lower():continue
  ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
  mesh=bpy.data.meshes.new_from_object(ev)
  if not mesh.polygons:continue
  mesh.transform(ev.matrix_world)
  copy=bpy.data.objects.new('part',mesh)
  bpy.context.collection.objects.link(copy)
  mesh.calc_loop_triangles()
  objects.append((copy,len(mesh.loop_triangles),ob.name))
 total=sum(count for _,count,_ in objects)
 groups={}
 for obj,count,name in objects:
  dst=max(42,round(budget*count/total))
  if dst<count:
   mod=obj.modifiers.new('lod','DECIMATE')
   mod.ratio=dst/count
   mod.use_collapse_triangulate=True
  mesh=obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
  mesh.calc_loop_triangles()
  points=np.array([list(v.co) for v in mesh.vertices])
  if not len(points):continue
  for f in mesh.loop_triangles:
   material=mesh.materials[f.material_index] if f.material_index<len(mesh.materials) else None
   mat=material.name.lower().split('.')[0] if material else name.lower()
   if 'logo' in mat:continue
   groups.setdefault(mat,[]).append(points[list(f.vertices)])
 output=[]
 for mat,tris in groups.items():
  v,idx=np.unique(np.round(np.array(tris).reshape(-1,3),5),axis=0,return_inverse=True)
  print(mat,len(v),np.round(v.mean(0),2),flush=True)
  output.append([mat,v.tolist(),idx.reshape(-1,3).tolist()])
 print(key,sum(len(v) for mat,v,f in output),sum(len(f) for mat,v,f in output),'verts/triangles',flush=True)
 (stage/(key+'.json')).write_text(json.dumps(output))
export('car-004','coupe',23400)
export('espresso-coffe','espresso',4600)
export('decorative-vase','vase',3900)
