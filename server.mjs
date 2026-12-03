import {cloudFeatures,extractText,assessCodes} from './cloud.mjs';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const root = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.CLEARPORT_DATA || path.join(os.homedir(), 'Documents', 'Codex', 'Clearport workspace data');
await mkdir(dir, {recursive:true});
const db = new DatabaseSync(path.join(dir,'workspace.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS accounts(name TEXT PRIMARY KEY, salt TEXT, hash TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, name TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS shipments(id TEXT PRIMARY KEY, owner TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, shipment TEXT, owner TEXT, kind TEXT, pdf BLOB, UNIQUE(shipment,kind));`);
const hashPassword=promisify(scrypt);
const digest=s=>createHash('sha256').update(s).digest('hex');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
async function bytes(req,limit){
  const chunks=[];let size=0;
  for await(const c of req){size+=c.length;if(size>limit)fail(413,'File or request is too large.');chunks.push(c);}
  return Buffer.concat(chunks);
}
async function json(req){try{return JSON.parse((await bytes(req,16000)).toString());}catch(e){if(e.status)throw e;fail(400,'Invalid request.');}}
function validate(input){
  const r={};
  for(const key of ['cargo','port','importer','rc','formM','bl','declared','verified','permit']){
    r[key]=String(input[key]??'').trim();
    if(r[key].length>160)fail(400,'Shorten the '+key+' entry.');
  }
  if(!r.cargo||!r.port)fail(400,'Cargo and port are required.');
  for(const k of ['declared','verified'])if(r[k]&&!/^\d{10}$/.test(r[k].replaceAll('.','')))fail(400,'Enter a ten-digit HS code.');
  for(const k of ['packing','bill','fob','cif','before','after','days','daily']){
    const n=Number(input[k]||0);
    if(!Number.isFinite(n)||n<0||n>1e12||(['packing','bill'].includes(k)&&!n)||(['before','after'].includes(k)&&n>100))fail(400,'Check the '+k+' value.');
    r[k]=n;
  }
  return r;
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json'};
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    const route=url.pathname;
    const send=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    if(!route.startsWith('/api/')){
      const file=route==='/'?'index.html':route.slice(1);
      if(req.method!=='GET'||!/^([a-z]+\.html|assets\/(img\/)?[\w.-]+)$/.test(file)||!types[path.extname(file)])fail(404,'Page unavailable.');
      const data=await readFile(path.join(root,file));res.setHeader('Content-Type',types[path.extname(file)]);res.end(data);return;
    }
    if(req.method!=='GET' && req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)fail(403,'Cross-site request rejected.');
    const session=digest((req.headers.cookie||'').match(/(?:^|; )cp_session=([a-f0-9]+)/)?.[1]||'');
    const user=db.prepare('SELECT name FROM sessions WHERE token=? AND expires>?').get(session,Date.now())?.name;
    if(req.method==='POST' && ['/api/signup','/api/login'].includes(route)){
      const input=await json(req), name=String(input.name||'').trim().toLowerCase(), password=String(input.password||'');
      if(name.length<2||name.length>60||password.length<8||password.length>256)fail(400,'Use a workspace name and an 8–256 character passphrase.');
      const account=db.prepare('SELECT * FROM accounts WHERE name=?').get(name);
      const salt=account?.salt||randomBytes(16).toString('hex');
      const hash=await hashPassword(password,salt,64);
      if(route.endsWith('signup')){
        if(!db.prepare('INSERT OR IGNORE INTO accounts VALUES(?,?,?)').run(name,salt,hash.toString('hex')).changes)fail(409,'Workspace exists. Please sign in.');
      }else if(!account||!timingSafeEqual(hash,Buffer.from(account.hash,'hex')))fail(401,'Check your workspace name and passphrase.');
      const token=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),name,Date.now()+86400000);
      res.setHeader('Set-Cookie','cp_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400'+(process.env.CLEARPORT_HTTPS==='1'?'; Secure':''));send({name});return;
    }
    if(!user)fail(401,'Sign in to open your workspace.');
    if(route==='/api/logout'&&req.method==='POST'){db.prepare('DELETE FROM sessions WHERE token=?').run(session);res.setHeader('Set-Cookie','cp_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict');send({});return;}
    if(route==='/api/shipments'){
      if(req.method==='GET'){send({name:user,cloud:cloudFeatures,records:db.prepare('SELECT body FROM shipments WHERE owner=? ORDER BY rowid DESC').all(user).map(row=>JSON.parse(row.body))});return;}
      if(req.method==='POST'){const r=validate(await json(req));r.id='CP-'+randomUUID().slice(0,8).toUpperCase();db.prepare('INSERT INTO shipments VALUES(?,?,?)').run(r.id,user,JSON.stringify(r));send(r,201);return;}
    }
    const match=route.match(/^\/api\/shipments\/([\w-]+)(?:\/files\/(invoice|packing|bill|formM))?$/);
    if(match){
      const row=db.prepare('SELECT body FROM shipments WHERE id=? AND owner=?').get(match[1],user);
      if(!row)fail(404,'Shipment unavailable.');
      const r=JSON.parse(row.body),kind=match[2];
      if(!kind && req.method==='PATCH'){
        const input=await json(req);
        if(typeof input.note==='string')r.note=input.note.slice(0,2000);
        if(typeof input.reviewed==='boolean')r.reviewed=input.reviewed;
        db.prepare('UPDATE shipments SET body=? WHERE id=? AND owner=?').run(JSON.stringify(r),r.id,user);send(r);return;
      }
      if(kind && req.method==='POST'){
        const file=db.prepare('SELECT pdf FROM files WHERE owner=? AND shipment=? AND kind=?').get(user,r.id,kind);
        if(!file)fail(404,'Attach the PDF before extracting text.');
        if(!cloudFeatures.ocr)fail(503,'Configure Azure AI Document Intelligence to extract this document.');
        try {
          const text=await extractText(file.pdf);
          const assessment=cloudFeatures.classification ? await assessCodes(text,r) : '';
          send({text,assessment});return;
        }catch(e){fail(502,e.message);}
      }
      if(kind && req.method==='PUT'){
        const pdf=await bytes(req,8*1024*1024);
        if(pdf.subarray(0,5).toString()!=='%PDF-')fail(400,'Select a PDF document.');
        db.prepare('INSERT INTO files VALUES(?,?,?,?,?) ON CONFLICT(shipment,kind) DO UPDATE SET pdf=excluded.pdf').run(randomUUID(),r.id,user,kind,pdf);send({kind});return;
      }
      if(kind && req.method==='GET'){
        const file=db.prepare('SELECT pdf FROM files WHERE owner=? AND shipment=? AND kind=?').get(user,r.id,kind);
        if(!file)fail(404,'No document attached.');res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store','Content-Disposition':'attachment; filename="'+kind+'.pdf"'});res.end(Buffer.from(file.pdf));return;
      }
      if(!kind && req.method==='GET'){send(db.prepare('SELECT kind FROM files WHERE owner=? AND shipment=?').all(user,r.id));return;}
    }
    fail(404,'Unavailable endpoint.');
  }catch(e){res.writeHead(e.status||(e.code==='ENOENT'?404:500),{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.status?e.message:'Request could not be completed.'}));}
});
server.listen(Number(process.env.PORT||8732),process.env.HOST||'127.0.0.1',()=>console.log('Clearport listening on '+server.address().port));

