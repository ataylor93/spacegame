/* Tactics Forever remake: shared battle simulation.
   Runs in the browser (window.TF) and in Node (require). Deterministic for a given seed. */
const TF=(()=>{
const G=15,BUDGET=1500,DT=1/60,DRAG=.8,TLIM=150,ARENA=60;
const DIRS=[[0,-1],[1,0],[0,1],[-1,0]];
const PARTS={
C:{n:'Command Core',cat:0,cost:0,hp:220,m:2,d:'The heart of the ship. One per ship: if it is destroyed, you lose.'},
h:{n:'Light Plating',cat:0,cost:20,hp:60,m:1,d:'Cheap filler armour for bulking out a hull.'},
H:{n:'Heavy Armour',cat:0,cost:50,hp:170,m:2.6,d:'Soaks a lot of punishment but weighs the ship down.'},
R:{n:'Reactive Armour',cat:0,cost:90,hp:110,m:1.4,red:.45,d:'Takes 45% less damage from every hit.'},
e:{n:'Basic Engine',cat:1,cost:40,hp:50,m:1,lin:30,rot:12,d:'Provides modest thrust and a little turning.'},
E:{n:'Thrust Engine MK1',cat:1,cost:100,hp:100,m:1.4,lin:60,rot:0,d:'Much better than the Basic Engine, but no help turning.'},
m:{n:'Manoeuvre Thruster',cat:1,cost:70,hp:60,m:.8,lin:12,rot:40,d:'Weak push, strong turning. Rotate it sideways to strafe.'},
p:{n:'Pulse Cannon',cat:2,cost:60,hp:50,m:1,wp:{k:'bolt',dmg:12,cd:.55,spd:26,rng:20,arc:30},d:'Rapid-fire bolts in a 30° arc either side of where it points.'},
l:{n:'Laser Turret',cat:2,cost:120,hp:40,m:1,wp:{k:'beam',dmg:22,cd:1.3,rng:16,arc:180},d:'Instant-hit beam that can fire in any direction.'},
r:{n:'Railgun',cat:2,cost:200,hp:60,m:1.8,wp:{k:'rail',dmg:65,cd:3.2,spd:60,rng:32,arc:8},d:'Huge slugs at long range. Must be pointed almost straight at the enemy.'},
g:{n:'Gatling Gun',cat:2,cost:110,hp:50,m:1.1,wp:{k:'bolt',dmg:4,cd:.12,spd:30,rng:15,arc:25},d:'A hail of small rounds at short range.'},
f:{n:'Flak Cannon',cat:2,cost:90,hp:60,m:1.2,wp:{k:'flak',dmg:7,cd:1.3,spd:22,rng:11,arc:45,n:5,spread:.6},d:'Shotgun blast of five pellets. Brutal up close, useless far away.'},
i:{n:'Ion Cannon',cat:2,cost:140,hp:50,m:1.1,wp:{k:'ion',dmg:20,cd:1.6,spd:20,rng:20,arc:30,ion:1},d:'Triple damage to shields, half damage to hull. Pair it with something else.'},
L:{n:'Heavy Laser',cat:2,cost:260,hp:70,m:2,wp:{k:'beam',dmg:75,cd:4,rng:22,arc:20,big:1},d:'The Super Mega Ultra laser: a huge instant beam that needs aiming.'},
S:{n:'Shield Generator',cat:3,cost:150,hp:60,m:1.2,sh:{r:3.2,max:160,regen:14},d:'Projects a bubble that absorbs hits on blocks within 3 cells.'},
s:{n:'Missile Pod',cat:7,cost:110,hp:50,m:1,wp:{k:'missile',dmg:34,cd:2.6,spd:13,rng:30,arc:90},d:'Slow homing missile with a big warhead.'},
w:{n:'Swarm Rack',cat:7,cost:180,hp:60,m:1.2,wp:{k:'missile',dmg:12,cd:3,spd:15,rng:26,arc:120,n:3},d:'Fires three small homing missiles at once.'},
t:{n:'Torpedo Tube',cat:7,cost:220,hp:60,m:1.6,wp:{k:'torp',dmg:110,cd:6,spd:9,rng:30,arc:15,splash:1.7},d:'Slow unguided torpedo. Explodes and damages every block around where it hits.'},
B:{n:'Ram Prow',cat:6,cost:80,hp:200,m:2.2,red:.3,mel:{dps:22,reach:.8},d:'Armoured wedge that grinds whatever it touches. Takes 30% less damage.'},
X:{n:'Saw Blade',cat:6,cost:150,hp:60,m:1.2,mel:{dps:75,reach:.95},d:'Spinning blade that tears through blocks it touches. Melee ignores shields.'},
D:{n:'Drill',cat:6,cost:130,hp:80,m:1.4,mel:{dps:45,reach:1.05,pierce:1},d:'Bores through anything: ignores shields and armour damage reduction.'},
'+':{n:'Repair Bay',cat:8,cost:140,hp:60,m:1.2,rep:{r:3,rate:7},d:'Slowly repairs the most damaged block within 3 cells.'}};
for(const p of Object.values(PARTS)){p.hp*=3;if(p.sh){p.sh.max*=3;p.sh.regen*=1.2}if(p.rep)p.rep.rate*=3}
const CATS=[['Armour',1],['Engines',1],['Weapons',1],['Shielding',1],['Hangars',0],['Manipulators',0],['Melee',1],['Missiles',1],['Engineering',1]];
const rotatable=t=>t!=='C';
const MODES={collide:{n:'Collide',r:0},close:{n:'Close range',r:6},medium:{n:'Medium range',r:14},far:{n:'Long range',r:26}};
const modeOf=d=>MODES[d.mode]?d.mode:d.dist<5?'collide':d.dist<25?'close':d.dist<60?'medium':'far';
function fromRows(name,motto,c1,c2,spd,dist,rows){const b=[],oy=Math.floor((G-rows.length)/2),ox=Math.floor((G-rows[0].length)/2);
 rows.forEach((row,y)=>[...row].forEach((ch,x)=>{if(ch!=='.')b.push({x:x+ox,y:y+oy,t:ch,r:0})}));const d={name,motto,c1,c2,spd,dist,blocks:b,preset:1};d.mode=modeOf(d);return d}
const PRESETS=[
 fromRows('Beginner','Lets Try This','#9aa7b5','#3ddc6a',60,35,['..p.p..','.hhChh.','.eE.Ee.']),
 fromRows('Wasp','Sting and run','#e8c547','#2a2a2a',95,30,['.p.p.','.hCh.','.m.m.','.E.E.']),
 fromRows('Bulwark','Come and get it','#7a8796','#ff7a3c',35,40,['..r..','.HpH.','HHCHH','.S+S.','.eEe.']),
 fromRows('Hornet','Never stand still','#c23b5a','#ffd0dc',70,75,['.s.s.','hhChh','.w.w.','.mEm.']),
 fromRows('Lancer','Burn bright','#2f8f83','#b8fff2',60,45,['..l..','.lCl.','.hSh.','.eEe.']),
 fromRows('Buzzsaw','Hug the enemy','#d0d4dc','#e0312b',95,0,['.XDX.','.hCh.','.mEm.']),
 fromRows('Storm','Shields mean nothing','#4a3b8f','#c9a8ff',55,30,['..i..','.fCf.','.hSh.','.eEe.']),
 fromRows('Leviathan','One shot, one kill','#3a5160','#ffb347',40,65,['..t..','.hCh.','HLhLH','.eEe.'])];
const costOf=d=>d.blocks.reduce((a,b)=>a+PARTS[b.t].cost,0);
function connected(blocks,core){const m=new Map(blocks.map(b=>[b.x+','+b.y,b])),seen=new Set([core.x+','+core.y]),q=[core];
 while(q.length){const b=q.pop();for(const[dx,dy]of DIRS){const k=(b.x+dx)+','+(b.y+dy);if(m.has(k)&&!seen.has(k)){seen.add(k);q.push(m.get(k))}}}return seen}
function validate(d){const e=[],cores=d.blocks.filter(b=>b.t==='C'),cost=costOf(d);
 if(cores.length!==1)e.push('Needs exactly one Command Core');
 if(cost>BUDGET)e.push('Over budget by '+(cost-BUDGET));
 if(!d.blocks.some(b=>PARTS[b.t].lin))e.push('Needs at least one engine');
 if(!d.blocks.some(b=>PARTS[b.t].wp||PARTS[b.t].mel))e.push('Needs at least one weapon');
 let loose=[];if(cores.length===1){const c=connected(d.blocks,cores[0]);loose=d.blocks.filter(b=>!c.has(b.x+','+b.y));if(loose.length)e.push(loose.length+' block(s) not connected to the core')}
 return{errs:e,loose}}
function stats(d){let hp=0,m=0,dps=0,rot=0,fwd=0;for(const b of d.blocks){const p=PARTS[b.t];hp+=p.hp;m+=p.m;if(p.wp)dps+=p.wp.dmg*(p.wp.n||1)/p.wp.cd;if(p.mel)dps+=p.mel.dps;if(p.lin){rot+=p.rot;if(!b.r)fwd+=p.lin}}
 return{hp,m,dps,rot,cost:costOf(d),speed:m?fwd/m/DRAG:0}}
function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const wrap=a=>{a=(a+Math.PI)%(2*Math.PI);if(a<0)a+=2*Math.PI;return a-Math.PI};
const toW=(s,x,y)=>{const c=Math.cos(s.a),n=Math.sin(s.a);return[s.x+c*x-n*y,s.y+n*x+c*y]};
const toL=(s,x,y)=>{const dx=x-s.x,dy=y-s.y,c=Math.cos(s.a),n=Math.sin(s.a);return[c*dx+n*dy,-n*dx+c*dy]};
const dirW=(s,r)=>{const[dx,dy]=DIRS[r],c=Math.cos(s.a),n=Math.sin(s.a);return[c*dx-n*dy,n*dx+c*dy]};
const hpSum=s=>{let h=0;for(const b of s.blocks.values())h+=Math.max(0,b.hp);return h};
function props(s){let m=0,I=0,rot=0,R=0;for(const b of s.blocks.values()){const p=PARTS[b.t];m+=p.m;I+=p.m*(b.x*b.x+b.y*b.y);rot+=p.rot||0;R=Math.max(R,Math.hypot(b.x,b.y))}
 s.m=m||1;s.I=I+m*.5+1;s.rot=rot;s.R=R+.75}
function mkShip(d,side){const core=d.blocks.find(b=>b.t==='C'),blocks=new Map();
 for(const b of d.blocks){const p=PARTS[b.t],nb={x:b.x-core.x,y:b.y-core.y,t:b.t,r:b.r||0,hp:p.hp,max:p.hp,cd:.5+side*.05,ch:p.sh?p.sh.max:0,fire:0};blocks.set(nb.x+','+nb.y,nb)}
 const s={d,side,blocks,x:side?32:-32,y:0,a:side?-Math.PI/2:Math.PI/2,vx:0,vy:0,w:0,alive:true,c1:d.c1,c2:d.c2,thr:.3+.7*d.spd/100,pref:MODES[modeOf(d)].r,press:modeOf(d)==='collide',strafe:side?1:-1,stT:2,aDes:0,mx:0,my:0};
 props(s);s.hp0=hpSum(s);return s}
function mkBattle(dA,dB,seed){return{s:[mkShip(dA,0),mkShip(dB,1)],P:[],fx:[],deb:[],t:0,R:rng(seed),seed,over:false,win:-1,why:''}}
function think(B,s,e){const dx=e.x-s.x,dy=e.y-s.y,d=Math.hypot(dx,dy)||1,ux=dx/d,uy=dy/d;let ax=0,ay=0;
 for(const b of s.blocks.values()){const w=PARTS[b.t].wp,ml=PARTS[b.t].mel;if(!w&&!ml)continue;const k=ml?ml.dps/4:w.dmg*(w.n||1)/w.cd/(w.arc+10);ax+=DIRS[b.r][0]*k;ay+=DIRS[b.r][1]*k}
 s.aDes=Math.atan2(dx,-dy)-((ax||ay)?Math.atan2(ax,-ay):0);
 s.stT-=DT;if(s.stT<=0){s.strafe=B.R()<.5?-1:1;s.stT=3+B.R()*4}
 const px=-uy*s.strafe,py=ux*s.strafe;let mx,my;
 if(s.press){mx=ux+px*.15;my=uy+py*.15}else if(d>s.pref+3){mx=ux+px*.3;my=uy+py*.3}else if(d<s.pref-3){mx=-ux+px*.5;my=-uy+py*.5}else if(s.press){mx=ux+px*.25;my=uy+py*.25}else{mx=px+ux*(d-s.pref)*.2;my=py+uy*(d-s.pref)*.2}
 const l=Math.hypot(mx,my)||1;s.mx=mx/l;s.my=my/l}
function move(s){let fx=0,fy=0;for(const b of s.blocks.values()){const p=PARTS[b.t];if(!p.lin)continue;b.fire=0;const[wx,wy]=dirW(s,b.r);
  if(wx*s.mx+wy*s.my>.3){const f=p.lin*s.thr;fx+=wx*f;fy+=wy*f;b.fire=1}}
 const r=Math.hypot(s.x,s.y);if(r>ARENA){fx-=s.x/r*(r-ARENA)*s.m*3;fy-=s.y/r*(r-ARENA)*s.m*3}
 s.vx+=fx/s.m*DT;s.vy+=fy/s.m*DT;s.vx*=1-DRAG*DT;s.vy*=1-DRAG*DT;s.x+=s.vx*DT;s.y+=s.vy*DT;
 const err=wrap(s.aDes-s.a),al=(s.rot*4+8)/s.I*(.6+.4*s.thr),wd=Math.sign(err)*Math.min(3,Math.sqrt(2*al*Math.abs(err)));
 s.w+=Math.max(-al*DT,Math.min(al*DT,wd-s.w));s.a=wrap(s.a+s.w*DT)}
function collide(B){const[a,b]=B.s;if(!a.alive||!b.alive||Math.hypot(b.x-a.x,b.y-a.y)>a.R+b.R)return;
 const bw=[...b.blocks.values()].map(k=>toW(b,k.x,k.y));let px=0,py=0,n=0,deep=0;
 for(const k of a.blocks.values()){const[ax,ay]=toW(a,k.x,k.y);for(const[bx,by]of bw){const ex=bx-ax,ey=by-ay,d=Math.hypot(ex,ey);if(d<.95&&d>1e-6){px+=ex/d;py+=ey/d;n++;deep=Math.max(deep,.95-d)}}}
 if(!n)return;const l=Math.hypot(px,py)||1,nx=px/l,ny=py/l,o=Math.min(.4,deep)/2;a.x-=nx*o;a.y-=ny*o;b.x+=nx*o;b.y+=ny*o;
 const rv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(rv<0){const j=-1.3*rv/(1/a.m+1/b.m);a.vx-=j*nx/a.m;a.vy-=j*ny/a.m;b.vx+=j*nx/b.m;b.vy+=j*ny/b.m}}
function blockAt(e,x,y){if(!e.alive||Math.hypot(x-e.x,y-e.y)>e.R)return null;const[lx,ly]=toL(e,x,y);return e.blocks.get(Math.round(lx)+','+Math.round(ly))||null}
function hitAt(B,e,x,y,dmg,ion){const b=blockAt(e,x,y);if(!b)return false;const[lx,ly]=toL(e,x,y),sm=ion?3:1;
 for(const g of e.blocks.values()){const sh=PARTS[g.t].sh;if(!sh||g.ch<=0)continue;
  if(Math.hypot(lx-g.x,ly-g.y)<=sh.r){g.ch-=dmg*sm;B.fx.push({k:'shield',s:e.side,x:g.x,y:g.y,r:sh.r,t:.2});if(g.ch>=0)return true;dmg=-g.ch/sm;g.ch=0;break}}
 damage(B,e,b,dmg*(ion?.5:1),x,y);return true}
function damage(B,e,b,dmg,x,y,pierce,quiet){if(!e.blocks.has(b.x+','+b.y))return;b.hp-=dmg*(pierce?1:1-(PARTS[b.t].red||0));if(!quiet)B.fx.push({k:'hit',x,y,t:.15});if(b.hp>0)return;
 const[wx,wy]=toW(e,b.x,b.y);B.fx.push({k:'boom',x:wx,y:wy,t:b.t==='C'?1.2:.5,big:b.t==='C'});e.blocks.delete(b.x+','+b.y);
 if(b.t==='C'){e.alive=false;for(const r of e.blocks.values())debris(B,e,r);e.blocks.clear();return}
 const seen=new Set(['0,0']),q=[[0,0]];while(q.length){const[cx,cy]=q.pop();for(const[dx,dy]of DIRS){const k=(cx+dx)+','+(cy+dy);if(e.blocks.has(k)&&!seen.has(k)){seen.add(k);q.push([cx+dx,cy+dy])}}}
 for(const[k,r]of[...e.blocks])if(!seen.has(k)){e.blocks.delete(k);debris(B,e,r)}props(e)}
function debris(B,e,b){const[wx,wy]=toW(e,b.x,b.y),dx=wx-e.x,dy=wy-e.y,l=Math.hypot(dx,dy)||1;
 B.deb.push({b,x:wx,y:wy,a:e.a,vx:e.vx+dx/l*2.5,vy:e.vy+dy/l*2.5,w:(b.x-b.y)%3*.7||.8,t:5,c1:e.c1,c2:e.c2})}
function weapons(B,s,e){if(!e.alive)return;for(const b of s.blocks.values()){const w=PARTS[b.t].wp;if(!w)continue;b.cd-=DT;if(b.cd>0)continue;
 const[ox,oy]=toW(s,b.x,b.y),dx=e.x-ox,dy=e.y-oy,d=Math.hypot(dx,dy);if(d>w.rng)continue;const[fx,fy]=dirW(s,b.r);
 if(Math.acos(Math.max(-1,Math.min(1,(fx*dx+fy*dy)/d)))*57.2958>w.arc)continue;
 b.cd=w.cd*(.9+B.R()*.2);const ux=dx/d,uy=dy/d;
 if(w.k==='beam'){let hx=ox+ux*w.rng,hy=oy+uy*w.rng;for(let t=.5;t<w.rng;t+=.25){const x=ox+ux*t,y=oy+uy*t;if(hitAt(B,e,x,y,w.dmg)){hx=x;hy=y;break}}B.fx.push({k:'beam',x:ox,y:oy,x2:hx,y2:hy,t:w.big?.35:.15,o:s.side,big:w.big})}
 else for(let i=0;i<(w.n||1);i++){const sp=(B.R()-.5)*(w.k==='rail'?.02:.08)+(w.n>1?(i/(w.n-1)-.5)*(w.spread||.8):0),c=Math.cos(sp),n=Math.sin(sp);let vx=ux*c-uy*n,vy=ux*n+uy*c;
  if(w.k==='missile'){vx=fx*.6+vx*.4;vy=fy*.6+vy*.4;const l=Math.hypot(vx,vy);vx/=l;vy/=l}
  B.P.push({x:ox,y:oy,vx:vx*w.spd+s.vx,vy:vy*w.spd+s.vy,spd:w.spd,dmg:w.dmg,o:s.side,k:w.k,ion:w.ion,splash:w.splash,life:w.rng/w.spd*1.6})}
 B.fx.push({k:'flash',x:ox,y:oy,t:.08})}}
function projectiles(B){for(const p of B.P){const e=B.s[1-p.o];
 if(p.k==='missile'&&e.alive){const dx=e.x-p.x,dy=e.y-p.y,d=Math.hypot(dx,dy)||1;p.vx+=(dx/d*p.spd*1.3-p.vx)*2.2*DT;p.vy+=(dy/d*p.spd*1.3-p.vy)*2.2*DT}
 const n=Math.ceil(Math.hypot(p.vx,p.vy)*DT/.4)||1;for(let i=0;i<n;i++){p.x+=p.vx*DT/n;p.y+=p.vy*DT/n;if(hitAt(B,e,p.x,p.y,p.dmg,p.ion)){p.dead=1;if(p.splash)splash(B,e,p.x,p.y,p.dmg*.5,p.splash);break}}
 p.life-=DT;if(p.life<=0)p.dead=1}B.P=B.P.filter(p=>!p.dead)}
function splash(B,e,x,y,dmg,r){if(!e.alive)return;const[lx,ly]=toL(e,x,y);B.fx.push({k:'boom',x,y,t:.7,big:0,r});
 for(const b of[...e.blocks.values()]){const d=Math.hypot(b.x-lx,b.y-ly);if(d<=r&&d>.3)damage(B,e,b,dmg*(1-d/r/2),x,y,0,1);if(!e.alive)return}}
function melee(B,s,e){for(const b of s.blocks.values()){const ml=PARTS[b.t].mel;if(!ml)continue;b.fire=0;if(!e.alive)continue;const[dx,dy]=DIRS[b.r],[tx,ty]=toW(s,b.x+dx*ml.reach,b.y+dy*ml.reach),t=blockAt(e,tx,ty);
 if(t){b.fire=1;damage(B,e,t,ml.dps*DT,tx,ty,ml.pierce,(Math.round(B.t*60)%5)!==0)}}}
function support(s){for(const b of s.blocks.values()){const p=PARTS[b.t];if(p.sh)b.ch=Math.min(p.sh.max,b.ch+p.sh.regen*DT);
 if(p.rep){b.fire=0;let worst=null,wf=1;for(const o of s.blocks.values()){if(o===b)continue;const f=o.hp/o.max;if(f<wf&&Math.hypot(o.x-b.x,o.y-b.y)<=p.rep.r){wf=f;worst=o}}
  if(worst){worst.hp=Math.min(worst.max,worst.hp+p.rep.rate*DT);b.fire=1}}}}
function step(B){if(B.over)return;B.t+=DT;B.fx=B.fx.filter(f=>(f.t-=DT)>0);
 for(const d of B.deb){d.x+=d.vx*DT;d.y+=d.vy*DT;d.a+=d.w*DT;d.t-=DT}B.deb=B.deb.filter(d=>d.t>0);
 const[a,b]=B.s;if(a.alive&&b.alive){think(B,a,b);think(B,b,a)}for(const s of B.s)if(s.alive)move(s);collide(B);
 weapons(B,a,b);weapons(B,b,a);melee(B,a,b);melee(B,b,a);projectiles(B);for(const s of B.s)if(s.alive)support(s);
 if(!a.alive||!b.alive){B.over=true;B.win=a.alive?0:b.alive?1:-1;B.why='Core destroyed'}
 else if(B.t>=TLIM){const fa=hpSum(a)/a.hp0,fb=hpSum(b)/b.hp0;B.over=true;B.win=fa>=fb?0:1;B.why='Time up: decided on hull remaining ('+Math.round(fa*100)+'% vs '+Math.round(fb*100)+'%)'}}
function run(dA,dB,seed){const B=mkBattle(dA,dB,seed);while(!B.over)step(B);return B}
return{MODES,modeOf,G,BUDGET,DT,TLIM,ARENA,DIRS,PARTS,CATS,PRESETS,rotatable,validate,stats,costOf,mkBattle,step,run,hpSum,toW}})();
if(typeof module!=='undefined'&&module.exports)module.exports=TF;
