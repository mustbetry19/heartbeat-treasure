// Focused encounter fixtures are injected only by Playwright routing, never shipped.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
 const difficulty=process.env.GAME_DIFFICULTY||'hard';assert.ok(['hard','normal'].includes(difficulty));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1200}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));await p.clock.install();
  await p.route('**/adventure.mjs',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'../dist/adventure.mjs'),'utf8')+'\nglobalThis.__qa={g,input};'}));
  let wire;
  await p.routeWebSocket('ws://127.0.0.1:18765',socket=>{wire=socket;});
  await p.goto(process.env.GAME_URL||'http://127.0.0.1:8080');
  await p.waitForSelector('[data-difficulty="hard"]');await p.locator(`[data-difficulty="${difficulty}"]`).click();
  assert.match(await p.locator('.difficulty-hint').textContent(),/Boss/);
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-title.png`,fullPage:true});
  await p.locator('[data-action="start"]').click();await p.clock.runFor(100);
  await p.keyboard.press('Space');assert.equal(await p.evaluate(()=>__qa.g.pulseCD>0),difficulty==='normal');
  await p.locator('#settingsBtn').click();await p.locator('#modeSelect').selectOption('live');
  await p.locator('#wsUrl').fill('ws://127.0.0.1:18765');await p.locator('#wsBtn').click();
  for(let i=0;i<20&&!wire;i++)await new Promise(r=>setTimeout(r,25));assert.ok(wire);
  const packet=(label='Focus',beat=false)=>{wire.send(JSON.stringify({type:'eeg',label,quality:1,source:'brainlink_live'}));wire.send(JSON.stringify({type:'ecg',beat,bpm:72,quality:1}));};
  const advance=async(ms,label='Focus')=>{for(let left=ms;left>0;left-=100){packet(label);await p.clock.runFor(Math.min(left,100));}};
  packet();await p.clock.runFor(100);await p.locator('#settingsDialog [data-close]').last().click();
  await p.keyboard.press('Escape');await p.clock.runFor(50);
  await p.evaluate(d=>{const g=__qa.g;g.level=d==='hard'?1:2;g.setupRoom();g.player.invulnerable=999;g.enemies=[{x:210,y:540,homeX:210,homeY:540,phase:0,stun:0,hp:100}];},difficulty);
  packet('Focus',true);await p.clock.runFor(20);await p.keyboard.press('Space');
  assert.equal(await p.evaluate(()=>__qa.g.combat.hitCharge),20);
  await advance(500,'Relax');assert.ok(await p.evaluate(()=>__qa.g.combat.relaxCharge)>9);
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-charge.png`,fullPage:true});
  // A bad signal freezes all linked resources; recovery needs a manual resume.
  wire.send(JSON.stringify({type:'eeg',label:'Relax',quality:0,source:'brainlink_live'}));await p.clock.runFor(100);
  assert.equal(await p.evaluate(()=>__qa.g.paused),true);
  const frozen=await p.evaluate(()=>[__qa.g.combat.charge,__qa.g.pulseCD,__qa.g.total]);
  await p.clock.runFor(4000);assert.deepEqual(await p.evaluate(()=>[__qa.g.combat.charge,__qa.g.pulseCD,__qa.g.total]),frozen);
  packet();await p.clock.runFor(100);assert.equal(await p.evaluate(()=>__qa.g.paused),true);await p.keyboard.press('Escape');
  await advance(2300,'Relax');if(difficulty==='hard'){await p.keyboard.press('Space');assert.equal(await p.evaluate(()=>__qa.g.pulseCD),0);}
  for(let i=0;i<1;i++){packet('Focus',true);await p.clock.runFor(20);await p.keyboard.press('Space');await advance(2300,'Relax');}
  assert.equal(await p.evaluate(()=>__qa.g.combat.charge),60);assert.equal(await p.locator('#ultimateButton').isEnabled(),true);
  await p.keyboard.press('r');assert.equal(await p.evaluate(()=>__qa.g.combat.queued),true);assert.equal(await p.evaluate(()=>__qa.g.combat.charge),60);
  packet('Focus',true);await p.clock.runFor(80);assert.equal(await p.evaluate(()=>__qa.g.combat.queued),false);
  assert.equal(await p.evaluate(()=>__qa.g.combat.charge),0);assert.equal(await p.evaluate(()=>__qa.g.combat.ultimates),1);
  assert.match(await p.locator('#sourceTag').textContent(),/BrainLink 即時/);
  // Start the actual boss state machine, then check memory conceal/reveal through Q.
  await p.evaluate(()=>{const g=__qa.g;g.level=2;g.setupRoom();g.player.x=140;g.player.y=400;g.player.invulnerable=999;});
  await p.keyboard.press('e');await advance(100);
  assert.match(await p.locator('#bossPattern').textContent(),/危險區順序/);
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-boss-memory.png`,fullPage:true});
  const memoryTimer=await p.evaluate(()=>__qa.g.combat.boss.timer);
  await p.keyboard.press('Escape');await advance(500);assert.match(await p.locator('#bossPattern').textContent(),/線索已隱藏/);
  assert.equal(await p.evaluate(()=>__qa.g.combat.boss.timer),memoryTimer);
  await p.keyboard.press('Escape');await advance(100);assert.match(await p.locator('#bossPattern').textContent(),/危險區順序/);
  await advance((await p.evaluate(()=>__qa.g.combat.boss.timer))*1000+150);assert.match(await p.locator('#bossPattern').textContent(),/順序已隱藏/);
  await p.keyboard.press('q');await advance(100);assert.match(await p.locator('#bossPattern').textContent(),/危險區順序/);
  await advance(3700);await p.evaluate(()=>{__qa.g.player.x=580;__qa.g.player.y=250;});
  // Fight with real Space/R keyboard events and mocked incoming live packets.
  // The fixture protects the player so this test measures damage windows, not AI skill.
  let attacks=0;
  for(let n=0;n<1200;n++){
   const s=await p.evaluate(()=>({phase:__qa.g.combat.boss.phase,cd:__qa.g.pulseCD,charged:__qa.g.combat.charged}));
   if(s.phase==='defeated')break;
   if(s.phase==='recover'&&s.cd<=0){packet('Relax',true);await p.clock.runFor(20);await p.keyboard.press(s.charged?'r':'Space');attacks++;}
   await advance(200,'Relax');
  }
  assert.ok(attacks>=3);assert.equal(await p.evaluate(()=>__qa.g.combat.boss.phase),'defeated');
  assert.ok(await p.evaluate(()=>__qa.g.combat.ultimates)>=2);assert.equal(await p.evaluate(()=>__qa.g.status),'playing');
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-boss-defeated.png`,fullPage:true});
  await p.keyboard.down('a');await advance(440/168*1000);await p.keyboard.up('a');
  await p.keyboard.down('s');await advance(290/168*1000);await p.keyboard.up('s');
  assert.equal(await p.evaluate(()=>__qa.g.status),'won');
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-finish.png`,fullPage:true});
  await p.locator('[data-action="restart"]').click();await p.clock.runFor(100);
  assert.equal(await p.evaluate(()=>__qa.g.combat.charge),0);
  await p.setViewportSize({width:390,height:844});await advance(100);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-mobile.png`,fullPage:true});
  await p.evaluate(()=>{const g=__qa.g;g.level=2;g.setupRoom();g.preview();g.player.invulnerable=999;});await advance(100);
  assert.equal(await p.locator('#bossPanel').isVisible(),true);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.screenshot({path:`/tmp/heartbeat-${difficulty}-mobile-boss.png`,fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('Browser PASS ('+difficulty+'): boss-mode beat gate, live BrainLink/ECG packet flow, real-hit and Relax charge, buffered R ultimate, signal freeze/recovery, Boss memory/Q/shield/windows/full defeat/exit, restart and mobile HUD. No JS errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
