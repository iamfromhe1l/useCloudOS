import path from 'node:path';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.DS3_PLAYWRIGHT||path.resolve('node_modules/playwright/index.mjs')));
const base=process.env.DS3_BASE_URL||'http://127.0.0.1:8766';
const dest=path.resolve(process.argv[2]||'docs/design/evidence/design-3-sculptural-c');
fs.mkdirSync(dest,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.DS3_CHROMIUM||'/usr/bin/chromium',headless:true});
try{
 const desktop=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});const errors=[]; desktop.on('pageerror',e=>errors.push(e.message));
 const capture=async(p,name,w,h)=>{await p.mouse.move(4,4);await p.evaluate(()=>document.fonts.ready);const fit=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight]);if(fit[0]>w||fit[1]>h||errors.length)throw Error(JSON.stringify({fit,errors}));await p.screenshot({path:path.join(dest,name+'.png')});};
 await desktop.goto(base+'/home.html');await capture(desktop,'home-desktop',1440,900);
 await desktop.getByRole('button',{name:'Files',exact:true}).first().click();await desktop.waitForURL('**/files.html');await capture(desktop,'files-desktop',1440,900);await desktop.getByRole('button',{name:'Close Files',exact:true}).click();await desktop.waitForURL('**/home.html');await desktop.close();
 const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});mobile.on('pageerror',e=>errors.push(e.message));await mobile.goto(base+'/home.html');await capture(mobile,'home-compact',390,844);await mobile.close();
 console.log('Chromium '+browser.version()+': three viewport captures, Home → Files → Home via UI, no root overflow or page errors.');
}finally{await browser.close();}
