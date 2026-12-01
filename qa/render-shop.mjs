import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const dest = resolve('assets/shop');
await mkdir(dest,{recursive:true});
const browser = await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  await page.goto(process.env.UPTIME_QA_URL || pathToFileURL(resolve('index.html')).href);
  await page.waitForFunction(()=>window.UptimeEmpireUI?.office3D?.assetsReady,null,{timeout:90000});
  const models = await page.evaluate((selected)=>{
    const ui = window.UptimeEmpireUI, office = ui.office3D, T = office.THREE;
    const renderer = new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    renderer.setSize(192,192);
    const studio = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,0.001,100);
    studio.add(new T.HemisphereLight(0xfff4df,0xb7c5d2,1.55));
    const key = new T.DirectionalLight(0xffe1b9,2.1);
    key.position.set(-3,6,-4);studio.add(key);
    const rim = new T.DirectionalLight(0xd2f7ff,1.4);
    rim.position.set(3,3,4);studio.add(rim);
    const results = {};
    for(const category of ['office','desk','floor','wall','lighting','furniture','shelf']){
      for(const item of window.UptimeEmpireData.cosmetics[category]){
        if (selected.length && !selected.includes(item.id)) continue;
        const zone = ui.getCosmeticPlacementZone(category,item.id);
        if (!zone || item.id==='default' || item.id==='floor-bot') continue;
        let model;
        if(zone==='wall') {
          model = office.createPlacedWallDecoration(item.id,{x:.5,y:.5,face:'back'},{selectable:false});
          if(item.id==='wall-monitor') office.drawNocOperationsDisplay(office.dynamicDisplays.at(-1),0);
        } else {
          model = new T.Group();
          office.buildCanonicalPropModel(model,item.id,office.getPlacedPropSpec(item.id),{ghost:false});
        }
        model.position.set(0,0,0);model.rotation.set(0,0,0);studio.add(model);
        const box = new T.Box3().setFromObject(model);
        const center = box.getCenter(new T.Vector3());
        const radius = box.getSize(new T.Vector3()).length()/2;
        if(!(radius>0 && Number.isFinite(radius)))throw Error(item.id+' has empty bounds');
        camera.position.copy(center).addScaledVector(new T.Vector3(.42,zone==='wall'?.15:.49,zone==='wall'?1:-1).normalize(),radius*3);
        camera.lookAt(center);camera.updateMatrixWorld();
        const projected = new T.Box3();
        model.traverse(n=>{
          if(!n.isMesh)return;
          const pos=n.geometry.getAttribute('position'), v=new T.Vector3();
          for(let i=0;i<pos.count;i++)projected.expandByPoint(v.fromBufferAttribute(pos,i).applyMatrix4(n.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
        });
        const side=Math.max(projected.max.x-projected.min.x,projected.max.y-projected.min.y)*.56;
        const mid=projected.getCenter(new T.Vector3());
        camera.left=mid.x-side;camera.right=mid.x+side;camera.bottom=mid.y-side;camera.top=mid.y+side;
        camera.updateProjectionMatrix();renderer.render(studio,camera);
        results[item.id]=renderer.domElement.toDataURL('image/webp',.92).split(',')[1];
        studio.remove(model);
      }
    }
    renderer.dispose();
    return results;
  }, process.argv.slice(2));
  for(const [id,encoded] of Object.entries(models)){
    const bytes=Buffer.from(encoded,'base64');assert(bytes.length>180,id+' preview empty');
    await writeFile(resolve(dest,id+'.webp'),bytes);
  }
  console.log('Rendered '+Object.keys(models).length+' shop models.');
} finally {await browser.close();}
