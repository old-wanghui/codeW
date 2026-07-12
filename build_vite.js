const { build } = require('vite');
build({ configFile: require('path').resolve(__dirname, 'vite.config.js') })
  .then(() => { console.log('VITE_OK'); process.exit(0); })
  .catch(e => { console.error(e); process.exit(1); });
