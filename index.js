require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDb = require('./config/database');
const apiRoutes = require('./routes/apiRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');

const propertyRoutes = require('./routes/propertyRoutes');

const missing = ['JWT_SECRET', 'MONGO_URI'].filter(key => !process.env[key]?.trim());
if (missing.length) throw new Error('Faltan variables de entorno: ' + missing.join(', '));

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

function requireDatabase(req, res, next) {
  if (!connectDb.isReady()) {
    return res.status(503).json({ error: 'Base de datos temporalmente no disponible' });
  }
  next();
}

app.get(['/', '/healthz'], requireDatabase, (req, res) => res.json({ status: 'ok' }));
app.use('/api', requireDatabase, apiRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/properties', propertyRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

app.use((err, req, res, next) => {
  if (err.statusCode === 400 || err.statusCode === 503) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  if (err.name === 'ValidationError' || err.name === 'CastError' || err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Los datos enviados no son válidos' });
  }
  if (err.code === 11000) {
    return res.status(409).json({ error: 'El registro ya existe' });
  }
  console.error(err.name, err.code || '');
  res.status(500).json({ error: 'Error interno del servidor' });
});

async function startDatabase() {
  try {
    await connectDb();
    console.log('MongoDB conectado');
  } catch (error) {
    console.error('MongoDB no disponible, revisar MONGO_URI y acceso de red:',
      error.name, error.code || '', 'Reintento en 5 segundos');
    setTimeout(startDatabase, 5000);
  }
}

app.listen(port, '0.0.0.0', () => {
  console.log(`HTTP escuchando en 0.0.0.0:${port}. Conectando a MongoDB...`);
  startDatabase();
});
