// Takes one photo out of a request and keeps it. Parsed only after authentication, so anonymous callers cannot make the server buffer files.
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import multer from 'multer';
import { badRequest } from '../errors.ts';
import { cleanPhoto } from './photo.ts';
import { saveFile } from './storage.ts';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } }).single('file');
export async function savePhoto(req: Request, res: Response) {
  await new Promise<void>((ok, fail) => upload(req, res, (e: unknown) => (e ? fail(e) : ok())));
  if (!req.file) throw badRequest('Choose an image to upload');
  let photo: ReturnType<typeof cleanPhoto>;
  try { photo = cleanPhoto(req.file.buffer); } catch {
    throw badRequest('That file is not a JPEG, PNG or WebP image');
  }
  // A picture without a background is shown without a frame. Its name says so.
  const id = randomUUID(), name = `${photo.clear ? `cccccccc${id.slice(8)}` : id}.${photo.ext}`;
  await saveFile(name, photo.type, photo.data);
  return { url: `/uploads/${name}` };
}
