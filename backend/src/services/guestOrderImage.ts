import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import sharp from 'sharp';
import { AppError } from '@/middlewares/error.middleware';
import { env } from '@/config/env';
import { StorageService } from '@/services/StorageService';

export type GuestOrderImageSize = 'thumb' | 'preview';

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12000;

function uploadRoot(): string {
  const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
  return isVercel
    ? path.join('/tmp', 'uploads')
    : path.resolve(process.cwd(), env.UPLOAD_PATH || 'uploads');
}

function cacheDir(): string {
  const dir = path.join(uploadRoot(), 'cache', 'guest-order');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cachePath(src: string, size: GuestOrderImageSize): string {
  const key = crypto.createHash('sha1').update(`${size}:${src}`).digest('hex');
  return path.join(cacheDir(), `${key}.jpg`);
}

function requestHost(req: Request): string {
  return String(req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

function uploadsPathname(src: string, req: Request): string | null {
  const value = String(src || '').trim();
  if (!value) return null;
  if (value.startsWith('/uploads/')) return value.split('?')[0];

  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    const host = parsed.host.toLowerCase();
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (!local && host !== requestHost(req)) return null;
    if (!parsed.pathname.startsWith('/uploads/')) return null;
    return parsed.pathname;
  } catch {
    return null;
  }
}

function localUploadFile(pathname: string): string | null {
  const relative = pathname.replace(/^\/uploads\//, '');
  if (!relative || relative.includes('..') || path.isAbsolute(relative)) return null;
  const root = uploadRoot();
  const full = path.resolve(root, relative);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

async function allowedRemoteHost(hostname: string): Promise<boolean> {
  const host = hostname.toLowerCase();
  if (host === 'goodesk.s3.amazonaws.com') return true;
  if (/^goodesk\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host)) return true;

  try {
    const config = await StorageService.getStorageConfig();
    const bucket = String(config?.s3Bucket || '').trim().toLowerCase();
    if (bucket && host.endsWith('.amazonaws.com') && host.includes(bucket)) return true;
    const cdn = String(config?.cdnUrl || config?.baseUrl || '').trim();
    if (cdn && /^https?:\/\//i.test(cdn)) {
      const cdnHost = new URL(cdn).hostname.toLowerCase();
      if (cdnHost && cdnHost === host) return true;
    }
  } catch {
    /* keep the static allowlist */
  }
  return false;
}

async function readSource(src: string, req: Request): Promise<Buffer> {
  const localPathname = uploadsPathname(src, req);
  if (localPathname) {
    const file = localUploadFile(localPathname);
    if (!file || !fs.existsSync(file)) throw new AppError('Imagem não encontrada.', 404);
    const stat = fs.statSync(file);
    if (stat.size > MAX_SOURCE_BYTES) throw new AppError('Imagem grande demais.', 413);
    return fs.readFileSync(file);
  }

  let parsed: URL;
  try {
    parsed = new URL(src);
  } catch {
    throw new AppError('URL de imagem inválida.', 400);
  }
  if (parsed.protocol !== 'https:') {
    throw new AppError('URL de imagem inválida.', 400);
  }
  if (!(await allowedRemoteHost(parsed.hostname))) {
    throw new AppError('Origem de imagem não permitida.', 400);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
    });
    if (!response.ok) throw new AppError('Não foi possível baixar a imagem.', 502);
    try {
      const finalHost = new URL(response.url).hostname;
      if (!(await allowedRemoteHost(finalHost))) {
        throw new AppError('Origem de imagem não permitida.', 400);
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
    }
    const length = Number(response.headers.get('content-length') || 0);
    if (length > MAX_SOURCE_BYTES) throw new AppError('Imagem grande demais.', 413);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_SOURCE_BYTES) throw new AppError('Imagem grande demais.', 413);
    return buffer;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('Não foi possível baixar a imagem.', 502);
  } finally {
    clearTimeout(timer);
  }
}

async function renderJpeg(source: Buffer, size: GuestOrderImageSize): Promise<Buffer> {
  const image = sharp(source, { failOn: 'none' }).rotate();
  if (size === 'thumb') {
    return image
      .resize(160, 160, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 62, mozjpeg: true })
      .toBuffer();
  }
  return image
    .resize(960, 960, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 74, mozjpeg: true })
    .toBuffer();
}

export async function renderGuestOrderImage(
  src: string,
  size: GuestOrderImageSize,
  req: Request,
): Promise<Buffer> {
  const sourceUrl = String(src || '').trim();
  if (!sourceUrl) throw new AppError('Informe a imagem.', 400);

  const cached = cachePath(sourceUrl, size);
  if (fs.existsSync(cached)) return fs.readFileSync(cached);

  const original = await readSource(sourceUrl, req);
  const rendered = await renderJpeg(original, size);
  try {
    fs.writeFileSync(cached, rendered);
  } catch {
    /* cache is optional */
  }
  return rendered;
}
