const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const { storeImage, storePdf, signImage, signPdf, discardImage } = require('../config/propertyImages');
const { Property, operations } = require('../models/propertyModel');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();
const uploadFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 2, fields: 1, fieldSize: 24 * 1024 }
}).fields([{ name: 'imagen', maxCount: 1 }, { name: 'convenio', maxCount: 1 }]);

function parseProperty(req, res, next) {
  if (!req.is('multipart/form-data')) return next();

  uploadFiles(req, res, error => {
    if (error) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Cada archivo debe pesar como máximo 5 MB'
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
  const { _id, __v, imageKey, agreementPdfKey, ...fields } = property;
  return { id: String(_id), ...fields, hasManagedImage: Boolean(imageKey), hasManagedAgreement: Boolean(agreementPdfKey && fields.confidentialityAgreement) };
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

  if (req.files?.convenio?.length && (!confidentialityAgreement || req.body.publishAgreementPdf !== true)) {
    return res.status(400).json({ error: 'Indica el folio y confirma la publicación del PDF' });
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

router.get('/:id/agreement', readProperty, handle(async (req, res) => {
  const property = await Property.findById(req.params.id).select('agreementPdfKey confidentialityAgreement').lean();
  if (!property?.agreementPdfKey || !property.confidentialityAgreement) {
    return res.status(404).json({ error: 'Convenio no encontrado' });
  }
  const url = await signPdf(property.agreementPdfKey);
  res.set('Cache-Control', 'no-store');
  res.redirect(302, url);
}));

router.use(authenticateToken, requireAdmin);

async function saveProperty(req, res) {
  const { id } = req.params;
  const data = req.propertyData;
  await new Property(data).validate();

  const uploaded = [];
  try {
    const image = req.files?.imagen?.[0];
    const pdf = req.files?.convenio?.[0];
    if (image) {
      data.imageKey = await storeImage(image);
      uploaded.push(['imageKey', data.imageKey]);
      data.image = '';
    }
    if (pdf) {
      data.agreementPdfKey = await storePdf(pdf);
      uploaded.push(['agreementPdfKey', data.agreementPdfKey]);
      data.confidentialityAgreement.publicDraftPdfUrl = '';
    } else if (!data.confidentialityAgreement || data.confidentialityAgreement.publicDraftPdfUrl) {
      data.agreementPdfKey = null;
    }

    if (!id) {
      const property = await Property.create(data);
      return res.status(201).json(serialize(property.toObject()));
    }

    const previous = await Property.findByIdAndUpdate(id, data, { runValidators: true }).lean();
    if (!previous) {
      await Promise.all(uploaded.map(([, key]) => discardImage(key)));
      return res.status(404).json({ error: 'Propiedad no encontrada' });
    }

    await Promise.all([
      data.imageKey ? discardImage(previous.imageKey) : undefined,
      data.agreementPdfKey !== undefined ? discardImage(previous.agreementPdfKey) : undefined
    ]);
    return res.json(serialize({ ...previous, ...data }));
  } catch (error) {
    // A failed response can still follow a committed MongoDB write.
    await Promise.all(uploaded.map(async ([field, key]) => {
      const referenced = await Property.exists({ [field]: key }).catch(() => true);
      if (!referenced) await discardImage(key);
    }));
    throw error;
  }
}

router.post('/', parseProperty, validateProperty, handle(saveProperty));
router.put('/:id', readProperty, parseProperty, validateProperty, handle(saveProperty));

router.delete('/:id', readProperty, handle(async (req, res) => {
  const property = await Property.findByIdAndDelete(req.params.id);
  if (!property) return res.status(404).json({ error: 'Propiedad no encontrada' });
  await Promise.all([discardImage(property.imageKey), discardImage(property.agreementPdfKey)]);
  res.sendStatus(204);
}));

module.exports = router;
