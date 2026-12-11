import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
import http from 'http';import fs from 'fs';import path from 'path';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');const MIME={'.html':'text/html','.js':'text/javascript'};
const server=http.createServer((req,res)=>{let p=req.url.split('?')[0];if(p==='/')p='/editor.html';const fp=path.join(ROOT,p);
  if(!fs.existsSync(fp)){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'text/plain'});fs.createReadStream(fp).pipe(res);});
await new Promise(r=>server.listen(0,r));const base=`http://127.0.0.1:${server.address().port}`;
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
const ctx=await b.newContext({viewport:{width:1024,height:768}});const page=await ctx.newPage();
const errors=[];page.on('pageerror',e=>errors.push('PAGEERR '+e.message));page.on('console',m=>{if(m.type()==='error')errors.push('CONSOLE '+m.text());});
await page.goto(base+'/editor.html',{waitUntil:'load'});await page.waitForTimeout(400);
let fails=0;const ok=(n,c)=>{if(!c)fails++;console.log((c?'✅':'❌')+' '+n);};


// test92: loading a file / 新規キャンバス never destroys the current drawing — a blank tab is reused, anything else gets a new tab
const png=async(w,h,hex)=>Buffer.from((await page.evaluate(([w,h,hex])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle=hex;x.fillRect(0,0,w,h);return c.toDataURL();},[w,h,hex])).split(',')[1],'base64');
const state=()=>page.evaluate(()=>({n:docTabs.length,cur:curTab,W,H,names:docTabs.map(t=>t.name),
  px:docTabs.map((t,i)=>{const d=i===curTab?doc:t.doc;let n=0;for(const [,c] of d.cels)for(let j=0;j<c.length;j++)if(c[j]>>>24)n++;return n;})}));
await page.evaluate(()=>{while(docTabs.length>1)closeTab(docTabs.length-1);newDoc(16,16);setTabName('絵');});

// 1) blank tab: the image replaces it and takes the file name
await page.setInputFiles('#fileImg',{name:'Fs_Br01_01_pixel_1_.png',mimeType:'image/png',buffer:await png(5,7,'#f00')});await page.waitForTimeout(300);
let S=await state();ok('blank tab is reused: 1 tab, 5×7, named after the file',S.n===1&&S.W===5&&S.H===7&&S.names[0]==='Fs_Br01_01_pixel_1_'&&S.px[0]===35);

// 2) a tab with a drawing: the image opens in a NEW tab, the drawing stays
await page.evaluate(()=>{newDoc(16,16);setTabName('絵');const c=getCel(0,0);c[0]=0xff0000ff;c[17]=0xff00ff00;});
await page.setInputFiles('#fileImg',{name:'photo.png',mimeType:'image/png',buffer:await png(3,3,'#00f')});await page.waitForTimeout(300);
S=await state();ok('drawn tab kept, image in a new tab (2 tabs, current = image 3×3, old tab still 2 px)',S.n===2&&S.cur===1&&S.W===3&&S.names[0]==='絵'&&S.px[0]===2&&S.px[1]===9&&S.names[1]==='photo');

// 3) 新規キャンバス from the size dialog on a drawn tab → new tab too; on a blank tab → reused
await page.evaluate(()=>{switchTab(0);openSize('new');$('#newW').value=8;$('#newH').value=8;$('#sizeOk').click();});
S=await state();ok('新規キャンバス on a drawn tab opens a new tab',S.n===3&&S.W===8&&S.px[0]===2);
await page.evaluate(()=>{openSize('new');$('#newW').value=4;$('#newH').value=4;$('#sizeOk').click();});
S=await state();ok('新規キャンバス on a blank tab reuses it',S.n===3&&S.W===4);

// 4) .pxproj load on a drawn tab → new tab, the drawing stays
await page.evaluate(()=>{switchTab(0);});
const projBytes=await page.evaluate(async()=>Array.from(new Uint8Array(await (await projBlob()).arrayBuffer())));
await page.evaluate(()=>{const c=getCel(0,0);c[5]=0xffffffff;});
await page.setInputFiles('#fileProj',{name:'old.pxproj',mimeType:'application/octet-stream',buffer:Buffer.from(projBytes)});await page.waitForTimeout(400);
S=await state();ok('.pxproj opens in a new tab, source tab untouched',S.n===4&&S.names[S.cur]==='old'&&S.px[0]===3&&S.px[S.cur]===2);

// 5) converter 元サイズ on a drawn tab: the source tab gets its drawing back and the image lands in a new tab
await page.evaluate(()=>{while(docTabs.length>1)closeTab(docTabs.length-1);newDoc(16,16);const c=getCel(0,0);c[0]=0xff0000ff;c[1]=0xff0000ff;c[2]=0xff0000ff;});
await page.setInputFiles('#fileConv',{name:'conv.png',mimeType:'image/png',buffer:await png(6,6,'#0f0')});await page.waitForTimeout(500);
const open=await page.evaluate(()=>$('#convModal').classList.contains('show')&&!!convBackup);
await page.evaluate(()=>$('#convRaw').click());await page.waitForTimeout(200);
S=await state();ok('元サイズ: source tab restored (3 px, 16×16), image in new tab 6×6',open&&S.n===2&&S.px[0]===3&&docW(S)&&S.W===6&&S.px[1]===36);
function docW(S){return S.names.length===2;}

console.log(errors.join('\n'));await b.close();server.close();process.exit(errors.length||fails?1:0);
