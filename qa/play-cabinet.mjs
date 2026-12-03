import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, '../outputs/desktop-cabinet');
await mkdir(output, { recursive: true });
const server = createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = resolve(root, '.' + (name === '/' ? '/index.html' : name));
  if (!file.startsWith(resolve(root) + sep)) return res.writeHead(403).end();
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', {'.js':'application/javascript','.html':'text/html','.css':'text/css','.png':'image/png'}[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
let browser;
try {
  browser = await chromium.launch({ channel:'chrome', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1120, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.text().includes('Arcade screen renderer failed')) errors.push(msg.text()); });
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.waitForFunction(() => window.UptimeEmpireUI?.office3D?.assetsReady,null,{timeout:90000});
  assert(await page.locator('#officeBootStatus').isHidden());
  assert(await page.evaluate(()=>['chairModel','keyboardModel','mouseModel','deskMonitorModel','raisingDeskModel','serverRackModel'].every(id=>UptimeEmpireUI.office3D[id]?.loaded)), 'walking screenshot uses imported office models');
  assert(await page.locator('#worldHud').isVisible(), 'walking HUD visible in office');
  await page.evaluate(() => document.fonts.ready);
  assert(await page.evaluate(() => [...document.fonts].some(f => f.family === 'Visor Pixel' && f.status === 'loaded')), 'pixel font loaded in office');
  const layoutCheck = !!process.env.UPTIME_MONITOR_LAYOUTS;
  const stationCheck = !!process.env.UPTIME_STATIONS_ONLY;
  if(!layoutCheck && !stationCheck && !process.env.UPTIME_TERMINALS_ONLY){
    await page.keyboard.press('Tab');
    await page.locator('#notificationApp').click();
    assert.equal(await page.locator('#notificationPage input:checked').count(),10);
    assert(await page.locator('input[data-pref=incident]').isDisabled());
    await page.locator('input[data-pref=manager]').uncheck();
    await page.evaluate(()=>{
      const ui=UptimeEmpireUI;
      ui.phoneNotice('manager','Muted manager');
      ui.phoneNotice('completion','Field repair complete','240 CC');
      UptimeEmpire.state.activeIncidents.push({uid:'qa-phone',name:'Lab outage',severity:2,remaining:90,total:90,penalties:{},tags:[]});
      ui.nextNoticeCheck=0;ui.refreshPhoneNotices();
    });
    assert.equal(await page.getByText('Muted manager',{exact:true}).count(),0);
    assert(await page.locator('#incidentBanners').getByText('Lab outage').isVisible());
    await page.locator('#stationBanners').getByText('Field repair complete').waitFor({state:'detached',timeout:15000});
    assert(await page.locator('#incidentBanners').getByText('Lab outage').isVisible());
    await page.evaluate(()=>{UptimeEmpire.state.activeIncidents=UptimeEmpire.state.activeIncidents.filter(i=>i.uid!=='qa-phone');UptimeEmpireUI.nextNoticeCheck=0;UptimeEmpireUI.refreshPhoneNotices()});
    assert.equal(await page.locator('#incidentBanners').getByText('Lab outage').count(),0);
    await page.locator('input[data-pref=manager]').check();
    await page.keyboard.press('Tab');
    await page.locator('#officePhone').waitFor({state:'hidden'});
  }
  for (const name of process.env.UPTIME_TERMINALS_ONLY || layoutCheck || stationCheck ? [] : ['Shop','Settings','Suite']) {
    await page.keyboard.press('Tab');
    assert(await page.locator('#officePhone').isVisible());
    await page.locator('#worldQuickActions').getByRole('button',{name,exact:true}).click();
    assert(await page.locator('#world-utility-'+name.toLowerCase()).isVisible());
    assert(await page.locator('#officePhone[open] #world-utility-'+name.toLowerCase()).isVisible());
    if (name === 'Shop') {
      assert.equal(await page.locator('#world-utility-shop #suiteUpgradeCard').count(),0);
      for (const category of ['floorFinish','wallFinish']) {
        await page.selectOption('#counterDepartment',category);
        const imgs=page.locator('#shopList img');
        assert.equal(await imgs.count(),20);
        assert.equal(await imgs.count(),await page.evaluate(c=>UptimeEmpireData.cosmetics[c].length,category));
        await imgs.evaluateAll(images=>Promise.all(images.map(img=>{img.loading='eager';return img.decode()})));
      }
      await page.selectOption('#counterDepartment','lighting');
      assert(await page.locator('#buyCeilingKit').isDisabled());
      await page.evaluate(()=>{UptimeEmpire.state.credits=30000000;UptimeEmpire.renderAll()});
      page.once('dialog',async d=>{assert.match(d.message(),/Lights on your phone/);await d.accept()});
      await page.locator('#buyCeilingKit').click();
      await page.locator('#worldUtilityCloseBtn').click();
      await page.locator('#ceilingApp').click();
      await page.locator('#ceilingColor').fill('#ff8811');
      for(const pattern of ['Breathe','Spectrum','Off','Wave']) await page.selectOption('#ceilingPattern',pattern);
      assert(await page.evaluate(()=>UptimeEmpire.state.ceilingKit.owned&&UptimeEmpireUI.office3D.ceilingRails.materials.length===4));
      await page.locator('#worldUtilityCloseBtn').click();
      await page.locator('#worldShopBtn').click();
      await page.locator('.world-utility-card').evaluate(e=>e.scrollTop=e.scrollHeight);
      assert(await page.locator('#counterTools').evaluate(e=>{const r=e.getBoundingClientRect(),box=e.closest('.world-utility-card').getBoundingClientRect();return r.top>=box.top-2&&r.bottom<box.bottom}));
      await page.locator('#shopList .counter-inspect summary').first().click();
      assert(await page.locator('#shopList .counter-inspect[open]').count());
    } else if (name === 'Suite') {
      assert(await page.locator('#world-utility-suite #suiteUpgradeCard').isVisible());
    } else {
      for (const key of ['graphics','saves','audio']) {
        await page.locator('[data-deck="'+key+'"]').click();
        assert(await page.locator('[data-deck-panel="'+key+'"]').isVisible());
      }
    }
    await page.screenshot({path:resolve(output,'phone-'+name.toLowerCase()+'.png')});
    await page.locator('#worldUtilityCloseBtn').click();
    await page.keyboard.press('Tab');
    await page.locator('#officePhone').waitFor({state:'hidden'});
    // Closing a utility resumes mouse-look; release the cursor before using another HUD button.
    await page.evaluate(() => document.exitPointerLock());
    await page.waitForFunction(() => !document.pointerLockElement);
  }
  assert.equal(await page.locator('#worldCapacityValue').innerText(), await page.evaluate(() => UptimeEmpire.formatNumber(UptimeEmpire.getRemainingCapacity())));
  assert.equal(await page.locator('#worldOpsValue').innerText(), await page.evaluate(() => String(UptimeEmpire.getAvailableMissionTeams())));
  await page.screenshot({path:resolve(output,'walking-hud.png')});
  const useTerminal = async (kind, label=kind) => {
    await page.evaluate(kind=>{
      const office=UptimeEmpireUI.office3D;
      if(kind==='desk') Object.assign(office.player,office.getDeskExitPose(),{yaw:1.3});
      else {
        const s=office.worldStations.find(s=>s.id===kind);
        const x=s.x+Math.sin(s.yaw)*.9,z=s.z+Math.cos(s.yaw)*.9;
        if(office.collides(x,z))throw new Error(kind+' approach is obstructed');
        Object.assign(office.player,{x,z,yaw:s.yaw+1.1,pitch:0});
      }
      const camera=office.camera, target=office.getTerminalScreen(kind).getWorldPosition(new office.THREE.Vector3());
      camera.position.set(office.player.x,office.player.y,office.player.z);
      camera.lookAt(target);
      const aim=new office.THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');
      Object.assign(office.player,{yaw:aim.y,pitch:aim.x,bob:0});
      office.updateOverlay();
      const choice=office.getInteractionTarget();
      if(!choice || (kind==='desk'?choice.type!=='computer':choice.station?.id!==kind) || !office.hintEl.textContent.includes(choice.label))
        throw new Error('Prompt did not select aimed '+kind);
    },kind);
    await page.keyboard.press('e');
    await page.waitForFunction(kind=>UptimeEmpireUI.terminalKind===kind&&document.body.classList.contains('office-monitor-mode')&&!UptimeEmpireUI.office3D.computerTransition,kind);
    await page.waitForFunction(()=>getComputedStyle(document.getElementById('appShell')).getPropertyValue('--monitor-scale').trim());
    await page.waitForFunction(kind=>{
      const b=UptimeEmpireUI.office3D.getTerminalBounds(kind),r=document.getElementById('appShell').getBoundingClientRect();
      return b.left>0&&b.top>0&&b.left+b.width<innerWidth&&b.top+b.height<innerHeight
        && ['left','top','width','height'].every(k=>Math.abs(b[k]-r[k])<2);
    },kind,{timeout:10000});
    assert(await page.evaluate(kind=>{
      const office=UptimeEmpireUI.office3D, active=office.getTerminalScreen(kind);
      return active && !active.visible && office.dynamicDisplays
        .filter(d=>d.type==='monitor'&&d.screen!==active).every(d=>d.screen.visible);
    },kind), 'only the active screen should stop showing idle graphics');
    await page.screenshot({path:resolve(output,'terminal-'+label+'.png')});
  };
  const waitForWalking=()=>page.waitForFunction(()=>!UptimeEmpireUI.computerOpen&&!UptimeEmpireUI.office3D.computerHold);
  if (stationCheck) {
    assert(await page.evaluate(()=>!UptimeEmpireUI.office3D.worldStations.some(s=>s.id==='founderRelay')));
    await useTerminal('missionBoard');
    assert(await page.locator('#missionList').isVisible());
    assert(!(await page.locator('#incidentList').isVisible()));
    await page.evaluate(()=>{
      const app=UptimeEmpire;app.state.credits=1000;
      app.buyGenerator('home');
      if(!app.hireManager('home').ok)throw new Error('could not unlock starter mission');
      app.renderAll();
    });
    await page.locator('#missionList [data-action="start-mission"].can-afford').first().click();
    assert(await page.evaluate(()=>UptimeEmpire.state.activeMissions.length===1));
    await page.screenshot({path:resolve(output,'terminal-missionBoard.png')});
    await page.keyboard.press('Escape');
    await waitForWalking();
    await page.evaluate(()=>{
      const app=UptimeEmpire;
      app.state.activeIncidents.push({uid:'qa-station',typeId:'qa-station',name:'Station QA',icon:'!',desc:'Test incident',severity:1,remaining:120,total:120,penalties:{}});
      app.renderAll();
    });
    await useTerminal('noc');
    assert(!(await page.locator('#missionList').isVisible()));
    await page.locator('#nocLog summary').click();
    assert(await page.locator('#nocLog #consoleFeed').isVisible());
    const before=await page.evaluate(()=>UptimeEmpire.state.activeIncidents.find(i=>i.uid==='qa-station').remaining);
    await page.locator('[data-action="respond-incident"][data-id="qa-station"]').click();
    assert(await page.evaluate(before=>(UptimeEmpire.state.activeIncidents.find(i=>i.uid==='qa-station')?.remaining??0)<=before-11,before));
    await page.getByRole('button',{name:'Team roster',exact:true}).click();
    assert(await page.locator('#specialistList').isVisible());
    assert(!(await page.locator('#managerList').isVisible()));
    await page.keyboard.press('Escape');
    await waitForWalking();
    await useTerminal('loanAgreement','founder');
    assert(!(await page.locator('#mainNav [data-panel="people"]').isVisible()));
    assert(!(await page.locator('#terminalDock').isVisible()));
    await page.locator('#debtPaymentAmount').fill('1');
    await page.locator('[data-action="repay-debt"][data-amount="custom"]').click();
    assert(await page.evaluate(()=>UptimeEmpire.getDebtStatus().paid===1));
    await page.locator('#mainNav [data-panel="progress"]').click();
    assert(await page.locator('#panel-overhaul').isVisible());
    await page.keyboard.press('Escape');
    await waitForWalking();
    assert.deepEqual(errors,[]);
    console.log('Founder, NOC and Mission Board passed screen alignment, exclusivity and live actions.');
  } else if (layoutCheck) {
    const tiers = await page.evaluate(()=>UptimeEmpireData.officeSuiteDefs.length);
    for (let tier=0;tier<tiers;tier++) {
      const count=await page.evaluate(tier=>{
        UptimeEmpire.state.officeTier=tier;
        UptimeEmpire.renderAll();
        const office=UptimeEmpireUI.office3D;
        const displays=office.dynamicDisplays.filter(d=>d.type==='monitor');
        const expected=displays[[0,1,0,1][Math.min(tier,3)]];
        if (expected.row!==0 || office.getTerminalScreen('desk')!==expected.screen)
          throw new Error('desk must target the keyboard-centered monitor on the bottom row');
        const frames=office.root.children.filter(o=>o.userData.screenAperture);
        for (let i=0;i<displays.length;i++) {
          const screen=displays[i].screen, frame=frames[i], a=frame.userData.screenAperture;
          const {width,height}=screen.geometry.parameters;
          if (Math.abs(width-a.width)>1e-5 || Math.abs(height-a.height)>1e-5 ||
              screen.position.distanceTo(frame.position.clone().add(a.center))>.001)
            throw new Error('screen does not match its imported aperture');
        }
        return displays.length;
      },tier);
      assert.equal(count,[2,3,4,6][Math.min(tier,3)]);
      await useTerminal('desk','desk-tier-'+tier);
      assert(await page.getByText('INFRASTRUCTURE',{exact:true}).and(page.locator('.desk-station-title')).isVisible());
      assert(!(await page.locator('#mainNav [data-panel="infrastructure"]').isVisible()));
      assert(await page.getByRole('button',{name:'Fleet',exact:true}).isVisible());
      await page.locator('[data-workspace-section="upgrades"]').click();
      assert(await page.locator('#panel-upgrades').isVisible());
      await page.keyboard.press('Escape');
      await waitForWalking();
      assert(await page.evaluate(()=>UptimeEmpireUI.office3D.getTerminalScreen('desk').visible),'idle graphics restored');
    }
    assert.deepEqual(errors,[]);
    console.log('All seven desk tiers passed aperture, idle-screen swap, and Upgrades interaction checks.');
  } else {
  await useTerminal('desk');
  assert(!(await page.locator('#mainNav [data-panel="network"]').isVisible()));
  await page.locator('[data-workspace-section="upgrades"]').click();
  assert(await page.locator('#panel-upgrades').isVisible());
  await page.locator('[data-workspace-section="fleet"]').click();
  await page.evaluate(()=>{
    const app=UptimeEmpire,g=app.state.generators[0];app.state.credits=10000000;
    g.owned=Math.floor(app.getTotalCapacity()/app.getEffectiveCapacityUse(app.getDef(g.id)));
    app.renderAll();
  });
  await page.getByRole('button',{name:/more capacity.*Uplink Map/}).first().click();
  await waitForWalking();
  await useTerminal('network');
  const regionCard=page.locator('#regionsList [data-region-card]').first();
  assert(await regionCard.isVisible());
  assert(await regionCard.evaluate(card=>card.getBoundingClientRect().width>200),'Uplink location list needs usable width');
  const scrollColors=await page.evaluate(()=>{
    const state=UptimeEmpire.state, last=state.uiSkin;
    const colors=UptimeEmpireData.uiSkinDefs.map(skin=>{
      state.uiSkin=skin.id;
      UptimeEmpireUI.syncUiSkin();
      return getComputedStyle(document.querySelector('.panel-stack')).scrollbarColor;
    });
    state.uiSkin=last;UptimeEmpireUI.syncUiSkin();
    return colors;
  });
  assert(!scrollColors.includes('auto')&&new Set(scrollColors).size===scrollColors.length,'scrollbar colors follow each skin');
  assert(!(await page.locator('#mainNav [data-panel="infrastructure"]').isVisible()));
  const capacity=await page.evaluate(()=>UptimeEmpire.getTotalCapacity());
  await page.locator('#panel-regions [data-action="expand-region"].can-afford').first().click();
  assert(await page.evaluate(capacity=>UptimeEmpire.getTotalCapacity()>capacity,capacity));
  await page.keyboard.press('Escape');
  await waitForWalking();
  await useTerminal('desk');
  await page.locator('#panel-ops [data-action="buy-generator"].can-afford').first().click();
  await page.keyboard.press('Escape');
  await waitForWalking();
  if(process.env.UPTIME_TERMINALS_ONLY){
    assert.deepEqual(errors,[]);
    console.log('Desk and Uplink alignment, section exclusivity and capacity loop passed.');
  } else {
  await page.keyboard.press('Tab');
  await page.locator('#worldShopBtn').click();
  await page.locator('#shopMoveModeBtn').click();
  await page.locator('#officePhone').waitFor({state:'hidden'});
  assert(await page.evaluate(() => !!UptimeEmpireUI.office3D.moveMode), 'phone shop hands control to room editor');
  await page.goto('http://127.0.0.1:' + server.address().port + '/?qa=arcade-quarter');
  await page.waitForFunction(()=>window.UptimeEmpire?.state.ceilingKit?.owned);
  assert.equal(await page.evaluate(()=>UptimeEmpire.state.ceilingKit.pattern),'Wave');
  assert.equal(await page.evaluate(()=>UptimeEmpire.state.ceilingKit.color),'#ff8811');
  await page.waitForFunction(() => window.__UPTIME_VISUAL_QA__?.status === 'ready', null, {timeout:90000});
  const missing = await page.evaluate(()=>['chairModel','keyboardModel','mouseModel','deskMonitorModel','raisingDeskModel','serverRackModel','pendantLightModel','lavaLampModel','aestheticFloorTileModel','sciFiFloorTileModel'].filter(name=>!UptimeEmpireUI.office3D[name]?.loaded));
  assert.deepEqual(missing,[],'uploaded model load failures');
  await page.screenshot({path:resolve(output,'marquee.png')});
  await page.keyboard.press('e');
  await page.waitForFunction(() => UptimeEmpireUI.arcade.overlayOpen && !UptimeEmpireUI.office3D.arcadeTransition);
  const point = (x,y) => page.evaluate(([x,y]) => {
    const scene = UptimeEmpireUI.office3D, mesh = scene.arcadeDisplay.screen;
    const {width,height} = mesh.geometry.parameters;
    const world = mesh.localToWorld(new scene.THREE.Vector3((x/512-.5)*width,(.5-y/384)*height,0)).project(scene.camera);
    const rect = scene.canvas.getBoundingClientRect();
    return [rect.left+(world.x+1)*rect.width/2,rect.top+(1-world.y)*rect.height/2];
  },[x,y]);
  const click = async (x,y) => page.mouse.click(...await point(x,y));
  for (const [x,y] of [[0,0],[512,0],[0,384],[512,384]]) {
    const [px,py] = await point(x,y);
    assert(px>=0 && px<=1120 && py>=0 && py<=800,'CRT corner outside viewport');
  }
  await page.screenshot({path:resolve(output,'menu.png')});
  const cases = [
    ['bombmopper',148,84,g=>g.cells.some(c=>c.revealed)],
    ['stackOverflow',46,90,g=>g.waste.length>0],
    ['circuitBreaker',143,160,g=>g.lane===0],
    ['ctrlAltDefeat',96,284,g=>g.path.length>0||g.x!==0||g.y!==0],
    ['mortalKonfig',294,336,g=>!!g.player.attack || g.player.cooldown>0]
  ];
  for (const [i,[id,x,y,check]] of cases.entries()) {
    await click(200,104+i*43);
    await page.waitForFunction(id=>UptimeEmpireUI.arcade.currentGameId===id,id);
    if (id === 'bombmopper') {
      const flag = await point(172,84);
      await page.mouse.click(...flag,{button:'right'});
      await page.waitForFunction(()=>UptimeEmpireUI.arcade.games.bombmopper.cells[1].flagged);
      await page.mouse.click(...flag,{button:'right'});
      await page.waitForFunction(()=>!UptimeEmpireUI.arcade.games.bombmopper.cells[1].flagged);
    }
    await click(x,y);
    await page.waitForFunction('(' + check + ')(UptimeEmpireUI.arcade.games["'+id+'"])',null,{timeout:4000});
    await page.screenshot({path:resolve(output,id+'.png')});
    assert(await page.evaluate(()=>typeof UptimeEmpireUI.office3D.arcadeScreenRenderer === 'function'),id+' fell back to placeholder');
    if (id === 'stackOverflow') {
      await click(210,345);
      await page.waitForFunction(()=>UptimeEmpireUI.arcade.games.stackOverflow.waste.length===0);
    }
    if (id === 'circuitBreaker' || id === 'mortalKonfig') {
      await click(386,29);
      await page.waitForFunction(()=>UptimeEmpireUI.arcade.gamePaused);
      await page.keyboard.press('p');
      await page.waitForFunction(()=>!UptimeEmpireUI.arcade.gamePaused);
    }
    await click(44,29);
    await page.waitForFunction(()=>!UptimeEmpireUI.arcade.currentGameId);
  }
  await click(409,348);
  await page.waitForFunction(()=>!UptimeEmpireUI.arcade.overlayOpen && !UptimeEmpireUI.office3D.arcadeHold);
  assert.deepEqual(errors,[]);
  console.log('Desktop CRT corners, five game inputs, menu and exit passed.');
  }
  }
} finally { await browser?.close(); await new Promise(ok=>server.close(ok)); }
