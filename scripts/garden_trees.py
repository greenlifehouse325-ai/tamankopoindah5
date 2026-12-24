"""Offline, seeded broadleaf geometry for Gardenville. Dimensions in metres.
The same builder exports small specimens into each lot and mature trees into
the verge. All surfaces use the ordinary 14-byte vertex and indexed quads.
"""
from math import cos, sin, pi
import numpy as np
import random

UP=np.array([0.,0.,1.])

def unit(v):
 return v/max(1e-9,np.linalg.norm(v))

def polar(a,r,h):
 return np.array([r*cos(a),r*sin(a),h])

def specimen(add,quad,base,height,radius,seed,detail='near'):
 rng=random.Random(seed)
 rnd=rng.uniform
 near=detail=='near'
 small=detail=='lot'
 base=np.array(base)
 turn=rnd(0,2*pi)
 # A ring follows the tangent at a joint. Transporting its basis from the
 # preceding ring prevents twists on the outside of an elbow.
 def wood(path,widths,sides):
  u=polar(turn,1.,0.)
  prev=[]
  grain=rnd(.0,.17)
  run=0
  for i,(p,w) in enumerate(zip(path,widths)):
   axis=unit(path[min(i+1,len(path)-1)]-path[max(0,i-1)])
   u=unit(u-axis*axis.dot(u));v=np.cross(axis,u)
   ring=[]
   if i:run+=np.linalg.norm(p-path[i-1])
   for j in range(sides+1):
    t=2*pi*j/sides
    d=u*cos(t)+v*sin(t)
    ridge=1+.073*sin(3*t+turn+.6*i)+.061*cos(5*t-.17*i)
    top=(p[2]-base[2])/height
    exposure=(.74+.21*d[2]-.18*d[1]-.095*d[0])*(.67+.33*min(1,max(0,top*12)))
    tint=np.array([149,131,111])*exposure
    ring.append(add(p+d*w*ridge,tint,20,grain+j/sides*.798,.968-.936*run/(height*.97)))
   if prev:
    for j in range(sides):quad(prev[j],prev[j+1],ring[j+1],ring[j])
   prev=ring
 # Exposure at the edge of the crown gives adjacent sprays a common
 # rounded normal. Nearby tips pick up a little more skylight than the core.
 def spray(p,a,angle,length,thin):
  heading=polar(a,cos(angle),sin(angle))
  side=polar(a+pi/2,1,0)
  roll=rnd(-1.45,1.45)
  wide=(side*cos(roll)+np.cross(heading,side)*sin(roll))*length*rnd(.33,.54)
  light=rnd(.82,1.17)
  def corner(k,t):
   q=p+wide*k+heading*(length*t)
   local=(q-base)/[radius,radius,height]
   n=unit(local-[0,0,.71])
   rim=np.clip(.45*np.linalg.norm(local[:2])+.8*(local[2]-.48),0,1)
   energy=(.48+.49*rim+.16*n[2]-.12*n[1]-.08*n[0])*(.78+.29*t)
   tint=leaves*light*np.clip(energy,.28,1.25)+[1.,3.,6.]
   return add(q,tint,22 if thin else 21,(k+1)/2,1-t)
  quad(corner(-1,0),corner(1,0),corner(1,1),corner(-1,1))
 # Root flare, changing radius and a leader that leans towards a gap.
 leaves=np.array(rng.choice([(116,149,69),(129,151,72),(97,141,78),(113,145,59)]))
 scale=height*(.019 if small else .027)
 main=[]
 for i,h in enumerate([-.014,.014,.078,.21,.34,.425,.511,.594,.679,.77,.879]):
  drift=polar(turn+.4*i,radius*(.017*sin(i*1.98)+.21*h*h),0.)
  main.append(base+drift+polar(turn+.63,radius*h*.154,h*height))
 wood(main,scale*np.array([1.88,1.42,1.03,.89,.81,.78,.67,.54,.43,.31,.085]),12 if near else 8)
 if near:
  for i in range(6):
   a=i*2.4+turn
   wood([main[2]-UP*.11,base+polar(a,scale*.91,.07),base+polar(a+.23,scale*1.94,.021),
         base+polar(a+.54,rnd(.41,.64),-.076)],scale*np.array([.28,.48,.36,.065]),5)
 # Offset each whorl along the leader. Each limb divides at distinct
 # internodes, with lower, spreading branches and upright new growth.
 limbs=9 if near else 7
 for j in range(limbs):
  t=j/(limbs-1)
  f=4.4+5.42*t
  w=int(f)
  p=main[w]+(main[w+1]-main[w])*(f-w)
  a=turn+j*2.39996+rnd(-.33,.33)
  s=radius*rnd(.63,1.)*(1.-.66*t*t)
  if small:s*=.78
  rise=height*rnd(.19,.29)*(1.-.48*t)
  kink=rnd(-.31,.31)
  path=[p+polar(a+kink*sin(4.2*k),s*k,rise*(k+.051*sin(8.6*k))) for k in [0,.21,.47,.635,.84,1.]]
  wood(path,scale*(1.-.42*t)*np.array([.56,.485,.38,.315,.18,.058]),7 if near else 5)
  forks=5 if near else 3
  for m in range(forks):
   node=path[6-forks+m]
   side=(-1 if m%2 else 1)
   b=a+side*rnd(.54,1.39)
   length=rnd(.34,.6)*radius
   dz=rnd(.07,.17)*height
   q=node+polar(b,length*.41,dz*.48)
   tip=q+polar(b-.36*side,length*.64,dz*.47)
   wood([node,q,tip],scale*np.array([.196,.112,.032]),5 if near else 4)
   sprays=9 if near else (6 if small else 5)
   for k in range(sprays):
    start=node if k<2 else q if k<sprays*.65 else tip
    c=b+k*2.39996+rnd(-.24,.24)
    tilt=rnd(-.57,1.26)+.19*t
    reach=radius*rnd(.38,.68)*(1 if near else 1.29)
    spray(start,c,tilt,reach,k%3==0 or (k==sprays-1 and t>.32))
