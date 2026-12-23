from pathlib import Path
import numpy as np, os,sys, json
tmp=Path('.astro/site-tests/flora')
lib=(tmp/'importer/sketchup_importer').resolve()
dll=os.add_dll_directory(str(lib))
sys.path.insert(0,str(lib))
import sketchup as sk
src=Path('D:/Asset_web/UNTUK WEBSITE/3D model')
i=int(sys.argv[1])
key=['calista','edelweiss','peony','elara','flora'][i]
p=next(p for p in src.glob('*.skp') if key in p.name.lower())
model=sk.Model.from_file(str(p))
root=model.entities
print(key,model.camera.GetOrientation(),root.NumFaces(),root.NumGroups(),root.NumInstances(),flush=True)
materials={'default':[233,230,222,255]}
for m in model.materials:materials[m.name]=list(m.color)
rows=[];vectors=[];cache={}
def collect(e,tf,material,tree,layer):
 fcount=e.NumFaces()
 if fcount and fcount<4200:
  parts={}
  for f in e.faces:
   k=f.material.name if f.material else material
   vs,faces,_=f.tessfaces
   if len(faces): parts.setdefault(k,[]).append(np.asarray(vs)[np.asarray(faces)])
  for k,groups in parts.items():
   tris=np.concatenate(groups).reshape(-1,3)
   w=tris@tf[:3,:3].T+tf[:3,3]
   if len(w)>0:
    rows.append((tree,layer,k,len(w),np.round(w.min(0),4).tolist(),np.round(w.max(0),4).tolist()))
    vectors.append(w.astype('f'))
 for j,g in enumerate([*e.groups,*e.instances]):
  if g.hidden or not g.layer.visible:continue
  here=g.layer.name if g.layer.name!='Layer0' else layer
  if 'furniture' in here.lower():continue
  name=g.definition.name if hasattr(g,'definition') else g.name
  child=g.definition.entities if hasattr(g,'definition') else g.entities
  mat=g.material.name if g.material else material
  if 'mobil' in name.lower() or 'car ' in name.lower():continue
  if len(tree)>140:continue
  collect(child,tf@np.array(g.transform),mat,tree+'/'+str(j)+name[:12],here)
collect(root,np.eye(4),'default','','')
print(len(rows),sum(r[3] for r in rows),flush=True)
(tmp/(key+'-raw.json')).write_text(json.dumps([materials,rows]))
np.save(tmp/(key+'-raw.npy'),np.concatenate(vectors))
model.close()
