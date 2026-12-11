import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const pw=process.env.DS3_PLAYWRIGHT || path.resolve('node_modules/playwright/index.mjs');
const {chromium}=await import(pathToFileURL(pw));
const src=path.resolve(process.argv[2]||'/tmp/usecloud-expressive-a');
const target=path.resolve(process.argv[3]||'docs/design/evidence/design-3-expressive-a');
fs.mkdirSync(target,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.DS3_CHROMIUM||'/usr/bin/chromium',headless:true});
try {
for(const [name,w,h] of [['home-configured',1440,900],['home-clean',1440,900],['files-desktop',1440,900],['files-compact',390,844],['backup-dark',1440,900]]){
 const p=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto((process.env.DS3_BASE_URL||'http://127.0.0.1:8765')+'/'+name+'.html');await p.evaluate(()=>document.fonts.ready);
 const fit=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight]);if(fit[0]>w||fit[1]>h||errors.length)throw Error(JSON.stringify({name,fit,errors}));
 await p.screenshot({path:path.join(target,name+'.png')});
 if(name==='home-configured'){
  const cc=p.getByRole('button',{name:'Control Center',exact:true});await cc.focus();await p.keyboard.press('Enter');await p.locator('dialog[open]').waitFor();await p.screenshot({path:path.join(target,'control-center.png')});await p.keyboard.press('Escape');if(await p.locator('dialog[open]').count())throw Error('Dialog did not close');if(!(await cc.evaluate(e=>document.activeElement===e)))throw Error('Focus not restored');
  await p.locator('.launcher').filter({hasText:'Files'}).click();await p.waitForURL('**/files-desktop.html');await p.getByRole('button',{name:'Close Files'}).click();await p.waitForURL('**/home-configured.html');
 }
 await p.close();
}
 console.log('Chromium '+browser.version()+': six screenshots; root viewport fit, no page errors, Home → Files → Home, Control Center keyboard/focus PASS');
}finally{await browser.close();}
