"""Two furnished cutaway scenes. Coordinates follow the 7 × 12 m Flora plan.
Local Y starts at the front bedroom. Positive Y points towards the indoor garden.
"""
from math import cos, sin, pi
import random
from interior_details import halo_pendant, headwall, chair_shell, media_wall, joinery, throw, window_trim, daylight_lamp

palette={
 'tile':'eee4d4','grout':'998a7c','bath':'949696','porcelain':'fffdfa',
 'plaster':'faf5eb','edge':'584938','walnut':'976846','laminate':'bb936b',
 'oaklight':'cda477','slate':'4f4a41','cream':'ede1cb','olive':'8b8a60',
 'linenbed':'fff9ed','sand':'c8ac85','rug':'b2a493','leather':'7a5236',
 'sage':'78816b','cushion':'d2c4ae','porch':'c1bfaf','screen':'232629',
 'wool':'d9c9b6','water':'b3cec7','grass':'78894a','stonepot':'908577',
 'ceramic':'f5f1e9','linenfold':'f4e4c8','book':'51493b','clay':'b86347'
}

def furnish(level,box,shape,home='flora'):
 width={'elara':6,'calista':6,'edelweiss':5}.get(home,7)
 rnd=random.Random(87)
 def wall(x,y,X,Y,h=1.22):
  box('Walls','plaster',x,y,0,X,Y,h)
  box('Section line','edge',x,y,h,X,Y,h+.026)
 def pane(x,y,X,low=.12):
  window_trim(x,y,X,low,box)
  if low>0:wall(x,y,X,y+.11,low)
  box('Window','iron',x,y,low,X,y+.1,low+.05)
  box('Window','glass',x,y+.04,low+.03,X,y+.05,1.21)
  for u in (x,(x+X)/2,X-.045):
   box('Window','iron',u,y,low,u+.042,y+.1,1.24)
  box('Window','iron',x,y,1.2,X,y+.1,1.24)
  if y<1.:
   # Soft folded side curtains, clear of the central glazing.
   for side,c in [(-1,x+.105),(1,X-.105)]:
    # Accordion folds taper gently towards the track and spread at the hem.
    fabric=[]
    for dz in (.022,.144,.63,1.205):
     for j in range(29):
      t=j/28
      off=cos(10*pi*t+.07*sin(4*dz+t))
      fabric.append((c+(t-.5)*(.244-.055*dz)+side*.016*sin(pi*dz),
                     y+.163+.043*off+.008*sin(21*t+dz),dz+.008*off))
    shape('Curtains','linenfold',fabric,[(i,i+1,i+30,i+29) for i in range(87) if i%29!=28])
   box('Loft','oaklight',x-.025,y+.08,2.54,X+.025,y+.2,2.69)
 def door(x,y,angle,w=.81):
  def p(s,t,z):return (x+s*cos(angle)-t*sin(angle),y+s*sin(angle)+t*cos(angle),z)
  shape('Doors','walnut',[p(u,v,z) for z in (.02,1.17) for v in (-.025,.025) for u in (0,w)],
    [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)])
  a,b,_=p(w-.08,0,0)
  box('Doors','brass',a-.036,b-.036,.9,a+.036,b+.036,.95)
 def upholstery(name,mat,x,y,z,X,Y,Z,r):
  # Sweep a rounded rectangle about the thinnest axis. Keep the bevel in metres
  # so a wide seat has the same soft corners as its matching armrest.
  half=[(X-x)/2,(Y-y)/2,(Z-z)/2]
  center=[(X+x)/2,(Y+y)/2,(Z+z)/2]
  k=half.index(min(half))
  u,v=(k+1)%3,(k+2)%3
  pillow=name=='Pillow' or (name=='Bed' and z>.45 and .15<X-x<.63)
  radius=min(r,half[u]*.68,half[v]*.68)
  bevel=min(half[k]*.74,radius*.86)
  verts=[];faces=[]
  def vertex(a,b,h):
   p=center[:]
   p[u]+=a;p[v]+=b;p[k]+=h
   if name=='Sofa':
    # An upholstered seat swells between the piped edges. A shallow depression
    # at each end gives the back cushions their own silhouette.
    s=a/half[u];t=b/half[v]
    roll=max(0.,1-s*s)*max(0.,1-t*t)
    seam=sin(16*s+center[1]*13+t)*sin(12*t-s*2)
    p[k]+=h*(.137*roll+.017*seam)
    p[u]+=.0045*s*cos(14*t+center[1]*16)
   if pillow:
    # Small darts and a pinched seam break up the inflated silhouette.
    U,V=a/half[u],b/half[v]
    dart=(.0055*sin(12*U+3*V)+.004*cos(15*V-U))*max(abs(U),abs(V))**3
    p[k]+=dart
    # Tuck the seams and allow the centres to stand proud of the filling.
    bulge=(1.-U*U)*(1.-V*V)
    p[k]+=h*.24*bulge
    rim=max(abs(U),abs(V))
    gather=.012*sin(26*U+V*6+center[1]*9)*cos(8*U-11*V)
    p[k]+=gather*(1.-(rim-.76)**2)*rim
    p[v]+=.0125*V*(abs(U)**3-.44)
    p[u]+=.011*U*(abs(V)**3-.46)
    if name=='Bed' and mat=='linenbed':
     # Second pillows rest at an angle against the padded headboard.
     p[2]+=(.29 if center[0]>width/2 else -.29)*a-.009
    if name=='Bed' and mat=='sage':
     p[0]+=(-1 if center[0]>width/2 else 1)*(-b*.36+a*.13)
     p[2]+=.059*a
    p[v]+=.006*cos(11*U)*V
   if name=='Pillow':
    # Let the loose cushions lean back onto the sofa instead of standing upright.
    side=-1 if home in ('elara','calista') else 1
    lean=.28 if mat=='olive' else .21
    p[0]-=side*(b*lean+a*.12)
    p[1]+=b*(.14 if mat=='olive' else -.12)
    p[2]+=a*(.094 if mat=='olive' else -.082)
   verts.append(p)
  rings=[(-.94,1),(-.78,.26),(0,0),(.78,.26),(.94,1)]
  if pillow:rings=[(-.89,1.49),(-.66,.72),(-.24,.19),(-.038,0),(.038,0),(.24,.19),(.66,.72),(.89,1.49)]
  elif name=='Sofa':rings=[(-.95,1),(-.73,.23),(-.58,.065),(-.52,.18),(-.46,.05),(.46,.05),(.52,.18),(.58,.065),(.73,.23),(.95,1)]
  for t,inset in rings:
   du,dv=half[u]-bevel*inset,half[v]-bevel*inset
   R=min(du*.84,dv*.84,radius*(1-.32*inset))
   for j,(su,sv) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
    for i in range(4):
     theta=(j+i/3)*pi/2
     a=su*(du-R)+R*cos(theta)
     b=sv*(dv-R)+R*sin(theta)
     vertex(a,b,t*half[k])
    a,b=(0,sv*dv) if j%2==0 else (su*du,0)
    if pillow:
     # Pull the seam inward slightly along the four sides.
     a*=.98;b*=.975
    vertex(a,b,t*half[k])
  n=len(verts)//len(rings)
  end=len(verts)-n
  for i in range(0,end,n):
   for j in range(n):
    a=i+j;b=i+(j+1)%n
    faces.append((a,b,b+n,a+n))
  for sign,base in [(-1,0),(1,end)]:
   # Support the centre of the largest faces so contact shadows from loose
   # pillows do not stretch into triangles over the entire seat.
   if pillow or name in ('Sofa','Bed') and min(half[u],half[v])>.121:
    inner=len(verts)
    for j in range(n):
     p=verts[base+j]
     vertex(.67*(p[u]-center[u]),.67*(p[v]-center[v]),sign*(.965 if pillow else .99)*half[k])
     b=(j+sign)%n
     faces.append((base+j,base+b,inner+b,inner+j))
    base=inner
   pole=len(verts)
   vertex(0,0,sign*half[k])
   for j in range(n):
    faces.append((pole,base+j,base+(j+sign)%n))
  shape('Tartan' if pillow and mat=='sage' else 'Upholstery',mat,verts,faces)

 def soft(name,mat,x,y,z,X,Y,Z,r=.045):
  if name in ('Fridge','Refrigerator'):
   box('Loft','metal',x,y,Z-.022,X,Y,1.783)
   box('Refrigerator','iron',X-.064,y-.021,.684,X-.041,y,1.146)
   box('Loft','iron',x-.002,y-.002,Z+.03,X+.002,Y+.002,Z+.046)
   box('Loft','iron',X-.068,y-.02,1.276,X-.038,y,1.738)
  if name in ('Sofa','Pillow','Bed','Chair') and mat in ('cream','wool','linenbed','olive','sand','sage','leather','clay','linenfold','cushion') and min(X-x,Y-y,Z-z)>.055:
   return upholstery(name,mat,x,y,z,X,Y,Z,r)
  if name in ('Table','Dining table','Sink'):
   # Small chamfer around the slab with a separate corner radius in plan.
   R=min((Y-y)*.23,(X-x)*.23,.06 if name!='Sink' else .034)
   b=min(.009,(Z-z)*.36)
   edge=[];faces=[]
   for h,d in [(z,b),(z+b,0),(Z-b,0),(Z,b)]:
    for j,(a,c) in enumerate([(X-R,Y-R),(x+R,Y-R),(x+R,y+R),(X-R,y+R)]):
     for i in range(4):
      t=(j+i/3)*pi*.5
      edge.append((a+cos(t)*(R-d),c+sin(t)*(R-d),h))
   for k in (0,16,32):
    for i in range(16):
     a=k+i;c=k+(i+1)%16
     faces.append((a,c,c+16,a+16))
   return shape(name,mat,edge,faces+[tuple(range(15,-1,-1)),tuple(range(48,64))])
  # Rounded furniture edges using a few octagonal loops and flat centre faces.
  r=min(r,(X-x)*.49,(Y-y)*.49,(Z-z)*.49)
  verts=[];faces=[]
  for dz,inset in [(z,r*.7),(z+r,0),(Z-r,0),(Z,r*.7)]:
   verts.extend([(a,b,dz) for a,b in [(x+r,y+inset),(X-r,y+inset),(X-inset,y+r),
    (X-inset,Y-r),(X-r,Y-inset),(x+r,Y-inset),(x+inset,Y-r),(x+inset,y+r)]])
  for a in range(0,24,8):
   for j in range(8):
    u,v=a+j,a+(j+1)%8
    faces.append((u,v,v+8,u+8))
  shape(name,mat,verts,faces+[tuple(range(7,-1,-1)),tuple(range(24,32))])
 def roundtop(name,mat,x,y,z,h,r,R=None):
  n=6 if r<.006 else 36 if name in ('Coffee table','Dining table') else 20 if r>.085 or name in ('Bowls','Cups','Canister','Lid') else 12
  if name in ('Plates','Bowls'):
   n=16
   profile=[(.55,0),(.72,.08),(1,1),(.91,1),(.68,.46),(.49,.32)]
   verts=[(x+r*a*cos(i*2*pi/n),y+r*a*sin(i*2*pi/n),z+b*h) for a,b in profile for i in range(n)]
   faces=[(k+i,k+(i+1)%n,k+(i+1)%n+n,k+i+n) for k in range(0,n*(len(profile)-1),n) for i in range(n)]
   return shape('Tableware',mat,verts,faces+[tuple(range(n-1,-1,-1)),tuple(range(len(verts)-n,len(verts)))])
  if name=='Coffee table' and r>.25:
   # A small roundover catches the window along the table lip.
   profile=[(r-.012,z),(r-.005,z+.002),(r-.001,z+.006),(r,z+.011),(r,z+h-.006),(r-.002,z+h-.002),(r-.006,z+h)]
   verts=[(x+a*cos(i*2*pi/n),y+a*sin(i*2*pi/n),b) for a,b in profile for i in range(n)]
   shape('Turned oak',mat,verts,[(j+i,j+(i+1)%n,j+(i+1)%n+n,j+i+n) for j in range(0,len(verts)-n,n) for i in range(n)])
   shape(name,mat,verts,[tuple(range(n-1,-1,-1)),tuple(range(len(verts)-n,len(verts)))])
   return
  shape(name,mat,[(x+r*cos(i*2*pi/n),y+(R or r)*sin(i*2*pi/n),k) for k in (z,z+h) for i in range(n)],
    [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))])
 def basin(x,y,X,Y,mat,base,slab,top,a,b,A,B):
  # Leave a real opening in the counter. The lip overhangs the stone by 12 mm.
  depth=top-.169
  box('Counter',base,x,y,.036,X,Y,depth-.007)
  for l,t,r,d in [(x,y,a+.012,Y),(A-.012,y,X,Y),(a+.012,y,A-.012,b+.012),(a+.012,B-.012,A-.012,Y)]:
   box('Counter',base,l,t,depth-.007,r,d,slab)
   box('Worktop',mat,l,t,slab,r,d,top)
  for l,t,r,d in [(a,b,a+.026,B),(A-.026,b,A,B),(a+.026,b,A-.026,b+.026),(a+.026,B-.026,A-.026,B)]:
   box('Sink','metal',l,t,depth,r,d,top+.009)
  box('Sink','metal',a,b,depth-.008,A,B,depth)
  u=(a+A)*.5;v=(b+B)*.5
  roundtop('Sink','iron',u,v,depth,.002,.041)
  roundtop('Sink','metal',u,v,depth+.002,.002,.032)
  for j in range(6):
   roundtop('Sink','iron',u+.018*cos(j*pi/3),v+.018*sin(j*pi/3),depth+.004,.001,.004)
 def faucet(x,y,z,side=False):
  # Bend a narrow tube above the sink, including the downward-facing spout.
  def point(a,b,c):return (x+b,y+a,z+c) if side else (x+a,y-b,z+c)
  roundtop('Faucet','iron',x,y,z,.016,.032)
  roundtop('Faucet','metal',x,y,z+.013,.09,.021)
  path=[(0,.097,0),(0,.229,0)]
  for j in range(1,11):
   angle=j*pi/10
   path.append((.094*(1-cos(angle)),.229+.094*sin(angle),angle))
  path.append((.188,.184,pi))
  pipe=[];quads=[]
  for h,(offset,up,angle) in enumerate(path):
   for j in range(8):
    r=.012*cos(j*pi/4)
    pipe.append(point(.012*sin(j*pi/4),offset+r*cos(angle),up-r*sin(angle)))
    if h:
     a=h*8+j;b=h*8+(j+1)%8
     quads.append((a-8,b-8,b,a))
  shape('Faucet','metal',pipe,quads)
  a,b,c=point(0,.188,.171)
  roundtop('Faucet','iron',a,b,c,.023,.015)
 def burner(x,y,z,r):
  for R in (r,r*.55):
   ring=[(x+a*cos(t*pi/16),y+a*sin(t*pi/16),z+.003) for a in (R,R-.006) for t in range(32)]
   shape('Hob','metal',ring,[(i,(i+1)%32,(i+1)%32+32,i+32) for i in range(32)])
 def plant(x,y,z,s,clearance=None):
  # Turned ceramic pot with a small lip and a recessed base.
  n=24
  profile=[(.085,0),(.112,.016),(.145,.075),(.152,.156),(.137,.213),(.119,.236),(.119,.253),(.111,.257)]
  pot=[(x+r*s*cos(i*2*pi/n),y+r*s*sin(i*2*pi/n),z+h*s) for r,h in profile for i in range(n)]
  shape('Garden pot','stonepot' if s>.6 else 'ceramic',pot,
    [(j+i,j+(i+1)%n,j+(i+1)%n+n,j+i+n) for j in range(0,len(pot)-n,n) for i in range(n)])
  roundtop('Soil','soil',x,y,z+.238*s,.01*s,.111*s)
  # Curved blades with folded edges and staggered height. Small ground-cover
  # plants use fewer blades to keep the cutaway's index buffer compact.
  count=15 if z>.14 else 13 if s>.6 else 6
  phase=rnd.random()*pi
  for i in range(count):
   a=i*2.4+phase
   # Constrain the canopy to its planter strip without cutting off tips.
   spread=min(s,clearance/.45) if clearance is not None else s
   u,v=cos(a)*spread,sin(a)*spread
   q=i/count
   h=(.28+.51*q)*rnd.uniform(.86,1.14)
   r=(.33-.145*q)*rnd.uniform(.81,1.08)
   blade=[];faces=[]
   profile=[(0,.005),(.32,.006),(.48,.012),(.57,.062),(.69,.087),(.82,.078),(.93,.041),(1,.002)]
   if clearance is not None or (s<.6 and z<.14):
    profile=[(0,.005),(.34,.008),(.61,.069),(.83,.053),(1,.002)]
   for t,w in profile:
    dist=.034+r*t*t
    bend=.092+.054*(1-q)
    height=.239+t*h+bend*sin(t*pi)-bend*t**4
    for j in (-1,0,1):
     span=w*(j+.39*sin(t*6+a))
     blade.append((x+u*dist-v*span,y+v*dist+u*span,z+(height+w*(abs(j)*.25+.45*j*cos(a+4*t)))*s))
   for j in range(0,len(blade)-3,3):
    faces.extend([(j,j+3,j+4,j+1),(j+1,j+4,j+5,j+2)])
   shape('Garden leaves',rnd.choice(['leaf1','leaf3','leaf4','leaf4']),blade,faces)
 # Full-height fittings are present only when the camera is inside a room.
 def shade(x,y,z,r,h,ceiling=False):
  # Pleated linen lampshade, rolled brass rim and opal diffuser.
  name='Loft' if ceiling else 'Reading light'
  n=48
  profiles=[(1.,0),(.97,.29),(.82,.73),(.56,1)] if ceiling else [(1.,0),(.79,1)]
  v=[]
  for w,k in profiles:
   for j in range(n):
    R=r*w*(1 if j%2 else .951)
    v.append((x+R*cos(j*pi*2/n),y+R*sin(j*pi*2/n),z+k*h))
  shape(name,'linenfold',v,[(a+j,a+(j+1)%n,a+(j+1)%n+n,a+j+n) for j in range(n) for a in range(0,len(v)-n,n)])
  roundtop(name,'brass',x,y,z-.003,.009,r)
  roundtop(name,'light',x,y,z-.012,.011,r*.936)
  roundtop(name,'brass',x,y,z+h-.004,.008,r*profiles[-1][0])
 def pendant(x,y):
  if home=='flora':return halo_pendant(x,y,shape,box)
  roundtop('Loft','iron',x,y,2.033,.684,.006)
  roundtop('Loft','brass',x,y,2.012,.07,.026)
  shade(x,y,1.794,.237,.223,True)
 def panels(x,y,side):
  for j in range(9):
   a=x+side*.019
   box('Loft','walnut',a-.018,y+.049*j,0,a+.018,y+.049*j+.032,2.7)
 def prints(x,y,side):
  joinery(x,y,side,box,shape)
 def cabinets(x,y,length):
  box('Loft','laminate',x,y,1.57,x+length,y+.32,2.62)
  for i in range(4):
   a=x+i*length/4
   box('Loft','wool' if home=='flora' else 'oaklight',a+.006,y-.031,1.554,a+length/4-.006,y,2.61)
   box('Loft','brass' if home=='flora' else 'walnut',a+.02,y-.037,1.581,a+length/4-.02,y-.031,1.594)
  box('Loft','light',x+.02,y+.022,1.53,x+length-.02,y+.054,1.557)
 def bed(y,right,accent):
  u=width-.158 if right else .158
  direction=-1 if right else 1
  panels(u,y-.89,direction);panels(u,y+.469,direction)
  box('Loft','walnut',u-.013,y-.477,1.043,u+.013,y+.476,2.705)
  box('Loft','light',u-.025,y-.887,1.066,u+.025,y+.886,1.082)
  if home=='flora':headwall(u,y,direction,box,shape,accent=='olive')
  def part(mat,x,a,z,X,A,Z,r=.04):
   if right:x,X=width-X,width-x
   soft('Bed',mat,x,y+a,z,X,y+A,Z,r)
  part('rug',.35,-1.15,.006,2.58,1.15,.025)
  part('walnut',.17,-.831,.026,2.23,.831,.253,.022)
  part('cushion',.16,-.89,.06,.26,.89,1.04)
  part('linenbed',.245,-.82,.24,2.247,.82,.492,.071)
  # One continuous surface for the bedding, with the hem and runner sharing
  # edges. This prevents floating strips and shadow seams where fabrics meet.
  folds=[(-.877,.293),(-.861,.463),(-.842,.531),(-.813,.561),(-.717,.576),
         (-.49,.58),(-.27,.575),(-.116,.579),(.12,.581),(.265,.577),(.394,.579),
         (.686,.577),(.781,.569),(.828,.549),(.855,.511),(.873,.446),(.879,.306)]
  folds=[(a+(b-a)*t/2,z+(Z-z)*t/2) for (a,z),(b,Z) in zip(folds,folds[1:]) for t in range(2)]+[folds[-1]]
  sections=[('linenfold',[(.72,-.092),(.737,.009),(.785,.033),(.9,.031),(.931,0)]),
            ('cream',[(.931,0),(1.07,.005),(1.22,-.004),(1.36,0),(1.515,-.006)]),
            (accent,[(1.515,-.006),(1.53,.012),(1.562,.018),(1.65,.011),
                     (1.73,.017),(1.85,.013),(1.94,.019),(1.99,.014),(2.008,-.004)]),
            ('cream',[(2.008,-.004),(2.11,.003),(2.186,-.003),(2.246,-.015),
                      (2.278,-.056),(2.288,-.111),(2.297,-.252)])]
  for material,rows in sections:
   cloth=[];faces=[];stride=len(rows)
   for a,h in folds:
    for d,delta in rows:
     wave=.011*sin(21*d+4*a)+.008*sin(35*d-6*a)+.006*cos(33*a+d*5)
     wave+=.018*cos(42*d+13*a)*abs(a)**3+.006*cos(70*a-6*d)
     x=d+.009*cos(4*a)+wave
     top=h+wave+delta
     if d>2.24:top=max(.27,top)
     cloth.append((width-x if right else x,y+a+wave*a,top))
   for k in range(len(folds)-1):
    for j in range(stride-1):
     i=k*stride+j;u=i+stride
     faces.append((i,u,u+1,i+1) if right else (i,i+1,u+1,u))
   shape('Throw' if material==accent else 'Upholstery',material,cloth,faces)
  for a in [-.776,.021]:
   part('wool',.26,a,.48,.756,a+.745,.65,.089)
   part('linenbed',.316,a+.029,.579,.796,a+.7,.783,.09)
  part('sage',.698,-.32,.562,.878,.32,.831,.058)
  part('walnut',.18,.89,.026,.62,1.31,.47)
  # Two separate lacquered drawer fronts with recessed brass finger pulls.
  for bottom in [.075,.263]:
   part('laminate',.618,.901,bottom,.637,1.298,bottom+.179,.007)
   part('brass',.637,1.041,bottom+.134,.652,1.158,bottom+.144,.003)
  for j in range(6):
   part('wool',.241,-.881+j*.294,.43,.332,-.594+j*.294,1.061,.043)
  x=width-.4 if right else .4
  roundtop('Reading light','brass',x,y+1.1,.47,.023,.107)
  roundtop('Reading light','brass',x,y+1.1,.488,.188,.014)
  shade(x,y+1.1,.658,.144,.184)
 def wardrobe(x,y,width):
  box('Loft','walnut',x,y,1.199,x+width,y+.44,2.57)
  for j in range(3):
   a=x+j*width/3
   box('Loft','sand',a+.008,y-.035,1.184,a+width/3-.008,y,2.545)
  box('Wardrobe','walnut',x,y,.03,x+width,y+.44,1.2)
  for j in range(3):
   a=x+j*width/3
   box('Wardrobe','sand',a+.008,y-.035,.06,a+width/3-.008,y,1.16)
   box('Wardrobe','brass',a+.04,y-.059,.66,a+.057,y-.035,1.)
 def media(x,y):
  if home=='flora':media_wall(x,y,box)
  box('Low console','oaklight',x-.177,y-.76,.15,x+.177,y+.76,.47)
  box('Television','screen',x-.039,y-.56,.48,x+.039,y+.56,1.16)
  plant(x,y+.647,.47,.47)
  for i in range(3):
   box('Console drawers','walnut',x-.189,y-.744+i*.5,.19,x-.177,y-.257+i*.5,.426)
  box('Loft','walnut',x-.139,y-.69,1.61,x+.142,y+.68,1.652)
  for j,m in enumerate(['ceramic','leather','book','sage']):
   box('Loft',m,x-.106,y-.46+j*.043,1.652,x+.041,y-.422+j*.043,1.816+.022*(j%3))
  roundtop('Loft','ceramic',x,y+.47,1.655,.121,.078)
  box('Soundbar','screen',x-.139,y-.314,.47,x-.071,y+.31,.522)
 def bathroom(x,y,X,Y,mirror=False):
  box('Bath tiles','bath',x,y,.009,X,Y,.067)
  bx=x+.27 if not mirror else x+.65
  by=Y-.24 if not mirror else y+.26
  box('Vanity','walnut',bx-.215,by-.18,.17,bx+.215,by+.18,.79)
  soft('Basin','porcelain',bx-.23,by-.21,.79,bx+.23,by+.21,.92)
  soft('Basin','water',bx-.16,by-.13,.918,bx+.16,by+.13,.93)
  box('Tap','metal',bx-.02,by+.12,.92,bx+.02,by+.17,1.08)
  tx=x+.385 if mirror else X-.4
  ty=Y-.49 if mirror else y+.54
  ox=x+.14 if mirror else X-.14
  soft('Cistern','porcelain',ox-.105,ty-.211,.07,ox+.105,ty+.211,.795)
  roundtop('WC','porcelain',tx,ty,.07,.405,.29,.19)
  roundtop('WC','porch',tx,ty,.473,.006,.208,.132)
  roundtop('WC','porcelain',tx,ty,.48,.025,.24,.152)
  sx=x+.55 if mirror else x+.884
  if mirror:Y+=1.04
  box('Shower','metal',sx-.021,Y-.1,.5,sx+.021,Y-.055,1.17)
  roundtop('Shower','metal',sx,Y-.152,1.162,.028,.112)
  box('Shower screen','glass',sx-.451,Y-.713,.073,sx+.387,Y-.702,1.144)
  box('Shower trim','iron',sx-.451,Y-.718,1.139,sx+.387,Y-.696,1.158)
 def stairs(x,y,z,n,dir):
  for k in range(n):
   a=y+k*.275*dir
   h=z+.116*k*dir
   box('Stairs','laminate',x,a,-.18,x+.89,a+.277,h)
   box('Treads','oaklight',x-.009,a,h,x+.89,a+.275,h+.03)
 if home!='flora':
  from garden_plans import build_rooms
  build_rooms(home,level,width,box,wall,pane,door,soft,roundtop,plant,bed,wardrobe,media,bathroom,stairs,pendant,panels,prints,cabinets,faucet,burner,basin,shape)
  return
 if level==1:
  box('Slab','grout',0,0,-.245,7,7.12,-.017)
  box('Floor','tile',.05,.05,-.017,6.95,7.05,0)
  box('Entrance apron','porch',0,0,.003,4.01,.55,.016)
  wall(0,0,.135,7.12);wall(6.865,0,7,7.12);wall(.135,6.98,6.865,7.12)
  wall(.135,.48,.26,.62);pane(.26,.49,2.07,.06);wall(2.07,.48,2.384,.62)
  door(2.42,.58,1.29,.89);wall(3.37,.48,4.06,.62)
  wall(3.948,0,4.084,3.16);wall(4.084,0,5.57,.145);pane(5.57,.022,6.81)
  wall(4.94,3.02,6.865,3.16);door(4.14,3.02,1.15,.797)
  bed(1.209,True,'sand');wardrobe(5.58,2.55,1.24)
  # Living room, sofa, coffee table and media console.
  media(3.737,1.93)
  box('Carpet','rug',.25,.821,.005,1.97,2.989,.022)
  box('Sofa base','walnut',.245,.948,.022,.964,2.812,.173)
  soft('Sofa','wool',.19,.869,.104,1.036,2.889,.364)
  soft('Sofa','cream',.182,.87,.26,.422,2.88,.852,.08)
  for y in [.89,2.673]:soft('Sofa','wool',.19,y,.316,1.013,y+.19,.62)
  for y in [1.073,1.87]:
   soft('Sofa','cream',.382,y,.34,1.051,y+.793,.506,.076)
   soft('Sofa','cream',.33,y,.475,.561,y+.79,.875,.086)
  soft('Pillow','sage',.54,1.133,.483,.758,1.568,.884,.085)
  soft('Pillow','leather',.546,2.169,.486,.735,2.563,.845,.087)
  soft('Pillow','sage',.693,2.054,.487,.883,2.451,.746,.073)
  n=64
  ribs=[(1.521+cos(i*pi/32)*(.17+.018*(i%2)),1.84+sin(i*pi/32)*(.17+.018*(i%2)),z) for z in (.022,.364) for i in range(n)]
  shape('Coffee ribs','walnut',ribs,[(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)])
  roundtop('Coffee table','walnut',1.521,1.84,.36,.042,.383)
  plant(1.52,1.86,.402,.53)
  box('Books','clay',1.34,1.575,.402,1.588,1.732,.428)
  box('Books','ceramic',1.351,1.587,.428,1.576,1.72,.447)
  box('Books','book',1.351,1.583,.447,1.579,1.72,.45)
  roundtop('Tableware','slate',1.603,2.055,.402,.008,.086)
  roundtop('Cups','sand',1.603,2.055,.41,.069,.043)
  roundtop('Coffee','book',1.603,2.055,.479,.001,.038)
  # Small loop handle on the espresso cup.
  handle=[(1.644+.028*cos(i*pi/18),2.055+.005*cos(j*pi/4),.448+.024*sin(i*pi/18)+.005*sin(j*pi/4)) for i in range(-9,10) for j in range(8)]
  shape('Tableware','sand',handle,[(k+j,k+(j+1)%8,k+(j+1)%8+8,k+j+8) for k in range(0,144,8) for j in range(8)])
  panels(.136,2.952,1)
  prints(.136,1.89,1)
  throw(.216,2.495,1,.52,.626,shape)
  daylight_lamp(.363,3.132,roundtop,shape)
  pendant(1.85,4.192)
  cabinets(.16,6.62,2.23)
  # Four dining chairs and table.
  for a in [1.526,2.207]:
   for b,t in [(3.591,-1),(4.785,1)]:
    for dx in [-.16,.16]:
     for dy in [-.15,.15]:box('Chair','walnut',a+dx,b+dy,0,a+dx+.035,b+dy+.035,.45)
    soft('Chair','cream',a-.232,b-.221,.411,a+.231,b+.222,.516)
    chair_shell(a,b,t,shape)
  for x in (1.28,2.32):
   box('Table','brass',x+.005,3.938,0,x+.11,4.471,.036)
   box('Table','walnut',x,3.924,.033,x+.115,4.485,.74)
   for j in range(14):
    y=3.933+.039*j
    for a in (x-.009,x+.114):
     box('Fluting','walnut',a,y,.04,a+.01,y+.022,.733)
  soft('Table','tile',1.066,3.74,.736,2.632,4.644,.814)
  plant(1.85,4.192,.814,.56)
  for a in (1.49,2.225):
   for t in (-1,1):
    b=4.19+t*.248
    roundtop('Place mats','leather',a,b,.815,.005,.183,.159)
    roundtop('Plates','ceramic',a,b,.82,.016,.121)
    roundtop('Bowls','porcelain',a,b,.836,.026,.074)
    roundtop('Cups','stonepot',a+.202*t,b-.04*t,.815,.089,.043)
    roundtop('Coffee','book',a+.202*t,b-.04*t,.904,.002,.035)
    cx,cy=a+.202*t,b-.04*t
    # Porcelain loop continuous with the side of each cup.
    handle=[(cx+(.041+.026*cos(i*pi/18))*t,cy+.005*cos(j*pi/4),.859+.027*sin(i*pi/18)+.005*sin(j*pi/4)) for i in range(-9,10) for j in range(8)]
    shape('Tableware','stonepot',handle,[(k+j,k+(j+1)%8,k+(j+1)%8+8,k+j+8) for k in range(0,144,8) for j in range(8)])
    for u in (-.14,.14):
     box('Cutlery','metal',a+u,b-.081,.821,a+u+.013,b+.081,.832)
  # L-shaped kitchen, inset sink, hob, refrigerator.
  basin(.141,5.24,.754,6.951,'cream','laminate',.835,.907,.264,5.646,.687,6.3)
  box('Kitchen','laminate',.754,6.377,.04,2.399,6.95,.835)
  box('Worktop','cream',.754,6.377,.835,2.412,6.95,.907)
  # A cutting board and a ceramic soap dispenser beside the tap.
  soft('Table','walnut',.354,6.519,.909,.682,6.847,.935)
  roundtop('Soap','ceramic',.282,6.44,.907,.139,.044)
  roundtop('Soap','iron',.282,6.44,1.046,.028,.017)
  box('Soap','iron',.273,6.383,1.074,.291,6.454,1.084)
  box('Hob','screen',1.168,6.402,.907,1.94,6.905,.927)
  for x in [1.35,1.76]:burner(x,6.661,.927,.14)
  faucet(.207,5.963,.907,True)
  for j in range(2):
   a=5.353+j*.476
   box('Cupboard','wool',.741,a,.12,.762,a+.459,.793)
   box('Handles','brass',.762,a+.106,.719,.786,a+.358,.741)
  soft('Fridge','metal',.151,4.587,0,.741,5.218,1.206)
  for i in range(3):
   x=.76+i*.536
   box('Cupboard','wool',x,6.346,.12,x+.522,6.377,.793)
   box('Handles','brass',x+.116,6.314,.719,x+.41,6.347,.741)
  for x in (2.063,2.23):
   roundtop('Canister','stonepot',x,6.752,.907,.16,.073)
   roundtop('Lid','walnut',x,6.752,1.067,.02,.075)
  box('Splashback','tile',.145,6.937,.909,2.403,6.974,1.55)
  box('Loft','light',.793,6.367,.083,2.357,6.378,.097)
  wall(2.41,5.514,2.547,6.98);wall(4.93,5.51,5.065,6.98)
  pane(2.54,5.531,4.93,.042)
  box('Courtyard','grass',2.547,5.64,.007,4.928,6.97,.026)
  # The light well is visible from both the stair and the dining room.
  # Bookmatched stone with thin shadow gaps, uplights and a planted border.
  for j in range(3):
   a=2.559+j*.785
   box('Loft','tile',a,6.922,.043,a+.778,6.971,2.593)
   box('Loft','light',a,6.911,2.587,a+.778,6.929,2.61)
   box('Loft','light',a+.259,6.881,.103,a+.51,6.917,.121)
  for x in (2.57,4.86):
   box('Loft','walnut',x,6.43,.027,x+.046,6.92,2.65)
  for j in range(4):
   x=2.643+.566*j
   box('Pavers','porch',x,5.759,.026,x+.509,6.214,.054)
  box('Planter','slate',2.616,6.282,.027,3.32,6.858,.416)
  box('Soil','soil',2.636,6.302,.416,3.3,6.838,.422)
  plant(2.97,6.567,.292,1.98,.332)
  for j,s in enumerate((.68,.82,.57,.74)):
   x=3.546+.367*j
   box('Planter','stonepot',x-.145,6.515,.028,x+.145,6.806,.217)
   plant(x,6.66,.114,s,.211)
  for j in range(12):plant(2.667+j*.191,6.343 if j>3 else 6.211,.026,rnd.uniform(.2,.346))
  for j in range(5):
   box('Handrail','iron',5.94,4.27+j*.364,.62+j*.101,5.973,4.31+j*.364,1.236+j*.101)
  shape('Handrail','walnut',[(x,4.27+1.496*i,z+.404*i) for z in (1.228,1.267) for i in (0,1) for x in (5.918,5.991)],
    [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)])
  wall(5.91,5.51,6.88,5.649);door(5.124,5.55,1.38,.734)
  bathroom(5.074,5.649,6.855,6.98)
  for j in range(4):
   box('Stairs','laminate',4.999+j*.25,3.171,0,5.249+j*.25,4.109,.136+j*.112)
  stairs(5.981,3.168,.582,8,1)
  wall(4.96,4.141,5.98,4.268,.77)
 else:
  # Second floor wraps around the garden void and stair opening.
  for x,y,X,Y in [(0,0,7,4.088),(0,4.088,5.033,6.49),(0,6.49,2.56,8),(4.93,6.49,5.033,8),(5.033,4.088,5.938,5.799),(5.033,4.088,7,4.195)]:
   box('Slab','grout',x,y,-.355,X,Y,-.064)
   box('Floor','tile',x,y,-.064,X,Y,0)
  wall(0,0,.145,8);wall(6.855,0,7,8)
  wall(.145,0,1.774,.135);pane(1.774,.019,3.5)
  wall(3.5,0,4.86,.136);pane(4.86,.02,6.078);wall(6.08,0,6.855,.137)
  wall(3.94,.136,4.08,4.088)
  wall(.145,3.95,3.041,4.09);wall(4.975,3.952,6.855,4.092)
  door(3.88,4.02,-1.89);door(4.188,4.023,-1.33)
  bed(1.916,False,'leather');bed(1.916,True,'olive');media(3.71,1.84)
  wardrobe(.213,3.489,1.547);wardrobe(5.54,3.489,1.26)
  box('Desk','oaklight',4.086,.45,.712,4.53,2.14,.811)
  box('Desk','walnut',4.11,.505,0,4.496,.894,.715)
  box('Desk','walnut',4.11,1.929,0,4.496,2.039,.715)
  soft('Chair','sage',4.415,.488,.397,4.83,.953,.503)
  roundtop('Chair','metal',4.617,.72,.005,.395,.075)
  soft('Chair','sage',4.794,.49,.47,4.849,.96,.84)
  plant(4.313,.73,.813,.48)
  box('Laptop','metal',4.148,1.135,.813,4.456,1.565,.837)
  box('Display','screen',4.13,1.135,.837,4.158,1.565,1.094)
  box('Keyboard','screen',4.187,1.159,.838,4.293,1.536,.841)
  for i in range(3):
   box('Notebooks',['book','ceramic','clay'][i],4.18,1.762,.813+.032*i,4.4,2.045,.845+.032*i)
  wall(.145,7.852,6.858,8)
  wall(2.412,4.936,2.558,7.853);wall(1.39,5.313,2.414,5.454)
  wall(.144,6.374,1.39,6.51);wall(1.276,5.45,1.42,6.51)
  door(2.459,4.169,2.25,.765)
  bathroom(.15,4.093,2.41,5.322,True)
  box('Shower tile','bath',.148,5.32,.008,1.278,6.363,.068)
  box('Laundry','laminate',.15,6.53,.004,2.41,7.85,.027)
  soft('Washer','porcelain',.167,7.17,.03,.86,7.806,.932)
  roundtop('Washer','metal',.514,7.497,.93,.024,.211)
  for j in range(3):
   soft('Laundry towels',['wool','sage','linenbed'][j],1.03,7.234,.03+j*.094,1.523,7.571,.124+j*.094)
  box('Railing','glass',5.04,4.102,0,6.85,4.139,.833)
  box('Handrail','walnut',5.035,4.097,.833,6.85,4.147,.883)
  door(2.396,5.506,2.23,.787)
  pane(2.545,6.36,4.931,.047);wall(4.931,6.369,5.031,7.86,.976)
  for j in range(7):
   z=-.141-j*.148
   box('Stairs','oaklight',5.029,5.79+j*.26,z-.15,5.953,6.051+j*.26,z)
   box('Nosing','walnut',5.03,6.05+j*.26,z-.032,5.951,6.067+j*.26,z)
   if j%2==0:box('Step light','light',5.033,5.841+j*.26,z+.102,5.046,5.985+j*.26,z+.123)
  for j in range(13):
   z=-2.54+j*.105
   box('Stairs','laminate',5.953,4.211+j*.261,z-.115,6.851,4.473+j*.261,z)
  box('Landing','laminate',5.028,7.611,-1.312,6.854,7.842,-1.179)
  # Stairwell lining, return landing and low guard rail.
  box('Stairwell','plaster',4.931,5.78,-1.39,5.033,7.86,0)
  box('Stairwell','plaster',5.034,5.79,-1.435,6.847,7.82,-1.39)
  box('Stairwell','plaster',6.843,4.14,-2.66,6.979,7.881,0)
  box('Stairwell','plaster',5.014,7.826,-1.361,6.843,7.976,0)
  box('Stairwell','plaster',5.848,4.146,-2.657,5.955,5.8,0)
  wall(5.85,4.2,5.954,5.75,.831)
  for x,y in [(1.99,7.464),(2.886,5.888),(2.61,3.536)]:plant(x,y,0,.881)

