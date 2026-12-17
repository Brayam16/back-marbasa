const mongoose = require('mongoose');

const mongoUri = process.env.MONGO_URI;

function connectDb() {
  if (!mongoUri) {
    throw new Error('MONGO_URI no está definido en el entorno');
  }

  return mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 10000
  });
}

connectDb.isReady = () => mongoose.connection.readyState === 1;
module.exports = connectDb;
