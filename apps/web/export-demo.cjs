// Publish only these pages. Never publish .next/server, private APIs or environment files.
const {spawn}=require('node:child_process');
const {cp,mkdir,writeFile,rm}=require('node:fs/promises');
const {setTimeout:delay}=require('node:timers/promises');
const assert=require('node:assert/strict');
process.chdir(__dirname);
const port=31981;
const base='http://127.0.0.1:'+port;
const target='demo-dist';
async function main(){
  assert.equal(process.env.MAILPULSE_DEMO_ONLY,'1');
  const member={};
  if(process.env.MAILPULSE_REGISTRATION==='enabled'){
    assert.ok(/^sb_publishable_[A-Za-z0-9_-]+$/.test(process.env.MAILPULSE_PUBLIC_MEMBER_KEY||''),'A public member key is required');
    member.MAILPULSE_REGISTRATION='enabled';
    member.MAILPULSE_PUBLIC_MEMBER_KEY=process.env.MAILPULSE_PUBLIC_MEMBER_KEY;
    if(process.env.MAILPULSE_PUBLIC_GMAIL==='enabled')member.MAILPULSE_PUBLIC_GMAIL='enabled';
  }
  await rm(target,{recursive:true,force:true});
  const proc=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-H','127.0.0.1','-p',String(port)],{
    stdio:'inherit',env:{...member,PATH:process.env.PATH,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',MAILPULSE_DEMO_ONLY:'1'}
  });
  try{
    for(let i=0;i<60;i++){
      assert.equal(proc.exitCode,null);
      try{if((await fetch(base+'/demo',{method:'HEAD'})).ok)break;}catch{}
      await delay(250);
    }
    await mkdir(target);
    for(const page of ['','workspace','device','demo','about','privacy','terms','manifest.webmanifest']){
      const res=await fetch(base+'/'+page,{redirect:'error'});
      assert.equal(res.status,200,page);
      const body=await res.text();
      if(!page)assert.match(body,member.MAILPULSE_REGISTRATION?/across devices/:/Gmail sign-in is off/);
      if(page==='workspace'&&member.MAILPULSE_REGISTRATION)assert.ok(body.includes(member.MAILPULSE_PUBLIC_MEMBER_KEY));
      if(page==='demo')assert.match(body,/Harbour Labs/);
      const manifest=page==='manifest.webmanifest';
      if(manifest)assert.equal(JSON.parse(body).start_url,'/workspace/');
      assert.doesNotMatch(body,/(?:href|src)="\/(?:inbox|beta|api|mobile-qr|member-qr)|sb_secret_/);
      const folder=target+(page&&!manifest?'/'+page:'');
      await mkdir(folder,{recursive:true});
      await writeFile(folder+'/'+(manifest?page:'index.html'),body);
    }
    for(const size of [192,512]){
      const icon=await fetch(base+'/beta/icon?size='+size);
      assert.equal(icon.status,200);
      const bytes=Buffer.from(await icon.arrayBuffer());
      assert.equal(bytes.readUInt32BE(16),size);
      await writeFile(target+'/icon-'+size+'.png',bytes);
    }
    await cp('.next/static',target+'/_next/static',{recursive:true,filter:path=>!path.endsWith('.map')});
  }finally{proc.kill('SIGTERM');}
}
main().catch(error=>{console.error(error.message.slice(0,250));process.exitCode=1;});
