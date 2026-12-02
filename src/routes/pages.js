const router = require('express').Router();
const pages = require('../controllers/pages');
const actions = require('../controllers/editor');
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);

router.get('/', wrap(pages.dashboard));
for (const kind of ['products','suppliers']) {
  router.get('/' + kind, wrap(pages[kind]));
  const edit = wrap(actions.editor(kind));
  for (const path of ['/' + kind + '/new','/' + kind + '/:id(\\d+)/edit'])
    router.route(path).get(edit).post(edit);
  router.post('/' + kind + '/:id(\\d+)/delete', wrap(actions.remove(kind)));
}
router.get('/products/:id', wrap(pages.productDetail));
router.get('/suppliers/:id', wrap(actions.supplierDetail));
router.route('/products/:id(\\d+)/movements/new').get(wrap(actions.movement)).post(wrap(actions.movement));
router.get('/movements', wrap(pages.movements));
module.exports = router;
