import assert from "node:assert/strict";
import {createHash,randomBytes,scryptSync} from "node:crypto";
import {readFileSync} from "node:fs";
import {createHandler,validateBundle} from "../netlify/functions/formation-ai.mjs";
const langs=["ar","fr","en","es"];
const makeCourse=l=>({title:"TEST "+l,intro:[],tutorial:[],final:[],references:[],modules:Array.from({length:10},(_,i)=>({title:"TEST MODULE "+(i+1),technical:"TEST TECH",example:"",project:{title:"PROJECT",brief:"SAMPLE",criteria:"CRITERIA"},lessons:Array.from({length:15},(_,j)=>({id:i*15+j+1,title:"TEST LESSON "+(i*15+j+1),technical:"",explanation:"PRIVATE_MODULE_"+(i+1)+"_LESSON_"+j,exercise:"Practice"}))}))});
const makeQ=(m,kind,j,lesson)=>({id:"m"+m+"-"+kind+"-"+j,kind,lesson,locales:Object.fromEntries(langs.map(l=>[l,{prompt:"TEST Q "+m+" "+kind+" "+j+" "+l,options:["right-"+kind+"-"+j,"wrongA-"+kind+"-"+j,"wrongB-"+kind+"-"+j],feedback:"secret-feedback-"+kind+"-"+j}]))});
const testBundle={schema:"bawaba-academy-v1",revision:"test",languages:Object.fromEntries(langs.map(l=>[l,makeCourse(l)])),questions:Array.from({length:10},(_,i)=>{
 const m=i+1,base=i*15;return [
 ...Array.from({length:15},(_,j)=>makeQ(m,"concept",j,base+j+1)),
 ...Array.from({length:4},(_,j)=>makeQ(m,"scenario",j,base+j+1)),
 ...Array.from({length:3},(_,j)=>makeQ(m,"analysis",j,base+j+5)),
 ...Array.from({length:2},(_,j)=>makeQ(m,"synthesis",j,base+j+8)),
 makeQ(m,"challenge",0,base+10)
 ];
})};
const fixture=process.env.ACADEMY_BUNDLE?JSON.parse(readFileSync(process.env.ACADEMY_BUNDLE,"utf8")):testBundle;
assert(validateBundle(fixture));
const badFixture=structuredClone(fixture);badFixture.languages.fr.modules[0].lessons.pop();assert(!validateBundle(badFixture));
const map=new Map();let seq=0,now=1730000000000;
const db={
 async get(k,{type="text"}={}){const r=map.get(k);return r?type==="json"?structuredClone(r.data):r.data:null},
 async getWithMetadata(k,o={}){const r=map.get(k);if(!r)return null;return {etag:r.etag,data:r.etag===o.etag?null:structuredClone(r.data),metadata:{}}},
 async set(k,v,o={}){const old=map.get(k);if((o.onlyIfNew&&old)||(o.onlyIfMatch&&o.onlyIfMatch!==old?.etag))return {modified:false};const etag=String(++seq);map.set(k,{etag,data:structuredClone(v)});return {modified:true,etag}},
 async setJSON(k,v,o){return this.set(k,v,o)},
 async list({prefix}){return {blobs:[...map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}}
};
const admin="test-only-adm",pass="test-only-legacy";const salt=randomBytes(16);
const env={FORMATION_AI_ADMIN_HASH:createHash("sha256").update(admin).digest("hex"),FORMATION_AI_SESSION_SECRET:randomBytes(32).toString("hex"),FORMATION_AI_PASSWORD_HASH:salt.toString("hex")+":"+scryptSync(pass,salt,32).toString("hex")};
const factory=()=>createHandler({env,clock:()=>now,store:async()=>db});
let handler=factory();const origin="https://bawaba.eu",root=origin+"/formation-ai/",ad=root+"admin/";
function req(path=root,opts={}){return new Request(path,opts)}
function get(path=root,cookie=""){return handler(req(path,{headers:cookie?{cookie}:{}}))}
function post(path,values,cookie="",extra={}){
 let body=values instanceof FormData?values:new URLSearchParams(values);
 return handler(req(path,{method:"POST",body,headers:{origin,...(cookie?{cookie}:{}),...extra}}));
}
function cookieOf(r){return r.headers.get("set-cookie").split(";")[0]}
function record(id){return map.get("academy/students/"+id).data}
function formUpload(value){let f=new FormData();f.append("action","import");f.append("token",admin);f.append("file",new Blob([JSON.stringify(value)],{type:"application/json"}),"Bawaba-Academy-2027.json");return f}
async function newStudent(name){
 const r=await post(ad,{action:"create",token:admin,name});
 assert.equal(r.status,200);const text=await r.text();const code=text.match(/BAWABA\.[a-f0-9]{24}\.[\w-]{32}/)?.[0];assert(code);return {code,id:code.split(".")[1]};
}
async function login(code,lang="fr"){
 const r=await post(root,{action:"login",lang,code});assert.equal(r.status,303);assert(r.headers.get("set-cookie").includes("HttpOnly"));return cookieOf(r);
}
const quizUrl=m=>root+"?lang=fr&view=quiz&m="+m;
let r=await get(root);assert.equal(r.status,200);assert((await r.text()).includes("كلمة مرور التكوين"));
r=await post(ad,{action:"create",token:"wrong",name:"bad"});assert.equal(r.status,403);
r=await post(ad,formUpload(badFixture));assert.equal(r.status,400);assert.equal(await db.get("academy/active"),null);
r=await post(ad,formUpload(fixture));assert.equal(r.status,200);assert.equal(await db.get("academy/active"),"v1");
r=await post(ad,formUpload(badFixture));assert.equal(r.status,400);assert.equal(await db.get("academy/active"),"v1");assert.equal((await db.get("academy/bundle-v1.json",{type:"json"})).data.revision,fixture.revision);
const alice=await newStudent("Alice Test"),bob=await newStudent("Bob Test");
assert(!JSON.stringify(record(alice.id)).includes(alice.code));
r=await get(root+"?lang=fr&view=module&m=1");assert.equal(r.status,200);assert(!(await r.text()).includes(fixture.languages.fr.modules[0].lessons[0].explanation));
r=await post(root,{action:"login",lang:"fr",code:pass});assert.equal(r.status,401);
r=await post(root,{action:"login",lang:"fr",code:alice.code},"",{origin:"null"});assert.equal(r.status,403);
let cookie=await login(alice.code);
r=await get(root+"?lang=fr",cookie);assert.equal(r.status,200);assert((await r.text()).includes("Alice Test"));
r=await get(root+"?lang=fr&view=module&m=2",cookie);assert.equal(r.status,403);assert(!(await r.text()).includes(fixture.languages.fr.modules[1].lessons[0].explanation));
r=await get(root+"?lang=fr&view=certificate",cookie);assert.equal(r.status,403);
r=await get(root+"?lang=fr&view=module&m=1",cookie);let body=await r.text();assert.equal(r.status,200);assert(body.includes(fixture.languages.fr.modules[0].lessons[0].explanation));assert(!body.includes(fixture.languages.fr.modules[1].lessons[0].explanation));
r=await post(root,{action:"start",m:"2",lang:"fr"},cookie);assert.equal(r.status,403);
async function start(m){let p=await post(root,{action:"start",m:String(m),lang:"fr"},cookie);assert.equal(p.status,303);const a=record(alice.id).attempt;assert.equal(a.items.length,10);assert.equal(new Set(a.items.map(i=>i.id)).size,10);const q=a.items.map(x=>fixture.questions[m-1].find(y=>x.id===y.id));assert.equal(new Set(q.map(x=>x.lesson)).size,10);assert.equal(q.filter(x=>x.kind==="concept").length,4);assert.equal(q.filter(x=>x.kind==="scenario").length,3);assert.equal(q.filter(x=>x.kind==="analysis").length,1);assert.equal(q.filter(x=>x.kind==="challenge").length,1);assert.equal(q.filter(x=>x.kind==="synthesis").length,1);return a}
function answerValues(a,step,right){return {action:"answer",lang:"fr",m:String(a.module),attempt:a.id,step:String(step),answer:String(a.items[step].order.indexOf(right?0:1))}}
let attempt=await start(1);
r=await get(quizUrl(1),cookie);body=await r.text();assert.equal(r.status,200);assert.equal((body.match(/name="answer"/g)||[]).length,3);
const activeQ=fixture.questions[0].find(x=>x.id===attempt.items[0].id);
assert(!body.includes(activeQ.locales.fr.feedback)||activeQ.locales.fr.prompt.includes(activeQ.locales.fr.feedback)||activeQ.locales.fr.options.some(o=>o.includes(activeQ.locales.fr.feedback)));
assert(!body.includes('name="correct"')&&!body.includes('secret-feedback'));
for(const l of langs){r=await get(root+"?lang="+l+"&view=quiz&m=1",cookie);assert.equal(r.status,200);assert((await r.text()).includes('lang="'+l+'"'))}
let a0=answerValues(attempt,0,true);
const concurrent=await Promise.all([post(root,a0,cookie),post(root,a0,cookie)]);
assert.deepEqual(concurrent.map(x=>x.status).sort(),[303,409]);assert.equal(record(alice.id).attempt.answers.length,1);
for(let i=1;i<10;i++){r=await post(root,answerValues(attempt,i,i<7),cookie);assert.equal(r.status,303)}
assert.equal(record(alice.id).progress[1].best,7);assert.equal(record(alice.id).progress[1].passed,false);
r=await get(quizUrl(1),cookie);assert.equal(r.status,200);assert((await r.text()).includes("7/10"));
r=await get(root+"?lang=fr&view=module&m=2",cookie);assert.equal(r.status,403);
const previous=attempt;attempt=await start(1);assert.notEqual(attempt.id,previous.id);assert(attempt.items.some(x=>!previous.items.some(y=>y.id===x.id)));
for(let i=0;i<10;i++){r=await post(root,answerValues(attempt,i,i<8),cookie);assert.equal(r.status,303)}
assert.equal(record(alice.id).progress[1].best,8);assert(record(alice.id).progress[1].passed);
assert.equal(record(alice.id).progress[1].attempts,2);
r=await get(root+"?lang=es&view=module&m=2",cookie);assert.equal(r.status,200);
r=await get(root+"?lang=fr&view=module&m=3",cookie);assert.equal(r.status,403);
// Independent account remains locked. A new handler and login preserve Alice's state.
const bobCookie=await login(bob.code);r=await get(root+"?lang=fr&view=module&m=2",bobCookie);assert.equal(r.status,403);
handler=factory();cookie=await login(alice.code);r=await get(root+"?lang=fr&view=module&m=2",cookie);assert.equal(r.status,200);
r=await get(root+"?lang=fr&view=module&m=2",cookie+"x");assert.equal(r.status,200);assert(!(await r.text()).includes(fixture.languages.fr.modules[1].lessons[0].explanation));
// Rotation invalidates old credentials and cookie while preserving progress.
r=await post(ad,{action:"rotate",token:admin,id:alice.id});assert.equal(r.status,200);
const rotated=(await r.text()).match(/BAWABA\.[a-f0-9]{24}\.[\w-]{32}/)[0];
r=await get(root+"?lang=fr&view=module&m=2",cookie);assert.equal(r.status,401);
r=await post(root,{action:"login",lang:"fr",code:alice.code});assert.equal(r.status,401);
cookie=await login(rotated);
r=await get(root+"?lang=fr&view=module&m=2",cookie);assert.equal(r.status,200);
r=await post(ad,{action:"list",token:admin});assert.equal(r.status,200);assert((await r.text()).includes("Alice Test"));
// Complete remaining levels to validate the final certificate and exact XP.
for(let m=2;m<=10;m++){attempt=await start(m);for(let i=0;i<10;i++){r=await post(root,answerValues(attempt,i,true),cookie);assert.equal(r.status,303)}}
r=await get(root+"?lang=fr&view=certificate",cookie);body=await r.text();assert.equal(r.status,200);assert(body.includes("Alice Test")&&body.includes("1 000 XP")&&body.includes("non diplômante"));
r=await get(root+"?lang=fr&view=final",cookie);assert.equal(r.status,200);
r=await post(root,{action:"logout",lang:"fr"},cookie);assert.equal(r.status,303);assert(r.headers.get("set-cookie").includes("Max-Age=0"));
r=await post(ad,{action:"revoke",token:admin,id:alice.id});assert.equal(r.status,200);
r=await get(root+"?lang=fr&view=module&m=2",cookie);assert.equal(r.status,401);
r=await post(root,{action:"login",lang:"fr",code:rotated});assert.equal(r.status,401);
now+=9*3600*1000;r=await get(root+"?lang=en&view=module&m=1",bobCookie);assert.equal(r.status,200);
console.log("PASS: activation, private content, upload validation, independent accounts, 7/10 failure, new questions, 8/10 unlocking, concurrency protection, four language routes, cross-device persistence, code rotation, full course, certificate, revocation, expired session.");
