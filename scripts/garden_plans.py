"""Illustrative rooms traced from the four Gardenville plan images, in metres."""
from pathlib import Path
import json
from interior_details import throw
DEPTH={'elara-1':9.,'calista-1':6.,'calista-2':7.,'edelweiss-1':7.,'edelweiss-2':8.,'peony-1':7.,'peony-2':7.5}
WIDTH={'elara':6,'calista':6,'edelweiss':5,'peony':7}
def build_rooms(home,level,w,box,wall,pane,door,soft,disk,plant,bed,wardrobe,media,bath,stairs,pendant,panels,prints,cabinets,faucet,burner,basin,shape):
 d=DEPTH[f'{home}-{level}']
 def slab(x,y,X,Y):
  box('Slab','grout',x,y,-.23,X,Y,-.014)
  box('Floor','tile',x,y,-.014,X,Y,0)
 def across(x,X,y):wall(x,y,X,y+.113)
 def along(x,y,Y):wall(x,y,x+.113,Y)
 def sofa(x,y,side=1):
  if home=='calista':
   # The back of this sofa faces the stairs, not a wall. The shelves
   # and print are fixed to a timber screen with a visible reverse.
   box('Loft','walnut',x+.012,y+.021,.015,x+.094,y+1.846,2.67)
   box('Loft','plaster',x+.004,y+.041,.08,x+.017,y+1.826,2.621)
   for j in range(23):
    b=y+.031+j*.08
    box('Loft','oaklight',x+.094,b,.02,x+.12,b+.042,2.669)
   prints(x+.006,y+.93,side)
  elif home=='elara':
   # Recessed backboard extends only to the end of the sofa.
   box('Loft','walnut',x+.01,y+.047,.012,2.923,y+1.84,2.536)
   box('Loft','plaster',x+.004,y+.068,.09,x+.014,y+1.818,2.513)
   prints(x+.006,y+.93,side)
  elif home=='peony':
   prints(.113,y+.93,side)
  # Leave clearance for the deepest inward fold along the upholstered front.
  throw(x+.054*side,y+1.458,side,.501,.63,shape)
  def pad(mat,a,b,z,A,B,Z):
   x1,x2=sorted([x+side*a,x+side*A])
   soft('Pillow' if mat in ('olive','clay') else 'Sofa',mat,x1,y+b,z,x2,y+B,Z,.066)
  pad('walnut',.054,.083,.003,.765,1.777,.175)
  pad('wool',0,0,.1,.822,1.86,.312)
  pad('sand',0,0,.24,.236,1.86,.813)
  for a in (0,1.712):pad('wool',0,a,.25,.817,a+.145,.617)
  for a in (.16,.93):
   pad('cream',.17,a,.301,.819,a+.75,.484)
   pad('cream',.14,a,.468,.342,a+.76,.86)
  pad('olive',.32,.213,.462,.539,.613,.854)
  pad('clay',.32,1.247,.462,.53,1.645,.825)
  u=x+side*1.49
  box('Carpet','rug',u-.687,y+.069,.001,u+.651,y+1.8,.019)
  disk('Coffee table','leather',u,y+.94,.025,.312,.176)
  disk('Coffee table','walnut',u,y+.94,.335,.052,.359)
  plant(u,y+.964,.388,.51)
  box('Books','clay',u-.123,y+.675,.391,u+.106,y+.828,.416)
 def dining(x,y,small=False,flip=False):
  pendant(x,y)
  def point(a,b):return (x+b,y+a) if flip else (x+a,y+b)
  a,b=point(.71,.359)
  if small:disk('Dining table','oaklight',x,y,.732,.067,.521)
  else:soft('Dining table','oaklight',2*x-a,2*y-b,.732,a,b,.798)
  disk('Pedestal','walnut',x,y,.009,.731,.146)
  for i in (-1,1):
   for j in (-1,1):
    u,v=point(i*.312,j*(.48 if small else .602))
    disk('Chair','walnut',u,v,.009,.456,.096)
    soft('Chair','cream',u-.189,v-.174,.437,u+.19,v+.171,.51)
    a,b=point(.177,.041)
    p,q=point(0,j*.176)
    soft('Chair','sage',u+p-a,v+q-b,.48,u+p+a-2*x,v+q+b-2*y,.847)
    u,v=point(i*.301,j*.191)
    disk('Plates','leather',u,v,.8,.009,.133)
    disk('Plates','porcelain',u,v,.808,.019,.108)
    disk('Bowls','cream',u,v,.827,.032,.063)
  plant(x,y,.798,.48)
 def kitchen(x,y,length):
  if home not in ('peony','elara'):cabinets(x,y+.23,length)
  basin(x,y-.017,x+length,y+.575,'slate','walnut',.825,.91,x+.055,y+.05,x+.564,y+.422)
  for i in range(4):
   a=x+length*i/4.
   box('Kitchen','oaklight',a+.014,y-.022,.119,a+length/4.-.008,y,.785)
   box('Kitchen','iron',a+.057,y-.054,.717,a+.23,y-.019,.737)
  faucet(x+.29,y+.466,.91)
  box('Hob','screen',x+length-.826,y+.03,.91,x+length-.034,y+.521,.943)
  for a in [.643,.222]:burner(x+length-a,y+.243,.943,.137)
 def garden(x,y,X,Y):
  box('Courtyard','grass',x,y,.008,X,Y,.031)
  for i in range(8):plant(x+.212+(X-x-.42)*i/7,Y-.31,.031,1.2 if i%3==0 else .524,.286)
  for i in range(4):disk('Stone','porch',x+.26+i*(X-x-.52)/3,y+.36,.033,.028,.152,.125)
 def wc(x,y,X,Y):
  box('Floor tile','bath',x,y,.009,X,Y,.049)
  a=x+.31
  soft('Vanity','walnut',a-.245,Y-.533,.122,a+.234,Y-.052,.723)
  soft('Sink','porcelain',a-.24,Y-.521,.726,a+.236,Y-.07,.856)
  soft('Sink','water',a-.19,Y-.43,.857,a+.178,Y-.11,.867)
  box('Cistern','porcelain',X-.533,y+.085,.061,X-.083,y+.234,.825)
  disk('WC','porcelain',X-.307,y+.452,.06,.418,.21,.31)
  disk('WC','porch',X-.307,y+.453,.48,.012,.137,.212)
  disk('WC','ceramic',X-.307,y+.453,.493,.019,.179,.246)
  box('Rain shower','metal',X-.104,Y-.114,.082,X-.074,Y-.074,1.131)
  disk('Rain shower','metal',X-.179,Y-.185,1.104,.024,.116)
 def upperStairs(x,start,end,landing,edge):
  # Stop the guard before the side exit, leaving a level landing at the top.
  # A closed stringer and a sill below the steps hide the void to the lower floor.
  stop=end-landing
  count=round((stop-start)/.232)
  depth=(stop-start)/count
  rise=1.29/count
  for j in range(count):
   a=start+j*depth
   h=-1.29+rise*j
   box('Stairs','walnut',x,a,h-rise,x+.895,a+depth,h-.032)
   box('Treads','oaklight',x,a-.012,h-.032,x+.895,a+depth,h)
   if j%2==0:
    u=x+.016 if edge>0 else x+.875
    box('Step light','light',u,a+.041,h+.092,u+.005,a+depth-.04,h+.109)
  if landing:box('Landing','oaklight',x,stop,-.16,x+.895,end,0)
  a=x if edge<0 else x+.86
  box('Handrail','walnut',a,start,.812,a+.043,stop,.856)
  for j in range(5):
   b=start+.015+(stop-start-.055)*j/4
   box('Spindle','iron',a+.007,b,0,a+.035,b+.026,.82)
  for a in (x,x+.882):
   box('Stairwell','plaster',a,start,-1.57,a+.017,end,0)
  if edge>0:
   # Close the gap between the bathroom wall and the first riser at Edelweiss.
   box('Stairwell','plaster',.118,1.829,-1.57,.982,start,0)
   box('Stringer','walnut',.118,1.829,-.027,.982,start,.035)
   box('Stringer','walnut',.118,start,-.028,x+.022,end,.017)
  box('Stairwell','plaster',x,start-.018,-1.57,x+.895,start,0)
  box('Stairwell','plaster',x,start,-1.6,x+.895,stop,-1.57)
 if home=='elara':
  slab(0,1.55,3,9);slab(3,0,6,9)
  along(0,1.55,9);along(5.879,0,9);across(.113,5.88,8.88)
  along(2.92,0,3.11);along(2.92,5.93,8.91)
  across(3,3.92,0);pane(3.92,.011,4.62);across(4.62,5.9,0)
  pane(.113,1.55,1.38);across(2.22,2.94,1.55)
  door(1.4,1.619,.99);door(3,3.11,-1.24);door(3,5.98,1.25)
  bed(1.69,True,'sand');bed(7.54,True,'olive')
  wardrobe(4.76,3.38,1.086);wardrobe(4.71,6.14,1.08)
  across(4,5.9,3.91);across(4,5.9,5.92);along(4,4,5.15)
  wc(4.12,4.04,5.86,5.91);door(4.06,5.83,-.54,.649)
  media(.326,2.66);sofa(2.836,1.844,-1);dining(1.62,4.673)
  kitchen(.141,7.08,1.78)
  box('Counter','walnut',.138,6.052,.04,.699,7.06,.825)
  box('Worktop','slate',.138,6.052,.825,.718,7.062,.91)
  for j in range(2):
   a=6.07+j*.486
   box('Kitchen','oaklight',.699,a,.119,.716,a+.47,.785)
   box('Kitchen','iron',.715,a+.127,.717,.741,a+.338,.737)
  garden(.131,7.82,2.898,8.87);pane(.14,7.68,1.85)
  plant(.363,5.541,0,.756)
  return
 if home=='calista' and level==2:
  slab(0,0,6,2.58);slab(0,2.58,5.02,4.39);slab(0,4.39,3,5.5);slab(3,4.39,6,7)
 elif home=='edelweiss' and level==2:
  slab(0,0,5,1.78);slab(.98,1.78,5,6.49);slab(0,6.49,3,8);slab(0,6,.98,6.49)
 elif home=='peony' and level==2:
  slab(0,0,7,3.5);slab(0,3.5,6,6);slab(3,6,7,7.5)
 else:slab(0,0,w,d)
 along(0,0,d);along(w-.12,0,d);across(.113,w-.11,d-.12)
 if home=='calista':
  if level==1:
   across(.11,.687,0);across(1.56,2.24,0);pane(2.24,0,3.71);across(3.71,5.88,0)
   door(.71,.071,1.34);media(.32,1.29);sofa(2.86,.56,-1)
   dining(1.01,3.286);kitchen(.151,5.29,2.13)
   soft('Fridge','metal',2.307,5.237,0,2.853,5.862,1.216)
   along(2.944,3.52,5.89);across(3.899,5.89,3.46);along(3.899,2.03,3.49)
   door(2.98,3.519,1.22);bed(4.761,True,'sage')
   across(4.669,5.89,1.98);door(4.687,2.01,1.95,.692);wc(4.023,2.106,5.88,3.44)
   stairs(4.985,.133,.198,6,1)
   box('Treads','walnut',4.01,.148,.02,4.985,.967,.142)
   plant(.412,4.57,0,.76)
  else:
   across(.12,1.232,0);pane(1.233,0,2.664);across(2.663,5.89,0)
   along(2.96,0,2.581);along(2.96,4.387,6.93)
   across(.1,1.991,3.482);across(1.85,2.978,3.482);along(1.85,3.51,4.458)
   across(.1,1.85,4.451);pane(.13,5.4,2.94);door(3.023,3.501,2.17)
   bed(1.602,False,'leather');bed(5.75,True,'sage')
   wardrobe(.223,2.869,1.499);plant(2.299,4.057,0,.783)
   across(3.11,5.902,1.536);door(3.158,1.508,-1.33);wc(3.132,.12,5.86,1.504)
   upperStairs(4.969,2.58,4.39,.71,-1);across(3.944,5.89,4.4);door(3.071,4.511,1.44)
 if home=='edelweiss':
  if level==1:
   across(.11,1.778,0);pane(1.779,.015,3.48);across(4.321,4.88,0);door(3.49,.105,1.44)
   stairs(.151,.146,.137,10,1)
   box('Handrail','walnut',1.066,.798,.83,1.135,3.,.89)
   sofa(1.188,.99);media(4.659,1.91);dining(3.793,4.05,True)
   across(.1,1.532,2.981);along(1.42,3.84,4.949);across(.1,1.54,4.977)
   door(1.46,3.156,2.11,.663);wc(.14,3.101,1.397,4.957)
   kitchen(.153,6.289,1.898);garden(3.015,5.11,4.865,6.841);pane(3.059,4.988,4.841)
   plant(2.64,6.488,0,.944)
  else:
   across(.11,2.208,0);pane(2.21,.015,3.78);across(3.78,4.891,0)
   across(.11,1.16,1.718);along(1.986,.11,1.78);door(1.931,1.751,-1.841)
   wc(.132,.122,1.969,1.692);upperStairs(.124,3.41,5.95,.75,1)
   along(2.,1.81,2.386);along(2.,3.208,3.884);along(2.,4.754,6.48)
   across(2.071,4.891,3.481);across(.1,1.19,5.953);door(1.949,5.989,1.9)
   bed(1.514,True,'leather');bed(5.064,True,'sage')
   wardrobe(3.196,2.899,1.612);wardrobe(3.196,3.616,1.612)
   pane(2.098,6.386,4.88);along(2.88,6.49,7.916);plant(.46,7.448,0,.96)
 if home=='peony':
  if level==1:
   pane(.135,.459,1.778);across(1.779,2.502,.459);across(3.421,4.093,.459);door(2.529,.494,1.38)
   across(4.076,5.422,.012);pane(5.422,.012,6.88);along(4.044,0,3.096)
   across(5.031,6.909,3.078);door(4.185,3.069,-1.31)
   sofa(.171,.728);media(3.801,1.777);dining(2.33,3.711,False,True)
   bed(1.343,True,'leather');wardrobe(5.244,2.561,1.593)
   stairs(5.935,3.308,.148,8,1);across(5.291,6.917,5.42);along(4.437,5.443,6.934)
   wc(4.569,5.547,6.858,6.852);door(4.571,5.45,1.3,.684)
   kitchen(.136,4.79,1.83);garden(.137,5.547,2.928,6.866);pane(.136,5.404,1.897)
   plant(3.857,6.368,0,1.076)
  else:
   across(.105,1.56,.01);pane(1.56,.01,3.6);across(3.6,5.355,.01);pane(5.355,.01,6.876)
   along(4.044,.08,3.51);across(.1,3.105,3.455);across(5.027,6.917,3.455)
   door(3.186,3.454,-1.31);door(4.206,3.454,-1.25)
   bed(1.547,False,'leather');bed(1.547,True,'olive');media(3.744,1.644);wardrobe(1.068,2.865,1.934)
   wc(.139,3.592,2.002,5.866);along(2.014,3.572,5.92)
   across(.132,1.211,5.919);pane(2.121,5.912,3.006);door(1.271,5.957,-1.14,.682)
   upperStairs(5.961,3.58,6,0,-1);across(3.055,3.984,5.94);along(4.844,5.985,7.386)
   plant(3.636,6.854,0,.863);plant(2.509,4.791,0,.743)

if __name__=='__main__':
 from flora_interiors import furnish
 tmp=Path('.astro/site-tests/flora')
 palette=json.loads((tmp/'model.json').read_text())[0]
 for key in [*DEPTH,'flora-1','flora-2']:
  home,level=key.split('-')
  objects=[]
  def shape(name,material,v,polygons):
   triangles=[[poly[0],poly[j],poly[j+1]] for poly in polygons for j in range(1,len(poly)-1)]
   objects.append([name,material,v,triangles])
  def box(name,mat,x,y,z,X,Y,Z):
   shape(name,mat,[(a,b,c) for c in(z,Z) for b in(y,Y) for a in(x,X)],
      [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)])
  furnish(int(level),box,shape,home)
  # Integrate simplified Blender objects into the floor mesh, including contact shadows.
  def dressing(asset,x,y,z,scale=1):
   for group,points,faces in json.loads((tmp/(asset+'.json')).read_text()):
    material={'chrome':'metal','black alu':'iron','black plastic':'screen','ceramic':'porcelain',
       'glass':'slate','brushed  aluminium':'metal','latteart':'leather','plastic red':'sage',
       'vase':'ceramic','vase soil':'soil','leaves_mat':'leaf4','needle_3_mat':'leaf3','needle_4_mat':'leaf1'}.get(group,'slate')
    shape('Dressing',material,[(x+a*scale,y+b*scale,z+c*scale) for a,b,c in points],faces)
  if level=='1':
   kitchen={'elara':(.958,7.339,.91),'calista':(1.106,5.55,.91),'peony':(.936,5.06,.91),'edelweiss':(1.005,6.54,.91),'flora':(.907,6.66,.907)}
   dressing('espresso',*kitchen[home])
   if home=='flora':
    dressing('vase',.587,3.788,0,1.27)
   elif home=='peony':dressing('vase',.448,2.906,0,.95)
  width=WIDTH.get(home,7)
  # The capital and the small shadow gap run along the top of each full wall.
  for name,mat,v,f in list(objects):
   if name!='Walls':continue
   x,y,z=v[0];X,Y,Z=v[-1]
   if Z<1.21 or max(X-x,Y-y)<.52:continue
   box('Loft','plaster',max(.005,x-.087),max(.005,y-.087),2.565,min(width-.005,X+.087),Y+.087,2.61)
   box('Loft','light',max(.005,x-.071),max(.005,y-.071),2.613,min(width-.005,X+.071),Y+.071,2.628)
  if home=='flora': key='floor'+level
  (tmp/(key+'.json')).write_text(json.dumps([palette,objects]))

