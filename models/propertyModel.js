const mongoose = require('mongoose');

const operations = ['Venta', 'Renta', 'Renta vacacional', 'Inversión'];
const agreementSchema = new mongoose.Schema({
  folio: { type: String, required: true, trim: true, maxlength: 80 },
  publicDraftPdfUrl: { type: String, trim: true, maxlength: 2048 }
}, { _id: false });

const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  location: { type: String, required: true, trim: true, maxlength: 160 },
  price: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, required: true, trim: true, maxlength: 80 },
  status: { type: String, required: true, enum: operations },
  agreementPdfKey: { type: String },
  imageKey: { type: String },
  image: { type: String, trim: true, maxlength: 2048 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  bedrooms: { type: Number, min: 0, validate: value => value == null || Number.isInteger(value) },
  bathrooms: { type: Number, min: 0 },
  area: { type: Number, min: 0 },
  confidentialityAgreement: agreementSchema
}, { timestamps: true });

module.exports = { Property: mongoose.model('Property', schema), operations };
