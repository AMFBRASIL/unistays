import { detectInvoiceSource, parseNFeFile } from "@/lib/nfeImportParser";
import { parseInvoiceImages, rasterizePdfPages } from "@/lib/invoiceOcr";
import type { ParsedNFe } from "@/types/nfeImport";

export async function parseInvoiceDocument(file: File): Promise<ParsedNFe> {
  const source = detectInvoiceSource(file);

  if (source === "xml") {
    return parseNFeFile(file, "xml");
  }

  if (source === "pdf") {
    try {
      return await parseNFeFile(file, "pdf");
    } catch {
      const pages = await rasterizePdfPages(file);
      if (!pages.length) {
        throw new Error("Não foi possível ler o PDF. Envie o XML da NF-e.");
      }
      return parseInvoiceImages(pages, "pdf");
    }
  }

  return parseInvoiceImages([file], "image");
}
