const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const mysql = process.env.STOCKWISE_TEST_MYSQL === '1';
let pool, server, base;
before(async () => {
  const dbPath = require.resolve('../src/config/db');
  if (mysql) pool = require(dbPath);
  else {
    pool = require('./support/sqlite')();
    require.cache[dbPath] = {id:dbPath,filename:dbPath,loaded:true,exports:pool};
  }
  await new Promise(resolve => { server = require('../src/app').listen(0,'127.0.0.1',resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
});
async function request(path,body,status=200,contains) {
  const options = body ? {method:'POST',body:new URLSearchParams(body),redirect:'manual'} : {};
  const response = await fetch(base + path,options);
  const html = await response.text();
  assert.equal(response.status,status,path+' '+html.slice(-350));
  if (contains) assert.ok(html.includes(contains),path+' should contain '+contains);
  return response.headers.get('location');
}

test('seeded pages, exact SKU, literal search, low stock and missing record', async () => {
  await request('/',null,200,'Current inventory');
  await request('/products?search=STK-002&low=1',null,200,'Blue Ballpoint Pens');
  await request('/products?search=STK-00',null,200,'No products match');
  await request('/products?search=%25',null,200,'No products match');
  await request('/products?search=STK-001&low=1',null,200,'No products match');
  await request('/movements',null,200,'Opening stock');
  await request('/products/no-such-id',null,404,'Product not found');
});

test('catalogue lifecycle, stock balance, validation and immutable history', async () => {
  const supplier={name:'Demo supplier '+randomUUID(),email:'orders@example.test'};
  await request('/suppliers/new');
  await request('/suppliers/new',{...supplier,email:'bad'},422,supplier.name);
  await request('/suppliers/new',{...supplier,phone:'abc'},422,'phone number');
  const s = await request('/suppliers/new',supplier,303);
  await request(s+'/edit');
  await request(s+'/edit',{...supplier,address:'Bristol'},303);
  await request(s,null,200,'Bristol');
  const product={sku:randomUUID(),name:'Review pen',category:'Writing',supplier_id:s.split('/').pop(),price:'1.25',reorder_level:'3'};
  await request('/products/new');
  for (const patch of [{name:''},{price:'-1'},{reorder_level:'1.5'},{supplier_id:''}])
    await request('/products/new',{...product,...patch},422);
  const p = await request('/products/new',{...product,quantity:'200'},303);
  await request(p,null,200,'0 units');
  await request(s,null,200,product.sku);
  await request(s+'/delete',{},409,'products still reference');
  await request('/products/new',product,409,'This SKU already exists');
  await request(p+'/edit');
  await request(p+'/edit',{...product,name:'Updated pen'},303);
  await request(p,null,200,'Updated pen');
  const unused = await request('/products/new',{...product,sku:randomUUID()},303);
  await request(unused+'/edit',product,409,'This SKU already exists');
  await request(unused+'/delete',{},303);
  await request(unused,null,404);
  const form=p+'/movements/new';
  await request(form,null,200,product.sku);
  for (const quantity of ['','0','-2','1.5'])
    await request(form,{movement_type:'IN',quantity},422);
  await request(form,{movement_type:'IN',quantity:'5',note:'Received'},303);
  await request(form,{movement_type:'OUT',quantity:'6'},409,'5 units are available');
  await request(form,{movement_type:'OUT',quantity:'2',correction:'yes',note:''},422,'Explain the correction');
  await request(form,{movement_type:'OUT',quantity:'2',correction:'yes',note:'Damaged'},303);
  await request(p,null,200,'Correction: Damaged');
  await request(p,null,200,'3 units');
  await request('/products?low=1&search='+product.sku,null,200,'Updated pen');
  await request(p+'/delete',{},409,'still has stock');
  await request(form,{movement_type:'OUT',quantity:'3'},303);
  await request(p+'/delete',{},409,'movement history');
  const [[ledger]]=await pool.execute('SELECT COUNT(*) AS n, SUM(CASE WHEN movement_type=\'IN\' THEN quantity ELSE -quantity END) AS balance FROM stock_movements WHERE product_id=?',[p.split('/').pop()]);
  assert.equal(Number(ledger.n),3);
  assert.equal(Number(ledger.balance),0);
  const empty = await request('/suppliers/new',supplier,303);
  await request(empty+'/delete',{},303);
  await request(empty,null,404);
});

if (mysql) test('InnoDB serialises two competing withdrawals',async () => {
  const s = await request('/suppliers/new',{name:'Concurrency review'},303);
  const p = await request('/products/new',{name:'Lock review',sku:randomUUID(),supplier_id:s.split('/').pop(),
    price:'1',reorder_level:'0'},303);
  const form = p+'/movements/new';
  await request(form,{movement_type:'IN',quantity:'5'},303);
  const withdraw = () => fetch(base+form,{method:'POST',redirect:'manual',
    body:new URLSearchParams({movement_type:'OUT',quantity:'4'})});
  const results = await Promise.all([withdraw(),withdraw()]);
  assert.deepEqual(results.map(r=>r.status).sort(),[303,409]);
  await request(p,null,200,'1 units');
  const [[row]]=await pool.execute('SELECT COUNT(*) AS n FROM stock_movements WHERE product_id=?',[p.split('/').pop()]);
  assert.equal(Number(row.n),2);
});
