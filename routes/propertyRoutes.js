const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const { storeImage, signImage, discardImage } = require('../config/propertyImages');
const { Property, operations } = require('../models/propertyModel');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();
const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1, fieldSize: 24 * 1024 }
}).single('imagen');

function parseProperty(req, res, next) {
  if (!req.is('multipart/form-data')) return next();

  uploadImage(req, res, error => {
    if (error) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'La imagen debe pesar como máximo 5 MB'
        : 'No se pudo leer el archivo enviado';
      return res.status(400).json({ error: message });
    }

    try {
      req.body = JSON.parse(req.body.property);
    } catch {
      return res.status(400).json({ error: 'No se pudieron leer los datos de la propiedad' });
    }
    next();
  });
}

function handle(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}

function serialize(property) {
  const { _id, __v, imageKey, ...fields } = property;
  return { id: String(_id), ...fields, hasManagedImage: Boolean(imageKey) };
}

function readProperty(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(404).json({ error: 'Propiedad no encontrada' });
  }
  next();
}

function isPublicUrl(value) {
  if (typeof value !== 'string') return false;
  if (/^assets\/[\w/-]+\.[\w]+$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validateProperty(req, res, next) {
  const { title, location, price, type, status, image, description,
    bedrooms, bathrooms, area, confidentialityAgreement } = req.body ?? {};
  const required = [title, location, price, type, description];
  const dimensions = [bedrooms, bathrooms, area];
  if (required.some(value => typeof value !== 'string' || !value.trim()) ||
      !operations.includes(status) ||
      dimensions.some(value => value != null && (typeof value !== 'number' || !Number.isFinite(value) || value < 0)) ||
      (bedrooms != null && !Number.isInteger(bedrooms)) ||
      (image != null && image !== '' && !isPublicUrl(image))) {
    return res.status(400).json({ error: 'Revisa los datos de la propiedad y la URL de imagen' });
  }

  if (confidentialityAgreement != null &&
      (typeof confidentialityAgreement.folio !== 'string' || !confidentialityAgreement.folio.trim() ||
       (confidentialityAgreement.publicDraftPdfUrl && !isPublicUrl(confidentialityAgreement.publicDraftPdfUrl)))) {
    return res.status(400).json({ error: 'Indica un folio válido y revisa la URL pública del convenio' });
  }

  req.propertyData = {
    title, location, price, type, status, description,
    bedrooms: bedrooms ?? null, bathrooms: bathrooms ?? null, area: area ?? null,
    confidentialityAgreement: confidentialityAgreement == null ? null : {
      folio: confidentialityAgreement.folio,
      publicDraftPdfUrl: confidentialityAgreement.publicDraftPdfUrl || ''
    }
  };
  if (image !== undefined) req.propertyData.image = image || '';
  next();
}

router.get('/', handle(async (req, res) => {
  const { status } = req.query;
  if (status !== undefined && !operations.includes(status)) {
    return res.status(400).json({ error: 'Tipo de operación inválido' });
  }
  const properties = await Property.find(status ? { status } : {}).sort({ createdAt: -1, _id: -1 }).lean();
  res.json(properties.map(serialize));
}));

router.get('/:id', readProperty, handle(async (req, res) => {
  const property = await Property.findById(req.params.id).lean();
  if (!property) return res.status(404).json({ error: 'Propiedad no encontrada' });
  res.json(serialize(property));
}));

router.get('/:id/image', readProperty, handle(async (req, res) => {
  const property = await Property.findById(req.params.id).select('imageKey').lean();
  if (!property?.imageKey) return res.status(404).json({ error: 'Imagen no encontrada' });
  const url = await signImage(property.imageKey);
  res.set('Cache-Control', 'no-store');
  res.redirect(302, url);
}));

router.use(authenticateToken, requireAdmin);

async function saveProperty(req, res) {
  const { id } = req.params;
  const data = req.propertyData;
  await new Property(data).validate();

  if (req.file) {
    data.imageKey = await storeImage(req.file);
    data.image = '';
  }

  try {
    if (!id) {
      const property = await Property.create(data);
      return res.status(201).json(serialize(property.toObject()));
    }

    // Read the exact record replaced by this update, even when updates overlap.
    const previous = await Property.findByIdAndUpdate(id, data, { runValidators: true }).lean();
    if (!previous) {
      await discardImage(data.imageKey);
      return res.status(404).json({ error: 'Propiedad no encontrada' });
    }

    if (data.imageKey) await discardImage(previous.imageKey);
    return res.json(serialize({ ...previous, ...data }));
  } catch (error) {
    if (data.imageKey) {
      // A failed response can still follow a committed MongoDB write.
      const referenced = await Property.exists({ imageKey: data.imageKey }).catch(() => true);
      if (!referenced) await discardImage(data.imageKey);
    }
    throw error;
  }
}

router.post('/', parseProperty, validateProperty, handle(saveProperty));
router.put('/:id', readProperty, parseProperty, validateProperty, handle(saveProperty));

router.delete('/:id', readProperty, handle(async (req, res) => {
  const property = await Property.findByIdAndDelete(req.params.id);
  if (!property) return res.status(404).json({ error: 'Propiedad no encontrada' });
  await discardImage(property.imageKey);
  res.sendStatus(204);
}));

module.exports = router;
