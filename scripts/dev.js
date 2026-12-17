// Render puede conservar el comando de desarrollo en servicios existentes.
if (process.env.RENDER_SERVICE_ID || process.env.NODE_ENV === 'production') {
  require('../index');
} else {
  const nodemon = require('nodemon');
  nodemon({ script: 'index.js' });
  nodemon.on('quit', () => process.exit(0));
}
