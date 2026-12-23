"""Two furnished cutaway scenes. Coordinates follow the 7 × 12 m Flora plan.
Local Y starts at the front bedroom. Positive Y points towards the indoor garden.
"""
from math import cos, sin, pi
import random

palette={
 'tile':'eee4d4','grout':'998a7c','bath':'949696','porcelain':'fffdfa',
 'plaster':'faf5eb','edge':'584938','walnut':'976846','laminate':'bb936b',
 'oaklight':'d1ad81','slate':'4f4a41','cream':'ede1cb','olive':'8b8a60',
 'linenbed':'fff9ed','sand':'c8ac85','rug':'bbab90','leather':'7a5236',
 'sage':'868c78','cushion':'d2c4ae','porch':'c1bfaf','screen':'232629',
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
  if low>0:wall(x,y,X,y+.11,low)
  box('Window','iron',x,y,low,X,y+.1,low+.05)
  box('Window','glass',x,y+.04,low+.03,X,y+.05,1.21)
  for u in (x,(x+X)/2,X-.045):
   box('Window','iron',u,y,low,u+.042,y+.1,1.24)
  box('Window','iron',x,y,1.2,X,y+.1,1.24)
  if y<1.:
   # Soft folded side curtains, clear of the central glazing.
   for c in (x+.113,X-.113):
    for j in range(5):
     a=c+.042*(j-2)
     box('Curtains','linenfold',a-.025,y+.115,.043,a+.025,y+.155+.034*(j%2),1.21)
 def door(x,y,angle,w=.81):
  def p(s,t,z):return (x+s*cos(angle)-t*sin(angle),y+s*sin(angle)+t*cos(angle),z)
  shape('Doors','walnut',[p(u,v,z) for z in (.02,1.17) for v in (-.025,.025) for u in (0,w)],
    [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)])
  a,b,_=p(w-.08,0,0)
  box('Doors','brass',a-.036,b-.036,.9,a+.036,b+.036,.95)
 def soft(name,mat,x,y,z,X,Y,Z,r=.045):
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
  n=16
  shape(name,mat,[(x+r*cos(i*pi/8),y+(R or r)*sin(i*pi/8),k) for k in (z,z+h) for i in range(n)],
    [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[tuple(range(15,-1,-1)),tuple(range(16,32))])
 def plant(x,y,z,s):
  roundtop('Planters','stonepot',x,y,z,.26*s,.16*s)
  roundtop('Soil','soil',x,y,z+.26*s,.01,.143*s)
  for i in range(17):
   a=i*2.4
   u,v=cos(a)*s,sin(a)*s
   h=rnd.uniform(.23,.62)*s
   r=rnd.uniform(.13,.31)
   shape('Garden leaves',rnd.choice(['leaf1','leaf3','leaf4','leaf5']),
    [(x,y,z+s*.25),(x+r*u*.64-.07*v,y+r*v*.64+.07*u,z+s*.26+h*.68),
    (x+r*u,y+r*v,z+s*.26+h),(x+r*u*.64+.07*v,y+r*v*.64-.07*u,z+s*.26+h*.68),
    (x+r*u*.64,y+r*v*.64,z+s*.26+h*.81)],[(j,(j+1)%4,4) for j in range(4)])
 def bed(y,right,accent):
  def part(mat,x,a,z,X,A,Z,r=.04):
   if right:x,X=width-X,width-x
   soft('Bed',mat,x,y+a,z,X,y+A,Z,r)
  part('rug',.35,-1.15,.006,2.58,1.15,.025)
  part('laminate',.16,-.85,.04,2.26,.85,.25)
  part('cushion',.16,-.89,.06,.26,.89,1.04)
  part('linenbed',.245,-.82,.24,2.26,.82,.52,.09)
  part('cream',.76,-.86,.41,2.29,.86,.586,.07)
  part(accent,1.58,-.88,.39,1.97,.88,.63,.065)
  for a in [-.762,.032]:
   part('wool',.28,a,.512,.71,a+.72,.71,.085)
   part('linenbed',.38,a+.04,.622,.8,a+.68,.78,.074)
  part('walnut',.18,.89,.045,.62,1.31,.47)
  for j in range(6):
   part('sand' if j%2 else 'wool',.265,-.877+j*.292,.782,.319,-.598+j*.292,1.05,.021)
  part('linenfold',.755,-.81,.56,.901,.81,.619,.026)
  x=width-.4 if right else .4
  roundtop('Reading light','brass',x,y+1.1,.47,.19,.036)
  roundtop('Reading light','light',x,y+1.1,.66,.17,.12)
 def wardrobe(x,y,width):
  box('Wardrobe','walnut',x,y,.03,x+width,y+.44,1.2)
  for j in range(3):
   a=x+j*width/3
   box('Wardrobe','sand',a+.008,y-.035,.06,a+width/3-.008,y,1.16)
   box('Wardrobe','brass',a+.04,y-.059,.66,a+.057,y-.035,1.)
 def media(x,y):
  box('Low console','oaklight',x-.177,y-.76,.15,x+.177,y+.76,.47)
  box('Television','screen',x-.039,y-.56,.48,x+.039,y+.56,1.16)
  plant(x,y+.647,.47,.47)
  for i in range(3):
   box('Console drawers','walnut',x-.189,y-.744+i*.5,.19,x-.177,y-.257+i*.5,.426)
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
  build_rooms(home,level,width,box,wall,pane,door,soft,roundtop,plant,bed,wardrobe,media,bathroom,stairs)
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
  soft('Sofa','sand',.19,.869,.092,1.036,2.889,.39)
  soft('Sofa','cream',.182,.87,.26,.422,2.88,.852,.08)
  for y in [.89,2.673]:soft('Sofa','wool',.19,y,.3,1.034,y+.19,.62)
  for y in [1.073,1.87]:
   soft('Sofa','cream',.382,y,.34,1.051,y+.793,.506,.076)
   soft('Sofa','cream',.33,y,.475,.561,y+.79,.875,.086)
   soft('Pillow','olive',.49,y+.055,.5,.707,y+.447,.838,.09)
  roundtop('Coffee table','leather',1.521,1.84,.032,.33,.179)
  roundtop('Coffee table','walnut',1.521,1.84,.36,.042,.383)
  plant(1.52,1.86,.402,.53);plant(.464,3.273,0,.91)
  box('Books','clay',1.34,1.575,.402,1.588,1.732,.428)
  box('Books','ceramic',1.351,1.587,.428,1.576,1.72,.447)
  # A low shelf with framed prints above the sofa.
  for i,accent in enumerate(['sage','clay','olive']):
   b=1.106+i*.555
   box('Frame','walnut',.136,b,.89,.167,b+.459,1.2)
   box('Paper','ceramic',.168,b+.017,.905,.174,b+.442,1.184)
   box('Print',accent,.175,b+.065,.934,.18,b+.397,1.155)
  # Four dining chairs and table.
  for a in [1.526,2.207]:
   for b,t in [(3.591,-1),(4.785,1)]:
    for dx in [-.16,.16]:
     for dy in [-.15,.15]:box('Chair','walnut',a+dx,b+dy,0,a+dx+.035,b+dy+.035,.45)
    soft('Chair','cream',a-.232,b-.221,.411,a+.231,b+.222,.516)
    soft('Chair','sage',a-.219,b+t*.205-.04,.468,a+.219,b+t*.205+.04,.85)
  for x in (1.28,2.32):box('Table','walnut',x,3.924,0,x+.115,4.485,.74)
  soft('Table','oaklight',1.066,3.74,.736,2.632,4.644,.814)
  plant(1.85,4.192,.814,.56)
  for a in (1.49,2.225):
   for t in (-1,1):
    b=4.19+t*.248
    roundtop('Place mats','leather',a,b,.815,.005,.183,.159)
    roundtop('Plates','ceramic',a,b,.82,.016,.121)
    roundtop('Bowls','porcelain',a,b,.836,.026,.074)
    roundtop('Cups','stonepot',a+.202*t,b-.04*t,.815,.089,.043)
    roundtop('Coffee','book',a+.202*t,b-.04*t,.904,.002,.035)
    for u in (-.14,.14):
     box('Cutlery','metal',a+u,b-.081,.821,a+u+.013,b+.081,.832)
  # L-shaped kitchen, inset sink, hob, refrigerator.
  for x,y,X,Y in [(.141,5.24,.741,6.951),(.74,6.377,2.399,6.95)]:
   box('Kitchen','laminate',x,y,.04,X,Y,.835)
   box('Worktop','cream',x,y,.835,X+.013,Y,.907)
  box('Hob','screen',1.168,6.402,.907,1.94,6.905,.927)
  for x in [1.35,1.76]:roundtop('Hob','metal',x,6.661,.927,.008,.128)
  soft('Sink','metal',.215,5.646,.907,.687,6.3,.936)
  soft('Sink','slate',.257,5.69,.936,.643,6.22,.949)
  box('Tap','metal',.194,5.943,.933,.303,5.983,1.142)
  soft('Fridge','metal',.151,4.587,0,.741,5.218,1.206)
  for i in range(3):
   x=.76+i*.536
   box('Cupboard','oaklight',x,6.346,.12,x+.522,6.377,.793)
   box('Handles','iron',x+.116,6.314,.719,x+.41,6.347,.741)
  for x in (2.063,2.23):
   roundtop('Canister','stonepot',x,6.752,.907,.16,.073)
   roundtop('Lid','walnut',x,6.752,1.067,.02,.075)
  box('Splashback','porch',.145,6.948,.912,2.403,6.974,1.205)
  box('Faucet','metal',.207,5.94,1.118,.476,5.99,1.16)
  box('Spout','metal',.446,5.94,1.047,.476,5.99,1.16)
  wall(2.41,5.514,2.547,6.98);wall(4.93,5.51,5.065,6.98)
  pane(2.54,5.531,4.93,.042)
  box('Courtyard','grass',2.547,5.64,.007,4.928,6.97,.026)
  for j in range(7):plant(2.82+.301*j,6.68,.028,.544 if j else 1.45)
  for j in range(5):roundtop('Stone','porch',2.822+.434*j,6.045,.032,.027,.163,.126)
  for j in range(11):plant(2.676+j*.21,6.385,.026,rnd.uniform(.25,.56))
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
   box('Stairs','oaklight',5.029,5.79+j*.26,z-.15,5.922,6.051+j*.26,z)
  for j in range(13):
   z=-2.54+j*.105
   box('Stairs','laminate',5.953,4.211+j*.261,z-.115,6.851,4.473+j*.261,z)
  box('Landing','laminate',5.028,7.611,-1.312,6.854,7.842,-1.179)
  # Stairwell lining, return landing and low guard rail.
  box('Stairwell','plaster',6.843,4.14,-2.66,6.979,7.881,0)
  box('Stairwell','plaster',5.014,7.826,-1.361,6.843,7.976,0)
  box('Stairwell','plaster',5.848,4.146,-2.657,5.955,5.8,0)
  wall(5.85,4.2,5.954,5.75,.831)
  for x,y in [(1.99,7.464),(2.886,5.888),(2.61,3.536)]:plant(x,y,0,.881)

