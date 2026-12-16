const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/userModel');

async function authenticateToken(req, res, next) {
  const match = /^Bearer ([^ ]+)$/i.exec(req.get('authorization') || '');
  if (!match) {
    return res.status(401).json({ error: 'Inicia sesión para continuar' });
  }

  let payload;
  try {
    payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'La sesión no es válida o ha expirado' });
  }

  if (!mongoose.isObjectIdOrHexString(payload?.userId)) {
    return res.status(401).json({ error: 'La sesión no es válida' });
  }

  try {
    const user = await User.findById(payload.userId).select('name email role');
    if (!user) {
      return res.status(401).json({ error: 'La cuenta ya no está disponible' });
    }

    req.user = { id: user.id, name: user.name, email: user.email, role: user.role || 'user' };
    next();
  } catch (error) {
    next(error);
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Se requiere el rol de administrador' });
  }
  next();
}

module.exports = { authenticateToken, requireAdmin };
