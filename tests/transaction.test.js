const test = require('node:test');
const assert = require('node:assert/strict');
const {Catalogue} = require('../src/services/catalogue');
test('ledger insert failure rolls back a pending balance update and releases connection',async () => {
  const events = [];
  const connection = {
    beginTransaction(){events.push('begin');},
    execute(sql){
      if(sql.includes('FOR UPDATE')) {events.push('lock'); return [[{quantity:5}]];}
      if(sql.startsWith('UPDATE')) {events.push('update'); return [{}];}
      throw new Error('simulated insert failure');
    },
    rollback(){events.push('rollback');}, release(){events.push('release');},
    commit(){events.push('commit');}
  };
  const catalogue = new Catalogue({getConnection:async()=>connection});
  await assert.rejects(catalogue.move(1,{movement_type:'OUT',quantity:'1'}),/simulated/);
  assert.deepEqual(events,['begin','lock','update','rollback','release']);
});
