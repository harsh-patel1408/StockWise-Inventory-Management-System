const pool = require('../config/db');
const inventory = require('../repositories/inventory');
const { Catalogue, InputError } = require('../services/catalogue');
const catalogue = new Catalogue(pool);

async function supplierDetail(req,res) {
  const supplier = await inventory.getSupplier(req.params.id);
  if (!supplier) throw new InputError('Supplier does not exist.',null,404);
  const [items] = await pool.execute('SELECT id,name,sku FROM products WHERE supplier_id=? ORDER BY name',[supplier.id]);
  res.render('supplier-detail',{title:supplier.name,active:'suppliers',supplier,items});
}

function editor(kind) {
  return async (req,res) => {
    const id = req.params.id;
    let record = {};
    if (id) {
      record = kind === 'products' ? (await inventory.getProduct(id))?.product : await inventory.getSupplier(id);
      if (!record) throw new InputError('Record does not exist.',null,404);
    }
    let error;
    if (req.method === 'POST') {
      try {
        const saved = await catalogue.save(kind,id,req.body);
        return res.redirect(303,'/' + kind + '/' + saved);
      } catch (err) {
        if (!(err instanceof InputError)) throw err;
        error = err;
        record = req.body;
      }
    }
    const suppliers = kind === 'products' ? await inventory.getSuppliers() : [];
    const title = (id ? 'Edit ' : 'Add ') + (kind === 'products' ? 'product' : 'supplier');
    res.status(error?.status || 200).render('editor',{title,active:kind,kind,record,suppliers,error});
  };
}

function remove(kind) {
  return async (req,res) => {
    await catalogue.remove(kind,req.params.id);
    res.redirect(303,'/' + kind);
  };
}

async function movement(req,res) {
  const {id} = req.params;
  const result = await inventory.getProduct(id);
  if (!result) throw new InputError('Product does not exist.',null,404);
  let error;
  if (req.method === 'POST') {
    try {
      await catalogue.move(id,req.body);
      return res.redirect(303,'/products/' + id);
    } catch (err) {
      if (!(err instanceof InputError)) throw err;
      error = err;
    }
  }
  res.status(error?.status || 200).render('movement-form',{title:'Record movement',active:'movements',
    product:result.product,record:req.body || {},error});
}

module.exports = { supplierDetail, editor, remove, movement };
