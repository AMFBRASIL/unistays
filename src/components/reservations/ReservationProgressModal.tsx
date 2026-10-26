import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  Circle,
  Loader2,
  XCircle,
  MinusCircle,
  Sparkles,
  Activity,
} from "lucide-react";

export type ProgressStepStatus = "pending" | "running" | "success" | "error" | "skipped";

export interface ProgressStep {
  id: string;
  label: string;
  description?: string;
  status: ProgressStepStatus;
  detail?: string;
}

export interface ProgressLogLine {
  id: string;
  time: string;
  message: string;
  tone?: "info" | "success" | "error" | "warn";
}

interface ReservationProgressModalProps {
  open: boolean;
  steps: ProgressStep[];
  logs: ProgressLogLine[];
  title?: string;
  subtitle?: string;
  /** Bloqueia fechar enquanto processa */
  canClose?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const statusIcon = (status: ProgressStepStatus) => {
  switch (status) {
    case "running":
      return <Loader2 className="h-5 w-5 animate-spin text-sky-400" />;
    case "success":
      return <CheckCircle2 className="h-5 w-5 text-emerald-400" />;
    case "error":
      return <XCircle className="h-5 w-5 text-rose-400" />;
    case "skipped":
      return <MinusCircle className="h-5 w-5 text-slate-500" />;
    default:
      return <Circle className="h-5 w-5 text-slate-600" />;
  }
};

const statusRing = (status: ProgressStepStatus) => {
  switch (status) {
    case "running":
      return "border-sky-400/40 bg-sky-500/10 shadow-[0_0_20px_rgba(56,189,248,0.15)]";
    case "success":
      return "border-emerald-400/30 bg-emerald-500/10";
    case "error":
      return "border-rose-400/30 bg-rose-500/10";
    case "skipped":
      return "border-slate-600/40 bg-slate-800/40";
    default:
      return "border-white/10 bg-white/5";
  }
};

const logToneClass = (tone?: ProgressLogLine["tone"]) => {
  switch (tone) {
    case "success":
      return "text-emerald-300";
    case "error":
      return "text-rose-300";
    case "warn":
      return "text-amber-300";
    default:
      return "text-slate-300";
  }
};

export function ReservationProgressModal({
  open,
  steps,
  logs,
  title = "Processando reserva",
  subtitle = "Acompanhe cada etapa em tempo real",
  canClose = false,
  onOpenChange,
}: ReservationProgressModalProps) {
  const doneCount = steps.filter((s) => s.status === "success" || s.status === "skipped").length;
  const total = steps.length || 1;
  const progressPct = Math.round((doneCount / total) * 100);
  const hasError = steps.some((s) => s.status === "error");
  const current = steps.find((s) => s.status === "running");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!canClose && next === false) return;
        onOpenChange?.(next);
      }}
    >
      <DialogContent
        className="max-w-lg p-0 overflow-hidden border-white/10 bg-slate-950 text-white sm:rounded-2xl [&>button]:hidden"
        onPointerDownOutside={(e) => {
          if (!canClose) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (!canClose) e.preventDefault();
        }}
      >
        <div className="relative px-6 pt-6 pb-4 border-b border-white/10 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/50">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.18),_transparent_55%)] pointer-events-none" />
          <DialogHeader className="relative space-y-2">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                {hasError ? (
                  <XCircle className="h-5 w-5 text-rose-400" />
                ) : progressPct >= 100 ? (
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                ) : (
                  <Activity className="h-5 w-5 text-sky-400 animate-pulse" />
                )}
              </div>
              <div>
                <DialogTitle className="text-white text-lg">{title}</DialogTitle>
                <DialogDescription className="text-slate-400">
                  {current?.label || subtitle}
                </DialogDescription>
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-400">
                <span>Progresso</span>
                <span className="tabular-nums text-slate-300">{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500 ease-out",
                    hasError
                      ? "bg-gradient-to-r from-rose-500 to-orange-500"
                      : "bg-gradient-to-r from-sky-500 via-cyan-400 to-emerald-400"
                  )}
                  style={{ width: `${Math.max(progressPct, progressPct === 0 ? 4 : progressPct)}%` }}
                />
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="px-6 py-4 space-y-3">
          {steps.map((step, index) => (
            <div
              key={step.id}
              className={cn(
                "rounded-xl border px-3.5 py-3 transition-all duration-300",
                statusRing(step.status)
              )}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">{statusIcon(step.status)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-500">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <p className="text-sm font-semibold text-white">{step.label}</p>
                  </div>
                  {(step.description || step.detail) && (
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {step.detail || step.description}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="px-6 pb-5">
          <div className="rounded-xl border border-white/10 bg-black/30 overflow-hidden">
            <div className="px-3 py-2 border-b border-white/10 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] uppercase tracking-wide text-slate-400">Console de logs</span>
            </div>
            <ScrollArea className="h-36">
              <div className="px-3 py-2 space-y-1.5 font-mono text-[11px]">
                {logs.length === 0 ? (
                  <p className="text-slate-600">Aguardando início...</p>
                ) : (
                  logs.map((line) => (
                    <p key={line.id} className={cn("leading-relaxed", logToneClass(line.tone))}>
                      <span className="text-slate-600 mr-2">[{line.time}]</span>
                      {line.message}
                    </p>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
