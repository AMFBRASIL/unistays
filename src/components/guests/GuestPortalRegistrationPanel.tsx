import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BedDouble,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileSignature,
  FileText,
  Loader2,
  MailCheck,
  ScanFace,
  Send,
  Sun,
  Wallet,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { api, type DayUseBooking, type GuestPortalRegistration, type SignedContractDocument } from "@/lib/api";
import { cn } from "@/lib/utils";
import { SignedContractDialog } from "@/components/guest-portal/SignedContractDialog";
import { DAY_USE_STATUS, brl, formatVisitDate } from "@/components/guest-portal/DayUsePaymentCard";

const STAY_TYPE_LABEL: Record<string, string> = {
  apartment: "Locação de apartamento",
  day_use: "Day Use",
};

const TRAVEL_PURPOSE_LABEL: Record<string, string> = {
  leisure: "Lazer",
  family: "Família",
  business: "Trabalho",
  event: "Evento",
  health: "Saúde",
  other: "Outro",
};

export const REGISTRATION_STATUS_META: Record<
  GuestPortalRegistration["status"],
  { label: string; className: string; icon: typeof Clock3 }
> = {
  pending_review: { label: "Aguardando conferência", className: "bg-amber-100 text-amber-800 border-amber-200", icon: Clock3 },
  approved: { label: "Documentos conferidos", className: "bg-emerald-100 text-emerald-800 border-emerald-200", icon: CheckCircle2 },
  rejected: { label: "Recusado — reenviar", className: "bg-red-100 text-red-800 border-red-200", icon: XCircle },
};

const fmtDateTime = (value: string | null) => {
  if (!value) return "—";
  const iso = /Z|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value.replace(" ", "T")}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

function DocThumb({ url, label }: { url: string | null; label: string }) {
  if (!url) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-[11px] text-slate-400">
        {label}: não enviado
      </div>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative block overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
    >
      <img src={url} alt={label} className="aspect-[4/3] w-full object-cover transition-transform group-hover:scale-105" />
      <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-[11px] font-medium text-white">
        {label}
        <ExternalLink className="h-3 w-3" />
      </span>
    </a>
  );
}

interface Props {
  guestId: number;
  onLinkUnit?: () => void;
  onStatusChange?: (registration: GuestPortalRegistration | null) => void;
}

/** Cadastro feito pelo hóspede no portal: documentos, selfie e conferência pela equipe. */
export function GuestPortalRegistrationPanel({ guestId, onLinkUnit, onStatusChange }: Props) {
  const [registration, setRegistration] = useState<GuestPortalRegistration | null | undefined>(undefined);
  const [saving, setSaving] = useState<null | "approved" | "rejected">(null);
  const [rejecting, setRejecting] = useState(false);
  const [notes, setNotes] = useState("");
  const [dayUses, setDayUses] = useState<DayUseBooking[]>([]);
  const [dayUseAction, setDayUseAction] = useState<string | null>(null);
  const [contractBusy, setContractBusy] = useState<null | "open" | "resend">(null);
  const [contractDoc, setContractDoc] = useState<SignedContractDocument | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    setRegistration(undefined);
    setDayUses([]);
    api
      .getGuestPortalRegistration(guestId)
      .then((res) => {
        if (cancelled) return;
        const reg = res.success ? res.data?.registration ?? null : null;
        setRegistration(reg);
        onStatusChange?.(reg);
      })
      .catch(() => !cancelled && setRegistration(null));
    api
      .listDayUseBookings({ guestId })
      .then((res) => !cancelled && res.success && setDayUses(res.data?.bookings ?? []))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestId]);

  if (registration === undefined) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 p-4 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verificando cadastro pelo portal…
      </div>
    );
  }
  if (!registration) return null;

  const meta = REGISTRATION_STATUS_META[registration.status];
  const StatusIcon = meta.icon;

  const dayUseCommand = async (booking: DayUseBooking, action: "paid" | "cancel") => {
    if (action === "cancel" && !window.confirm(`Cancelar o Day Use ${booking.bookingNumber}?${booking.status === "paid" ? " O estorno do PIX deve ser feito manualmente." : ""}`)) {
      return;
    }
    setDayUseAction(`${action}-${booking.id}`);
    try {
      const res = action === "paid" ? await api.markDayUseBookingPaid(booking.id) : await api.cancelDayUseBooking(booking.id);
      if (!res.success || !res.data) throw new Error(res.error?.message || "Falha ao atualizar o Day Use");
      setDayUses((prev) => prev.map((b) => (b.id === booking.id ? res.data!.booking : b)));
      toast.success(action === "paid" ? "Pagamento confirmado e lançado no financeiro" : "Day Use cancelado");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao atualizar o Day Use");
    } finally {
      setDayUseAction(null);
    }
  };

  const openContract = async () => {
    setContractBusy("open");
    try {
      const res = await api.getGuestSignedContract(guestId);
      if (!res.success || !res.data) throw new Error(res.error?.message || "Contrato não encontrado");
      setContractDoc(res.data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao abrir o contrato");
    } finally {
      setContractBusy(null);
    }
  };

  const resendEmails = async () => {
    setContractBusy("resend");
    try {
      const res = await api.resendGuestRegistrationEmails(guestId);
      if (!res.success || !res.data) throw new Error(res.error?.message || "Falha ao reenviar");
      if (res.data.registration) setRegistration(res.data.registration);
      toast.success(`E-mail enviado para ${res.data.sentTo.join(" e ")}`);
      if (res.data.errors.length) toast.error(res.data.errors.join(" · "));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao reenviar");
    } finally {
      setContractBusy(null);
    }
  };

  const review = async (status: "approved" | "rejected") => {
    if (status === "rejected" && !notes.trim()) {
      toast.error("Informe o motivo para o hóspede reenviar");
      return;
    }
    setSaving(status);
    try {
      const res = await api.reviewGuestPortalRegistration(guestId, {
        status,
        reviewNotes: status === "rejected" ? notes.trim() : undefined,
      });
      if (!res.success) throw new Error(res.error?.message || "Falha ao salvar");
      const reg = res.data?.registration ?? null;
      setRegistration(reg);
      onStatusChange?.(reg);
      void queryClient.invalidateQueries({ queryKey: ["guest-portal-registrations"] });
      setRejecting(false);
      setNotes("");
      toast.success(status === "approved" ? "Documentos conferidos" : "Hóspede verá o pedido de reenvio no portal");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao salvar");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
            <ScanFace className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Cadastro pelo portal</h3>
            <p className="text-[11px] text-slate-500">
              {registration.stayType ? `${STAY_TYPE_LABEL[registration.stayType]} · ` : ""}Enviado em{" "}
              {fmtDateTime(registration.createdAt)}
            </p>
          </div>
        </div>
        <Badge variant="outline" className={cn("gap-1", meta.className)}>
          <StatusIcon className="h-3.5 w-3.5" />
          {meta.label}
        </Badge>
      </div>

      <div className="space-y-4 p-4">
        <div className="grid grid-cols-3 gap-2">
          <DocThumb url={registration.documentFrontUrl} label="Frente" />
          <DocThumb url={registration.documentBackUrl} label="Verso" />
          <DocThumb url={registration.selfieUrl} label="Selfie" />
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div>
            <dt className="text-[11px] text-slate-500">Estadia</dt>
            <dd className="font-medium">{STAY_TYPE_LABEL[registration.stayType || ""] || "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">RG</dt>
            <dd className="font-medium">
              {registration.rgNumber
                ? `${registration.rgNumber}${registration.rgIssuer ? ` ${registration.rgIssuer}` : ""}${registration.rgState ? `/${registration.rgState}` : ""}`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Motivo da viagem</dt>
            <dd className="font-medium">{TRAVEL_PURPOSE_LABEL[registration.travelPurpose || ""] || "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Consentimento LGPD</dt>
            <dd className="font-medium">{fmtDateTime(registration.consentAt)}</dd>
          </div>
          {registration.reviewedAt && (
            <div>
              <dt className="text-[11px] text-slate-500">Conferido por</dt>
              <dd className="font-medium">
                {registration.reviewedByName || "Equipe"} · {fmtDateTime(registration.reviewedAt)}
              </dd>
            </div>
          )}
        </dl>
        {registration.status === "rejected" && registration.reviewNotes && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800">Motivo: {registration.reviewNotes}</p>
        )}

        {registration.contract ? (
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-start gap-3">
              {registration.contract.signatureUrl ? (
                <img
                  src={registration.contract.signatureUrl}
                  alt="Assinatura do hóspede"
                  className="h-14 w-28 shrink-0 rounded-lg border border-slate-200 bg-white object-contain"
                />
              ) : (
                <div className="flex h-14 w-28 shrink-0 items-center justify-center rounded-lg bg-slate-50">
                  <FileSignature className="h-5 w-5 text-slate-400" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">Contrato assinado</p>
                <p className="text-xs text-slate-500">
                  {registration.contract.signerName || "Hóspede"} · {fmtDateTime(registration.contract.signedAt)}
                </p>
                {registration.contract.emailsSentAt ? (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-700">
                    <MailCheck className="h-3 w-3" /> Cópia por e-mail enviada em {fmtDateTime(registration.contract.emailsSentAt)}
                  </p>
                ) : null}
                {registration.contract.emailError ? (
                  <p className="mt-0.5 break-words text-[11px] text-red-700">Falha no e-mail: {registration.contract.emailError}</p>
                ) : null}
                {!registration.contract.emailsSentAt && !registration.contract.emailError ? (
                  <p className="mt-0.5 text-[11px] text-slate-500">E-mails em envio…</p>
                ) : null}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-8 gap-1.5" disabled={contractBusy !== null} onClick={() => void openContract()}>
                {contractBusy === "open" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                Ver contrato
              </Button>
              <Button size="sm" variant="ghost" className="h-8 gap-1.5" disabled={contractBusy !== null} onClick={() => void resendEmails()}>
                {contractBusy === "resend" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Reenviar e-mails
              </Button>
            </div>
            <SignedContractDialog document={contractDoc} onClose={() => setContractDoc(null)} />
          </div>
        ) : (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Sem contrato assinado (cadastro feito antes da assinatura digital).
          </p>
        )}

        {dayUses.length > 0 && (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Sun className="h-3.5 w-3.5 text-amber-500" /> Day Use
            </p>
            {dayUses.map((b) => {
              const st = DAY_USE_STATUS[b.status];
              const busy = dayUseAction?.endsWith(`-${b.id}`);
              return (
                <div key={b.id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {b.packageName} · {formatVisitDate(b.visitDate, { weekday: "short", day: "2-digit", month: "2-digit" })}
                      </p>
                      <p className="text-xs text-slate-500">
                        {b.bookingNumber} · {b.adults} adulto(s){b.children ? ` + ${b.children} criança(s)` : ""} ·{" "}
                        <strong className="text-slate-800">{brl(b.total)}</strong>
                        {b.pixProvider ? ` · PIX ${b.pixProvider === "efi" ? "Efí" : "estático"}` : ""}
                      </p>
                      {b.status === "paid" && b.paidAt ? (
                        <p className="text-[11px] text-emerald-700">
                          Pago em {fmtDateTime(b.paidAt)}
                          {b.confirmedByName ? ` · confirmado por ${b.confirmedByName}` : " · confirmação automática"}
                        </p>
                      ) : null}
                    </div>
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", st.cls)}>{st.label}</span>
                  </div>
                  {b.status !== "cancelled" && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(b.status === "pending_payment" || b.status === "pay_on_arrival") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5 border-emerald-200 text-emerald-700"
                          disabled={busy}
                          onClick={() => void dayUseCommand(b, "paid")}
                        >
                          {dayUseAction === `paid-${b.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
                          Confirmar pagamento
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5 text-red-600 hover:bg-red-50"
                        disabled={busy}
                        onClick={() => void dayUseCommand(b, "cancel")}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancelar
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {rejecting && (
          <Textarea
            autoFocus
            rows={2}
            placeholder="Ex.: foto do verso ilegível, envie novamente com mais luz"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        )}

        <div className="flex flex-wrap gap-2">
          {registration.status !== "approved" && !rejecting && (
            <Button
              size="sm"
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
              disabled={!!saving}
              onClick={() => review("approved")}
            >
              {saving === "approved" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Aprovar documentos
            </Button>
          )}
          {rejecting ? (
            <>
              <Button size="sm" variant="destructive" className="gap-1.5" disabled={!!saving} onClick={() => review("rejected")}>
                {saving === "rejected" ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                Pedir reenvio
              </Button>
              <Button size="sm" variant="ghost" disabled={!!saving} onClick={() => setRejecting(false)}>
                Cancelar
              </Button>
            </>
          ) : (
            registration.status !== "rejected" && (
              <Button size="sm" variant="outline" className="gap-1.5" disabled={!!saving} onClick={() => setRejecting(true)}>
                <XCircle className="h-4 w-4" />
                Recusar
              </Button>
            )
          )}
          {onLinkUnit && !rejecting && registration.stayType !== "day_use" && (
            <Button size="sm" variant="outline" className="ml-auto gap-1.5" onClick={onLinkUnit}>
              <BedDouble className="h-4 w-4" />
              Vincular acomodação
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
