import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import {
  FileText,
  FileCode2,
  Upload,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Sparkles,
  Building2,
  Receipt,
  Package,
  AlertTriangle,
  ScanLine,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { formatNFeDate, parseNFeFile } from "@/lib/nfeImportParser";
import type { NFeImportSource, ParsedNFe } from "@/types/nfeImport";
import { ImportNFeMappingModal } from "@/components/inventory/ImportNFeMappingModal";

interface ImportNFeWizardModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const wizardSteps = [
  { id: 1, title: "Origem", description: "Tipo do documento" },
  { id: 2, title: "Upload", description: "Enviar arquivo" },
  { id: 3, title: "Leitura", description: "Processar NF-e" },
  { id: 4, title: "Resumo", description: "Conferir dados" },
];

const sourceCards: Array<{
  id: NFeImportSource;
  title: string;
  subtitle: string;
  icon: typeof FileText;
  recommended?: boolean;
}> = [
  {
    id: "xml",
    title: "XML NF-e",
    subtitle: "Arquivo oficial da Receita Federal — leitura mais precisa",
    icon: FileCode2,
    recommended: true,
  },
  {
    id: "pdf",
    title: "DANFE (PDF)",
    subtitle: "Nota em PDF — leitura automática dos itens (experimental)",
    icon: FileText,
  },
];

export function ImportNFeWizardModal({
  open,
  onOpenChange,
  onSuccess,
}: ImportNFeWizardModalProps) {
  const [step, setStep] = useState(1);
  const [source, setSource] = useState<NFeImportSource>("xml");
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState(0);
  const [parsed, setParsed] = useState<ParsedNFe | null>(null);
  const [mappingOpen, setMappingOpen] = useState(false);

  const progressValue = useMemo(() => (step / wizardSteps.length) * 100, [step]);

  const reset = useCallback(() => {
    setStep(1);
    setSource("xml");
    setFile(null);
    setParsing(false);
    setParseProgress(0);
    setParsed(null);
    setMappingOpen(false);
  }, []);

  const handleClose = (value: boolean) => {
    if (!value) reset();
    onOpenChange(value);
  };

  const acceptBySource = source === "xml" ? ".xml,text/xml,application/xml" : ".pdf,application/pdf";

  const handleFile = (next: File | null) => {
    if (!next) {
      setFile(null);
      return;
    }
    const lower = next.name.toLowerCase();
    if (source === "xml" && !lower.endsWith(".xml")) {
      toast.error("Selecione um arquivo XML da NF-e.");
      return;
    }
    if (source === "pdf" && !lower.endsWith(".pdf")) {
      toast.error("Selecione um arquivo PDF (DANFE).");
      return;
    }
    setFile(next);
  };

  const runParse = async () => {
    if (!file) {
      toast.error("Selecione um arquivo para continuar.");
      return;
    }

    setStep(3);
    setParsing(true);
    setParseProgress(15);

    try {
      setParseProgress(45);
      const result = await parseNFeFile(file, source);
      setParseProgress(100);
      setParsed(result);
      setTimeout(() => {
        setParsing(false);
        setStep(4);
      }, 400);
    } catch (error) {
      setParsing(false);
      setStep(2);
      toast.error(error instanceof Error ? error.message : "Falha ao ler a nota fiscal.");
    }
  };

  const canNext =
    (step === 1 && !!source) ||
    (step === 2 && !!file) ||
    step === 4;

  const goNext = () => {
    if (step === 2) {
      void runParse();
      return;
    }
    if (step === 4) {
      setMappingOpen(true);
      return;
    }
    setStep((current) => Math.min(current + 1, wizardSteps.length));
  };

  const goBack = () => setStep((current) => Math.max(current - 1, 1));

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={handleClose}
        title="Importar NF-e para o estoque"
        subtitle="Leia o XML ou DANFE e confira o cadastro antes da entrada."
        badge="Estoque · importação"
        badgeIcon={ScanLine}
        progress={progressValue}
        headerMeta={`Etapa ${step} de ${wizardSteps.length}`}
        maxWidthClass="sm:max-w-6xl"
        sidebar={
          <div className="flex h-full flex-col">
            <LateralSheetStepNav
              steps={wizardSteps.map((item) => ({ id: item.id, title: item.title, description: item.description }))}
              currentIndex={step - 1}
              onStepClick={(index) => {
                if (index + 1 < step || index + 1 === step) setStep(index + 1);
              }}
            />
            <div className="mt-auto">
              <LateralSheetSummary
                rows={[
                  { label: "Origem", value: source === "xml" ? "XML" : "PDF" },
                  { label: "Arquivo", value: file?.name || "—" },
                  { label: "Itens", value: parsed?.items.length ?? "—", emphasis: true },
                ]}
              />
            </div>
          </div>
        }
        mobileNav={
          <div className="flex gap-2 px-3 py-2">
            {wizardSteps.map((item) => (
              <span
                key={item.id}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                  step === item.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500",
                )}
              >
                {item.title}
              </span>
            ))}
          </div>
        }
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => handleClose(false)}>
              Cancelar
            </Button>
            <div className="flex items-center gap-2">
              {step > 1 && step !== 3 && (
                <Button variant="outline" className="h-11 rounded-xl gap-1" onClick={goBack}>
                  <ChevronLeft className="w-4 h-4" />
                  Voltar
                </Button>
              )}
              {step < 4 ? (
                <Button
                  onClick={goNext}
                  disabled={!canNext || parsing}
                  className="h-11 gap-1 rounded-xl bg-slate-900 hover:bg-slate-800"
                >
                  {step === 2 ? "Ler documento" : "Continuar"}
                  <ChevronRight className="w-4 h-4" />
                </Button>
              ) : (
                <Button
                  onClick={goNext}
                  disabled={!parsed}
                  className="h-11 gap-1 rounded-xl bg-slate-900 hover:bg-slate-800"
                >
                  Conferir cadastro
                  <ChevronRight className="w-4 h-4" />
                </Button>
              )}
            </div>
          </div>
        }
      >
              <div className="px-4 py-5 sm:px-6">
                {step === 1 && (
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      Escolha o formato do documento fiscal. O XML é o mais confiável para importação automática.
                      Você pode testar com o arquivo <code className="text-xs bg-muted px-1 rounded">exemplo.xml</code> na raiz do projeto.
                    </p>
                    <div className="grid md:grid-cols-2 gap-4">
                      {sourceCards.map((card) => {
                        const Icon = card.icon;
                        const selected = source === card.id;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => {
                              setSource(card.id);
                              setFile(null);
                            }}
                            className={cn(
                              "text-left rounded-2xl border p-5 transition-all hover:shadow-md",
                              selected
                                ? "border-cyan-500 bg-cyan-500/5 ring-2 ring-cyan-500/20"
                                : "border-border bg-card",
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center">
                                <Icon className="w-6 h-6 text-white" />
                              </div>
                              {card.recommended && (
                                <Badge variant="secondary" className="gap-1">
                                  <Sparkles className="w-3 h-3" />
                                  Recomendado
                                </Badge>
                              )}
                            </div>
                            <h4 className="font-semibold mt-4">{card.title}</h4>
                            <p className="text-sm text-muted-foreground mt-1">{card.subtitle}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-4">
                    <label
                      htmlFor="nfe-upload"
                      className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-cyan-500/40 bg-cyan-500/5 px-6 py-14 cursor-pointer hover:bg-cyan-500/10 transition-colors"
                    >
                      <Upload className="w-10 h-10 text-cyan-600" />
                      <div className="text-center">
                        <p className="font-medium">
                          Arraste o {source === "xml" ? "XML da NF-e" : "DANFE em PDF"} ou clique para selecionar
                        </p>
                        <p className="text-sm text-muted-foreground mt-1">
                          Tamanho recomendado até 10 MB
                        </p>
                      </div>
                      <input
                        id="nfe-upload"
                        type="file"
                        accept={acceptBySource}
                        className="hidden"
                        onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
                      />
                    </label>

                    {file && (
                      <Card>
                        <CardContent className="p-4 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center">
                              {source === "xml" ? (
                                <FileCode2 className="w-5 h-5" />
                              ) : (
                                <FileText className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium truncate">{file.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {(file.size / 1024).toFixed(1)} KB
                              </p>
                            </div>
                          </div>
                          <Button variant="outline" size="sm" onClick={() => setFile(null)}>
                            Remover
                          </Button>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}

                {step === 3 && (
                  <div className="flex flex-col items-center justify-center py-16 text-center space-y-5">
                    <Loader2 className="w-12 h-12 animate-spin text-cyan-600" />
                    <div>
                      <h4 className="text-lg font-semibold">Lendo documento fiscal...</h4>
                      <p className="text-sm text-muted-foreground mt-1">
                        Extraindo emitente, totais e itens da {source === "xml" ? "NF-e XML" : "DANFE PDF"}
                      </p>
                    </div>
                    <div className="w-full max-w-md">
                      <Progress value={parseProgress} className="h-2" />
                    </div>
                  </div>
                )}

                {step === 4 && parsed && (
                  <div className="space-y-5">
                    {parsed.warnings.length > 0 && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          {parsed.warnings.map((warning) => (
                            <p key={warning} className="text-sm text-amber-900 dark:text-amber-100">
                              {warning}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid md:grid-cols-3 gap-4">
                      <Card>
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-muted-foreground text-sm">
                            <Building2 className="w-4 h-4" />
                            Emitente
                          </div>
                          <p className="font-semibold mt-2">{parsed.emitterName}</p>
                          {parsed.emitterDocument && (
                            <p className="text-xs text-muted-foreground mt-1">{parsed.emitterDocument}</p>
                          )}
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-muted-foreground text-sm">
                            <Receipt className="w-4 h-4" />
                            Nota fiscal
                          </div>
                          <p className="font-semibold mt-2">
                            NF {parsed.number ?? "—"}
                            {parsed.series ? ` / Série ${parsed.series}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Emissão: {formatNFeDate(parsed.issueDate)}
                          </p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 text-muted-foreground text-sm">
                            <Package className="w-4 h-4" />
                            Itens lidos
                          </div>
                          <p className="font-semibold mt-2">{parsed.items.length} produto(s)</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Total NF:{" "}
                            {parsed.totalValue.toLocaleString("pt-BR", {
                              style: "currency",
                              currency: "BRL",
                            })}
                          </p>
                        </CardContent>
                      </Card>
                    </div>

                    <Card className="overflow-hidden">
                      <CardContent className="p-0">
                        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
                          <p className="font-medium">Prévia dos itens encontrados</p>
                          <p className="text-xs text-muted-foreground">{parsed.items.length} itens</p>
                        </div>
                        <div className="max-h-[min(58vh,560px)] overflow-y-auto overscroll-contain">
                          <table className="w-full text-sm">
                            <thead className="sticky top-0 z-10 bg-white">
                              <tr className="text-left">
                                <th className="px-4 py-2">Código</th>
                                <th className="px-4 py-2">Descrição</th>
                                <th className="px-4 py-2">Qtd</th>
                                <th className="px-4 py-2">V. Unit.</th>
                                <th className="px-4 py-2">Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {parsed.items.map((item) => (
                                <tr key={`${item.lineNumber}-${item.code}`} className="border-t">
                                  <td className="px-4 py-2 font-mono text-xs">{item.code}</td>
                                  <td className="px-4 py-2">{item.description}</td>
                                  <td className="px-4 py-2">
                                    {item.quantity} {item.unit}
                                  </td>
                                  <td className="px-4 py-2">
                                    {item.unitPrice.toLocaleString("pt-BR", {
                                      style: "currency",
                                      currency: "BRL",
                                    })}
                                  </td>
                                  <td className="px-4 py-2">
                                    {item.totalPrice.toLocaleString("pt-BR", {
                                      style: "currency",
                                      currency: "BRL",
                                    })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </div>
      </LateralSheet>

      {parsed && (
        <ImportNFeMappingModal
          open={mappingOpen}
          onOpenChange={setMappingOpen}
          parsed={parsed}
          onSuccess={() => {
            setMappingOpen(false);
            handleClose(false);
            onSuccess?.();
          }}
        />
      )}
    </>
  );
}
