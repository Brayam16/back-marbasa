require('dotenv').config();
const express = require('express');
const cors = require('cors');
const connectDb = require('./config/database');
const apiRoutes = require('./routes/apiRoutes');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');

const propertyRoutes = require('./routes/propertyRoutes');

if (!process.env.JWT_SECRET?.trim()) {
  throw new Error('JWT_SECRET no está definido en el entorno');
}

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.use('/api', apiRoutes);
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

Promise.resolve().then(connectDb)
  .then(() => {
    app.listen(port, () => {
      console.log(`Server running on http://localhost:${port}`);
    });
  })
  .catch(error => {
    console.error('Error al conectar a MongoDB:', error.name, error.code || '');
    process.exit(1);
  });
