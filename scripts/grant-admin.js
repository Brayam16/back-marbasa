require('dotenv').config();
const mongoose = require('mongoose');
const connectDb = require('../config/database');
const User = require('../models/userModel');

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || process.argv.length !== 3) {
    throw new Error('Uso: npm run admin:grant -- correo@ejemplo.com');
  }

  await connectDb();
  const result = await User.updateOne({ email }, { $set: { role: 'admin' } });
  if (!result.matchedCount) throw new Error('Primero registra la cuenta indicada');
  console.log('Rol de administrador asignado.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
