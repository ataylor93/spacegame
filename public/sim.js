/* Tactics Forever remake: shared battle simulation.
   Runs in the browser (window.TF) and in Node (require). Deterministic for a given seed.
   Part figures marked o:1 follow the original game's data (Steam app 413120, Unity scene TacticsForeverServer):
   health, cost, mass, engine strengths, projectile damage/fire rate/speed/life, tracking arcs, shield size,
   the 1,350 budget, overtime and stalemate rules. Everything else is our own design. */
const TF=(()=>{
const G=11,BUDGET=1350,DT=1/60,DRAG=.12,TLIM=120,ARENA=64; // low drag: ships drift and coast
const THRUST=1.4,TURN=.75,DMG=1.5; // speed tuning on top of the original engine strengths
const DIRS=[[0,-1],[1,0],[0,1],[-1,0]];

/* Pieces occupy a grid cell. k = kind. */
const PIECES={
C:{n:'Core',k:'core',cat:0,cost:100,hp:250,m:10,o:1,d:'The heart of the ship. One per ship: lose it and you lose the fight.'},
a:{n:'Basic Armour',k:'armour',cat:0,cost:100,hp:150,m:1,o:1,d:'The original plate. Weapons are mounted on top of armour.'},
H:{n:'Heavy Armour',k:'armour',cat:0,cost:150,hp:400,m:3,d:'Thick plate. Soaks punishment but weighs the ship down.'},
R:{n:'Reactive Armour',k:'armour',cat:0,cost:175,hp:250,m:1.5,red:.4,d:'Takes 40% less damage from every hit.'},
e:{n:'Basic Engine',k:'engine',cat:1,cost:100,hp:100,m:1,lin:3,rot:3,o:1,d:'Weak push and weak turning, as on the Basic Drone.'},
E:{n:'Thrust Engine MK1',k:'engine',cat:1,cost:100,hp:100,m:1,lin:50,rot:0,o:1,d:'Much better than the Basic Engine. Pure straight-line thrust.'},
m:{n:'Maneuvre Engine MK1',k:'engine',cat:1,cost:100,hp:100,m:1,lin:0,rot:10,o:1,d:'No push at all, but turns the ship quickly.'},
U:{n:'Burst Thruster',k:'engine',cat:1,cost:125,hp:100,m:1,lin:0,rot:2,burst:{f:220,dur:.3,cd:2.5},d:'Fires short, powerful kicks (0.3 s every 2.5 s). Ships use them to dodge and to change course fast.'},
S:{n:'Basic Shield',k:'shield',cat:3,cost:200,hp:100,m:10,sh:{max:350,r:5},o:1,d:'A bubble that stops projectiles. Recharges slowly on its own; much faster with a Generator and Capacitor.'},
K:{n:'Basic Capacitor',k:'cap',cat:3,cost:200,hp:100,m:10,o:1,d:'Stores power for the shields. Pair with a Generator.'},
P:{n:'Basic Generator',k:'gen',cat:3,cost:200,hp:100,m:10,o:1,d:'Makes power for the shields. Pair with a Capacitor.'},
X:{n:'Sawblades',k:'melee',cat:6,cost:100,hp:200,m:1,mel:{dps:15,reach:1.4},o:1,d:'Spinning blades that tear into whatever they touch. Melee ignores shields.'},
F:{n:'Flail',k:'melee',cat:6,cost:100,hp:200,m:1,mel:{dps:16,reach:1.9,swing:1},o:1,d:'A spiked ball on a chain with extra reach.'},
M:{n:'Magnetic Flail',k:'melee',cat:6,cost:100,hp:200,m:1,mel:{dps:11,reach:1.9,swing:1,pull:8},o:1,d:'Flail with a magnet that drags nearby enemies in.'},
Q:{n:'Grappler',k:'melee',cat:6,cost:100,hp:200,m:5,grap:{range:16,spring:10},o:1,d:'Fires a hook when pointed straight at the enemy core (within 16) and reels it in.'},
B:{n:'Ramming Prow',k:'melee',cat:6,cost:100,hp:300,m:2,red:.3,mel:{dps:10,reach:1.3},o:1,d:'An unreleased part found in the original files. Armoured wedge for ramming.'},
D:{n:'Drill',k:'melee',cat:6,cost:125,hp:150,m:1.4,mel:{dps:18,reach:1.5,pierce:1},d:'Bores through anything, ignoring armour damage reduction.'},
'+':{n:'Repair Bay',k:'util',cat:8,cost:150,hp:100,m:1.2,rep:{r:3,rate:6},d:'Slowly repairs the most damaged block within 3 cells.'}};

/* Weapons are mounted on armour. phys = damage to blocks, shock = damage to shields, cd = seconds between shots,
   arc = tracking half-angle in degrees, trk = turret turn rate in degrees/second. */
const WEAPONS={
b:{n:'Energy Blaster',k:'bolt',cat:2,cost:100,cd:1,phys:6,shock:12,spd:32,life:3,arc:45,trk:35,acc:.25,o:1,d:'The all-rounder. Hits shields twice as hard as hull.'},
u:{n:'Mass Thrower',k:'mass',cat:2,cost:100,cd:.5,phys:3,shock:1,spd:64,life:2,arc:45,trk:35,acc:.25,o:1,d:'Fast, light slugs. Good against hull, poor against shields.'},
p:{n:'Phase Cannon',k:'phase',cat:2,cost:100,cd:4,phys:5,shock:100,spd:48,life:5,arc:45,trk:35,acc:.25,o:1,d:'Slow, huge shield-breaking orb. Barely scratches hull.'},
$:{n:'Money Shot',k:'money',cat:2,cost:100,cd:.5,phys:3,shock:1,spd:64,life:2,arc:45,trk:35,acc:.25,o:1,d:'From the Bling DLC: a Mass Thrower that fires coins.'},
c:{n:'Coherent Laser',k:'beam',cat:2,cost:100,cd:.25,phys:3,shock:3,rng:40,arc:5,trk:35,o:1,d:'Rapid instant beam, but only tracks 5° either way.'},
r:{n:'Railgun',k:'rail',cat:2,cost:100,cd:3,phys:30,shock:15,spd:120,life:.6,arc:5,trk:55,acc:.05,o:1,d:'Heavy slug at long range. Tracks only 5° either way.'},
g:{n:'Gatling Gun',k:'bolt',cat:2,cost:125,cd:.15,phys:1.5,shock:1,spd:50,life:.6,arc:30,trk:60,acc:.6,d:'Hail of small rounds at short range.'},
f:{n:'Flak Cannon',k:'flak',cat:2,cost:125,cd:1.5,phys:3,shock:2,spd:30,life:.6,arc:45,trk:35,pel:5,spread:.6,d:'Shotgun blast of five pellets. Brutal up close.'},
l:{n:'Laser Turret',k:'beam',cat:2,cost:150,cd:1,phys:5,shock:5,rng:30,arc:180,trk:90,d:'Instant beam that can turn to face any direction.'},
s:{n:'Singleshot Launcher',k:'missile',cat:7,cost:100,cd:2,dmg:8,thr:27.5,drag:2,steer:2.25,life:30,arc:45,trk:35,acc:.5,o:1,d:'Guided missile. Shields only take 5 from a missile.'},
d:{n:'Rapid Disabler Launcher',k:'disabler',cat:7,cost:100,cd:.5,dmg:1,thr:180,drag:5,steer:6.75,life:15,arc:45,trk:35,acc:.5,stun:1.5,o:1,d:'Fast little missiles that knock out the part they hit for 1.5 s.'},
n:{n:'Basic Mine Layer',k:'mine',cat:7,cost:100,cd:4,phys:12,shock:2,spd:5,drag:.33,life:60,arm:.75,arc:0,spread:55,o:1,d:'Drops drifting mines that arm after 0.75 s.'},
N:{n:'Magnetic Mine Layer',k:'mine',cat:7,cost:125,cd:4,phys:6,shock:2,spd:5,drag:1,life:60,arm:.75,arc:0,spread:55,seek:{max:5,acc:2,rng:64},o:1,d:'Mines that creep towards the enemy.'},
w:{n:'Swarm Rack',k:'missile',cat:7,cost:150,cd:3,dmg:4,pel:3,spread:.8,thr:30,drag:2,steer:3,life:12,arc:60,trk:35,d:'Three small guided missiles at once.'},
T:{n:'Torpedo Tube',k:'torp',cat:7,cost:175,cd:6,phys:40,shock:20,spd:12,life:4,arc:10,trk:20,splash:2,d:'Slow unguided torpedo that damages every block near where it hits.'}};
for(const w of Object.values(WEAPONS)){w.mount=1;w.rng=w.rng||(w.k==='missile'||w.k==='disabler'?60:w.k==='mine'?40:Math.min(90,w.spd*w.life))}
const PARTS=Object.assign({},PIECES,WEAPONS);
const CATS=[['Armour',1],['Engines',1],['Weapons',1],['Shielding',1],['Hangars',0],['Manipulators',0],['Melee',1],['Missiles',1],['Engineering',1]];
const MODES={collide:{n:'Collide',r:0},close:{n:'Close range',r:8},medium:{n:'Medium range',r:18},far:{n:'Long range',r:32}};
const modeOf=d=>MODES[d.mode]?d.mode:(d.dist|0)<5?'collide':d.dist<25?'close':d.dist<60?'medium':'far';
const isArmour=t=>!!PIECES[t]&&PIECES[t].k==='armour';
const rotatable=t=>t!=='C';

/* Preset rows: tokens separated by spaces. Token = piece, mount ('.' for none), optional piece rotation, optional mount rotation. '--' = empty. */
function fromRows(name,motto,c1,c2,spd,mode,rows){const R=rows.map(r=>r.trim().split(/\s+/)),b=[],oy=Math.floor((G-R.length)/2),ox=Math.floor((G-R[0].length)/2);
 R.forEach((row,y)=>row.forEach((tk,x)=>{if(tk[0]==='-')return;const c={x:x+ox,y:y+oy,t:tk[0],r:+(tk[2]||0)};if(tk[1]&&tk[1]!=='.'){c.m=tk[1];c.mr=+(tk[3]||0)}b.push(c)}));
 return{name,motto,c1,c2,spd,mode,dist:MODES[mode].r,blocks:b,preset:1}}
const PRESETS=[
 fromRows('Basic Drone','The Nameless One','#8e99a6','#5fd6ff',100,'medium',['-- ab --','a. C. a.','e. -- e.']),
 fromRows('Interceptor','Faster than you','#e8c547','#2a2a2a',90,'close',['ab as ab','a. C. a.','E. U. E.']),
 fromRows('Bastion','Come and get it','#7a8796','#ff7a3c',50,'medium',['ap C. ab','K. S. P.','E. -- E.']),
 fromRows('Buzzsaw','Hug the enemy','#d0d4dc','#e0312b',100,'collide',['-- X. Q. X. --','F.3 a. C. a. F.1','-- E. m. E. --']),
 fromRows('Minelayer','Watch your step','#2f6f4f','#ffd25a',80,'medium',['ab -- ab','aN C. aN','E. m. E.']),
 fromRows('Lancer','One shot at a time','#2f8f83','#b8fff2',60,'far',['-- ar --','ac C. ac','m. E. m.']),
 fromRows('Gunboat','Up close and personal','#c23b5a','#ffd0dc',85,'close',['ag af ag','a. C. a.','E. U. E.']),
 fromRows('Leviathan','Slow but certain','#3a5160','#ffb347',50,'far',['-- aT --','Hw C. Hw','E. +. E.'])];
const costOf=d=>d.blocks.reduce((a,b)=>a+(PIECES[b.t]?PIECES[b.t].cost:0)+(b.m&&WEAPONS[b.m]?WEAPONS[b.m].cost:0),0);
function connected(blocks,core){const m=new Map(blocks.map(b=>[b.x+','+b.y,b])),seen=new Set([core.x+','+core.y]),q=[core];
 while(q.length){const b=q.pop();for(const[dx,dy]of DIRS){const k=(b.x+dx)+','+(b.y+dy);if(m.has(k)&&!seen.has(k)){seen.add(k);q.push(m.get(k))}}}return seen}
function validate(d){const e=[],cores=d.blocks.filter(b=>b.t==='C'),cost=costOf(d),P=t=>PIECES[t]||{};
 if(cores.length!==1)e.push('Needs exactly one Core');
 if(cost>BUDGET)e.push('Over budget by '+(cost-BUDGET));
 if(!d.blocks.some(b=>isArmour(b.t)))e.push('Needs 1+ armour');
 if(d.blocks.filter(b=>P(b.t).k==='engine').length<2)e.push('Needs 2+ engines');
 if(d.blocks.some(b=>b.m&&!isArmour(b.t)))e.push('A weapon is mounted on a non-armour piece');
 if(!d.blocks.some(b=>b.m||P(b.t).mel||P(b.t).grap))e.push('Needs at least one weapon');
 let loose=[];if(cores.length===1){const c=connected(d.blocks,cores[0]);loose=d.blocks.filter(b=>!c.has(b.x+','+b.y));if(loose.length)e.push(loose.length+' part(s) not connected to the core')}
 return{errs:e,loose}}
function stats(d){let hp=0,m=0,dps=0,shock=0,sh=0,rot=0,fwd=0;
 for(const b of d.blocks){const p=PIECES[b.t];if(!p)continue;hp+=p.hp;m+=p.m;if(p.k==='engine'){rot+=p.rot+p.lin*.15;if(!b.r)fwd+=p.lin}if(p.mel)dps+=p.mel.dps;if(p.sh)sh+=p.sh.max;
  const w=b.m&&WEAPONS[b.m];if(w){const n=w.pel||1;dps+=(w.phys!=null?w.phys:w.dmg)*n/w.cd;shock+=(w.shock!=null?w.shock:5)*n/w.cd}}
 return{hp,m,dps,shock,sh,rot,cost:costOf(d),speed:m?fwd*THRUST/m:0}}

function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const wrap=a=>{a=(a+Math.PI)%(2*Math.PI);if(a<0)a+=2*Math.PI;return a-Math.PI};
const bear=(x,y)=>Math.atan2(x,-y);
const toW=(s,x,y)=>{const c=Math.cos(s.a),n=Math.sin(s.a);return[s.x+c*x-n*y,s.y+n*x+c*y]};
const toL=(s,x,y)=>{const dx=x-s.x,dy=y-s.y,c=Math.cos(s.a),n=Math.sin(s.a);return[c*dx+n*dy,-n*dx+c*dy]};
const dirW=(s,r)=>{const[dx,dy]=DIRS[r],c=Math.cos(s.a),n=Math.sin(s.a);return[c*dx-n*dy,n*dx+c*dy]};
const hpSum=s=>{let h=0;for(const b of s.blocks.values())h+=Math.max(0,b.hp);return h};
function props(s){let m=0,I=0,rot=0,rcs=0,R=0,gens=0,caps=0;for(const b of s.blocks.values()){const p=PIECES[b.t];m+=p.m;I+=p.m*(b.x*b.x+b.y*b.y);if(p.k==='engine'){rot+=p.rot+p.lin*.15;rcs+=p.rot}if(p.k==='gen')gens++;if(p.k==='cap')caps++;R=Math.max(R,Math.hypot(b.x,b.y))}
 s.m=m||1;s.I=I+m*.3+1;s.rot=rot;s.rcs=rcs*3;{let f=0;for(const b of s.blocks.values()){const p=PIECES[b.t];if(p.k==='engine')f+=p.lin+(p.burst?p.burst.f*.25:0)}s.agile=Math.min(1,f*THRUST/s.m/8)}s.R=R+.75;s.gens=gens;s.caps=caps}
function mkShip(d,side){const core=d.blocks.find(b=>b.t==='C'),blocks=new Map();
 for(const b of d.blocks){const p=PIECES[b.t];if(!p)continue;const nb={x:b.x-core.x,y:b.y-core.y,t:b.t,r:b.r||0,m:b.m&&WEAPONS[b.m]?b.m:null,mr:b.mr||0,hp:p.hp,max:p.hp,cd:.6+side*.07,bt:0,bcd:1+side*.3,aim:0,stun:0,ch:p.sh?p.sh.max:0,down:0,fire:0};blocks.set(nb.x+','+nb.y,nb)}
 const mode=modeOf(d),s={d,side,blocks,x:side?32:-32,y:0,a:side?Math.PI/2:-Math.PI/2,vx:0,vy:0,w:0,alive:true,c1:d.c1,c2:d.c2,thr:.3+.7*(d.spd==null?60:d.spd)/100,
  pref:MODES[mode].r,press:mode==='collide',strafe:side?1:-1,stT:2,aDes:side?Math.PI/2:-Math.PI/2,mx:0,my:0,grab:null,wan:0,wTarget:0,wT:0,burst:0,dodge:0};
 props(s);s.hp0=hpSum(s);s.core0=PIECES.C.hp;return s}
function mkBattle(dA,dB,seed){const B={s:[mkShip(dA,0),mkShip(dB,1)],P:[],fx:[],deb:[],t:0,R:rng(seed),seed,over:false,win:-1,why:'',L:0,otStart:15,rad:ARENA,lastDmg:0,lastFire:0,fired:[0,0],hits:[0,0],fk:{},hk:{}};
 for(const s of B.s){s.vx=(B.R()-.5)*3;s.vy=(B.R()-.5)*3;s.w=(B.R()-.5)*.5}return B} // each ship starts with a little drift and spin

function think(B,s,e){const dx=e.x-s.x,dy=e.y-s.y,d=Math.hypot(dx,dy)||1,ux=dx/d,uy=dy/d;let ax=0,ay=0,tx=0,ty=0,kw=0,arcSum=0,maxR=0;
 for(const b of s.blocks.values()){const p=PIECES[b.t],w=b.m&&WEAPONS[b.m];
  if(p.k==='engine'&&b.stun<=B.t){const f=p.lin+(p.burst?p.burst.f*.15:0);tx+=DIRS[b.r][0]*f;ty+=DIRS[b.r][1]*f}
  let k=0,r=0,arc=0;
  if(w&&w.arc>0){k=(w.phys!=null?w.phys:w.dmg)*(w.pel||1)/w.cd/(w.arc+10);r=b.mr;arc=w.arc;maxR=Math.max(maxR,w.rng)}else if(w){maxR=Math.max(maxR,w.rng);continue}
  else if(p.mel){k=p.mel.dps/4;r=b.r;arc=15;maxR=Math.max(maxR,3)}else if(p.grap){k=4;r=b.r;arc=8;maxR=Math.max(maxR,p.grap.range)}else continue;
  ax+=DIRS[r][0]*k;ay+=DIRS[r][1]*k;kw+=k;arcSum+=arc*k}
 // where do we want to go?
 s.stT-=DT;if(s.stT<=0){s.strafe=B.R()<.5?-1:1;s.stT=3+B.R()*4}
 const px=-uy*s.strafe,py=ux*s.strafe;let mx,my;
 if(s.press){mx=ux+px*.15;my=uy+py*.15}
 else if(d>s.pref+3){mx=ux+px*.35;my=uy+py*.35}else if(d<s.pref-3){mx=-ux+px*.6;my=-uy+py*.6}else{mx=px+ux*(d-s.pref)*.2;my=py+uy*(d-s.pref)*.2}
 // random weaving: a drift off course that changes every second or so, plus occasional speed bursts
 s.wT-=DT;s.burst-=DT;if(s.wT<=0){s.wTarget=(B.R()-.5)*1.2*s.agile;s.wT=1.5+B.R()*2.5;if(B.R()<.3)s.burst=.4+B.R()*.6}
 s.wan+=(s.wTarget-s.wan)*Math.min(1,DT*1.2);{const w=s.wan*(s.press?.35:1),c=Math.cos(w),n=Math.sin(w),x=mx*c-my*n;my=mx*n+my*c;mx=x}
 // dodging: find enemy shots that will pass within our hull in the next 1.6 s and steer away from where they'd hit
 let ex=0,ey=0,urg=0;const danger=s.R+.6;
 for(const p of B.P){if(p.o===s.side)continue;const rx=p.x-s.x,ry=p.y-s.y;
  if(p.k==='mine'){if(p.arm&&p.age<p.arm)continue;const dd=Math.hypot(rx,ry);if(dd<danger+3&&dd>.01){const w=(1-dd/(danger+3))*1.5;ex-=rx/dd*w;ey-=ry/dd*w;urg+=w}continue}
  const vx=p.vx-s.vx,vy=p.vy-s.vy,v2=vx*vx+vy*vy;if(v2<.01)continue;const tca=-(rx*vx+ry*vy)/v2;if(tca<0||tca>1.6)continue;
  const cx=rx+vx*tca,cy=ry+vy*tca,miss=Math.hypot(cx,cy);if(miss>danger)continue;
  const big=p.k==='rail'||p.k==='torp'||p.k==='phase'?2.2:p.k==='missile'?1.3:1,w=(1-miss/danger*.7)*(1-tca/1.6)*big;
  let ax=-cx,ay=-cy,al=Math.hypot(ax,ay);if(al<.3){ax=-vy*s.strafe;ay=vx*s.strafe;al=Math.hypot(ax,ay)||1}
  ex+=ax/al*w;ey+=ay/al*w;urg+=w}
 s.dodge=Math.min(1,urg)*s.agile;if(urg>0&&s.agile>.1){const k=Math.min(3,urg*1.6)*s.agile;mx+=ex/urg*k;my+=ey/urg*k}
 const l=Math.hypot(mx,my)||1;s.mx=mx/l;s.my=my/l;
 // in space you steer your velocity: work out the burn needed to get from the current drift to the speed we want
 s.vmax=5+15*s.thr;s.dvx=s.mx*s.vmax-s.vx;s.dvy=s.my*s.vmax-s.vy;s.dl=Math.hypot(s.dvx,s.dvy);
 // which way to point: weapons at the enemy, engines along the way we want to go.
 // Turn towards the travel direction as far as the weapons' tracking arcs still allow them to bear.
 const aimH=bear(dx,dy)-((ax||ay)?bear(ax,ay):0),moveH=(tx||ty)&&s.dl>3+s.vmax*.15?bear(s.dvx,s.dvy)-bear(tx,ty):aimH;
 const slack=d>maxR+4||!kw?Math.PI:Math.min(Math.PI,Math.max(.15,(arcSum/kw)*Math.PI/180*.6));
 const sl=Math.min(Math.PI,slack+s.dodge*.35),want=aimH+Math.max(-sl,Math.min(sl,wrap(moveH-aimH)));
 s.aDes=wrap(s.aDes+wrap(want-s.aDes)*Math.min(1,DT*(1.6+s.dodge*2)))} // ease towards the new heading rather than snapping
function move(B,s){let fx=0,fy=0;const ux=s.dl>.01?s.dvx/s.dl:0,uy=s.dl>.01?s.dvy/s.dl:0,need=Math.min(1,s.dl/3);
 for(const b of s.blocks.values()){const p=PIECES[b.t];if(p.k!=='engine')continue;b.fire=0;if(p.burst)b.bcd-=DT;if(b.stun>B.t)continue;const[wx,wy]=dirW(s,b.r),al=wx*ux+wy*uy;
  if(p.lin&&s.dl>.5&&al>.35){const f=p.lin*THRUST*Math.min(1,(.5+.5*s.thr)*need+s.dodge*.5)*al;fx+=wx*f;fy+=wy*f;b.fire=1}
  if(p.burst){if(b.bt>0){b.bt-=DT;const f=p.burst.f*THRUST;fx+=wx*f;fy+=wy*f;b.fire=2}
   else if(b.bcd<=0&&al>.6&&(s.dodge>.25||s.dl>s.vmax*.6)){b.bt=p.burst.dur;b.bcd=p.burst.cd*(.9+B.R()*.2)}}}
 const rad=Math.max(0,B.rad),r=Math.hypot(s.x,s.y);if(r>rad&&r>.01){const k=(r-rad)*s.m*2;fx-=s.x/r*k;fy-=s.y/r*k}
 s.vx+=fx/s.m*DT;s.vy+=fy/s.m*DT;s.vx*=1-DRAG*DT;s.vy*=1-DRAG*DT;s.x+=s.vx*DT;s.y+=s.vy*DT;
 const err=wrap(s.aDes-s.a),al=(s.rot*6+4)*TURN/s.I*(.6+.4*s.thr),wd=Math.sign(err)*Math.min(2.4,Math.sqrt(2*al*Math.abs(err)));
 s.w+=Math.max(-al*DT,Math.min(al*DT,wd-s.w));s.a=wrap(s.a+s.w*DT)}
function collide(B){const[a,b]=B.s;if(!a.alive||!b.alive||Math.hypot(b.x-a.x,b.y-a.y)>a.R+b.R)return;
 const bw=[...b.blocks.values()].map(k=>toW(b,k.x,k.y));let px=0,py=0,n=0,deep=0;
 for(const k of a.blocks.values()){const[ax,ay]=toW(a,k.x,k.y);for(const[bx,by]of bw){const ex=bx-ax,ey=by-ay,d=Math.hypot(ex,ey);if(d<.95&&d>1e-6){px+=ex/d;py+=ey/d;n++;deep=Math.max(deep,.95-d)}}}
 if(!n)return;const l=Math.hypot(px,py)||1,nx=px/l,ny=py/l,o=Math.min(.4,deep)/2;a.x-=nx*o;a.y-=ny*o;b.x+=nx*o;b.y+=ny*o;
 const rv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(rv<0){const j=-1.3*rv/(1/a.m+1/b.m);a.vx-=j*nx/a.m;a.vy-=j*ny/a.m;b.vx+=j*nx/b.m;b.vy+=j*ny/b.m}}
function blockAt(e,x,y){if(!e.alive||Math.hypot(x-e.x,y-e.y)>e.R)return null;const[lx,ly]=toL(e,x,y);return e.blocks.get(Math.round(lx)+','+Math.round(ly))||null}
function shieldAt(B,e,x,y){if(!e.alive||Math.hypot(x-e.x,y-e.y)>e.R+5.5)return null;const[lx,ly]=toL(e,x,y);
 for(const g of e.blocks.values()){const sh=PIECES[g.t].sh;if(sh&&!g.down&&g.ch>0&&g.stun<=B.t&&(lx-g.x)**2+(ly-g.y)**2<=sh.r*sh.r)return g}return null}
function absorb(B,e,g,amt){g.ch-=amt*DMG;B.lastDmg=B.t;B.fx.push({k:'shield',s:e.side,x:g.x,y:g.y,t:.2});if(g.ch<=0){g.ch=0;g.down=1}}
function damage(B,e,b,dmg,x,y,pierce,quiet){if(!e.blocks.has(b.x+','+b.y))return;b.hp-=dmg*DMG*(pierce?1:1-(PIECES[b.t].red||0));B.lastDmg=B.t;if(!quiet)B.fx.push({k:'hit',x,y,t:.15});if(b.hp>0)return;
 const[wx,wy]=toW(e,b.x,b.y);B.fx.push({k:'boom',x:wx,y:wy,t:b.t==='C'?1.2:.5,big:b.t==='C'});e.blocks.delete(b.x+','+b.y);
 if(e.grab&&e.grab.b===b)e.grab=null;
 if(b.t==='C'){e.alive=false;e.grab=null;for(const r of e.blocks.values())debris(B,e,r);e.blocks.clear();return}
 const seen=new Set(['0,0']),q=[[0,0]];while(q.length){const[cx,cy]=q.pop();for(const[dx,dy]of DIRS){const k=(cx+dx)+','+(cy+dy);if(e.blocks.has(k)&&!seen.has(k)){seen.add(k);q.push([cx+dx,cy+dy])}}}
 for(const[k,r]of[...e.blocks])if(!seen.has(k)){e.blocks.delete(k);if(e.grab&&e.grab.b===r)e.grab=null;debris(B,e,r)}props(e)}
function debris(B,e,b){const[wx,wy]=toW(e,b.x,b.y),dx=wx-e.x,dy=wy-e.y,l=Math.hypot(dx,dy)||1;
 B.deb.push({b,x:wx,y:wy,a:e.a,vx:e.vx+dx/l*2.5,vy:e.vy+dy/l*2.5,w:((b.x-b.y)%3)*.7||.8,t:5,c1:e.c1,c2:e.c2})}
function coreHit(B,amt){for(const s of B.s){const c=s.alive&&s.blocks.get('0,0');if(c){const[x,y]=toW(s,0,0);damage(B,s,c,amt,x,y,1)}}}

function weapons(B,s,e){if(!e.alive)return;const fs=1+B.L,bonus=B.L*Math.PI/180;
 for(const b of s.blocks.values()){if(!b.m)continue;const w=WEAPONS[b.m];b.cd-=DT*fs;if(b.stun>B.t)continue;
  const[ox,oy]=toW(s,b.x,b.y),[fx,fy]=dirW(s,b.mr);let dx=e.x-ox,dy=e.y-oy;
  if(w.spd&&w.k!=='mine'){const rvx=e.vx-s.vx,rvy=e.vy-s.vy;let tt=Math.hypot(dx,dy)/w.spd;for(let it=0;it<2;it++){const qx=dx+rvx*tt*.85,qy=dy+rvy*tt*.85;tt=Math.hypot(qx,qy)/w.spd}dx+=rvx*tt*.85;dy+=rvy*tt*.85}
  const d=Math.hypot(dx,dy),base=bear(fx,fy),rel=wrap(bear(dx,dy)-base),arc=w.arc*Math.PI/180+bonus;
  if(w.arc>0){const want=Math.max(-arc,Math.min(arc,rel)),st=w.trk*Math.PI/180*DT;b.aim+=Math.max(-st,Math.min(st,want-b.aim))}
  if(b.cd>0||d>w.rng)continue;
  if(w.arc>0&&(Math.abs(rel)>arc||Math.abs(rel-b.aim)>.07))continue;
  b.cd=w.cd*(.95+B.R()*.1);B.lastFire=B.t;b.flash=B.t;
  const n=w.pel||1;
  for(let i=0;i<n;i++){let ang=base+b.aim;
   if(w.k==='mine')ang+=(B.R()-.5)*2*w.spread*Math.PI/180;else ang+=(B.R()-.5)*(w.acc||0)*.25+(n>1?(i/(n-1)-.5)*(w.spread||.8):0);
   const ux=Math.sin(ang),uy=-Math.cos(ang);
   if(w.k==='beam'){beam(B,s,e,ox,oy,ux,uy,w);continue}
   const p={k:w.k,o:s.side,x:ox,y:oy,age:0,life:w.life,phys:w.phys,shock:w.shock,dmg:w.dmg};
   if(w.k==='missile'||w.k==='disabler'){p.vx=ux*4+s.vx;p.vy=uy*4+s.vy;p.thr=w.thr;p.drag=w.drag;p.steer=w.steer;p.stun=w.stun;p.shock=5}
   else if(w.k==='mine'){p.vx=ux*w.spd+s.vx*.3;p.vy=uy*w.spd+s.vy*.3;p.drag=w.drag;p.arm=w.arm;p.seek=w.seek}
   else{p.vx=ux*w.spd+s.vx;p.vy=uy*w.spd+s.vy;p.splash=w.splash}
   B.P.push(p);B.fired[s.side]++;B.fk[p.k]=(B.fk[p.k]||0)+1}
  if(w.k!=='beam')B.fx.push({k:'flash',x:ox,y:oy,t:.08})}}
function beam(B,s,e,ox,oy,ux,uy,w){let hx=ox+ux*w.rng,hy=oy+uy*w.rng;
 for(let t=.5;t<w.rng;t+=.25){const x=ox+ux*t,y=oy+uy*t,g=shieldAt(B,e,x,y);if(g){absorb(B,e,g,w.shock);hx=x;hy=y;break}const b=blockAt(e,x,y);if(b){damage(B,e,b,w.phys,x,y);hx=x;hy=y;break}}
 B.fx.push({k:'beam',x:ox,y:oy,x2:hx,y2:hy,t:.12,o:s.side})}
function projectiles(B){for(const p of B.P){const e=B.s[1-p.o];p.age+=DT;
 if(p.thr){let h=bear(p.vx,p.vy);if(p.steer&&e.alive)h+=Math.max(-p.steer*DT,Math.min(p.steer*DT,wrap(bear(e.x-p.x,e.y-p.y)-h)));
  const sp=Math.hypot(p.vx,p.vy);p.vx=Math.sin(h)*sp;p.vy=-Math.cos(h)*sp;p.vx+=Math.sin(h)*p.thr*DT;p.vy+=-Math.cos(h)*p.thr*DT;p.vx*=1-p.drag*DT;p.vy*=1-p.drag*DT}
 else if(p.k==='mine'){p.vx*=1-p.drag*DT;p.vy*=1-p.drag*DT;
  if(p.seek&&e.alive){const dx=e.x-p.x,dy=e.y-p.y,d=Math.hypot(dx,dy);if(d<p.seek.rng&&d>.01){p.vx+=dx/d*p.seek.acc*DT;p.vy+=dy/d*p.seek.acc*DT;const sp=Math.hypot(p.vx,p.vy);if(sp>p.seek.max){p.vx*=p.seek.max/sp;p.vy*=p.seek.max/sp}}}}
 const armed=!p.arm||p.age>=p.arm,n=Math.ceil(Math.hypot(p.vx,p.vy)*DT/.4)||1;
 for(let i=0;i<n&&!p.dead;i++){p.x+=p.vx*DT/n;p.y+=p.vy*DT/n;if(!armed)continue;
  const g=shieldAt(B,e,p.x,p.y);if(g){absorb(B,e,g,p.shock);p.dead=1;B.hits[p.o]++;B.hk[p.k]=(B.hk[p.k]||0)+1;break}
  const b=blockAt(e,p.x,p.y);if(b){p.dead=1;B.hits[p.o]++;B.hk[p.k]=(B.hk[p.k]||0)+1;
   if(p.k==='missile'||p.k==='disabler'){damage(B,e,b,p.dmg,p.x,p.y);if(p.stun)b.stun=B.t+p.stun}else damage(B,e,b,p.phys,p.x,p.y);
   if(p.splash)splash(B,e,p.x,p.y,p.phys*.5,p.splash);if(p.k==='mine')B.fx.push({k:'boom',x:p.x,y:p.y,t:.5,big:0,r:1.2})}}
 p.life-=DT;if(p.life<=0)p.dead=1}B.P=B.P.filter(p=>!p.dead)}
function splash(B,e,x,y,dmg,r){if(!e.alive)return;const[lx,ly]=toL(e,x,y);B.fx.push({k:'boom',x,y,t:.7,big:0,r});
 for(const b of[...e.blocks.values()]){const d=Math.hypot(b.x-lx,b.y-ly);if(d<=r&&d>.3)damage(B,e,b,dmg*(1-d/r/2),x,y,0,1);if(!e.alive)return}}
function melee(B,s,e){for(const b of s.blocks.values()){const p=PIECES[b.t],ml=p.mel;if(!ml)continue;b.fire=0;if(!e.alive||b.stun>B.t)continue;
 const[dx,dy]=DIRS[b.r],[tx,ty]=toW(s,b.x+dx*ml.reach,b.y+dy*ml.reach);
 if(ml.pull){const ex=e.x-tx,ey=e.y-ty,d=Math.hypot(ex,ey);if(d<7&&d>.5){const f=ml.pull*DT;e.vx-=ex/d*f*s.m/(s.m+e.m);e.vy-=ey/d*f*s.m/(s.m+e.m);s.vx+=ex/d*f*e.m/(s.m+e.m);s.vy+=ey/d*f*e.m/(s.m+e.m)}}
 const[bx,by]=toW(s,b.x,b.y),[fx,fy]=dirW(s,b.r);let t=null,best=ml.reach+.5;
 if(Math.hypot(e.x-bx,e.y-by)<e.R+best)for(const o of e.blocks.values()){const[ox,oy]=toW(e,o.x,o.y),qx=ox-bx,qy=oy-by,d=Math.hypot(qx,qy);if(d<best&&(qx*fx+qy*fy)>=d*.35){best=d;t=o}}
 if(t){b.fire=1;const[ox,oy]=toW(e,t.x,t.y);damage(B,e,t,ml.dps*(1+B.L*.2)*DT,(ox+bx)/2,(oy+by)/2,ml.pierce,(Math.round(B.t*60)%5)!==0)}}}
function grapple(B,s,e){if(!e.alive){s.grab=null;return}
 if(s.grab){const b=s.grab.b,[gx,gy]=toW(s,b.x,b.y),dx=e.x-gx,dy=e.y-gy,d=Math.hypot(dx,dy);if(d>.5){const f=PIECES.Q.grap.spring*Math.min(d,20)*DT/2;e.vx-=dx/d*f/e.m*4;e.vy-=dy/d*f/e.m*4;s.vx+=dx/d*f/s.m*4;s.vy+=dy/d*f/s.m*4}return}
 for(const b of s.blocks.values()){if(b.t!=='Q'||b.stun>B.t)continue;const[gx,gy]=toW(s,b.x,b.y),[fx,fy]=dirW(s,b.r),dx=e.x-gx,dy=e.y-gy,d=Math.hypot(dx,dy);
  if(d<PIECES.Q.grap.range&&d>.01&&(fx*dx+fy*dy)/d>.985){s.grab={b};B.fx.push({k:'flash',x:gx,y:gy,t:.2});return}}}
function support(B,s){const rate=1+8*Math.min(s.gens,s.caps);
 for(const b of s.blocks.values()){const p=PIECES[b.t];if(b.stun>B.t)continue;
  if(p.sh){b.ch=Math.min(p.sh.max,b.ch+rate*DT);if(b.down&&b.ch>=p.sh.max*.5)b.down=0}
  if(p.rep){b.fire=0;let worst=null,wf=1;for(const o of s.blocks.values()){if(o===b)continue;const f=o.hp/o.max;if(f<wf&&Math.hypot(o.x-b.x,o.y-b.y)<=p.rep.r){wf=f;worst=o}}
   if(worst){worst.hp=Math.min(worst.max,worst.hp+p.rep.rate*DT);b.fire=1}}}}
function step(B){if(B.over)return;B.t+=DT;B.fx=B.fx.filter(f=>(f.t-=DT)>0);
 for(const d of B.deb){d.x+=d.vx*DT;d.y+=d.vy*DT;d.a+=d.w*DT;d.t-=DT}B.deb=B.deb.filter(d=>d.t>0);
 // overtime: every 15 s fire rate rises, tracking widens by 1 degree and the arena shrinks by 15
 const L=B.t<B.otStart?0:1+Math.floor((B.t-B.otStart)/15);
 if(L>B.L){B.L=L;B.rad-=15;if(B.rad<-25){B.rad=50;coreHit(B,15)}B.fx.push({k:'ot',t:2})}
 const[a,b]=B.s;if(a.alive&&b.alive){think(B,a,b);think(B,b,a)}for(const s of B.s)if(s.alive)move(B,s);
 grapple(B,a,b);grapple(B,b,a);collide(B);
 weapons(B,a,b);weapons(B,b,a);melee(B,a,b);melee(B,b,a);projectiles(B);for(const s of B.s)if(s.alive)support(B,s);
 // stalemate: no damage for 15 s or no shots for 5 s hurts both cores and starts overtime
 if(a.alive&&b.alive&&B.t>5&&(B.t-B.lastDmg>15||B.t-B.lastFire>5)){coreHit(B,15);B.lastDmg=B.lastFire=B.t;if(B.L===0)B.otStart=Math.min(B.otStart,B.t);B.fx.push({k:'stale',t:1.5})}
 if(!a.alive||!b.alive){B.over=true;B.win=a.alive?0:b.alive?1:-1;B.why='Core destroyed'}
 else if(B.t>=TLIM){const ca=(a.blocks.get('0,0')||{hp:0}).hp,cb=(b.blocks.get('0,0')||{hp:0}).hp,fa=hpSum(a)/a.hp0,fb=hpSum(b)/b.hp0;
  B.over=true;B.win=ca!==cb?(ca>cb?0:1):fa!==fb?(fa>fb?0:1):B.seed&1;B.why='Time up: decided on '+(ca!==cb?'core health':fa!==fb?'ship integrity':'the round seed')}}
function run(dA,dB,seed){const B=mkBattle(dA,dB,seed);while(!B.over)step(B);return B}
return{G,BUDGET,DT,TLIM,ARENA,DIRS,PIECES,WEAPONS,PARTS,CATS,MODES,modeOf,isArmour,PRESETS,rotatable,validate,stats,costOf,mkBattle,step,run,hpSum,toW}})();
if(typeof module!=='undefined'&&module.exports)module.exports=TF;
