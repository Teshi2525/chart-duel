from kit import *
W,H=2400,1500
y,x=np.mgrid[0:H,0:W]; u=x/W; v=y/H
n1=noise(W,H,3.5,3); n2=noise(W,H,3.3,8); n3=noise(W,H,2.7,21)
c=warp(n1,n2,n3,420)
# a band of dust running from the lower left to the upper right
band=np.exp(-(((v-.62)+(u-.5)*.52+(n2-.5)*.25)/.23)**2)
cloud=smooth(.3,.95,c*.75+band*.5)
rgb=ramp(v*.5+.25*n2,[(0,"#060818"),(.35,"#0b1029"),(.7,"#151335"),(1,"#1f1740")])
dust=ramp(np.clip(c*.8+band*.35,0,1),[(0,"#0d1230"),(.35,"#2a2256"),(.6,"#5b3468"),(.82,"#a85c6c"),(1,"#f0a983")])
rgb=rgb*(1-cloud[...,None]*.8)+dust*cloud[...,None]*.8
teal=smooth(.55,.95,warp(n3,n1,n2,300))*np.exp(-(((u-.2)/.3)**2+((v-.25)/.35)**2))
rgb+=hexc("#2b8f97")[None,None]*teal[...,None]*.33
lanes=smooth(.56,.72,warp(noise(W,H,3.0,40),n1,n2,260))*band
rgb*=1-.5*lanes[...,None]
# stars
r=np.random.default_rng(12); stars=np.zeros((H,W,3)); tints=[hexc(t) for t in ("#ffffff","#ffe3c2","#cfdcff","#ffd0c8")]
for i in range(6500):
    sx,sy=int(r.integers(2,W-2)),int(r.integers(2,H-2))
    if r.random()>.35+.65*band[sy,sx]: continue
    stars[sy,sx]+=tints[r.integers(4)]*r.random()**2.6*1.3
stars=stars+gaussian_filter(stars,(.8,.8,0))*3
big=np.zeros((H,W,3))
for i in range(24):
    sx,sy=int(r.integers(20,W-20)),int(r.integers(20,H-20)); big[sy-1:sy+2,sx-1:sx+2]+=tints[r.integers(4)]*(.5+r.random())
rgb+=stars+big+gaussian_filter(big,(3,3,0))*12+gaussian_filter(big,(14,14,0))*60
# a warm planet low on the right, lit from the upper left
cx,cy,R=2010,1330,560
d=np.hypot(x-cx,y-cy); nx=(x-cx)/R; ny=(y-cy)/R; nz=np.sqrt(np.clip(1-nx**2-ny**2,0,1))
lit=np.clip(nx*-.62+ny*-.62+nz*.42,0,1)
tilt=ny*math.cos(.35)+nx*math.sin(.35)
bands=warp(np.interp(tilt+ .05*np.sin(nx*5),np.linspace(-1.2,1.2,64),np.random.default_rng(4).random(64)),n2,n3,120)
bands=gaussian_filter(bands,5)
pc=ramp(np.clip(bands*.8+.15*n3,0,1),[(0,"#7a3d52"),(.4,"#c0736a"),(.7,"#e9ab83"),(1,"#f8dcb0")])
pl=pc*(lit**.8)[...,None]*1.12+hexc("#1a1238")*.55*(1-lit)[...,None]
rim=(1-nz)**3*lit; pl+=hexc("#ffc9a0")*rim[...,None]*.7
m=smooth(R+1.2,R-1.2,d)[...,None]
glow=np.exp(-np.clip(d-R,0,None)/70)*np.clip((nx*-.62+ny*-.62)+.35,0,1); rgb+=hexc("#ff9f7c")*glow[...,None]*.32
rgb=rgb*(1-m)+pl*m
# its ring, passing in front on the near side
ca,sa=math.cos(-.35),math.sin(-.35); rx=((x-cx)*ca+(y-cy)*sa); ry=(-(x-cx)*sa+(y-cy)*ca)/.2
rr=np.hypot(rx,ry)/R; strength=np.interp(rr,np.linspace(1.3,2.05,40),np.r_[0,np.random.default_rng(9).random(38)*.7+.2,0],0,0)
strength=gaussian_filter(strength,1.4)*np.where((d<R)&(ry<0),0,1)
shadow=np.where((rx>0)&(np.abs(ry/5*1)<R*.5)&(ry<0),.35,1)
rgb=rgb*(1-strength[...,None]*.55)+hexc("#f3cfa8")*(strength*.55*shadow)[...,None]
# a small far moon
d2=np.hypot(x-1700,y-250); l2=np.clip(((x-1700)*-.6+(y-250)*.5)/46+.35,0,1)
m2=smooth(47,45,d2)[...,None]; rgb=rgb*(1-m2)+(hexc("#cdbfe0")*(l2*(.75+.3*n3))[...,None]+hexc("#1a1638")*.5)*m2
toimg(grain(rgb,.012)).save("space-back.png")
