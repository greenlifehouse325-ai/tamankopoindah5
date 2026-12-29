"""Shared joinery in metres. Cycles uses bevels and WebGL bakes the same
dimensions into a single indexed mesh and existing light atlases.
"""

def facade(box,batch):
    # Reveal joints, tile ridges, timber soffit, vertical door battens and lights.
    box('Plafon teras',(-1.47,-.88,.188),(2.77,1.56,.045),'walnut')
    batch('Kisi plafon',[(-2.79+i*.084,-.875,.158,.077,1.556,.018) for i in range(33)],'oak')
    for x in (-2.47,-.52):
        box('Lampu teras',(x,-.84,.145),(.109,.109,.018),'led')
    batch('Alur pintu',[(-2.19+i*.054,-.003,-1.782,.004,.006,2.36) for i in range(13)],'walnut')
    box('Gagang',(-1.468,-.052,-1.79),(.024,.056,.53),'brass',.006)
    box('Nomor blok',(1.805,-1.852,-.356),(.491,.041,.343),'black',.01)
    box('Lampu dinding',(1.80,-1.874,-.516),(.38,.042,.018),'led')
    box('Landasan',(1.9,-1.787,-1.813),(.56,.069,2.42),'stonework')
    batch('Panel',[ (2.27+i*.058,-1.812,-1.58,.045,.075,2.83) for i in range(10)],'oak')
    for x,y,z,w,h in [(-.707,-.011,-1.594,1.06,2.75),(.68,-1.79,-1.775,1.12,2.37),(-2.55,-.016,-1.58,.33,2.70)]:
        for u in (-1,1):
            box('List jendela',(x+u*w/2,y,z),(.024,.038,h),'iron')
        box('Ambang bawah',(x,y,z-h/2),(w+.04,.09,.033),'iron')

def furnishings(box,lathe):
    for x,y,l in [(.119,4.49,5.55),(2.91,2.42,1.32),(5.856,1.964,3.67)]:
        box("Lis dinding",(x,y,.063),(.026,l,.126),'walnut')
    # Shallow open shelves keep the rear garden visible above the counter.
    box("Punggung ambalan",(.123,5.586,1.366),(.026,.814,2.292),'walnut')
    for i,z in enumerate([1.202,1.572,1.938]):
        box("Ambalan",(.232,5.571,z),(.226,.789,.037),"oaklight")
        box("LED",(.3,5.571,z-.023),(.032,.75,.01),"light")
        lathe('Gerabah',(.234,5.796-.205*i,z+.021),[(.001,0),(.055,0),(.068,.057),(.043,.111),(.028,.133),(.026,.165),(.018,.165),(.018,.135),(.001,.117)],['ceramic','slate','stonepot'][i])
        for j in range(3):
            box('Buku',(.215,5.333+.15*i,z+.037+.032*j),(.163,.197,.029),['book','wool','sage'][j])
    # The kitchen faces the rear garden. Keep the gap over the counter open.
    box("Kabinet kiri",(.327,6.687,2.121),(.394,1.26,.921),'walnut',.004)
    for i in range(3):
        y=6.257+i*.423
        box("Pintu kabinet",(.543,y,2.124),(.032,.417,.916),'wool',.002)
        box("Tarikan",(.562,y,1.692),(.012,.389,.017),'brass')
    box("Cahaya meja dapur",(.484,6.672,1.649),(.042,1.23,.021),'light')

def light_trays(box):
    for x,y,w,h in [(1.53,4.01,2.86,4.68),(4.46,1.95,2.82,3.73)]:
        for k in (-1,1):
            for x0,y0,dx,dy in [(x+k*(w/2-.128),y,.256,h),(x,y+k*(h/2-.127),w-.51,.254)]:
                box("Plafon gipsum",(x0,y0,2.582),(dx,dy,.064),'plaster',.003)
                box("Cove",(x0,y0,2.623),(dx-.026,dy-.026,.013),'light',0)

DOWNLIGHTS = [(.61,2.06),(2.42,2.06),(2.5,3.65),(.58,3.91),(1.44,5.84),(3.58,.55),(5.39,3.21)]

def enrich(objects,part):
    """Add only details large enough to read in the interactive tour."""
    label='Joinery' if part=='elara' else 'Loft'
    def box(name,pos,size,mat,r=0):
        x,y,z=pos
        a,b,c=[value*.5 for value in size]
        verts=[[x+i,y+j,z+k] for i,j,k in (
            (-a,-b,-c),(a,-b,-c),(a,b,-c),(-a,b,-c),
            (-a,-b,c),(a,-b,c),(a,b,c),(-a,b,c))]
        faces=[]
        for i,j,k,l in ((3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):
            faces.extend([(i,j,k),(i,k,l)])
        material={'led':'light','black':'iron','stonework':'limestone'}.get(mat,mat)
        objects.append([label,material,verts,faces])

    if part=='elara':
        # The new vertical pull replaces the imported lock/lever pair.
        objects[:]=[o for o in objects if not (o[0]=='Surface' and o[1] in ('brass','iron'))]
        def batch(name,cells,mat):
            for cell in cells:
                box(name,cell[:3],cell[3:],mat)
        facade(box,batch)
        return

    def vase(name,pos,path,mat):
        from math import sin,cos,pi
        x,y,z=pos
        verts=[[x+r*cos(i*pi/4),y+r*sin(i*pi/4),z+h] for r,h in path for i in range(8)]
        faces=[]
        for j in range(len(path)-1):
            for k in range(8):
                a=8*j+k
                b=8*j+(k+1)%8
                faces.extend([(a,b,b+8),(a,b+8,a+8)])
        objects.append([label,mat,verts,faces])

    # Swing the front door clear of the sofa. Keep the low cutaway mesh and
    # account for the wall stretch in the walking view.
    objects[:]=[o for o in objects if o[0]!='Doors' or max(p[1] for p in o[2])>=2.38]
    label='Doors'
    box('Pintu utama',(1.4,1.174,.53),(.04,.794,1.02),'walnut')
    label='Loft'
    # The open door reveals a recessed terrace. Step down from the living
    # room towards the drive instead of exposing the flat landscape plane.
    box('Teras',(1.5,.93,-.131),(3.,1.24,.168),'plinth')
    for i in range(5):
        for j in range(3):
            box('Batu teras',(.3+.6*i,.516+j*.413,-.046),(.596,.409,.025),'limestone')
    box('Anak tangga',(1.5,.155,-.146),(3.,.31,.081),'limestone')
    box('Ambang bawah',(1.806,1.548,-.012),(.806,.113,.02),'walnut')
    box('Gagang pintu',(1.437,.872,1.06),(.054,.026,.341),'brass')
    box('Kusen pintu',(1.802,1.604,2.343),(.86,.116,.13),'walnut')
    box('Ambang',(1.802,1.61,2.562),(.88,.122,.315),'plaster')
    for x in (1.389,2.216):
        box('Kusen pintu',(x,1.604,1.158),(.054,.116,2.316),'walnut')
    for obj in objects:
        name,mat,verts,_=obj
        if name=='Kitchen' and mat=='oaklight':
            obj[1]='walnut'
        if name in ('Worktop','Dining table'):
            obj[1]='tile'
        if name=='Doors' and mat=='brass':
            for p in verts:
                p[2]=(p[2]+.112+.149)/(1+1.49/1.1)
    # Use the actual short bathroom wall as the gallery surface. Keep
    # the through corridor behind the dining table clear in the walkable plan.
    box('Panel makan',(3.981,4.575,1.31),(.034,1.136,2.55),'plaster')
    box('Lis',(3.939,4.575,.064),(.028,1.132,.127),'walnut')
    for y in (4.048,4.103,4.158,4.986,5.041,5.096):
        box('Bilah',(3.942,y,1.346),(.038,.036,2.425),'walnut')
    box('Bingkai',(3.941,4.574,1.481),(.046,.684,1.017),'walnut')
    box('Kertas',(3.915,4.574,1.481),(.014,.648,.981),'wool')
    box('Lampu lukisan',(3.894,4.574,2.067),(.139,.438,.024),'brass')
    box('Sorot',(3.862,4.574,2.051),(.071,.422,.009),'light')
    # Layered print, represented by small flat meshes rather than a
    # separate normal/albedo texture for a single item in the distance.
    from math import sin,cos,pi
    def ink(x,y,z,ry,rz,mat):
        ring=[[x,y+ry*cos(i*pi/12),z+rz*sin(i*pi/12)] for i in range(24)]
        objects.append([label,mat,ring,[(0,i+1,i) for i in range(1,23)]])
    ink(3.904,4.63,1.623,.187,.248,'clay')
    ink(3.901,4.547,1.326,.209,.212,'sand')
    ink(3.898,4.465,1.305,.096,.135,'walnut')
    box('Paspartu',(3.896,4.574,1.089),(.002,.629,.048),'wool')
    # The folded edge catches a strip of side light from the front window.
    for x0 in (.144,1.173):
        verts=[];faces=[]
        for row,z in enumerate((.034,.41,1.34,2.543)):
            for j in range(18):
                t=j/17
                verts.append([x0+t*(.166+.013*cos(z)),1.744+.033*sin(19*t+.33*z),z])
                if row and j:
                    k=len(verts)-1
                    faces.extend([(k-19,k-18,k),(k-19,k,k-1)])
        objects.append([label,'wool',verts,faces])
    box('Rel tirai',(.745,1.714,2.56),(1.245,.034,.031),'walnut')
    furnishings(box,vase)
    light_trays(box)
    for x,y in DOWNLIGHTS:
        box('Lampu tanam',(x,y,2.71),(.11,.11,.017),'iron')
        box('Lampu',(x,y,2.699),(.09,.09,.007),'light')
