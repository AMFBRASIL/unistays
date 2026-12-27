import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const HEADER_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.06'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")";

export interface LateralSheetStep {
  id: string | number;
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface LateralSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeIcon?: React.ComponentType<{ className?: string }>;
  /** 0–100; omit to hide progress bar fill (shows thin track only when progress != null) */
  progress?: number | null;
  /** Optional right-side meta in header (e.g. "Etapa 2 de 5 — 40%") */
  headerMeta?: string;
  /** Optional left sidebar (filters / steps / summary) */
  sidebar?: ReactNode;
  /** Sticky footer */
  footer?: ReactNode;
  /** Extra header actions (before close) */
  headerActions?: ReactNode;
  /** Faixa de etapas no mobile (sidebar some em md) */
  mobileNav?: ReactNode;
  /** Imagem de fundo do header (além do gradiente navy) */
  headerImage?: string | null;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  maxWidthClass?: string;
  /** Paleta do header/sidebar: navy (padrão) ou graphite (preto suave) */
  tone?: "navy" | "graphite";
}

/**
 * Shell padrão dos cadastros: sheet lateral direita, header navy, sidebar clara opcional.
 */
export function LateralSheet({
  open,
  onOpenChange,
  title,
  subtitle,
  badge = "Cadastros",
  badgeIcon: BadgeIcon,
  progress,
  headerMeta,
  sidebar,
  footer,
  headerActions,
  mobileNav,
  headerImage,
  children,
  className,
  contentClassName,
  maxWidthClass = "sm:max-w-5xl",
  tone = "navy",
}: LateralSheetProps) {
  const graphite = tone === "graphite";
  const overlay = graphite
    ? "linear-gradient(135deg, rgba(9,9,11,.94) 0%, rgba(24,24,27,.9) 55%, rgba(39,39,42,.86) 100%)"
    : headerImage
      ? "linear-gradient(135deg, rgba(15,23,42,.88) 0%, rgba(30,41,59,.82) 45%, rgba(12,74,110,.78) 100%)"
      : "linear-gradient(135deg, rgba(15,23,42,.97) 0%, rgba(30,41,59,.95) 50%, rgba(12,74,110,.92) 100%)";
  const headerBg = headerImage ? `${overlay}, url("${headerImage}")` : `${overlay}, ${HEADER_PATTERN}`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          "!w-full max-w-full p-0 gap-0 flex flex-col overflow-hidden border-l border-slate-200 bg-white [&>button]:hidden",
          "h-[100dvh] max-h-[100dvh]",
          graphite && "border-zinc-200 [--primary:240_6%_10%] [--primary-foreground:0_0%_100%] [--ring:240_4%_46%]",
          maxWidthClass,
          className
        )}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{subtitle || title}</SheetDescription>

        <div
          className="relative shrink-0 overflow-hidden px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white sm:px-6 sm:py-6"
          style={{
            backgroundImage: headerBg,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1 sm:space-y-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium ring-1 ring-white/15",
                  graphite ? "text-zinc-200" : "text-sky-100",
                )}
              >
                {BadgeIcon ? <BadgeIcon className="h-3 w-3" /> : null}
                {badge}
              </span>
              <h2 className="text-base font-semibold tracking-tight sm:text-2xl">{title}</h2>
              {subtitle ? (
                <p className={cn("line-clamp-2 text-xs sm:line-clamp-none sm:text-sm", graphite ? "text-zinc-400" : "text-sky-200/90")}>
                  {subtitle}
                </p>
              ) : null}
              {headerMeta ? (
                <p className={cn("text-[11px] font-medium sm:hidden", graphite ? "text-zinc-300" : "text-slate-300")}>{headerMeta}</p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-start gap-2">
              {headerMeta ? (
                <p className={cn("hidden pt-1 text-right text-xs font-medium sm:block", graphite ? "text-zinc-300" : "text-slate-300")}>
                  {headerMeta}
                </p>
              ) : null}
              {headerActions}
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10 text-white/80 hover:bg-white/10 hover:text-white sm:h-8 sm:w-8"
                onClick={() => onOpenChange(false)}
              >
                <X className="h-5 w-5 sm:h-4 sm:w-4" />
              </Button>
            </div>
          </div>
          {progress != null && (
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15 sm:mt-4 sm:h-1">
              <div
                className={cn("h-full rounded-full transition-all duration-300", graphite ? "bg-white" : "bg-emerald-400")}
                style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
              />
            </div>
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1">
          {sidebar ? (
            <aside
              className={cn(
                "hidden w-[260px] shrink-0 flex-col border-r md:flex",
                graphite ? "border-zinc-200/80 bg-zinc-50/80" : "border-slate-200 bg-slate-50",
              )}
            >
              {sidebar}
            </aside>
          ) : null}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
            {mobileNav ? <div className="min-w-0 shrink-0 overflow-x-auto border-b border-slate-200 md:hidden">{mobileNav}</div> : null}
            <div className={cn("min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [-webkit-overflow-scrolling:touch]", contentClassName)}>{children}</div>
            {footer ? (
              <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
                {footer}
              </div>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Navegação de etapas na sidebar clara */
export function LateralSheetStepNav({
  steps,
  currentIndex,
  onStepClick,
}: {
  steps: LateralSheetStep[];
  /** Índice da etapa ativa (0-based) */
  currentIndex: number;
  onStepClick?: (index: number) => void;
}) {
  return (
    <nav className="space-y-1 p-4 pt-2">
      {steps.map((step, index) => {
        const isActive = currentIndex === index;
        const isCompleted = currentIndex > index;
        const Icon = step.icon;
        return (
          <button
            key={String(step.id)}
            type="button"
            onClick={() => onStepClick?.(index)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
              isActive
                ? "bg-white shadow-sm ring-1 ring-slate-200"
                : "hover:bg-white/80",
              !onStepClick && "cursor-default"
            )}
          >
            <div
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                isActive ? "bg-sky-100 text-sky-700" : isCompleted ? "bg-emerald-100 text-emerald-700" : "bg-slate-200/80 text-slate-500"
              )}
            >
              {Icon ? <Icon className="h-4 w-4" /> : <span className="text-xs font-semibold">{index + 1}</span>}
            </div>
            <div className="min-w-0 flex-1">
              <p className={cn("font-medium truncate", isActive ? "text-slate-900" : "text-slate-700")}>{step.title}</p>
              {step.description ? (
                <p className="truncate text-xs text-slate-500">{step.description}</p>
              ) : null}
            </div>
          </button>
        );
      })}
    </nav>
  );
}

/** Card de resumo padrão da sidebar */
export function LateralSheetSummary({
  title = "Resumo",
  rows,
}: {
  title?: string;
  rows: { label: string; value: ReactNode; emphasis?: boolean }[];
}) {
  return (
    <div className="m-4 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
      <p className="mb-3 font-semibold uppercase tracking-wider text-slate-400">{title}</p>
      <div className="space-y-2.5">
        {rows.map((r, i) => (
          <div
            key={`${r.label}-${i}`}
            className={cn(
              "flex justify-between gap-2",
              i === rows.length - 1 && rows.length > 1 && "border-t border-slate-100 pt-2.5"
            )}
          >
            <span className="text-slate-500">{r.label}</span>
            <span className={cn("truncate pl-2 font-medium text-slate-800", r.emphasis && "font-semibold text-sky-600")}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
