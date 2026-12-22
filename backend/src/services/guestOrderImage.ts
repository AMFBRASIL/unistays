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
const FETCH_TIMEOUT_MS = 10000;
const MEMORY_MAX = 100;

type CacheEntry = { buf: Buffer; at: number };

const memoryCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<Buffer>>();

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

function cacheKey(src: string, size: GuestOrderImageSize): string {
  return crypto.createHash('sha1').update(`${size}:${src}`).digest('hex');
}

function diskCachePath(key: string): string {
  return path.join(cacheDir(), `${key}.jpg`);
}

function remember(key: string, buf: Buffer): void {
  memoryCache.set(key, { buf, at: Date.now() });
  if (memoryCache.size <= MEMORY_MAX) return;
  const oldest = [...memoryCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
  if (oldest) memoryCache.delete(oldest[0]);
}

function readMemory(key: string): Buffer | null {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  hit.at = Date.now();
  return hit.buf;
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

export async function isAllowedGuestOrderImageHost(hostname: string): Promise<boolean> {
  const host = hostname.toLowerCase();
  if (host === 'goodesk.s3.amazonaws.com') return true;
  if (/^goodesk\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host)) return true;
  if (/^s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host)) return true;
  if (host.endsWith('.s3.amazonaws.com')) return true;
  if (/\.s3[.-][a-z0-9-]+\.amazonaws\.com$/.test(host)) return true;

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

async function fetchRemote(url: string): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'User-Agent': 'UnistaysGuestOrderImage/1.0',
      },
    });
    if (!response.ok) throw new AppError('Não foi possível baixar a imagem.', 502);
    try {
      const finalHost = new URL(response.url).hostname;
      if (!(await isAllowedGuestOrderImageHost(finalHost))) {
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
  } finally {
    clearTimeout(timer);
  }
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
  if (!(await isAllowedGuestOrderImageHost(parsed.hostname))) {
    throw new AppError('Origem de imagem não permitida.', 400);
  }

  try {
    return await fetchRemote(parsed.toString());
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 400) throw error;
    // Uma nova tentativa costuma resolver oscilação do S3
    try {
      return await fetchRemote(parsed.toString());
    } catch (retryError) {
      if (retryError instanceof AppError) throw retryError;
      throw new AppError('Não foi possível baixar a imagem.', 502);
    }
  }
}

async function renderJpeg(source: Buffer, size: GuestOrderImageSize): Promise<Buffer> {
  const image = sharp(source, { failOn: 'none', sequentialRead: true }).rotate();
  if (size === 'thumb') {
    // Sem mozjpeg: bem mais rápido no cold start do cardápio
    return image
      .resize(128, 128, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 58, progressive: false, optimizeScans: false })
      .toBuffer();
  }
  return image
    .resize(960, 960, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 74, progressive: true })
    .toBuffer();
}

async function renderFresh(src: string, size: GuestOrderImageSize, req: Request): Promise<Buffer> {
  const original = await readSource(src, req);
  return renderJpeg(original, size);
}

function normalizeSourceUrl(src: string, req: Request): string {
  const value = String(src || '').trim();
  if (!value) return value;
  const localPath = uploadsPathname(value, req);
  if (localPath) return localPath;
  try {
    if (/^https?:\/\//i.test(value)) {
      const parsed = new URL(value);
      parsed.hash = '';
      return parsed.toString();
    }
  } catch {
    /* keep raw */
  }
  return value;
}

export async function renderGuestOrderImage(
  src: string,
  size: GuestOrderImageSize,
  req: Request,
): Promise<Buffer> {
  const sourceUrl = normalizeSourceUrl(src, req);
  if (!sourceUrl) throw new AppError('Informe a imagem.', 400);

  const key = cacheKey(sourceUrl, size);
  const mem = readMemory(key);
  if (mem) return mem;

  const disk = diskCachePath(key);
  if (fs.existsSync(disk)) {
    try {
      const buf = fs.readFileSync(disk);
      remember(key, buf);
      return buf;
    } catch {
      /* regenerate */
    }
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const job = (async () => {
    const rendered = await renderFresh(sourceUrl, size, req);
    remember(key, rendered);
    try {
      fs.writeFileSync(disk, rendered);
    } catch {
      /* cache is optional */
    }
    return rendered;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, job);
  return job;
}

/** Aquece miniaturas em background após o menu (não atrasa a resposta JSON). */
export function warmGuestOrderThumbs(sources: Array<string | null | undefined>, req: Request): void {
  const unique = [...new Set(sources.map((s) => String(s || '').trim()).filter(Boolean))];
  if (!unique.length) return;

  const run = async () => {
    const queue = unique.slice(0, 30);
    const concurrency = 4;
    let index = 0;
    const workers = Array.from({ length: concurrency }, async () => {
      while (index < queue.length) {
        const src = queue[index++];
        try {
          await renderGuestOrderImage(src, 'thumb', req);
        } catch {
          /* ignore warm failures */
        }
      }
    });
    await Promise.all(workers);
  };

  setImmediate(() => {
    void run();
  });
}

export async function canRedirectToOriginal(src: string): Promise<string | null> {
  const value = String(src || '').trim();
  if (!/^https:\/\//i.test(value)) return null;
  try {
    const parsed = new URL(value);
    if (!(await isAllowedGuestOrderImageHost(parsed.hostname))) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
