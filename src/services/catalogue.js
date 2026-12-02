const uint = 4294967295;

class InputError extends Error {
  constructor(message, field, status = 422) {
    super(message);
    this.field = field;
    this.status = status;
  }
}

function field(body, key, max, required = false) {
  const value = typeof body[key] === 'string' ? body[key].trim() : '';
  if (required && !value) throw new InputError('This field is required.', key);
  if (value.length > max) throw new InputError('Use at most ' + max + ' characters.', key);
  return value;
}

function integer(body, key, min) {
  const value = field(body, key, 10, true);
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > uint)
    throw new InputError('Enter a whole number from ' + min + ' to ' + uint + '.', key);
  return Number(value);
}

function productValues(body) {
  const price = field(body, 'price', 11, true);
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(price))
    throw new InputError('Enter a non-negative price with up to two decimal places.', 'price');
  return [field(body,'name',140,true), field(body,'sku',40,true), field(body,'category',80),
    field(body,'description',4000), price, integer(body,'reorder_level',0), integer(body,'supplier_id',1)];
}

function supplierValues(body) {
  const email = field(body,'email',180);
  const phone = field(body,'phone',40);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Enter a valid email address.', 'email');
  if (phone && (!/^[+\d ()-]+$/.test(phone) || phone.replace(/\D/g,'').length < 5))
    throw new InputError('Enter a phone number with at least five digits.', 'phone');
  return [field(body,'name',120,true), email, phone, field(body,'address',255)];
}

const columns = {
  products: ['name','sku','category','description','price','reorder_level','supplier_id'],
  suppliers: ['name','email','phone','address']
};

class Catalogue {
  constructor(pool) { this.pool = pool; }

  async save(kind, id, body) {
    const fields = columns[kind];
    const values = kind === 'products' ? productValues(body) : supplierValues(body);
    // Table and column names are fixed application constants. Values use placeholders.
    const sql = id
      ? 'UPDATE ' + kind + ' SET ' + fields.map(f => f + '=?').join(', ') + ' WHERE id=?'
      : 'INSERT INTO ' + kind + ' (' + fields.join(',') + ') VALUES (' + fields.map(() => '?').join(',') + ')';
    try {
      const [result] = await this.pool.execute(sql, id ? [...values,id] : values);
      if (id && !result.affectedRows) throw new InputError('Record no longer exists.', null, 404);
      return id || result.insertId;
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new InputError('This SKU already exists.', 'sku', 409);
      if (error.code === 'ER_NO_REFERENCED_ROW_2') throw new InputError('Choose an existing supplier.', 'supplier_id');
      throw error;
    }
  }

  async remove(kind, id) {
    const guard = kind === 'products' ? ' AND quantity=0' : '';
    try {
      const [result] = await this.pool.execute('DELETE FROM ' + kind + ' WHERE id=?' + guard,[id]);
      if (!result.affectedRows) throw new InputError('Record is missing or still has stock.', null,409);
    } catch (error) {
      if (error.code === 'ER_ROW_IS_REFERENCED_2') throw new InputError(kind === 'products'
        ? 'Deletion blocked because this product has movement history.'
        : 'Deletion blocked because products still reference this supplier.', null,409);
      throw error;
    }
  }

  async move(id, body) {
    const qty = integer(body,'quantity',1);
    const type = body.movement_type;
    if (!['IN','OUT'].includes(type)) throw new InputError('Choose IN or OUT.', 'movement_type');
    let note = field(body,'note',255);
    if (body.correction === 'yes') {
      if (!note || note.length > 243) throw new InputError('Explain the correction in 1–243 characters.', 'note');
      note = 'Correction: ' + note;
    }
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      // Serialise changes to this SKU before testing its available balance.
      const [[product]] = await conn.execute('SELECT quantity FROM products WHERE id=? FOR UPDATE',[id]);
      if (!product) throw new InputError('Product no longer exists.',null,404);
      const balance = product.quantity + (type === 'IN' ? qty : -qty);
      if (balance < 0) throw new InputError('Only ' + product.quantity + ' units are available.', 'quantity',409);
      if (balance > uint) throw new InputError('Result exceeds the stock limit.', 'quantity');
      await conn.execute('UPDATE products SET quantity=? WHERE id=?',[balance,id]);
      await conn.execute('INSERT INTO stock_movements (product_id,movement_type,quantity,note) VALUES (?,?,?,?)',[id,type,qty,note]);
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  }
}

module.exports = { Catalogue, InputError, productValues, supplierValues };
