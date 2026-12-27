import { useRef } from "react";
import { Printer } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SignedContractDocument } from "@/lib/api";

interface Props {
  document: SignedContractDocument | null;
  onClose: () => void;
}

/** Mostra o contrato assinado (HTML gerado no backend) isolado num iframe, com impressão/salvar em PDF. */
export function SignedContractDialog({ document, onClose }: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null);

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[92dvh] max-w-3xl flex-col gap-3 p-4 sm:p-6">
        <DialogHeader className="flex-row items-start justify-between gap-3 space-y-0 pr-8 text-left">
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg">{document?.title ?? "Contrato"}</DialogTitle>
            <DialogDescription>Cópia do contrato assinado digitalmente.</DialogDescription>
          </div>
          <button
            type="button"
            onClick={() => frameRef.current?.contentWindow?.print()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            <span className="hidden sm:inline">Imprimir / PDF</span>
          </button>
        </DialogHeader>
        {document && (
          <iframe
            ref={frameRef}
            title={document.title}
            srcDoc={document.html}
            sandbox="allow-modals allow-same-origin"
            className="min-h-0 w-full flex-1 rounded-xl border border-slate-200 bg-white"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
