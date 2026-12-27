'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const backend=fs.readFileSync('src/backend.js','utf8');
const app=fs.readFileSync('src/app.js','utf8');
const html=fs.readFileSync('index.source.html','utf8');
function boot(search=''){
 const stored=new Map(),requests=[];
 const context={window:{},URLSearchParams,location:{protocol:'https:',hostname:'eduitqan.com',hash:'',search},sessionStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},localStorage:{removeItem(){}},fetch:async(url,options)=>{requests.push({url,options});throw Error('Network unavailable in test');}};
 vm.runInNewContext(backend,context);
 return {api:context.window.EduItqanBackend,requests};
}
test('hosted login always uses the production backend',async()=>{
 for(const path of ['', '?login=1', '?login=admin']){
  const {api,requests}=boot(path);
  assert.equal(api.enabled,true);assert.equal(api.testMode,false);assert.equal(api.localTestMode,false);
  assert.equal(await api.accessToken(),'');await assert.rejects(api.select('profiles'),/session has expired/);
  assert.equal(requests.length,0);
 }
});
test('OTP uses authorized existing accounts without signing in sample identities',async()=>{
 const {api,requests}=boot();
 await assert.rejects(api.requestOtp('invalid'),/valid email/);
 await assert.rejects(api.verifyOtp('user@example.org','invalid'),/six-digit/);
 await assert.rejects(api.requestOtp('user@example.org'),/Network unavailable/);
 assert.equal(JSON.parse(requests[0].options.body).create_user,false);
});
test('sample role password and frontend test accounts are absent',()=>{
 assert.doesNotMatch(backend,/TEMPORARY_ROLE_LOGIN|__EDUITQAN_TEST_MODE__/);
 assert.doesNotMatch(app,/testRolePassword|defaultTestUsers|TestHOD|TestI2|TestAPU|TestVDAA/);
 assert.doesNotMatch(html,/testSignInBtn|testRolePassword|testRoleSelect|TestHOD/);
 for(const source of [backend,app,html])assert.doesNotMatch(source,/1(?:3)1(?:3)/);
});
test('verified matching identity and authorized profile are required',()=>{
 assert.match(backend,/normalizeEmail\(profile.email\) !== normalizeEmail\(user.email\)/);
 assert.match(app,/p\.id!==authUser\.id/);
 assert.match(app,/p\.active===false/);
 for(const source of [backend,app,html])assert.doesNotMatch(source,/sb_secret_|SUPABASE_SERVICE_ROLE_KEY/);
});
test('source branding is consistent',()=>{
 for(const source of [backend,app,html])assert.doesNotMatch(source,/acade.?loop|أكاديلوب/i);
 assert.match(html,/EduItqan/);
});

// Run the actual export boundary with synthetic users. No network or customer rows.
function workspace(){
  const context = {
    currentUser: { id: 'faculty-a', role: 'Instructor' },
    authenticatedUser: { id: 'faculty-a', role: 'Instructor' },
    canSwitchWorkspaceRole: () => false,
    activeProgramId: 'program-a',
    dbRoleToUi: role => role,
    portfolioUploadFiles: new Map(),
    Backend: {
      profile: async () => ({ id: 'faculty-a', role: 'Instructor', active: true }),
      select: async table => table === 'academic_programs'
        ? [{ id: 'program-a' }] : [{ id: 'report-a', status: 'Draft' }]
    }
  };
  vm.createContext(context);
  for (const name of ['authorizedExport','csvValue','toCsv','validateAttachment','portfolioUploadStore','addPortfolioFiles','isInstructorOwner']) {
    const start = app.search(new RegExp('  (async )?function '+name+'\\('));
    assert.ok(start >= 0);
    vm.runInContext(app.slice(start,app.indexOf('\n  }',start)+4),context);
  }
  vm.runInContext('let exportPending = false;',context);
  return context;
}
const draft = {id:'report-a',programId:'program-a',status:'Draft'};
test('Export accepts visible reports and rejects changed institutions, roles and records', async()=>{
  const ctx=workspace();
  let count=0;
  const generate=check=>{check();count++;};
  await ctx.authorizedExport([draft],generate);
  for(const update of [{id:'report-b'},{programId:'program-b'},{status:'Approved'}]){
    await assert.rejects(ctx.authorizedExport([{...draft,...update}],generate));
  }
  for(const update of [{role:'Coordinator'},{active:false},{id:'faculty-b'}]){
    ctx.Backend.profile=async()=>({...ctx.currentUser,active:true,...update});
    await assert.rejects(ctx.authorizedExport([draft],generate));
  }
  assert.equal(count,1);
});
test('A revoked program, concurrent export or changed workspace cannot release a file', async()=>{
  const ctx=workspace();
  await assert.rejects(ctx.authorizedExport([draft],async check=>{
    await assert.rejects(ctx.authorizedExport([],()=>{}),/progress/);
    ctx.activeProgramId='program-b';
    check();
  }),/access changed/);
  await assert.rejects(ctx.authorizedExport([],()=>{}),/access changed/);
});
test('Instructor ownership uses immutable IDs even when display names match',()=>{
  const ctx=workspace();
  ctx.state={role:'Instructor'};
  assert.equal(ctx.isInstructorOwner({instructorId:'faculty-b'}),false);
  assert.equal(ctx.isInstructorOwner({instructorId:'faculty-a'}),true);
});
test('CSV exports quote formulas and preserve numeric values and Arabic text',()=>{
  const ctx=workspace();
  for(const prefix of ['=',' +','\t@','\r-','＝'])assert.equal(ctx.csvValue(prefix+'x')[0],"'");
  assert.equal(ctx.toCsv([[-2,'تقرير','"']]),'"-2","تقرير",""""');
});
test('File signatures, per-file limits and cumulative limits are enforced',async()=>{
  const ctx=workspace();
  const file={name:'sample.pdf',size:10,slice:()=>new Blob(['%PDF-1.7'])};
  await ctx.validateAttachment(file);
  await assert.rejects(ctx.validateAttachment({...file,name:'sample.docx'}));
  await assert.rejects(ctx.validateAttachment({...file,size:51*1024**2}));
  await assert.rejects(ctx.validateAttachment({...file,name:'sample.exe'}));
  assert.throws(()=>ctx.addPortfolioFiles({key:'a'},'A',Array.from({length:5},(_,i)=>({name:String(i),size:50*1024**2}))));
});
test('Browser policy covers all inline scripts and keeps scripts local',()=>{
  const page=fs.readFileSync('dist/index.html','utf8');
  const policy=page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const scripts=[...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length>=9);
  for(const [,attributes,body] of scripts){
    if(attributes.includes('src='))assert.equal(attributes.trim(),'src="vendor/jszip.min.js"');
    else assert.ok(policy.includes(require('node:crypto').createHash('sha256').update(body.replace(/\r\n?/g,'\n')).digest('base64')));
  }
  assert.doesNotMatch(policy.match(/script-src [^;]+/)[0],/unsafe-|https:/);
  assert.match(policy,/object-src 'none'/);
  assert.doesNotMatch(page,/\son(?:click|load|error)\s*=/i);
});
test('Session expiry and rejected profiles fail closed without real sign-ins',async()=>{
  const {api}=boot();
  assert.equal(await api.profile(),null);
  const now=Date.now();
  for(const started of [now-13*3600000,now+3600000,'invalid',now]){
    let session=JSON.stringify({access_token:'synthetic',client_started_at:started,expires_at:now/1000+300});
    const context={window:{},URLSearchParams,location:{hash:''},localStorage:{removeItem(){}},
      sessionStorage:{getItem:()=>session,removeItem:()=>{session=null;}},
      fetch:async(url,options)=>{
        assert.equal(options.referrerPolicy,'no-referrer');
        assert.equal(options.credentials,'omit');
        return {ok:true,status:200,text:async()=>JSON.stringify(url.endsWith('/user')
          ? {id:'a',email:'a@example.invalid'} : [{id:'b',email:'a@example.invalid',active:true}])};
      }};
    vm.runInNewContext(backend,context);
    assert.equal(await context.window.EduItqanBackend.profile(),null);
    assert.equal(session,null);
  }
});
test('Anonymous policy inventory is reversible and includes all 16 tables',()=>{
  const up=fs.readFileSync('security/deny-anon.sql','utf8');
  const down=fs.readFileSync('security/rollback/deny-anon.sql','utf8');
  const tables=[...up.matchAll(/ON public\.(\w+) AS RESTRICTIVE FOR ALL TO anon USING \(false\) WITH CHECK \(false\)/g)];
  assert.equal(new Set(tables.map(x=>x[1])).size,16);
  for(const [,table] of tables)assert.ok(down.includes('ON public.'+table+';'));
});

test('Synthetic verified user can sign in, load a profile, and sign out',async()=>{
  const values=new Map();
  const user={id:'a',email:'user@example.invalid'};
  const context={window:{},URLSearchParams,location:{hash:''},localStorage:{removeItem(){}},
    sessionStorage:{getItem:k=>values.get(k),removeItem:k=>values.delete(k),setItem:(k,v)=>values.set(k,v)},
    fetch:async url=>{
      const body=url.includes('/verify') ? {user,access_token:'synthetic',refresh_token:'synthetic',expires_at:Date.now()/1000+600}
        : url.endsWith('/user') ? user : [{...user,active:true,role:'Instructor'}];
      return {ok:true,status:200,text:async()=>JSON.stringify(body)};
    }};
  vm.runInNewContext(backend,context);
  const api=context.window.EduItqanBackend;
  await api.verifyOtp(user.email,'123456');
  assert.equal(api.hasSession(),true);
  assert.equal((await api.profile()).id,user.id);
  await api.signOut();
  assert.equal(api.hasSession(),false);
});

test('Production artifacts exclude private keys, service tokens and demo files',()=>{
  const path=require('node:path');
  const markers=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/sb_secret_[\w-]+/,/gh[pousr]_[a-zA-Z0-9]{30,}/,/github_pat_[\w]{40,}/,/AKIA[A-Z0-9]{16}/];
  for(const root of ['src','dist','scripts','.github']){
    if (!fs.existsSync(root)) continue;
    for(const file of fs.readdirSync(root,{recursive:true})){
      const full=path.join(root,file);
      if(!fs.statSync(full).isFile())continue;
      if(root==='dist')assert.ok(!/(^|[/\\])(?:demo\.html|\.env|.*\.map|.*\.sql)$/i.test(file));
      const source=fs.readFileSync(full,'utf8');
      for(const re of markers)assert.ok(!re.test(source),'Review credential marker in '+full);
      for(const token of source.matchAll(/eyJ[\w-]+\.([\w-]+)\.[\w-]+/g)){
        assert.ok(!/"role"\s*:\s*"service_role"/.test(Buffer.from(token[1],'base64url').toString()),'Review privileged token in '+full);
      }
    }
  }
});

test('Published report template matches the pinned bytes and opens as a Word archive',async()=>{
  const bytes=fs.readFileSync('dist/templates/Course_Report_Placeholder.docx');
  assert.ok(app.includes(require('node:crypto').createHash('sha256').update(bytes).digest('hex')));
  const Zip=require('../vendor/jszip.min.js');
  const archive=await Zip.loadAsync(bytes,{checkCRC32:true});
  assert.ok(archive.file('word/document.xml'));
  const copy=await archive.generateAsync({type:'nodebuffer'});
  assert.ok((await Zip.loadAsync(copy)).file('word/document.xml'));
});

test('Only the verified active bootstrap administrator can select a different workspace role',()=>{
  const context={backendEnabled:true, Backend:{adminEmail:'admin@example.invalid'},
    ROLE_CONFIG:Object.fromEntries(['System Administrator','Head of Department','Coordinator','Instructor','APU','VDAA'].map(r=>[r,{}])),
    normalizeLoginEmail:v=>String(v||'').toLowerCase().trim()};
  vm.createContext(context);
  for(const name of ['canonicalUiRole','canSwitchWorkspaceRole','selectedWorkspaceRole','workspaceReportScope']){
    const start=app.indexOf('  function '+name+'(');
    assert.ok(start>=0);
    vm.runInContext(app.slice(start,app.indexOf('\n  }',start)+4),context);
  }
  const admin={id:'admin-id',email:'admin@example.invalid',active:true,role:'System Administrator'};
  for(const role of Object.keys(context.ROLE_CONFIG))assert.equal(context.selectedWorkspaceRole(admin,role),role);
  for(const actor of [{...admin,active:false},{...admin,email:'other@example.org'},{...admin,role:'Instructor'}]){
    assert.equal(context.selectedWorkspaceRole(actor,'Coordinator'),actor.role);
  }
  assert.equal(context.selectedWorkspaceRole(admin,'__proto__'),'System Administrator');
  assert.equal(context.workspaceReportScope({...admin,role:'Instructor'}),'&instructor_id=eq.admin-id');
  assert.equal(context.workspaceReportScope({...admin,role:'Coordinator'}),'&status=neq.Draft');
  assert.equal(context.workspaceReportScope({...admin,role:'Head of Department'}),'&status=eq.Approved');
  assert.equal(context.workspaceReportScope({...admin,role:'APU'}),'');
});
