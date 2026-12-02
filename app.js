// Keep the original Node entry point available for callers of the Sprint 3 application.
const app = require('./src/app');
if (require.main === module) require('./src/server');
module.exports = app;
