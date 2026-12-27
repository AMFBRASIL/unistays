import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Copy, Loader2, QrCode, RefreshCw, Sun, Users, Wallet, XCircle } from "lucide-react";
import { api, type DayUseBooking, type DayUsePix } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const POLL_MS = 6000;

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function formatVisitDate(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "2-digit", month: "long" }) {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const text = d.toLocaleDateString("pt-BR", opts);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const DAY_USE_STATUS: Record<DayUseBooking["status"], { label: string; cls: string }> = {
  pending_payment: { label: "Aguardando PIX", cls: "bg-amber-100 text-amber-800" },
  paid: { label: "Pago", cls: "bg-emerald-100 text-emerald-800" },
  pay_on_arrival: { label: "Pagar na chegada", cls: "bg-sky-100 text-sky-800" },
  cancelled: { label: "Cancelado", cls: "bg-slate-200 text-slate-600" },
};

interface Props {
  booking: DayUseBooking;
  pix?: DayUsePix | null;
  pixError?: string | null;
  /** Começa recolhido (só resumo) — usado na lista do portal. */
  compact?: boolean;
  onStatusChange?: (booking: DayUseBooking) => void;
}

export function DayUsePaymentCard({ booking: initialBooking, pix: initialPix = null, pixError, compact = false, onStatusChange }: Props) {
  const { toast } = useToast();
  const [booking, setBooking] = useState(initialBooking);
  const [pix, setPix] = useState<DayUsePix | null>(initialPix);
  const [error, setError] = useState<string | null>(pixError ?? null);
  const [expanded, setExpanded] = useState(!compact);
  const [loadingPix, setLoadingPix] = useState(false);
  const notifiedRef = useRef(false);

  const pending = booking.status === "pending_payment";

  const refresh = useCallback(
    async (silent = true) => {
      if (!silent) setLoadingPix(true);
      try {
        const res = await api.getMyDayUsePayment(booking.uuid);
        if (res.success && res.data) {
          setBooking(res.data.booking);
          if (res.data.pix) setPix(res.data.pix);
          setError(null);
          if (res.data.booking.status !== booking.status) onStatusChange?.(res.data.booking);
        } else if (!silent) {
          setError(res.error?.message || "Não foi possível gerar o PIX agora");
        }
      } finally {
        if (!silent) setLoadingPix(false);
      }
    },
    [booking.uuid, booking.status, onStatusChange],
  );

  useEffect(() => {
    if (!pending || !expanded) return;
    if (!pix && !error) void refresh(false);
    const timer = setInterval(() => void refresh(true), POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, expanded]);

  useEffect(() => {
    if (booking.status === "paid" && initialBooking.status === "pending_payment" && !notifiedRef.current) {
      notifiedRef.current = true;
      toast({ title: "Pagamento confirmado!", description: "Seu Day Use está garantido." });
    }
  }, [booking.status, initialBooking.status, toast]);

  const copy = async () => {
    if (!pix) return;
    try {
      await navigator.clipboard.writeText(pix.brCode);
      toast({ title: "Código PIX copiado", description: "Cole no app do seu banco em PIX Copia e Cola." });
    } catch {
      toast({ title: "Não foi possível copiar", description: "Selecione o código e copie manualmente.", variant: "destructive" });
    }
  };

  const status = DAY_USE_STATUS[booking.status];
  const people = `${booking.adults} adulto${booking.adults > 1 ? "s" : ""}${
    booking.children ? ` + ${booking.children} criança${booking.children > 1 ? "s" : ""}` : ""
  }`;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-start gap-3 p-4 text-left"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white">
          <Sun className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-slate-900">{booking.packageName}</p>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", status.cls)}>{status.label}</span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-600">
            <CalendarDays className="h-3.5 w-3.5" /> {formatVisitDate(booking.visitDate)}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Users className="h-3.5 w-3.5" /> {people} · <strong className="text-slate-800">{brl(booking.total)}</strong>
          </p>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 px-4 pb-4 pt-3">
          {booking.status === "paid" && (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Pagamento confirmado</p>
                <p className="text-emerald-800/80">Apresente seu documento na portaria no dia do Day Use. Código {booking.bookingNumber}.</p>
              </div>
            </div>
          )}

          {booking.status === "pay_on_arrival" && (
            <div className="flex items-center gap-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
              <Wallet className="h-6 w-6 shrink-0 text-sky-600" />
              <p>
                Reserva registrada. Pague <strong>{brl(booking.total)}</strong> na chegada. Código {booking.bookingNumber}.
              </p>
            </div>
          )}

          {booking.status === "cancelled" && (
            <div className="flex items-center gap-3 rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
              <XCircle className="h-6 w-6 shrink-0 text-slate-500" />
              <p>Este Day Use foi cancelado. Fale com a recepção se tiver dúvidas.</p>
            </div>
          )}

          {pending && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-slate-900 px-4 py-3 text-white">
                <span className="text-sm text-slate-300">Total a pagar</span>
                <span className="text-xl font-bold">{brl(booking.total)}</span>
              </div>

              {pix ? (
                <>
                  <div className="flex flex-col items-center rounded-2xl border border-slate-200 p-4">
                    <img src={pix.qrCodeDataUrl} alt="QR Code PIX" className="h-56 w-56 max-w-full" />
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                      <QrCode className="h-3.5 w-3.5" /> Escaneie no app do banco ou use o Copia e Cola
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copy()}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 text-base font-semibold text-white active:bg-teal-800"
                  >
                    <Copy className="h-4 w-4" /> Copiar código PIX
                  </button>
                  <p className="break-all rounded-lg bg-slate-50 p-2 font-mono text-[10px] leading-4 text-slate-500">{pix.brCode}</p>
                  <div className="flex items-center justify-center gap-2 text-sm text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                    {pix.provider === "efi"
                      ? "Aguardando pagamento — confirmamos automaticamente"
                      : "Após pagar, a recepção confirma o pagamento"}
                  </div>
                  {pix.expiresAt ? (
                    <p className="text-center text-[11px] text-slate-400">
                      PIX válido até {new Date(pix.expiresAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <p>{error || "Gerando o PIX…"}</p>
                  <button
                    type="button"
                    disabled={loadingPix}
                    onClick={() => void refresh(false)}
                    className="mt-2 inline-flex h-10 items-center gap-2 rounded-lg bg-amber-600 px-4 font-semibold text-white disabled:opacity-60"
                  >
                    {loadingPix ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    Gerar PIX
                  </button>
                </div>
              )}
            </div>
          )}

          {booking.lines.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-slate-500">Ver detalhes do valor</summary>
              <div className="mt-2 space-y-1.5">
                {booking.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-3 text-xs">
                    <span className="text-slate-600">
                      {l.label}
                      {l.detail ? <span className="block text-[11px] text-slate-400">{l.detail}</span> : null}
                    </span>
                    <span className="shrink-0 font-medium text-slate-800">{brl(l.amount)}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
