import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import type { ParsedNFe, ParsedNFeItem } from "@/types/nfeImport";
import { api } from "@/lib/api";

GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

const INVOICE_PROMPT_HINT =
  "DANFE / NF-e / cupom fiscal brasileiro com lista de produtos";

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Falha ao ler o arquivo."));
    reader.readAsDataURL(file);
  });
}

export async function rasterizePdfPages(file: File, maxPages = 4): Promise<Blob[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  const pages = Math.min(pdf.numPages, maxPages);
  const blobs: Blob[] = [];

  for (let i = 1; i <= pages; i += 1) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.86),
    );
    if (blob) blobs.push(blob);
  }

  return blobs;
}

async function ocrWithTesseract(image: Blob): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por");
  try {
    const {
      data: { text },
    } = await worker.recognize(image);
    return text || "";
  } finally {
    await worker.terminate();
  }
}

function parseItemsFromLooseText(text: string): ParsedNFeItem[] {
  const items: ParsedNFeItem[] = [];
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const money = line.match(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*$/);
    if (!money) continue;
    const total = Number.parseFloat(money[1].replace(/\./g, "").replace(",", "."));
    const desc = line.replace(money[0], "").replace(/\s+/g, " ").trim();
    if (desc.length < 4) continue;
    if (/total|cnpj|chave|danfe|icms|valor/i.test(desc)) continue;
    items.push({
      lineNumber: items.length + 1,
      code: `OCR${items.length + 1}`,
      description: desc.slice(0, 180),
      unit: "UN",
      quantity: 1,
      unitPrice: total,
      totalPrice: total,
    });
  }

  return items.slice(0, 80);
}

function normalizeVisionPayload(raw: unknown, source: ParsedNFe["source"]): ParsedNFe | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const itemsRaw = Array.isArray(o.items) ? o.items : [];
  const items: ParsedNFeItem[] = itemsRaw
    .map((it, i) => {
      const row = (it || {}) as Record<string, unknown>;
      const description = String(row.description || row.name || "").trim();
      if (!description) return null;
      const quantity = Number(row.quantity) || 1;
      const unitPrice = Number(row.unitPrice ?? row.price) || 0;
      const totalPrice = Number(row.totalPrice) || quantity * unitPrice;
      return {
        lineNumber: Number(row.lineNumber) || i + 1,
        code: String(row.code || row.sku || `IT${i + 1}`),
        ean: row.ean ? String(row.ean) : undefined,
        description,
        ncm: row.ncm ? String(row.ncm) : undefined,
        cfop: row.cfop ? String(row.cfop) : undefined,
        unit: String(row.unit || "UN"),
        quantity,
        unitPrice,
        totalPrice,
      } as ParsedNFeItem;
    })
    .filter((x): x is ParsedNFeItem => !!x);

  if (!items.length) return null;

  return {
    accessKey: o.accessKey ? String(o.accessKey) : undefined,
    number: o.number ? String(o.number) : undefined,
    series: o.series ? String(o.series) : undefined,
    issueDate: o.issueDate ? String(o.issueDate) : undefined,
    emitterName: String(o.emitterName || "Emitente não identificado"),
    emitterDocument: o.emitterDocument ? String(o.emitterDocument) : undefined,
    totalValue: Number(o.totalValue) || items.reduce((s, i) => s + i.totalPrice, 0),
    items,
    source,
    warnings: Array.isArray(o.warnings) ? o.warnings.map(String) : ["Leitura por visão computacional."],
  };
}

export async function parseInvoiceImages(
  images: Blob[],
  source: ParsedNFe["source"],
): Promise<ParsedNFe> {
  const warnings: string[] = [];

  for (const image of images) {
    try {
      const dataUrl = await fileToDataUrl(image);
      const res = await api.parseProductInvoice({ imageDataUrl: dataUrl, hint: INVOICE_PROMPT_HINT });
      if (res.success && res.data) {
        const parsed = normalizeVisionPayload(res.data, source);
        if (parsed) return parsed;
      }
      if (res.error?.message) warnings.push(res.error.message);
    } catch (e) {
      warnings.push(e instanceof Error ? e.message : "Visão indisponível");
    }
  }

  const texts: string[] = [];
  for (const image of images) {
    try {
      texts.push(await ocrWithTesseract(image));
    } catch {
      warnings.push("OCR local falhou em uma das páginas.");
    }
  }

  const text = texts.join("\n");
  if (text.trim()) {
    try {
      const { __testing } = await import("@/lib/nfeImportParser");
      return { ...__testing.parseDanfeText(text), source, warnings: [...warnings, "Leitura por OCR local."] };
    } catch {
      const items = parseItemsFromLooseText(text);
      if (items.length) {
        return {
          emitterName: "Emitente não identificado",
          totalValue: items.reduce((s, i) => s + i.totalPrice, 0),
          items,
          source,
          warnings: [...warnings, "OCR extraiu linhas com valores; revise nomes e preços."],
        };
      }
    }
  }

  throw new Error(
    "Não foi possível ler os produtos da imagem/PDF. Prefira o XML da NF-e ou uma foto nítida da DANFE.",
  );
}
