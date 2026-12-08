'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const core=html.split('// CORE START')[1].split('// CORE END')[0];
const lib=vm.runInNewContext(core+'\n({inspectImage,allowedSize,outputSize,exportName,edgeDetail})',{setTimeout});
const d=x=>JSON.parse(JSON.stringify(x));

test('identifies PNG dimensions and rejects SVG',()=>{
  const b=Buffer.from('89504e470d0a1a0a0000000d494844520000009600000080','hex');
  assert.deepEqual(d(lib.inspectImage(b)),{type:'image/png',width:150,height:128});
  assert.equal(lib.inspectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(lib.inspectImage(b.subarray(0,20)), null);
});

test('parses JPEG dimensions from a progressive frame header',()=>{
  const b=Buffer.from('ffd8ffe000040102ffc2000b080021007b01011100ffd9','hex');
  assert.deepEqual(d(lib.inspectImage(b)),{type:'image/jpeg',width:123,height:33});
  assert.equal(lib.inspectImage(Buffer.from('ffd8ffc200fe0800','hex')), null);
});

test('parses WebP VP8X, VP8L and VP8 headers and rejects truncation',()=>{
  const make=(tag,data)=>{
    const b=Buffer.alloc(20+data.length+(data.length%2));
    b.write('RIFF',0); b.writeUInt32LE(b.length-8,4);
    b.write('WEBP',8); b.write(tag,12); b.writeUInt32LE(data.length,16);data.copy(b,20);
    return b;
  };
  const x=Buffer.alloc(10);x[4]=23;x[7]=13;
  assert.deepEqual(d(lib.inspectImage(make('VP8X',x))),{type:'image/webp',width:24,height:14});
  const l=Buffer.alloc(5);l[0]=47;l.writeUInt32LE(23|(13<<14),1);
  assert.deepEqual(d(lib.inspectImage(make('VP8L',l))),{type:'image/webp',width:24,height:14});
  const v=Buffer.from([0,0,0,157,1,42,24,0,14,0]);
  assert.deepEqual(d(lib.inspectImage(make('VP8 ',v))),{type:'image/webp',width:24,height:14});
  assert.equal(lib.inspectImage(make('VP8X',x).subarray(0,26)),null);
});

test('keeps scale proportional and bounds large canvases',()=>{
  assert.deepEqual(d(lib.outputSize(357,243,1.5)),{width:536,height:365});
  assert.deepEqual(d(lib.outputSize(1920,1080,2)),{width:3840,height:2160});
  assert.equal(lib.outputSize(4000,4000,4),null);
  assert.equal(lib.outputSize(6000,300,1.5),null);
  assert.equal(lib.outputSize(10,10,7),null);
  assert.equal(lib.outputSize(NaN,10,2),null);
});

test('uses a safe download basename and extension',()=>{
  assert.equal(lib.exportName('роза.1.jpeg','image/webp'),'роза.1-upscaled.webp');
  assert.equal(lib.exportName('a?/b.png','image/jpeg'),'a__b-upscaled.jpg');
  assert.equal(lib.exportName('.png','image/png'),'image-upscaled.png');
});

test('sharpens edges without changing flat pixels or alpha',async()=>{
  const frame=new Uint8ClampedArray(3*3*4);
  for(let i=0;i<frame.length;i+=4){frame.fill(60,i,i+3);frame[i+3]=255;}
  frame[16]=frame[17]=frame[18]=130;frame[19]=190;
  await lib.edgeDetail(frame,3,3,.5,async()=>{});
  assert.deepEqual(Array.from(frame.slice(16,20)),[165,165,165,190]);
  assert.deepEqual(Array.from(frame.slice(0,4)),[60,60,60,255]);
});

test('skips completely transparent neighbours without introducing dark halos',async()=>{
  const frame=new Uint8ClampedArray(3*3*4);
  frame[16]=frame[17]=frame[18]=130;frame[19]=190;
  await lib.edgeDetail(frame,3,3,.5,async()=>{});
  assert.deepEqual(Array.from(frame.slice(16,20)),[130,130,130,190]);
});

