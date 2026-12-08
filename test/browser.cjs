'use strict';
// Optional end-to-end harness; the distributed HTML does not depend on Playwright.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
async function getBytes(download){
  const stream=await download.createReadStream(),parts=[];
  for await (const part of stream)parts.push(part);
  return Buffer.concat(parts);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true});
  try {
    const context=await browser.newContext({acceptDownloads:true,viewport:{width:420,height:720}});
    const page=await context.newPage();
    const seen=[],errors=[];
    page.on('request',req=>{if(/^https?:/i.test(req.url()))seen.push(req.url());});
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(pathToFileURL(path.join(__dirname,'..','index.html')).href);
    assert.equal(await page.title(),'Локальный апскейлер');
    assert.equal(await page.locator('#run').isEnabled(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    const input=page.locator('#source');
    const sample=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=32;c.height=16;
      const ctx=c.getContext('2d');ctx.fillStyle='#ff5522';ctx.fillRect(0,0,20,16);
      return c.toDataURL('image/png').split(',')[1];
    });
    await input.setInputFiles({name:'пример.png',mimeType:'image/png',buffer:Buffer.from(sample,'base64')});
    await page.waitForFunction(()=>!document.getElementById('run').disabled);
    assert.equal(await page.locator('#before-size').textContent(),'32 × 16');
    await page.locator('#run').click();
    await page.locator('#download').waitFor();
    assert.equal(await page.locator('#after-size').textContent(),'64 × 32');
    const dl=page.waitForEvent('download');await page.locator('#download').click();
    const saved=await dl;
    assert.equal(saved.suggestedFilename(),'пример-upscaled.png');
    const bytes=await getBytes(saved);
    assert.equal(bytes.readUInt32BE(16),64);
    assert.equal(bytes.readUInt32BE(20),32);
    const rgba=await page.locator('#after').evaluate(async img=>{
      await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      const a=c.getContext('2d');a.drawImage(img,0,0);return Array.from(a.getImageData(63,0,1,1).data);
    });
    assert.equal(rgba[3],0,'PNG should keep transparent edges');
    await page.locator('#format').selectOption('image/jpeg');
    assert.equal(await page.locator('#download').isVisible(),false);
    await page.locator('#scale').selectOption('1.5');
    await page.locator('#run').click();
    await page.locator('#download').waitFor();
    assert.equal(await page.locator('#after-size').textContent(),'48 × 24');
    const jpgPromise=page.waitForEvent('download');await page.locator('#download').click();
    const jpg=await getBytes(await jpgPromise);
    assert.equal(jpg.readUInt16BE(0),0xffd8);
    const white=await page.locator('#after').evaluate(async img=>{
      await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      const a=c.getContext('2d');a.drawImage(img,0,0);return Array.from(a.getImageData(47,0,1,1).data);
    });
    assert(white.every(c=>c>=250),'JPEG should flatten transparency to white');
    await page.locator('#format').selectOption('image/webp');
    await page.locator('#run').click();
    await page.locator('#download').waitFor();
    const wpPromise=page.waitForEvent('download');await page.locator('#download').click();
    const wp=await getBytes(await wpPromise);
    assert.equal(wp.subarray(8,12).toString(),'WEBP');
    // WebP can be read back as an input as well.
    await input.setInputFiles({name:'roundtrip.webp',mimeType:'image/webp',buffer:wp});
    await page.waitForFunction(()=>!document.getElementById('run').disabled);
    assert.equal(await page.locator('#before-size').textContent(),'48 × 24');
    await input.setInputFiles({name:'incorrect.png',mimeType:'image/png',buffer:Buffer.from('<svg></svg>')});
    await page.locator('#status.error').waitFor();
    assert.equal(await page.locator('#run').isEnabled(),false);
    assert.deepEqual(seen,[],'the file app must not make HTTP requests');
    assert.deepEqual(errors,[]);
    console.log('Chromium file://: PNG/JPEG/WebP imports/downloads, transparent PNG, white JPEG, reject bogus input, responsive viewport and no HTTP requests OK');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

