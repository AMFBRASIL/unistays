import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, Clock3, FileSignature, Loader2, ScanFace, ShieldCheck } from "lucide-react";
import { api, type DayUseBooking, type GuestPortalRegistration, type SignedContractDocument } from "@/lib/api";
import { DayUsePaymentCard } from "@/components/guest-portal/DayUsePaymentCard";
import { SignedContractDialog } from "@/components/guest-portal/SignedContractDialog";

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Status do cadastro feito pelo portal (documentos + selfie), Day Use contratado e atalho para completar. */
export function GuestRegistrationStatusCard({ hasReservations }: { hasReservations: boolean }) {
  const [registration, setRegistration] = useState<GuestPortalRegistration | null | undefined>(undefined);
  const [dayUses, setDayUses] = useState<DayUseBooking[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .getGuestRegistration()
      .then((res) => {
        if (!cancelled) setRegistration(res.success ? res.data?.registration ?? null : null);
      })
      .catch(() => !cancelled && setRegistration(null));
    api
      .getMyDayUseBookings()
      .then((res) => {
        if (cancelled || !res.success || !res.data) return;
        const today = todayIso();
        setDayUses(
          res.data.bookings
            .filter((b) => b.status === "pending_payment" || (b.status !== "cancelled" && b.visitDate >= today))
            .slice(0, 3),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (registration === undefined) return null;

  return (
    <>
      <RegistrationBanner registration={registration} hasReservations={hasReservations} />
      {dayUses.length > 0 && (
        <div className="space-y-3">
          <p className="px-1 text-sm font-semibold text-slate-700">Meu Day Use</p>
          {dayUses.map((b) => (
            <DayUsePaymentCard key={b.uuid} booking={b} compact={b.status !== "pending_payment"} />
          ))}
        </div>
      )}
    </>
  );
}

function RegistrationBanner({
  registration,
  hasReservations,
}: {
  registration: GuestPortalRegistration | null;
  hasReservations: boolean;
}) {
  if (registration?.status === "approved" && hasReservations) return null;

  if (!registration) {
    return (
      <div className="flex flex-col gap-4 rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 to-cyan-50 p-5 sm:flex-row sm:items-center">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
          <ScanFace className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">Complete seu cadastro</p>
          <p className="text-sm text-slate-600">
            Envie a foto do documento e uma selfie pelo celular para agilizar seu check-in.
          </p>
        </div>
        <Link
          to="/guest-portal/cadastro"
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
        >
          Completar agora
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  if (registration.status === "rejected") {
    return (
      <div className="flex flex-col gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 sm:flex-row sm:items-center">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-red-900">Precisamos que você reenvie os documentos</p>
          <p className="text-sm text-red-800">{registration.reviewNotes || "Alguma foto ficou ilegível."}</p>
        </div>
        <Link
          to="/guest-portal/cadastro"
          className="flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700"
        >
          Reenviar
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const approved = registration.status === "approved";
  const dayUse = registration.stayType === "day_use";
  const text = approved
    ? dayUse
      ? "Seus documentos foram conferidos. É só apresentar o documento original na portaria no dia do Day Use."
      : "Seus documentos foram conferidos. Assim que sua acomodação for vinculada, ela aparece aqui."
    : dayUse
      ? "Nossa equipe está conferindo seus documentos."
      : "Nossa equipe está conferindo seus documentos e vai vincular sua acomodação ao seu cadastro.";
  return (
    <div
      className={
        approved
          ? "flex items-start gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5"
          : "flex items-start gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5"
      }
    >
      <div
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white ${approved ? "bg-emerald-600" : "bg-amber-500"}`}
      >
        {approved ? <ShieldCheck className="h-6 w-6" /> : <Clock3 className="h-6 w-6" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900">{approved ? "Cadastro conferido" : "Cadastro recebido — em análise"}</p>
        <p className="text-sm text-slate-600">{text}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <Link to="/guest-portal/cadastro" className="text-sm font-medium text-teal-700 hover:underline">
            Ver ou atualizar meus dados
          </Link>
          {registration.contract && <MyContractLink />}
        </div>
      </div>
    </div>
  );
}

function MyContractLink() {
  const [loading, setLoading] = useState(false);
  const [doc, setDoc] = useState<SignedContractDocument | null>(null);
  const open = async () => {
    setLoading(true);
    try {
      const res = await api.getMySignedContract();
      if (res.success && res.data) setDoc(res.data);
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => void open()}
        disabled={loading}
        className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:underline disabled:opacity-60"
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSignature className="h-3.5 w-3.5" />}
        Ver meu contrato
      </button>
      <SignedContractDialog document={doc} onClose={() => setDoc(null)} />
    </>
  );
}
