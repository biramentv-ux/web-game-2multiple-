const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');

test('Sofia city sectors are selectable on emulated mobile; true OSM buildings are available',async({page},testInfo)=>{
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#map-grid')).toBeVisible();
  for(const sector of ['sofia','sofia-lozenets','sofia-mladost','sofia-lyulin']){
    const entry=page.locator('[data-map="'+sector+'-osm"]');
    await expect(entry).toBeEnabled({timeout:30000});
    const response=await page.request.get('/api/'+sector);
    expect(response.ok()).toBeTruthy();
    const result=await response.json();
    expect(result.ready).toBe(true);
    expect(result.graph.license).toBe('ODbL-1.0');
    expect(result.graph.edges.length).toBeGreaterThan(30);
    expect(result.graph.buildings.length).toBeGreaterThan(10);
    expect(result.graph.route.checkpoints.length).toBe(4);
  }
  // Exercise a full real 3D scene once per browser. All sectors were checked
  // above through server data without repeatedly rebuilding large WebGL scenes.
  const selected=page.locator('[data-map="sofia-mladost-osm"]');
  await selected.click();
  await expect(selected).toHaveAttribute('aria-pressed','true',{timeout:20000});
  await expect(page.locator('#osm-attribution')).toBeVisible();
  await expect(page.locator('#osm-attribution')).toContainText('OpenStreetMap');
  expect(errors).toEqual([]);
  const measurements=await page.evaluate(async()=>{
    const samples=[],start=performance.now();
    let last=start;
    for(let i=0;i<60;i++){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const now=performance.now();samples.push(now-last);last=now;
    }
    const avg=samples.reduce((sum,n)=>sum+n,0)/samples.length;
    return {
      width:innerWidth,height:innerHeight,
      devicePixelRatio,
      estimatedRafFps:Number((1000/avg).toFixed(1)),
      userAgent:navigator.userAgent.slice(0,100),
      memoryMB:performance.memory?
        Math.round(performance.memory.usedJSHeapSize/1048576):null
    };
  });
  const dir='mobile-qa-artifacts';
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(dir+'/'+testInfo.project.name+'.json',
    JSON.stringify(measurements,null,2)+'\n');
  await page.screenshot({path:dir+'/'+testInfo.project.name+'.png',fullPage:true});
  // Emulated FPS is a diagnostics observation, not a physical phone target.
  expect(measurements.width).toBeGreaterThan(300);
  expect(measurements.estimatedRafFps).toBeGreaterThan(0);
});
