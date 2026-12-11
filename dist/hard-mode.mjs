// Hard-mode rules use the same validated ECG events and EEG labels as easy mode.
// No device-specific values, model fitting, or simulated fallback live here.
export const HARD_RULES=Object.freeze({window:.32,cooldown:2.2,radius:185,hitGain:14,hitCap:70,relaxRate:10,relaxCap:30,ultimateRadius:330,ultimateDamage:240,bossHealth:720});
export const BOSS_LEVEL={title:'心魘守門者',name:'遺跡之心',tag:'THE HEART WARDEN',goal:'記住危險區順序、閃過攻擊，在破綻期用心跳擊敗 Boss，再回左下出口。',color:'#edc986'};
export const ZONES=['左上 ①','右上 ②','左下 ③','右下 ④'];
export const zoneOf=p=>(p.x>=480?1:0)+(p.y>=320?2:0);
export const bossVulnerable=b=>b?.phase==='recover'&&b.hp>0;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

export class HardMode{
 constructor(game){this.g=game;this.reset();}
 reset(){this.hitCharge=0;this.relaxCharge=0;this.hits=0;this.ultimates=0;this.lastUsedBeat=-1;this.boss=null;this.ultimateFx=0;this.resting=false;}
 get charge(){return Math.min(100,this.hitCharge+this.relaxCharge);}
 get charged(){return this.hitCharge>=HARD_RULES.hitCap&&this.relaxCharge>=HARD_RULES.relaxCap;}
 get canFire(){const g=this.g,age=g.time-g.lastBeat;return g.active()&&g.observing<=0&&g.pulseCD<=0&&age>=0&&age<HARD_RULES.window&&g.beatNumber!==this.lastUsedBeat;}
 enterRoom(){
  this.lastUsedBeat=-1;this.ultimateFx=0;this.resting=false;this.boss=null;
  const g=this.g;if(!g.hardMode)return;
  if(g.level===2){this.boss={x:680,y:250,hp:HARD_RULES.bossHealth,maxHp:HARD_RULES.bossHealth,phase:'dormant',timer:0,pattern:[],step:0,cycle:0,stun:0,flash:0};g.enemies=[];g.exit={x:140,y:540};g.vaultState='boss';}
  else for(const e of g.enemies)e.hp=2;
 }
 deny(){const g=this.g;if(g.active()&&g.observing<=0&&g.pulseCD<=0)g.toast('等愛心光圈亮起，再按 Space；必殺技按 R。',1.5);return false;}
 strike(ultimate=false){
  const g=this.g;if(!this.canFire)return this.deny();
  if(ultimate&&!this.charged){g.toast('必殺技需要命中心動 70 ＋ 放鬆心動 30。',2);return false;}
  this.lastUsedBeat=g.beatNumber;
  const radius=ultimate?HARD_RULES.ultimateRadius:HARD_RULES.radius;
  g.pulse=1;g.pulseRadius=radius;g.pulseCD=HARD_RULES.cooldown;
  let hits=0;
  for(const e of g.enemies){
   // Stunned enemies cannot be farmed for charge by repeatedly hitting them.
   if(e.stun>0||dist(e,g.player)>=radius)continue;
   e.hp=(e.hp??2)-(ultimate?2:1);e.stun=1.2;
   const dx=e.x-g.player.x,dy=e.y-g.player.y,len=Math.hypot(dx,dy)||1;
   e.x=Math.max(60,Math.min(900,e.x+dx/len*35));e.y=Math.max(70,Math.min(g.level===0?175:580,e.y+dy/len*35));
   hits++;if(!e.rewarded){g.score+=20;e.rewarded=true;}
   if(e.hp<=0){g.score+=30;g.burst(e.x,e.y,'#cbb1ed',14);}
  }
  g.enemies=g.enemies.filter(e=>e.hp>0);
  const b=this.boss;
  if(b&&b.hp>0&&dist(b,g.player)<radius+42){
   if(bossVulnerable(b)){this.hurtBoss(ultimate?HARD_RULES.ultimateDamage:32);hits++;}
   else g.toast('Boss 護盾中！先記住攻擊順序，等「破綻」再打。',2);
  }
  if(ultimate){this.hitCharge=this.relaxCharge=0;this.ultimates++;this.ultimateFx=1;g.player.invulnerable=Math.max(g.player.invulnerable,1.2);}
  else if(hits){this.hitCharge=Math.min(HARD_RULES.hitCap,this.hitCharge+HARD_RULES.hitGain*Math.min(hits,2));this.hits+=hits;}
  g.burst(g.player.x,g.player.y,ultimate?'#ffbdde':'#efcd8a',ultimate?48:20);
  if(!b||b.hp>0){if(ultimate)g.toast(hits?'心動必殺・遺跡共鳴！':'心動必殺！靠近敵人再施放更有效。',2);else if(hits)g.toast(`心跳命中！命中心動 ${this.hitCharge} / 70；冷卻時站定放鬆可蓄能。`,2);else if(!b||dist(b,g.player)>=radius+42)g.toast('震波未命中；靠近敵人，等下一次心跳。',1.5);}
  return true;
 }
 hurtBoss(amount){
  const b=this.boss,g=this.g;if(!bossVulnerable(b))return false;
  b.hp=Math.max(0,b.hp-amount);b.flash=.3;g.burst(b.x,b.y,'#ffd995',24);
  if(!b.hp){b.phase='defeated';b.timer=0;g.enemies=[];g.key=g.unlocked=true;g.score+=1000;g.toast('心魘守門者倒下了！帶著遺跡之心回左下方傳送門。',6);}
  return true;
 }
 awaken(){
  if(!this.boss||this.boss.phase!=='dormant')return false;
  this.g.activated=true;this.newPattern();return true;
 }
 newPattern(){
  const b=this.boss,g=this.g,count=b.hp<=b.maxHp/2?4:3;
  b.cycle++;b.pattern=[];for(let i=0;i<count;i++){let n=Math.floor(Math.random()*4);if(i&&n===b.pattern[i-1])n=(n+1+Math.floor(Math.random()*3))%4;b.pattern.push(n);}
  b.step=0;b.phase='memory';b.timer=count*.9+(g.seal?.6:0);
  g.toast('記住危險區順序！①左上 ②右上 ③左下 ④右下；熄燈後依序閃避。',b.timer);
 }
 get previewStep(){const b=this.boss;if(!b||b.phase!=='memory')return -1;const duration=b.pattern.length*.9+(this.g.seal?.6:0);return Math.min(b.pattern.length-1,Math.floor((duration-b.timer)/.9));}
 tick(dt,keys,signal){
  const g=this.g;this.ultimateFx=Math.max(0,this.ultimateFx-dt);
  this.resting=g.pulseCD>0&&g.observing<=0&&!keys.x&&!keys.y&&g.player.dash<=0&&signal.label==='Relax';
  if(this.resting)this.relaxCharge=Math.min(HARD_RULES.relaxCap,this.relaxCharge+HARD_RULES.relaxRate*dt);
  const b=this.boss;if(!b||b.phase==='dormant'||b.phase==='defeated')return;
  b.flash=Math.max(0,b.flash-dt);b.timer-=dt;
  // Memory telegraphs disappear before the attacks. Q recalls the pattern.
  if(b.phase==='strike'&&zoneOf(g.player)===b.pattern[b.step])g.damage('記憶震擊！離開記住的危險區；Q 可重看順序。');
  if(this.boss!==b||b.phase==='dormant')return; // A death reset the encounter.
  if(dist(b,g.player)<54)g.damage('碰到 Boss 了！保持距離，等破綻靠近施放。');
  if(this.boss!==b||b.phase==='dormant')return;
  if(b.timer>0)return;
  if(b.phase==='memory'){b.phase='windup';b.timer=b.hp<=b.maxHp/2?.6:.85;g.toast('依序閃避！記住的危險區即將落下震擊。',2);}
  else if(b.phase==='windup'){b.phase='strike';b.timer=.45;}
  else if(b.phase==='strike'){
   b.step++;
   if(b.step<b.pattern.length){b.phase='windup';b.timer=b.hp<=b.maxHp/2?.6:.85;}
   else{b.phase='recover';b.timer=6;g.toast('Boss 露出破綻！靠近，抓心跳按 Space 或 R 必殺！',6);}
  }
  else if(b.phase==='recover'){
   if(b.cycle%2===0){for(const spot of [{x:800,y:440},{x:260,y:190}]){if(g.enemies.length>=4)break;g.enemies.push({...spot,homeX:spot.x,homeY:spot.y,phase:b.cycle,stun:1,hp:2});}}
   this.newPattern();
  }
 }
 onDeath(){
  this.hitCharge=this.relaxCharge=0;this.lastUsedBeat=-1;this.ultimateFx=0;this.resting=false;
  const g=this.g;if(!this.boss)return;
  g.enemies=[];g.key=g.unlocked=g.activated=false;g.echo=0;g.pulse=0;g.pulseCD=0;g.lastBeat=-10;
  this.enterRoom();g.toast('在營火重生了。Boss 與心動值重置，回左側石碑重新挑戰。',5);
 }
 mission(){
  const b=this.boss;if(!b)return '';
  if(b.phase==='dormant')return '靠近左側石碑按 E，喚醒心魘守門者';
  if(b.phase==='defeated')return 'Boss 已擊敗！帶著遺跡之心回左下方傳送門';
  if(b.phase==='memory')return '記住危險區順序；熄燈後依序閃避';
  if(b.phase==='recover')return `破綻 ${Math.max(0,b.timer).toFixed(1)} 秒！靠近 Boss，抓心跳施放 Space／R`;
  return `記憶震擊 ${b.step+1} / ${b.pattern.length} · 閃開記住的區域，Q 可重看`;
 }
}
