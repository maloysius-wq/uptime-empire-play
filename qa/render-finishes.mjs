import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve('index.html')).href);
  await page.waitForFunction(()=>window.UptimeEmpireUI?.office3D?.assetsReady,null,{timeout:90000});
  const images = await page.evaluate(async()=>{
    const office=UptimeEmpireUI.office3D,T=office.THREE,result={};
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(192,192);
    for(const category of ['wallFinish','floorFinish']) for(const {id} of UptimeEmpireData.cosmetics[category]){
      let canvas;
      if(['sci-fi-tile','aesthetic-tile'].includes(id)){
        const preview=Object.create(office),scene=preview.root=new T.Scene();
        preview.buildFloorTilesFromModel(id,{width:3,depth:3});
        if(!scene.children[0]?.children.length)throw Error('Missing model: '+id);
        const reach=id==='sci-fi-tile'?1.1:.4;
        scene.background=new T.Color(0x131519);
        scene.add(new T.HemisphereLight(0xffffff,0x879ba4,1.7));
        const sun=new T.DirectionalLight(0xfff2db,2);sun.position.set(2,5,3);scene.add(sun);
        const camera=new T.OrthographicCamera(-reach,reach,reach,-reach,.01,30);
        camera.position.set(.8,5,1.7);camera.lookAt(0,0,0);
        await new Promise(r=>setTimeout(r,300));
        renderer.render(scene,camera);canvas=renderer.domElement;
      }else{
        const tex=category==='wallFinish'?office.makeWallTexture(id):office.makeFloorTexture(id);
        if(id==='circuit-board'){
          const img=new Image();img.src=window.UptimeCircuitWallTextureData||'assets/circuit_wall_texture.png';await img.decode();
          tex.image.getContext('2d').drawImage(img,0,0,512,512);
        }
        canvas=document.createElement('canvas');canvas.width=canvas.height=192;
        canvas.getContext('2d').drawImage(tex.image,0,0,192,192);
      }
      result[category+'-'+id]=canvas.toDataURL('image/webp',.97).split(',')[1];
    }
    renderer.dispose();return result;
  });
  for(const [name,data] of Object.entries(images))await writeFile(resolve('assets/shop',name+'.webp'),Buffer.from(data,'base64'));
  console.log('Rendered '+Object.keys(images).length+' catalog finishes.');
} finally {await browser.close()}
