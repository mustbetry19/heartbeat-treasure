import test from 'node:test';
import assert from 'node:assert/strict';
import {Adventure,DIFFICULTIES} from '../dist/adventure-engine.mjs';
import {HARD_RULES,zoneOf} from '../dist/hard-mode.mjs';
import {SignalInput} from '../dist/signals.mjs';

const focus={eeg:true,ecg:true,label:'Focus'},relax={...focus,label:'Relax'};
function game(level=1){const g=new Adventure();g.start('hard');g.level=level;g.setupRoom();return g;}
function tick(g,seconds,s=focus,keys={}){for(let n=0;n<Math.ceil(seconds*100);n++)g.tick(.01,keys,s);}
function enemy(g,x=g.player.x+70,y=g.player.y){const e={x,y,homeX:x,homeY:y,phase:0,stun:0,hp:2};g.enemies=[e];return e;}
function hit(g){g.pulseCD=0;g.beat();return g.pulseAttack();}
function awake(){const g=game(2);g.preview();return g;}
function ready(g){g.combat.hitCharge=70;g.combat.relaxCharge=30;g.pulseCD=0;g.beat();}

test('hard mode keeps the same map obstacles and player art inputs; adds bounded enemies and speed',()=>{
 for(const level of [0,1]){const h=game(level),n=new Adventure();n.start('normal');n.level=level;n.setupRoom();assert.deepEqual(h.blocks,n.blocks);assert.deepEqual(h.player,n.player);assert.equal(h.enemies.length,level===0?5:7);assert.ok(h.enemies.every(e=>e.x>=56&&e.x<=904&&e.y>=64&&e.y<=585));assert.ok(h.config.enemy>n.config.enemy);}
 assert.equal(DIFFICULTIES.easy.enemy,38);assert.equal(DIFFICULTIES.normal.enemy,49);
});
test('Space is blocked without a beat and after the 320 ms window, with no penalty',()=>{
 const g=game();const e=enemy(g),lives=g.lives;assert.equal(g.pulseAttack(),false);assert.equal(g.pulseCD,0);assert.equal(e.hp,2);
 g.beat();g.time+=HARD_RULES.window;assert.equal(g.pulseAttack(),false);assert.equal(g.lives,lives);assert.equal(g.combat.charge,0);
});
test('one heartbeat buys at most one attack and cooldown also blocks the next beat',()=>{
 const g=game();enemy(g);g.beat();assert.equal(g.pulseAttack(),true);assert.equal(g.combat.hitCharge,14);
 g.pulseCD=0;assert.equal(g.pulseAttack(),false);g.beat();assert.equal(g.pulseAttack(),true);g.beat();assert.equal(g.pulseAttack(),false);
});
test('stunned targets and missed attacks do not award charge; two real hits defeat a guard',()=>{
 const g=game(),e=enemy(g);hit(g);assert.equal(e.hp,1);assert.equal(g.combat.hitCharge,14);
 hit(g);assert.equal(g.combat.hitCharge,14);e.stun=0;hit(g);assert.equal(g.enemies.length,0);assert.equal(g.combat.hitCharge,28);
 hit(g);assert.equal(g.combat.hitCharge,28);
});
test('Relax adds charge only while stationary and waiting for weapon cooldown',()=>{
 const g=game();g.enemies=[];g.pulseCD=2;tick(g,.5,relax);assert.ok(g.combat.relaxCharge>4.9&&g.combat.relaxCharge<5.1);
 const n=g.combat.relaxCharge;tick(g,.2,relax,{x:1});tick(g,.2,focus);tick(g,.2,{...focus,label:'Unknown'});assert.equal(g.combat.relaxCharge,n);
 g.pulseCD=0;tick(g,.2,relax);assert.equal(g.combat.relaxCharge,n);
 g.pulseCD=2;g.player.dash=.1;g.player.dashDX=0;g.player.dashDY=0;tick(g,.04,relax);assert.equal(g.combat.relaxCharge,n);
});
test('Relax alone caps at 30; hits alone cap at 70; ultimate requires both',()=>{
 const g=game();g.enemies=[];g.pulseCD=100;tick(g,8,relax);assert.equal(g.combat.relaxCharge,30);g.pulseCD=0;g.beat();assert.equal(g.ultimateAttack(),false);
 g.combat.relaxCharge=0;for(let i=0;i<8;i++){enemy(g);hit(g);}assert.equal(g.combat.hitCharge,70);g.pulseCD=0;g.beat();assert.equal(g.ultimateAttack(),false);
});
test('ultimate is heartbeat gated, consumes both sources exactly once and uses the same beat token',()=>{
 const g=game();enemy(g);g.combat.hitCharge=70;g.combat.relaxCharge=30;assert.equal(g.ultimateAttack(),false);assert.equal(g.combat.charge,100);
 g.beat();assert.equal(g.ultimateAttack(),true);assert.equal(g.combat.charge,0);assert.equal(g.combat.ultimates,1);assert.equal(g.pulseRadius,330);assert.equal(g.enemies.length,0);
 g.pulseCD=0;assert.equal(g.pulseAttack(),false);assert.equal(g.ultimateAttack(),false);
});
test('pause and stale signals freeze boss, charge and cooldown, and invalidate pre-pause beats',()=>{
 const g=awake();g.combat.hitCharge=14;g.pulseCD=2;g.tick(.02,{}, {...relax,eeg:false});assert.equal(g.paused,true);
 const state=JSON.stringify([g.combat.boss,g.combat.charge,g.pulseCD,g.total]);tick(g,10,relax);assert.equal(JSON.stringify([g.combat.boss,g.combat.charge,g.pulseCD,g.total]),state);
 g.resume(true);g.pulseCD=0;assert.equal(g.pulseAttack(),false);g.beat();assert.equal(g.pulseAttack(),true);
 g.pause();g.resume();g.pulseCD=0;assert.equal(g.pulseAttack(),false);
});
test('EEG and ECG loss each blocks hard combat without an automatic fallback',()=>{
 for(const missing of ['eeg','ecg']){const g=game();ready(g);g.tick(.02,{}, {...focus,[missing]:false});assert.equal(g.pulseAttack(),false);assert.equal(g.ultimateAttack(),false);assert.equal(g.combat.charge,100);}
});
test('live BrainLink classification and independent physical ECG feed hard combat unchanged',()=>{
 const g=game();g.enemies=[];const input=new SignalInput(()=>g.beat());input.mode='live';input.ecgSource='serial';
 input.accept({type:'eeg',label:'Relax',quality:1,source:'brainlink_live'});input.ecgGood=true;input.lastEcg=performance.now();
 const s=input.state('playing');assert.equal(s.eeg,true);assert.equal(s.ecg,true);assert.equal(s.label,'Relax');
 g.pulseCD=2;tick(g,.5,s);assert.ok(g.combat.relaxCharge>4.9);assert.equal(input.eegSourceKind,'brainlink_live');
 input.accept({type:'ecg',beat:true,quality:1});assert.equal(g.beatNumber,0); // Bridge cannot override a physical ECG.
});
test('hard third room has one dormant boss and a locked exit, no chest puzzle',()=>{
 const g=game(2);assert.equal(g.bossRoom,true);assert.equal(g.combat.boss.phase,'dormant');assert.equal(g.enemies.length,0);assert.equal(g.vaultState,'boss');assert.deepEqual(g.exit,{x:140,y:540});
 g.complete();assert.equal(g.status,'playing');assert.equal(g.unlocked,false);
 g.player.x=140;g.player.y=400;assert.equal(g.interact(),true);assert.equal(g.combat.boss.phase,'memory');assert.equal(g.activated,true);
});
test('Boss memory has nonrepeating adjacent zones, and second-room medal lengthens the preview',()=>{
 const g=awake(),b=g.combat.boss;assert.equal(b.pattern.length,3);assert.ok(b.pattern.every((n,i)=>n>=0&&n<4&&(!i||n!==b.pattern[i-1])));
 const base=b.timer;g.seal=true;g.combat.newPattern();assert.ok(Math.abs(b.timer-base-.6)<1e-6);
 b.hp=b.maxHp/2;g.combat.newPattern();assert.equal(b.pattern.length,4);
});
test('Q recalls Boss attack order without changing it or bypassing the shield',()=>{
 const g=awake(),b=g.combat.boss,pattern=[...b.pattern];g.focus=100;assert.equal(g.recall(),true);assert.equal(g.echo,3.6);assert.equal(g.focus,55);assert.deepEqual(b.pattern,pattern);
 g.player.x=b.x-100;g.player.y=b.y;hit(g);assert.equal(b.hp,b.maxHp);assert.equal(g.combat.hitCharge,0);
});
test('ordinary and ultimate attacks hurt the Boss only in recovery, at the actual attack radius',()=>{
 const g=awake(),b=g.combat.boss;g.player.x=b.x-110;g.player.y=b.y;hit(g);assert.equal(b.hp,720);
 b.phase='recover';b.timer=6;hit(g);assert.equal(b.hp,688);assert.equal(g.combat.hitCharge,14);
 ready(g);g.ultimateAttack();assert.equal(b.hp,448);assert.equal(g.combat.charge,0);
 g.player.x=100;g.player.y=540;hit(g);assert.equal(b.hp,448);
});
test('remembered-zone strikes damage players in that zone; moving out avoids damage',()=>{
 const a=awake(),b=awake();for(const g of [a,b]){g.combat.boss.pattern=[0,1,2];g.combat.boss.phase='strike';g.combat.boss.timer=.4;}
 a.player.x=200;a.player.y=200;b.player.x=200;b.player.y=500;
 assert.equal(zoneOf(a.player),0);assert.equal(zoneOf(b.player),2);a.tick(.02,{},focus);b.tick(.02,{},focus);assert.equal(a.lives,2);assert.equal(b.lives,3);
});
test('Boss cycles through memorization, three ordered strikes and a six-second damage window',()=>{
 const g=awake(),b=g.combat.boss;g.player.invulnerable=100;
 tick(g,2.8);assert.equal(b.phase,'windup');tick(g,.9);assert.equal(b.phase,'strike');
 for(let n=0;n<1000&&b.phase!=='recover';n++)g.tick(.01,{},focus);
 assert.equal(b.phase,'recover');assert.ok(b.timer>5.9);tick(g,6.1);assert.equal(b.phase,'memory');assert.equal(b.cycle,2);
 // The boss summons only at the end of every second complete cycle, bounded at four guards.
 b.phase='recover';b.timer=.01;g.tick(.02,{},focus);assert.equal(g.enemies.length,2);
});
test('defeating the Boss unlocks but does not instantly win; exiting completes the adventure',()=>{
 const g=awake(),b=g.combat.boss;b.phase='recover';b.hp=32;g.player.x=b.x-100;g.player.y=b.y;hit(g);
 assert.equal(b.phase,'defeated');assert.equal(g.unlocked,true);assert.equal(g.status,'playing');assert.equal(g.enemies.length,0);
 g.player.x=g.exit.x;g.player.y=g.exit.y;g.interact();assert.equal(g.status,'won');
});
test('death resets Boss health, pattern and charge; respawning at the exit cannot auto-win',()=>{
 const g=awake();g.combat.boss.hp=100;g.combat.hitCharge=70;g.combat.relaxCharge=30;g.lives=1;g.damage('test');
 assert.equal(g.combat.boss.hp,720);assert.equal(g.combat.boss.phase,'dormant');assert.equal(g.combat.charge,0);assert.equal(g.activated,false);assert.equal(g.unlocked,false);assert.equal(g.key,false);
 tick(g,1);assert.equal(g.status,'playing');assert.equal(g.deaths,1);
});
test('heart charge carries between rooms, but restarting resets all hard-mode state',()=>{
 const g=game();g.combat.hitCharge=42;g.combat.relaxCharge=18;g.status='between';g.next();assert.equal(g.level,2);assert.equal(g.combat.charge,60);
 g.start('hard');assert.equal(g.combat.charge,0);assert.equal(g.combat.hits,0);assert.equal(g.combat.ultimates,0);assert.equal(g.combat.boss,null);assert.equal(g.level,0);
});
test('easy and normal keep unrestricted ordinary pulses, old vaults and separate score records',()=>{
 for(const d of ['easy','normal']){const g=new Adventure();g.start(d);assert.equal(g.pulseAttack(),true);assert.equal(g.pulseRadius,112);assert.equal(g.ultimateAttack(),false);g.level=2;g.setupRoom();assert.equal(g.bossRoom,false);assert.equal(g.combat.boss,null);g.preview();assert.equal(g.vaultState,'preview');assert.equal(g.scoreKey,'corridor-best-'+d);}
 assert.equal(game().scoreKey,'corridor-best-hard-boss-v1');
});
