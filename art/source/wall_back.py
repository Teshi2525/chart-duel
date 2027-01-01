from kit import *
from PIL import ImageDraw
W,H=2400,1500; HZ=930
y,x=np.mgrid[0:H,0:W]; u=x/W; v=y/H
n1=noise(W,H,3.2,2,(2.8,1)); n2=noise(W,H,2.8,4,(3,1)); n3=noise(W,H,2.2,9)
sky=ramp(np.clip(y/HZ,0,1),[(0,"#071423"),(.35,"#12304a"),(.55,"#55606c"),(.72,"#c27f58"),(.87,"#f4ab59"),(1,"#ffd78c")])
cl=smooth(.5,.85,warp(n1,n2,n1,260))*smooth(0,.25,v)*smooth(HZ,HZ-130,y)
lit=ramp(np.clip(y/HZ,0,1),[(0,"#21405a"),(.5,"#7e6c70"),(.8,"#f09a5c"),(1,"#ffcf80")]); sky=sky*(1-cl[...,None]*.7)+lit*cl[...,None]*.7
sun=np.exp(-(((x-820)/520)**2+((y-HZ+40)/210)**2)); sky=1-(1-sky)*(1-hexc("#ffb454")*sun[...,None]*.75)
sd=np.hypot(x-820,y-HZ+70); sky=1-(1-sky)*(1-hexc("#fff0c0")*smooth(66,60,sd)[...,None]*.95)
im=toimg(sky).convert("RGBA")
r=random.Random(21)
def city(seed,h0,h1,wmin,wmax,body,win,density,base):
    r=random.Random(seed); layer=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(layer); X=-30
    while X<W+30:
        w=r.randint(wmin,wmax); k=.45+.55*math.exp(-((X-1250)/620)**2)+.3*math.exp(-((X-260)/240)**2); h=int(r.uniform(h0,h1)*k); t=base-h
        d.rectangle([X,t,X+w,base],fill=body); style=r.random()
        if style<.3: d.rectangle([X+w*.18,t-h*.1,X+w*.82,t],fill=body); d.rectangle([X+w*.36,t-h*.17,X+w*.64,t],fill=body); d.line([X+w/2,t-h*.34,X+w/2,t],fill=body,width=5)
        elif style<.5: d.polygon([(X,t),(X+w,t-h*.13),(X+w,t)],fill=body)
        elif style<.62: d.polygon([(X+w*.1,t),(X+w*.5,t-h*.22),(X+w*.9,t)],fill=body); d.line([X+w/2,t-h*.36,X+w/2,t-h*.2],fill=body,width=4)
        sx=r.choice([9,11,13]); sy=r.choice([13,15,18])
        for wy in range(int(t+10),base-8,sy):
            rowlit=r.random()
            for wx in range(int(X+7),int(X+w-7),sx):
                if r.random()<density*(1.7 if rowlit>.8 else .8): d.rectangle([wx,wy,wx+sx-6,wy+sy-9],fill=win[r.randrange(len(win))])
        X+=w+r.randint(-6,10)
    return layer
im.alpha_composite(city(4,120,330,60,120,(86,92,108,235),[(255,214,140,110),(255,232,190,90)],.16,HZ))
im.alpha_composite(city(9,170,520,70,150,(38,49,66,255),[(255,205,120,210),(255,232,180,190),(170,214,230,120)],.27,HZ))
im.alpha_composite(city(15,70,250,80,190,(15,24,36,255),[(255,196,104,235),(255,226,160,225)],.3,HZ))
a=np.asarray(im.convert("RGB")).astype(float)/255
glow=gaussian_filter(np.clip(a-.62,0,1)*(y<HZ)[...,None],(16,16,0)); a=1-(1-a)*(1-glow*.9)
# water: the sky turned over and broken up by waves
depth=np.clip((y-HZ)/(H-HZ),0,1); wn=noise(W,H,1.7,33,(11,1)); wn2=noise(W,H,2.1,34,(8,1))
sy=np.clip(HZ-(y-HZ)*1.45-(wn-.5)*(30+260*depth),0,HZ-2); sx=np.clip(x+(wn2-.5)*(40+330*depth),0,W-1)
ref=np.stack([map_coordinates(a[...,i],[sy,sx],order=1) for i in range(3)],-1)
water=ref*(.72-.34*depth[...,None])*np.array([.82,.95,1.05])+hexc("#04121d")*(.25+.5*depth[...,None])
cr=smooth(.62,.8,wn)*(1-.5*depth); water+=hexc("#ffcf86")*(cr*(.1+.5*np.exp(-((x-820)/(190+500*depth))**2)))[...,None]*.6
water*=(1-.28*smooth(.45,.2,wn))[...,None]
a=np.where((y>HZ)[...,None],water,a); haze=np.exp(-((y-HZ)/34.)**2); a=1-(1-a)*(1-hexc("#ffbe70")*haze[...,None]*.3)
a*=(1-.4*smooth(.6,1.15,np.hypot((u-.45)*1.1,(v-.55)*1.15)))[...,None]
toimg(grain(a,.012)).save("wall-back.png")
