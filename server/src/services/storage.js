import mongoose from 'mongoose';
import { Readable } from 'node:stream';

// Receipts are stored in MongoDB GridFS: no extra cloud storage account needed,
// and files live next to the claims that reference them.
const BUCKET = 'receipts';

function bucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });
}

export async function saveFile({ buffer, fileName, mimeType, metadata = {} }) {
  const upload = bucket().openUploadStream(fileName, { metadata: { ...metadata, mimeType } });
  await new Promise((resolve, reject) => {
    Readable.from(buffer).pipe(upload).on('finish', resolve).on('error', reject);
  });
  return upload.id;
}

export async function findFile(fileId) {
  const [file] = await bucket()
    .find({ _id: new mongoose.Types.ObjectId(fileId) })
    .toArray();
  return file ?? null;
}

export function openDownloadStream(fileId) {
  return bucket().openDownloadStream(new mongoose.Types.ObjectId(fileId));
}

export async function readFile(fileId) {
  const chunks = [];
  for await (const chunk of openDownloadStream(fileId)) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export async function deleteFile(fileId) {
  try {
    await bucket().delete(new mongoose.Types.ObjectId(fileId));
  } catch {
    // already gone
  }
}
