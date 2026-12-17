const { randomUUID } = require('node:crypto');
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const bucket = process.env.AWS_S3_BUCKET_NAME;
const region = process.env.AWS_REGION;
let client;

function storage() {
  if (!bucket || !region) {
    throw Object.assign(new Error('El almacenamiento de archivos no está configurado'), { statusCode: 503 });
  }

  if (!client) {
    const legacySecret = process.env.SECRET_KEY;
    const config = { region };
    if (!process.env.AWS_SECRET_ACCESS_KEY && legacySecret && process.env.AWS_ACCESS_KEY_ID) {
      config.credentials = {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: legacySecret,
        sessionToken: process.env.AWS_SESSION_TOKEN
      };
    }
    client = new S3Client(config);
  }

  return client;
}

function imageFormat(buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return { extension: 'png', contentType: 'image/png' };
  }
  if (buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { extension: 'webp', contentType: 'image/webp' };
  }
  throw Object.assign(new Error('Selecciona una imagen JPG, PNG o WebP válida'), { statusCode: 400 });
}

async function storeImage(file) {
  const { extension, contentType } = imageFormat(file.buffer);
  return storeFile(file.buffer, extension, contentType);
}

async function storePdf(file) {
  if (!/^%PDF-\d\.\d/.test(file.buffer.toString('ascii', 0, 8))) {
    throw Object.assign(new Error('Selecciona un PDF válido'), { statusCode: 400 });
  }
  return storeFile(file.buffer, 'pdf', 'application/pdf');
}

async function storeFile(buffer, extension, contentType) {
  const key = `valtor/propiedades/${randomUUID()}.${extension}`;
  await storage().send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: contentType
  }));
  return key;
}

function signPdf(key) {
  return getSignedUrl(storage(), new GetObjectCommand({
    Bucket: bucket, Key: key, ResponseContentDisposition: 'attachment; filename="convenio-valtor.pdf"'
  }), { expiresIn: 60 });
}

function signImage(key) {
  return getSignedUrl(storage(), new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 60 });
}

async function discardImage(key) {
  if (!key) return;
  try {
    await storage().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    console.error('No se pudo limpiar un archivo de VALTOR en S3:', error.name);
  }
}

module.exports = { storeImage, storePdf, signImage, signPdf, discardImage };
