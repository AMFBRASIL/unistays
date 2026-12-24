import type {
  CatalogProductOption,
  InventoryItemOption,
  MatchConfidence,
  NFeImportRow,
  ParsedNFe,
  ParsedNFeItem,
  RegistrationStatus,
} from "@/types/nfeImport";

function normalize(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const tokensA = new Set(normalize(a).split(" ").filter(Boolean));
  const tokensB = new Set(normalize(b).split(" ").filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  tokensA.forEach((token) => {
    if (tokensB.has(token)) shared += 1;
  });
  return shared / Math.max(tokensA.size, tokensB.size);
}

function findBestMatch<T extends { name: string; sku?: string | null; code?: string | null; barcode?: string | null }>(
  nfeCode: string,
  nfeEan: string | undefined,
  nfeDescription: string,
  catalog: T[],
): { item: T | null; confidence: MatchConfidence; label: string } {
  const code = nfeCode.trim();
  const ean = nfeEan?.trim();

  if (code) {
    const bySku = catalog.find((item) => {
      const sku = item.sku || item.code;
      return sku && normalize(sku) === normalize(code);
    });
    if (bySku) {
      return { item: bySku, confidence: "exact", label: "Código/SKU idêntico" };
    }
  }

  if (ean && ean !== "SEM GTIN") {
    const byBarcode = catalog.find(
      (item) => item.barcode && normalize(item.barcode) === normalize(ean),
    );
    if (byBarcode) {
      return { item: byBarcode, confidence: "exact", label: "EAN/GTIN idêntico" };
    }
  }

  let best: T | null = null;
  let bestScore = 0;

  catalog.forEach((item) => {
    const score = tokenOverlap(nfeDescription, item.name);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  });

  if (best && bestScore >= 0.72) {
    return { item: best, confidence: "high", label: `Nome similar (${Math.round(bestScore * 100)}%)` };
  }

  if (best && bestScore >= 0.45) {
    return { item: best, confidence: "partial", label: `Possível match (${Math.round(bestScore * 100)}%)` };
  }

  return { item: null, confidence: "none", label: "Não encontrado" };
}

function evaluateRegistration(
  nfeItem: ParsedNFeItem,
  product: CatalogProductOption | null,
  confidence: MatchConfidence,
): { status: RegistrationStatus; label: string; divergences: string[] } {
  if (!product) {
    return {
      status: "missing",
      label: "Não cadastrado",
      divergences: ["Item da nota sem cadastro no sistema"],
    };
  }

  const divergences: string[] = [];
  const nfeCode = nfeItem.code?.trim();
  const productCode = product.code?.trim();
  const nfeEan = nfeItem.ean && nfeItem.ean !== "SEM GTIN" ? nfeItem.ean.trim() : "";
  const productEan = product.barcode?.trim() || "";

  if (nfeCode && productCode && normalize(nfeCode) !== normalize(productCode)) {
    divergences.push(`SKU da nota (${nfeCode}) difere do cadastro (${productCode})`);
  }
  if (nfeEan && productEan && normalize(nfeEan) !== normalize(productEan)) {
    divergences.push("Código de barras diferente do cadastro");
  }
  if (nfeEan && !productEan) {
    divergences.push("Cadastro sem código de barras");
  }
  if (tokenOverlap(nfeItem.description, product.name) < 0.55) {
    divergences.push(`Nome do cadastro: ${product.name}`);
  }
  if (product.unit && nfeItem.unit && normalize(product.unit) !== normalize(nfeItem.unit)) {
    divergences.push(`Unidade da nota ${nfeItem.unit} e cadastro ${product.unit}`);
  }

  if (confidence === "partial" || divergences.length > 0) {
    return {
      status: "divergent",
      label: divergences.length ? "Cadastro com divergência" : "Cadastro precisa revisão",
      divergences: divergences.length ? divergences : ["Match parcial, confira o cadastro"],
    };
  }

  return {
    status: "registered",
    label: "Cadastrado corretamente",
    divergences: [],
  };
}

export function buildImportRows(
  parsed: ParsedNFe,
  inventory: InventoryItemOption[],
  products: CatalogProductOption[] = [],
): NFeImportRow[] {
  return parsed.items.map((nfeItem) => {
    const inventoryMatch = findBestMatch(
      nfeItem.code,
      nfeItem.ean,
      nfeItem.description,
      inventory,
    );
    const productMatch = findBestMatch(
      nfeItem.code,
      nfeItem.ean,
      nfeItem.description,
      products,
    );
    const registration = evaluateRegistration(nfeItem, productMatch.item, productMatch.confidence);
    const hasInventory = inventoryMatch.confidence === "exact" || inventoryMatch.confidence === "high";
    const hasProduct = registration.status !== "missing";

    return {
      nfeItem,
      inventoryItemId: inventoryMatch.item?.id ?? null,
      productId: productMatch.item?.id ?? null,
      matchConfidence: hasInventory ? inventoryMatch.confidence : productMatch.confidence,
      matchLabel: hasInventory
        ? inventoryMatch.label
        : hasProduct
          ? `Cadastro: ${productMatch.label}`
          : "Não encontrado no cadastro nem no estoque",
      catalogName: productMatch.item?.name ?? null,
      registrationStatus: registration.status,
      registrationLabel: registration.label,
      divergences: registration.divergences,
      action: hasInventory ? "link" : registration.status === "missing" ? "skip" : "create",
      include: hasInventory || registration.status !== "missing",
    };
  });
}

export function countRowsByConfidence(rows: NFeImportRow[]): Record<MatchConfidence, number> {
  return rows.reduce(
    (acc, row) => {
      acc[row.matchConfidence] += 1;
      return acc;
    },
    { exact: 0, high: 0, partial: 0, none: 0 } as Record<MatchConfidence, number>,
  );
}

export function countRowsByRegistration(rows: NFeImportRow[]): Record<RegistrationStatus, number> {
  return rows.reduce(
    (acc, row) => {
      acc[row.registrationStatus] += 1;
      return acc;
    },
    { registered: 0, divergent: 0, missing: 0 } as Record<RegistrationStatus, number>,
  );
}
