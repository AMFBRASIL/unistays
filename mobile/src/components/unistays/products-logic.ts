export type ProductStatus = 'active' | 'low' | 'out' | 'inactive';
export type StatusFilter = 'all' | 'low' | 'out' | 'inactive';

export type ProductLink = {
  inventoryItemId: number | null;
  propertyId: number;
  propertyName: string;
  stock: number;
};

export type StaffProduct = {
  id: number;
  name: string;
  code: string;
  barcode: string | null;
  category: string | null;
  categoryId: number | null;
  unitId: number | null;
  description: string | null;
  costPrice: number | null;
  salePrice: number | null;
  stockQuantity: number;
  minStock: number;
  trackStock: boolean;
  isFeatured: boolean;
  isPromotion: boolean;
  status: string;
  images: string[] | null;
  propertyId: number | null;
  propertyLinks: ProductLink[];
  propertyStock: number;
  inventoryItemId: number | null;
};

export type CategoryOption = { id: number; name: string };
export type UnitOption = { id: number; name: string; abbreviation?: string | undefined };
export type PropertyOption = { id: number; name: string };

export type ProductForm = {
  name: string;
  sku: string;
  barcode: string;
  description: string;
  unit: string;
  category: string;
  costPrice: string;
  salePrice: string;
  trackStock: boolean;
  isFeatured: boolean;
  isPromotion: boolean;
  minStock: string;
  initialStock: string;
  propertyId: string;
  isActive: boolean;
};

export type InvoiceRow = {
  include: boolean;
  lineNumber: number;
  name: string;
  sku: string;
  barcode: string;
  ncm: string;
  unit: string;
  unitId: string;
  quantity: number;
  costPrice: number;
  salePrice: number;
  categoryId: string;
  existingId: number | null;
};

const PLACEHOLDER = '';

export function emptyProductForm(): ProductForm {
  return {
    name: '',
    sku: '',
    barcode: '',
    description: '',
    unit: '',
    category: '',
    costPrice: '',
    salePrice: '',
    trackStock: true,
    isFeatured: false,
    isPromotion: false,
    minStock: '5',
    initialStock: '0',
    propertyId: '',
    isActive: true,
  };
}

export function maskBRL(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits.length) return '';
  const decimalPart = digits.slice(-2).padStart(2, '0');
  let integerPart = digits.slice(0, -2) || '0';
  integerPart = integerPart.replace(/^0+/, '') || '0';
  return `${integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimalPart}`;
}

export function parseBRL(value: string): number {
  if (!value?.trim()) return 0;
  return parseFloat(value.replace(/\./g, '').replace(',', '.')) || 0;
}

export function brlFromNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '';
  return maskBRL(String(Math.round(value * 100)));
}

export function productStatus(product: { status: string; stockQuantity: number; minStock: number }, stock = product.stockQuantity): ProductStatus {
  if (product.status === 'inactive') return 'inactive';
  if (stock === 0) return 'out';
  if (product.minStock > 0 && stock < product.minStock) return 'low';
  return 'active';
}

export function statusLabel(status: ProductStatus) {
  return status === 'active' ? 'Ativo' : status === 'low' ? 'Baixo' : status === 'out' ? 'Zerado' : 'Inativo';
}

export function imageList(value: unknown): string[] | null {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return null;
  if (value.startsWith('[')) {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [value];
    } catch {
      return [value];
    }
  }
  return [value];
}

export function field(raw: Record<string, unknown>, key: string) {
  return raw[key];
}

export function mapProduct(raw: Record<string, unknown>): StaffProduct {
  const barcode = field(raw, 'barcode');
  const category = field(raw, 'category');
  const description = field(raw, 'description');
  const categoryId = field(raw, 'categoryId');
  const unitId = field(raw, 'unitId');
  const costPrice = field(raw, 'costPrice');
  const salePrice = field(raw, 'salePrice');
  const propertyId = field(raw, 'propertyId');
  const trackStock = field(raw, 'trackStock');
  return {
    id: Number(field(raw, 'id')),
    name: String(field(raw, 'name') ?? ''),
    code: String(field(raw, 'code') ?? field(raw, 'sku') ?? ''),
    barcode: barcode ? String(barcode) : null,
    category: category ? String(category) : null,
    categoryId: categoryId != null ? Number(categoryId) : null,
    unitId: unitId != null ? Number(unitId) : null,
    description: description ? String(description) : null,
    costPrice: costPrice != null ? Number(costPrice) : null,
    salePrice: salePrice != null ? Number(salePrice) : null,
    stockQuantity: Number(field(raw, 'stockQuantity') ?? 0),
    minStock: Number(field(raw, 'minStock') ?? 0),
    trackStock: trackStock !== false && trackStock !== 0,
    isFeatured: field(raw, 'isFeatured') === true || field(raw, 'isFeatured') === 1,
    isPromotion: field(raw, 'isPromotion') === true || field(raw, 'isPromotion') === 1,
    status: String(field(raw, 'status') ?? 'active'),
    images: imageList(field(raw, 'images')),
    propertyId: propertyId != null ? Number(propertyId) : null,
    propertyLinks: [],
    propertyStock: Number(field(raw, 'stockQuantity') ?? 0),
    inventoryItemId: null,
  };
}

export function attachPropertyLinks(products: StaffProduct[], items: Record<string, unknown>[], properties: PropertyOption[]): StaffProduct[] {
  const propertyName = new Map(properties.map(property => [property.id, property.name]));
  const links = new Map<number, ProductLink[]>();
  for (const item of items) {
    const productId = Number(field(item, 'productId'));
    const propertyId = Number(field(item, 'propertyId'));
    const inventoryItemId = Number(field(item, 'id'));
    if (!productId || !propertyId || !inventoryItemId) continue;
    const current = links.get(productId) ?? [];
    if (current.some(link => link.propertyId === propertyId)) continue;
    const propertyLabel = field(item, 'propertyName');
    current.push({
      inventoryItemId,
      propertyId,
      propertyName: (typeof propertyLabel === 'string' && propertyLabel) || propertyName.get(propertyId) || `Propriedade #${propertyId}`,
      stock: Number(field(item, 'currentStock') ?? 0),
    });
    links.set(productId, current);
  }
  return products.map(product => {
    const propertyLinks = [...(links.get(product.id) ?? [])];
    if (propertyLinks.length === 0 && product.propertyId) {
      propertyLinks.push({
        inventoryItemId: null,
        propertyId: product.propertyId,
        propertyName: propertyName.get(product.propertyId) || `Propriedade #${product.propertyId}`,
        stock: product.stockQuantity,
      });
    }
    return { ...product, propertyLinks };
  });
}

export function productsForProperty(products: StaffProduct[], propertyId: number | null): StaffProduct[] {
  if (!propertyId) return products;
  return products.flatMap(product => {
    const link = product.propertyLinks.find(item => item.propertyId === propertyId);
    if (link) return [{ ...product, propertyStock: link.stock, inventoryItemId: link.inventoryItemId }];
    if (product.propertyLinks.length === 0 && (!product.propertyId || product.propertyId === propertyId)) {
      return [{ ...product, propertyStock: product.stockQuantity, inventoryItemId: null }];
    }
    return [];
  });
}

export function suggestProductSku(name: string) {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 16);
  return base || `PROD-${Date.now().toString(36).toUpperCase()}`;
}

export function suggestInvoiceSku(code: string, ean: string, index: number) {
  const raw = (code || ean || `NF${String(index).padStart(4, '0')}`).replace(/\s+/g, '').slice(0, 50);
  return raw || `NF${String(index).padStart(4, '0')}`;
}

function norm(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const KEYWORD_GROUPS: Array<{ keys: string[]; categoryNames: string[]; markup: number }> = [
  { keys: ['cerveja', 'chopp', 'vinho', 'whisky', 'vodka', 'gin', 'rum', 'espumante', 'cachaca', 'licor'], categoryNames: ['bebidas alcoolicas', 'bebidas'], markup: 2.2 },
  { keys: ['agua', 'refrigerante', 'suco', 'energetico', 'cha', 'cafe', 'leite'], categoryNames: ['bebidas', 'cozinha'], markup: 2.0 },
  { keys: ['arroz', 'feijao', 'macarrao', 'oleo', 'acucar', 'farinha', 'carne', 'frango', 'queijo', 'pao', 'salgado', 'lanche', 'biscoito'], categoryNames: ['alimentos', 'cozinha', 'alimentos e bebidas'], markup: 1.85 },
  { keys: ['detergente', 'sabao', 'desinfetante', 'amaciante', 'papel higienico', 'esponja', 'alcool'], categoryNames: ['limpeza', 'higiene', 'amenities'], markup: 1.6 },
  { keys: ['geladeira', 'freezer', 'fogao', 'microondas', 'tv', 'ar condicionado', 'ventilador'], categoryNames: ['equipamentos', 'eletrodomesticos', 'manutencao'], markup: 1.35 },
  { keys: ['toalha', 'lencol', 'travesseiro', 'cobertor', 'roupao'], categoryNames: ['enxoval', 'amenities', 'rouparia'], markup: 1.5 },
];

const NCM_HINTS = [
  { prefix: '2203', categoryNames: ['bebidas alcoolicas', 'bebidas'], markup: 2.2 },
  { prefix: '2204', categoryNames: ['bebidas alcoolicas', 'bebidas'], markup: 2.2 },
  { prefix: '2208', categoryNames: ['bebidas alcoolicas', 'bebidas'], markup: 2.2 },
  { prefix: '2201', categoryNames: ['bebidas', 'cozinha'], markup: 2.0 },
  { prefix: '2202', categoryNames: ['bebidas', 'cozinha'], markup: 2.0 },
  { prefix: '04', categoryNames: ['alimentos', 'cozinha'], markup: 1.85 },
  { prefix: '02', categoryNames: ['alimentos', 'cozinha'], markup: 1.85 },
  { prefix: '19', categoryNames: ['alimentos', 'cozinha'], markup: 1.85 },
  { prefix: '34', categoryNames: ['limpeza', 'higiene'], markup: 1.6 },
  { prefix: '8418', categoryNames: ['equipamentos', 'eletrodomesticos'], markup: 1.35 },
];

function findCategory(categories: CategoryOption[], names: string[]) {
  const wanted = names.map(norm);
  return categories.find(category => {
    const name = norm(category.name);
    return wanted.some(item => name === item || name.includes(item) || item.includes(name));
  }) ?? null;
}

function matchUnit(unitCode: string, units: UnitOption[]) {
  const raw = norm(unitCode || 'un');
  const aliases: Record<string, string[]> = {
    un: ['un', 'und', 'unid', 'unidade', 'pc', 'peca'],
    kg: ['kg', 'quilo', 'kilo'],
    g: ['g', 'gr', 'grama'],
    lt: ['lt', 'l', 'litro'],
    ml: ['ml', 'mililitro'],
    cx: ['cx', 'caixa'],
    pct: ['pct', 'pacote', 'pack'],
    mt: ['mt', 'm', 'metro'],
  };
  let canonical = raw;
  for (const [key, list] of Object.entries(aliases)) if (list.includes(raw)) canonical = key;
  return units.find(unit => {
    const code = norm(unit.abbreviation || unit.name);
    return code === canonical || aliases[canonical]?.includes(code);
  }) ?? units[0] ?? null;
}

export function classifyInvoiceProduct(description: string, ncm: string, unit: string, cost: number, categories: CategoryOption[], units: UnitOption[]) {
  const text = norm(description);
  let markup = 1.8;
  let matched: CategoryOption | null = null;
  for (const group of KEYWORD_GROUPS) {
    if (group.keys.some(key => text.includes(norm(key)))) {
      markup = group.markup;
      matched = findCategory(categories, group.categoryNames);
      break;
    }
  }
  if (!matched && ncm) {
    const digits = ncm.replace(/\D/g, '');
    const hint = NCM_HINTS.find(item => digits.startsWith(item.prefix));
    if (hint) {
      markup = hint.markup;
      matched = findCategory(categories, hint.categoryNames);
    }
  }
  if (!matched) matched = categories[0] ?? null;
  const unitMatch = matchUnit(unit, units);
  return {
    categoryId: matched ? String(matched.id) : '',
    unitId: unitMatch ? String(unitMatch.id) : '',
    suggestedSalePrice: Math.max(0, Number((cost * markup).toFixed(2))),
  };
}

function tag(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return match?.[1]?.trim() ?? '';
}

export function parseNfeXml(xml: string) {
  const items: Array<{ lineNumber: number; code: string; ean: string; description: string; ncm: string; unit: string; quantity: number; unitPrice: number }> = [];
  const blocks = xml.match(/<det[\s\S]*?<\/det>/gi) ?? [];
  blocks.forEach((block, index) => {
    const prod = block.match(/<prod[\s\S]*?<\/prod>/i)?.[0] ?? block;
    const description = tag(prod, 'xProd');
    if (!description) return;
    items.push({
      lineNumber: index + 1,
      code: tag(prod, 'cProd'),
      ean: tag(prod, 'cEAN'),
      description,
      ncm: tag(prod, 'NCM'),
      unit: tag(prod, 'uCom') || 'UN',
      quantity: Number(tag(prod, 'qCom').replace(',', '.')) || 0,
      unitPrice: Number(tag(prod, 'vUnCom').replace(',', '.')) || 0,
    });
  });
  return {
    number: tag(xml, 'nNF') || null,
    emitterName: tag(xml, 'xNome') || 'Nota fiscal',
    items,
  };
}

export function invoiceItemsFromParsed(parsed: Record<string, unknown>) {
  const raw = Array.isArray(field(parsed, 'items')) ? field(parsed, 'items') as unknown[] : [];
  return raw.map((item, index) => {
    const row = item as Record<string, unknown>;
    return {
      lineNumber: Number(field(row, 'lineNumber') ?? index + 1),
      code: String(field(row, 'code') ?? ''),
      ean: String(field(row, 'ean') ?? ''),
      description: String(field(row, 'description') ?? ''),
      ncm: String(field(row, 'ncm') ?? ''),
      unit: String(field(row, 'unit') ?? 'UN'),
      quantity: Number(field(row, 'quantity') ?? 0),
      unitPrice: Number(field(row, 'unitPrice') ?? 0),
    };
  }).filter(item => item.description);
}

export function productPhoto(product: StaffProduct) {
  return product.images?.[0] || PLACEHOLDER;
}

export function findExistingProduct(products: StaffProduct[], sku: string, barcode: string) {
  const code = sku.trim().toLowerCase();
  const ean = barcode.trim().toLowerCase();
  return products.find(product => (code && product.code.toLowerCase() === code) || (ean && (product.barcode || '').toLowerCase() === ean)) ?? null;
}
