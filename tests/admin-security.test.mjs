import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { authorizedAdmin, withAdminSecurity } from '../netlify/lib/admin-security.mjs';
const key='local-test-only-not-production';
const make=(path,method='POST',headers={})=>new Request('https://bawaba.example'+path,{method,headers});
test('credentials must be a nonempty exact header; query-only credentials ignored',()=>{
 assert.equal(authorizedAdmin(make('/?key='+key),key),false);
 assert.equal(authorizedAdmin(make('/', 'POST',{'x-admin-key':key}),key),true);
 assert.equal(authorizedAdmin(make('/', 'POST',{'x-admin-key':key+'x'}),key),false);
 assert.equal(authorizedAdmin(make('/', 'POST',{'x-admin-key':'x'.repeat(1025)}),'x'.repeat(1025)),false);
 assert.equal(authorizedAdmin(make('/'),''),false);
});
test('admin response is private and not cacheable, with status/content preserved',async()=>{
 const res=await withAdminSecurity(async()=>Response.json({ok:true},{status:201}))(make('/'));
 assert.equal(res.status,201);assert.deepEqual(await res.json(),{ok:true});
 assert.equal(res.headers.get('Cache-Control'),'private, no-store');assert.equal(res.headers.get('Referrer-Policy'),'no-referrer');
});
test('upload rejects URL credential and accepts header before checking invalid book; never touches blobs',async()=>{
 process.env.EBOOK_UPLOAD_SECRET=key;
 const {default:upload}=await import('../netlify/functions/upload-book.mjs');
 const query=await upload(make('/api/upload-book?secret='+key+'&key=invalid'));
 assert.equal(query.status,403);assert.equal(query.headers.get('Cache-Control'),'private, no-store');
 const header=await upload(make('/api/upload-book?key=invalid','POST',{'x-admin-key':key}));assert.equal(header.status,400);
 delete process.env.EBOOK_UPLOAD_SECRET;
});
test('bank and Wero reject URL-only admin key before touching private data',async()=>{
 process.env.WERO_ADMIN_KEY=key;process.env.BANK_TRANSFER_ADMIN_KEY=key;
 for(const path of ['wero-admin','bank-transfer-admin']){
  const {default:handler}=await import('../netlify/functions/'+path+'.mjs');
  const res=await handler(make('/api/'+path+'?key='+key,'GET'));
  assert.equal(res.status,403);assert.equal(res.headers.get('Cache-Control'),'private, no-store');
 }
 delete process.env.WERO_ADMIN_KEY;delete process.env.BANK_TRANSFER_ADMIN_KEY;
});
test('only authenticated header is used on both stages of upload UI',async()=>{
 const html=await readFile(new URL('../admin-books.html',import.meta.url),'utf8');
 assert.equal(html.includes('&secret=${encodeURIComponent(secret)}'),false);
 assert.equal((html.match(/'x-admin-key':secret/g)||[]).length,2);
});
