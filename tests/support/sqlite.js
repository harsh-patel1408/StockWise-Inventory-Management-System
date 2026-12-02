// Isolated HTTP test fixture. Use npm run test:mysql for the actual MySQL driver.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE suppliers(id INTEGER PRIMARY KEY,name TEXT,email TEXT,phone TEXT,address TEXT);
    CREATE TABLE products(id INTEGER PRIMARY KEY, sku TEXT COLLATE NOCASE UNIQUE,name TEXT,category TEXT,
      description TEXT,price REAL,quantity INTEGER DEFAULT 0,reorder_level INTEGER,
      supplier_id INTEGER REFERENCES suppliers(id));
    CREATE TABLE stock_movements(id INTEGER PRIMARY KEY, product_id INTEGER REFERENCES products(id),
      movement_type TEXT,quantity INTEGER,note TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `);
  db.exec(fs.readFileSync(require.resolve('../../db/seed.sql'),'utf8').replace('USE stockwise;',''));
  db.function('LOCATE',(q,s)=>s.toLowerCase().indexOf(q.toLowerCase())+1);
  async function execute(sql,params=[]) {
    const stmt = db.prepare(sql.replace(' FOR UPDATE',''));
    if (sql.trimStart().startsWith('SELECT')) return [stmt.all(...params)];
    try {
      const result = stmt.run(...params);
      return [{insertId:result.lastInsertRowid,affectedRows:result.changes}];
    } catch (err) {
      if (err.message.includes('UNIQUE constraint')) err.code='ER_DUP_ENTRY';
      if (err.message.includes('FOREIGN KEY constraint')) err.code='ER_ROW_IS_REFERENCED_2';
      throw err;
    }
  }
  return {query:execute, execute, end:()=>db.close(), getConnection:async()=>({
    execute, beginTransaction:()=>db.exec('BEGIN'), commit:()=>db.exec('COMMIT'),
    rollback:()=>db.exec('ROLLBACK'),release:()=>{}
  })};
}
module.exports = fixture;
