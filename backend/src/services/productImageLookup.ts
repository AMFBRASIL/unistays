import fs from 'fs';
import path from 'path';
import { Request } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { AppDataSource } from '@/config/database';
import { env } from '@/config/env';

export type ProductImageLookupResult = {
  found: boolean;
  imageUrl: string | null;
  source: 'catalog' | 'cosmos' | 'openfoodfacts' | 'openproductsfacts' | 'openbeautyfacts' | null;
  productName: string | null;
  code: string;
};

type CacheEntry = {
  at: number;
  result: ProductImageLookupResult;
};

const CACHE_TTL_FOUND_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MISS_MS = 30 * 60 * 1000;
const lookupCache = new Map<string, CacheEntry>();

const USER_AGENT = 'UnistaysPMS/1.0 (product catalog image lookup)';
const FETCH_TIMEOUT_MS = 8000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MIN_IMAGE_BYTES = 800;

function writableUploadBasePath(): string {
  const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
  return isVercel
    ? path.join('/tmp', 'uploads')
    : path.join(process.cwd(), env.UPLOAD_PATH || 'uploads');
}

export function normalizeProductCode(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/[\s./-]/g, '');
}

export function isGtinCode(code: string): boolean {
  return /^\d{8}$|^\d{12,14}$/.test(code) && !/^0+$/.test(code);
}

function publicUrl(req: Request, fileUrl: string): string {
  if (/^https?:\/\//i.test(fileUrl)) return fileUrl;
  const pathUrl = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
  return `${req.protocol}://${req.get('host')}${pathUrl}`;
}

function sniffImage(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { mime: 'image/png', ext: '.png' };
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

async function fetchWithTimeout(url: string, accept: string): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: accept,
        'User-Agent': USER_AGENT,
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadImage(url: string): Promise<{ buffer: Buffer; ext: string } | null> {
  const response = await fetchWithTimeout(url, 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8');
  if (!response || !response.ok) return null;

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.startsWith('image/') && !contentType.includes('octet-stream')) {
    return null;
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length < MIN_IMAGE_BYTES || buffer.length > MAX_IMAGE_BYTES) return null;

  const sniffed = sniffImage(buffer);
  if (!sniffed) return null;
  return { buffer, ext: sniffed.ext };
}

function saveProductImage(buffer: Buffer, ext: string, req: Request): string {
  const folder = 'products';
  const dir = path.join(writableUploadBasePath(), folder);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filename = `${uuidv4()}${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return publicUrl(req, `/uploads/${folder}/${filename}`);
}

async function findLocalCatalogImage(code: string): Promise<{ imageUrl: string; name: string | null } | null> {
  const rows = await AppDataSource.query(
    `SELECT name, image_url AS imageUrl
     FROM products
     WHERE deleted_at IS NULL
       AND image_url IS NOT NULL
       AND image_url <> ''
       AND (
         barcode = ?
         OR sku = ?
         OR REPLACE(REPLACE(REPLACE(IFNULL(barcode, ''), ' ', ''), '-', ''), '.', '') = ?
         OR REPLACE(REPLACE(REPLACE(IFNULL(sku, ''), ' ', ''), '-', ''), '.', '') = ?
       )
     ORDER BY updated_at DESC
     LIMIT 1`,
    [code, code, code, code],
  );

  const row = rows?.[0];
  if (!row?.imageUrl) return null;
  return { imageUrl: String(row.imageUrl), name: row.name ? String(row.name) : null };
}

async function lookupOpenFacts(
  host: string,
  code: string,
): Promise<{ imageUrl: string; productName: string | null } | null> {
  const response = await fetchWithTimeout(
    `https://${host}/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,image_front_url,image_url,image_front_small_url,image_small_url`,
    'application/json',
  );
  if (!response || !response.ok) return null;

  try {
    const payload = (await response.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        image_front_url?: string;
        image_url?: string;
        image_front_small_url?: string;
        image_small_url?: string;
      };
    };
    if (payload.status !== 1 || !payload.product) return null;
    const imageUrl =
      payload.product.image_front_url ||
      payload.product.image_url ||
      payload.product.image_front_small_url ||
      payload.product.image_small_url ||
      '';
    if (!imageUrl) return null;
    return {
      imageUrl,
      productName: payload.product.product_name || null,
    };
  } catch {
    return null;
  }
}

function readCache(code: string): ProductImageLookupResult | null {
  const cached = lookupCache.get(code);
  if (!cached) return null;
  const ttl = cached.result.found ? CACHE_TTL_FOUND_MS : CACHE_TTL_MISS_MS;
  if (Date.now() - cached.at > ttl) {
    lookupCache.delete(code);
    return null;
  }
  return cached.result;
}

function writeCache(code: string, result: ProductImageLookupResult): void {
  lookupCache.set(code, { at: Date.now(), result });
}

export async function lookupProductImage(
  rawCode: string,
  req: Request,
): Promise<ProductImageLookupResult> {
  const code = normalizeProductCode(rawCode);
  const empty: ProductImageLookupResult = {
    found: false,
    imageUrl: null,
    source: null,
    productName: null,
    code,
  };

  if (!code) return empty;

  const cached = readCache(code);
  if (cached) {
    return {
      ...cached,
      imageUrl: cached.imageUrl ? publicUrl(req, cached.imageUrl) : null,
    };
  }

  const local = await findLocalCatalogImage(code);
  if (local?.imageUrl) {
    const result: ProductImageLookupResult = {
      found: true,
      imageUrl: publicUrl(req, local.imageUrl),
      source: 'catalog',
      productName: local.name,
      code,
    };
    writeCache(code, { ...result, imageUrl: local.imageUrl });
    return result;
  }

  if (!isGtinCode(code)) {
    writeCache(code, empty);
    return empty;
  }

  const remoteCandidates: Array<{
    source: ProductImageLookupResult['source'];
    url: string;
    productName: string | null;
  }> = [
    {
      source: 'cosmos',
      url: `https://cdn-cosmos.bluesoft.com.br/products/${code}`,
      productName: null,
    },
  ];

  const factsHosts: Array<{ host: string; source: ProductImageLookupResult['source'] }> = [
    { host: 'world.openfoodfacts.org', source: 'openfoodfacts' },
    { host: 'world.openproductsfacts.org', source: 'openproductsfacts' },
    { host: 'world.openbeautyfacts.org', source: 'openbeautyfacts' },
  ];

  for (const facts of factsHosts) {
    const found = await lookupOpenFacts(facts.host, code);
    if (found) {
      remoteCandidates.push({
        source: facts.source,
        url: found.imageUrl,
        productName: found.productName,
      });
    }
  }

  for (const candidate of remoteCandidates) {
    const downloaded = await downloadImage(candidate.url);
    if (!downloaded) continue;
    const imageUrl = saveProductImage(downloaded.buffer, downloaded.ext, req);
    const result: ProductImageLookupResult = {
      found: true,
      imageUrl,
      source: candidate.source,
      productName: candidate.productName,
      code,
    };
    writeCache(code, result);
    return result;
  }

  writeCache(code, empty);
  return empty;
}
