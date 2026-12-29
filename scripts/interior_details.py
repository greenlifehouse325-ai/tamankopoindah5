"""Living room joinery and soft furnishings, in metres relative to the sofa wall."""
from math import pi,sin,cos

def joinery(x,y,side,box,shape):
 # Build a recessed arch with a curved oak reveal and a warm plaster back.
 def point(d,b,h):return (x+side*d,y+b,h)
 def piece(mat,d,b,h,D,B,H):
  a,c=sorted((x+side*d,x+side*D))
  box('Loft',mat,a,y+b,h,c,y+B,H)
 def arc(r,d):
  return [point(d,.43+r*cos(i*pi/32),1.927+r*sin(i*pi/32)) for i in range(33)]
 r=.429
 outline=[point(.013,.43-r,.683),point(.013,.43+r,.683)]+arc(r,.013)
 shape('Loft','sand',outline,[list(range(len(outline)))])
 for a in (0,.86):
  piece('walnut',.016,a-.014,.694,.118,a+.014,1.928)
 curve=arc(.418,.118)+arc(.444,.118)+arc(.418,.016)+arc(.444,.016)
 shape('Loft','walnut',curve,[(j+a,j+a+1,j+b+1,j+b) for a,b in [(0,33),(0,66),(33,99)] for j in range(32)])
 for h in (1.141,1.513,1.894):
  piece('walnut',.015,.014,h-.027,.19,.846,h)
  piece('oaklight',.185,.016,h-.026,.192,.844,h-.006)
  piece('light',.09,.035,h-.031,.164,.825,h-.028)
 def vase(b,h,material,r,H):
  n=28
  profile=[(.57,0),(.74,.05),(.99,.28),(1,.45),(.84,.58),(.39,.77),(.36,.95),(.45,.99),(.34,1),(.30,.93)]
  points=[point(.103+r*u*cos(j*pi*2/n),b+r*u*sin(j*pi*2/n),h+H*v) for u,v in profile for j in range(n)]
  shape('Pottery',material,points,[(i+j,i+(j+1)%n,i+(j+1)%n+n,i+j+n) for i in range(0,len(points)-n,n) for j in range(n)])
 vase(.188,1.513,'porcelain',.076,.255)
 vase(.33,1.513,'stonepot',.052,.136)
 vase(.586,1.894,'book',.083,.16)
 vase(.68,1.141,'porcelain',.063,.175)
 for i in range(3):
  h=1.513+.032*i
  piece(['leather','book','sage'][i],.03,.496,h,.171,.752,h+.032)
  piece('cream',.172,.506,h+.006,.173,.741,h+.026)
 for j,mat in enumerate(['book','clay','slate','porcelain','olive','book','walnut']):
  h=1.141+[.194,.156,.181,.231,.232,.196,.219][j]
  b=.138+j*.04
  piece(mat,.023,b,1.141,.168,b+.037,h)
  piece('oaklight',.168,b+.003,h-.03,.17,b+.034,h-.026)
 # Framed layered landscape print. Keep the relief separate from the glazing.
 piece('walnut',.005,-.849,1.159,.043,-.175,2.122)
 piece('porcelain',.043,-.831,1.179,.047,-.193,2.103)
 piece('linenfold',.047,-.788,1.222,.049,-.236,2.057)
 disc=[point(.05,-.592+.108*cos(i*pi/20),1.847+.108*sin(i*pi/20)) for i in range(40)]
 shape('Loft','sand',disc,[list(range(40))])
 for j,m in enumerate(['cushion','sage','olive','leather','slate']):
  points=[]
  for k in range(33):
   a=k/32
   b=-.788+.552*a
   h=1.716-j*.087+.072*sin(j*4.7+a*4.1)+.029*cos(9*a+3*j)+.008*sin(47*a+9*j)
   points.extend([point(.052+j*.002,b,1.222),point(.052+j*.002,b,h)])
  shape('Loft',m,points,[(k,k+2,k+3,k+1) for k in range(0,64,2)])
 # Slender gallery light above the artwork.
 piece('brass',.014,-.535,2.17,.156,-.504,2.191)
 piece('brass',.127,-.714,2.15,.165,-.31,2.184)
 piece('light',.133,-.706,2.142,.158,-.317,2.15)

def throw(x,y,side,seat,arm,shape):
 # A continuous piece of cloth draped over the arm, seat and apron.
 path=[(.388,arm+.022),(.56,arm+.018),(.784,arm+.028),(.814,arm-.011),
       (.832,arm-.083),(.84,seat-.052),(.849,seat-.144),(.844,.207),(.864,.091),(.895,.067)]
 verts=[];faces=[]
 n=len(path)
 for i in range(25):
  t=i/24
  for j,(d,h) in enumerate(path):
   ripple=.024*sin(t*22+.23*j)+.009*cos(43*t-j*.35)+.013*sin(11*t+.48*j)
   z=h+(.022*sin(t*11+j) if j>=8 else ripple*.36)
   across=y+.389*t+.016*sin(j*.7+2*t)
   if j<=3 and t<.5:z-=(arm-seat)*max(0.,1.-t*2.)
   verts.append((x+side*(d+(ripple if j>3 else 0)),across,z))
   if i and j:
    a=i*n+j;f=(a-n-1,a-n,a,a-1)
    faces.append(f if side>0 else f[::-1])
 shape('Throw','leather',verts,faces)

def window_trim(x,y,X,low,box):
 # Thin divided lights and the curtain track, fitted inside the original opening.
 if y>1.:return
 for h in [.42,.812]:
  box('Window','iron',x,y+.063,h,X,y+.091,h+.009)
 box('Loft','iron',x-.037,y+.185,2.466,X+.037,y+.21,2.491)
 for center in (x+.105,X-.105):
  for j in range(6):
   a=center-.096+.035*j
   box('Loft','brass',a,y+.146,2.44,a+.009,y+.222,2.509)

def daylight_lamp(x,y,roundtop,shape):
 roundtop('Loft','iron',x,y,.004,.023,.159)
 roundtop('Loft','brass',x,y,.025,1.354,.012)
 for h,r in ((1.228,.043),(1.518,.042)):roundtop('Loft','brass',x,y,h,.03,r)
 n=40
 sphere=[]
 for i in range(15):
  a=-1.47+i*.21
  for j in range(n):
   r=.183*cos(a)*(1.-.032*(j%2))
   sphere.append((x+r*cos(j*2*pi/n),y+r*sin(j*2*pi/n),1.388+.15*sin(a)))
 shape('Loft','light',sphere,[(i+j,i+(j+1)%n,i+(j+1)%n+n,i+j+n) for i in range(0,len(sphere)-n,n) for j in range(n)])

def halo_pendant(x,y,shape,box):
 # Two anodised, tilted elliptical extrusions. The diffuser and housing
 # share the same path, including the attachment points for the cables.
 box('Loft','iron',x-.26,y-.074,2.655,x+.26,y+.074,2.717)
 for i,(rx,ry,tilt,azimuth,z) in enumerate([(.522,.334,.172,.41,1.867),(.371,.245,-.23,-.59,1.953)]):
  def point(t,inset,h):
   a=(rx-inset)*cos(t); b=(ry-inset)*sin(t)
   return (x+a*cos(azimuth)-b*sin(azimuth),y+b*cos(azimuth)+a*sin(azimuth),z+h+tilt*a)
  n=64
  for finish,section in [('brass',[(0,.0),(0,.027),(.021,.027),(.021,0)]),
                          ('light',[(.002,.001),(.002,-.009),(.019,-.009),(.019,.001)])]:
   path=[point(2*pi*j/n,d,h) for d,h in section for j in range(n)]
   shape('Loft',finish,path,[(a+j,a+(j+1)%n,b+(j+1)%n,b+j)
        for a in range(0,3*n,n) for b in [a+n] for j in range(n)])
  for j in range(3):
   a,b,h=point(2*pi*j/3,.01,.024)
   u=x+(a-x)*.39; v=y+(b-y)*.14
   cable=[(X+.002*cos(k*pi/2),Y+.002*sin(k*pi/2),Z) for X,Y,Z in [(a,b,h),(u,v,2.671)] for k in range(4)]
   shape('Loft','iron',cable,[(k,(k+1)%4,(k+1)%4+4,k+4) for k in range(4)])

def headwall(x,y,side,box,shape,child):
 # The headboard sits below the wall art. Keep it inside the bed footprint.
 def p(d,b,h):return (x+side*d,y+b,h)
 def panel(mat,d,b,h,D,B,H):
  a,c=sorted((x+d*side,x+D*side))
  box('Loft',mat,a,y+b,h,c,y+B,H)
 panel('cushion',.018,-.49,1.09,.037,.49,2.65)
 panel('light',.036,-.47,1.095,.044,.47,1.104)
 for center in ([-.228,.228] if child else [0]):
  w=.194 if child else .375
  panel('walnut',.038,center-w,1.392,.076,center+w,2.162)
  panel('ceramic',.076,center-w+.012,1.404,.08,center+w-.012,2.15)
  panel('linenbed',.081,center-w*.84,1.46,.083,center+w*.84,2.098)
  # A low-relief print made from overlapping arcs, mat and a fine oak frame.
  for i,(a,h,r,s,m) in enumerate([(-.21,1.886,.48,.157,'sand'),(.245,1.682,.48,.188,'sage'),(-.335,1.61,.339,.106,'slate')]):
   d=.085+i*.002
   points=[p(d,center+w*(a+r*cos(j*pi/24)),h+s*sin(j*pi/24)) for j in range(48)]
   shape('Loft',m,points,[list(range(48))])
  for i in range(5):
   b=center+w*(.15+i*.084)
   panel('walnut',.092,b,1.792,.094,b+.004,2.003-i*.022)

def chair_shell(x,y,side,shape):
 # A curved wrap-around back with a continuous rolled edge.
 profile=[(-.022,.46),(-.028,.49),(-.021,.72),(-.019,.804),(-.009,.83),
          (.009,.843),(.03,.844),(.05,.831),(.058,.809),(.057,.53),(.04,.472),(.021,.46)]
 n=24
 verts=[]
 for j in range(n+1):
  t=(2*j/n-1)*1.26
  for d,h in profile:
   u=sin(t)*(.232+d*.36)
   v=cos(t)*(.201+d)+.052*(h-.46)
   verts.append((x+u,y+side*v,h-.094*(abs(t)/1.26)**4))
 m=len(profile)
 faces=[(i*m+k,i*m+(k+1)%m,(i+1)*m+(k+1)%m,(i+1)*m+k) for i in range(n) for k in range(m)]
 faces.extend([tuple(range(m-1,-1,-1)),tuple(range(n*m,n*m+m))])
 # Mirroring the back reverses its winding. Bake AO on the outer faces.
 if side>0:faces=[face[::-1] for face in faces]
 shape('Upholstery','cushion',verts,faces)

def media_wall(x,y,box):
 # Veined stone between timber ribs. Model both the gap and the light source.
 rear=x+.174
 box('Loft','walnut',rear-.046,y-.87,.085,rear,y+.865,2.65)
 for j in range(2):
  start=y+(-.855 if j==0 else .663)
  for k in range(5):
   a=start+.038*k
   box('Loft','walnut',rear-.082,a,.068,rear-.046,a+.023,2.62)
  a=y+(-.636 if j==0 else .627)
  box('Loft','light',rear-.095,a,.291,rear-.084,a+.009,2.584)
 box('Loft','tile',rear-.109,y-.619,.26,rear-.05,y+.619,2.605)
 box('Loft','light',x-.158,y-.728,.126,x+.07,y+.728,.148)
