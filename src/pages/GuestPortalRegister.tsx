import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BedDouble,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  FileSignature,
  IdCard,
  Info,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Plus,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Star,
  Sun,
  TriangleAlert,
  User,
} from "lucide-react";
import {
  api,
  type DayUsePackage,
  type DayUsePublicOffer,
  type DayUseQuote,
  type DayUseSignupResult,
  type GuestRegistrationContract,
} from "@/lib/api";
import { DayUsePaymentCard, brl, formatVisitDate } from "@/components/guest-portal/DayUsePaymentCard";
import { useGuestAuth } from "@/contexts/GuestAuthContext";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { PORTAL_BRAND } from "@/components/guest-portal/portalBrand";
import { PhotoCapture, dataUrlToFile } from "@/components/guest-portal/PhotoCapture";
import { SignaturePad } from "@/components/guest-portal/SignaturePad";

const DRAFT_KEY = "guest_portal_cadastro_draft";

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

const GENDERS = [
  { value: "female", label: "Feminino" },
  { value: "male", label: "Masculino" },
  { value: "other", label: "Outro" },
  { value: "prefer_not_to_say", label: "Prefiro não dizer" },
];

const TRAVEL_PURPOSES = [
  { value: "leisure", label: "Lazer" },
  { value: "family", label: "Família" },
  { value: "business", label: "Trabalho" },
  { value: "event", label: "Evento" },
  { value: "health", label: "Saúde" },
  { value: "other", label: "Outro" },
];

type StayType = "" | "apartment" | "day_use";

interface FormState {
  stayType: StayType;
  dayUseDate: string;
  dayUsePackageId: number;
  dayUseAdults: number;
  dayUseChildren: number;
  dayUseFeeIds: number[];
  firstName: string;
  lastName: string;
  birthDate: string;
  gender: string;
  isForeign: boolean;
  nationality: string;
  documentNumber: string;
  rgNumber: string;
  rgIssuer: string;
  rgState: string;
  occupation: string;
  email: string;
  phone: string;
  zipCode: string;
  /** Endereço digitado à mão (sem CEP, CEP não encontrado ou CEP sem rua). */
  addressManual: boolean;
  address: string;
  addressNumber: string;
  addressComplement: string;
  addressNeighborhood: string;
  city: string;
  state: string;
  country: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string;
  travelPurpose: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
  marketingConsent: boolean;
  contractAccepted: boolean;
}

interface Photos {
  documentFront: string | null;
  documentBack: string | null;
  selfie: string | null;
}

const EMPTY_FORM: FormState = {
  stayType: "",
  dayUseDate: "",
  dayUsePackageId: 0,
  dayUseAdults: 1,
  dayUseChildren: 0,
  dayUseFeeIds: [],
  firstName: "",
  lastName: "",
  birthDate: "",
  gender: "",
  isForeign: false,
  nationality: "Brasil",
  documentNumber: "",
  rgNumber: "",
  rgIssuer: "SSP",
  rgState: "",
  occupation: "",
  email: "",
  phone: "",
  zipCode: "",
  addressManual: false,
  address: "",
  addressNumber: "",
  addressComplement: "",
  addressNeighborhood: "",
  city: "",
  state: "",
  country: "Brasil",
  emergencyContactName: "",
  emergencyContactPhone: "",
  emergencyContactRelation: "",
  travelPurpose: "",
  password: "",
  confirmPassword: "",
  acceptTerms: false,
  marketingConsent: false,
  contractAccepted: false,
};

const STEPS = [
  { key: "stay", title: "Estadia", icon: Sun },
  { key: "personal", title: "Seus dados", icon: User },
  { key: "contact", title: "Contato e endereço", icon: MapPin },
  { key: "documents", title: "Documento e selfie", icon: ScanFace },
  { key: "access", title: "Acesso", icon: Lock },
  { key: "contract", title: "Contrato e assinatura", icon: FileSignature },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

interface DayUseState {
  offer: DayUsePublicOffer | null;
  quote: DayUseQuote | null;
  quoteError: string | null;
  quoteLoading: boolean;
}

const onlyDigits = (v: string) => v.replace(/\D/g, "");

function maskCpf(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function maskCep(v: string) {
  const d = onlyDigits(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

function isValidCpf(value: string) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

function ageFrom(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const birth = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
  return age;
}

function toIsoDate(value: unknown): string {
  if (!value) return "";
  const s = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "";
}

type Errors = Partial<Record<keyof FormState | keyof Photos | "signature", string>>;

interface ContractState {
  loaded: boolean;
  signature: string | null;
}

function validateStep(
  step: StepKey,
  f: FormState,
  p: Photos,
  requirePassword: boolean,
  dayUse: DayUseState,
  contract: ContractState,
): Errors {
  const e: Errors = {};
  if (step === "stay") {
    if (!f.stayType) e.stayType = "Escolha o tipo de estadia";
    if (f.stayType === "day_use") {
      if (!dayUse.offer?.available) e.stayType = "Day Use indisponível no momento";
      else if (!f.dayUseDate) e.dayUseDate = "Escolha a data";
      else if (!f.dayUsePackageId) e.dayUsePackageId = "Escolha um pacote";
      else if (f.dayUseAdults < 1) e.dayUseAdults = "Pelo menos 1 adulto";
      else if (dayUse.quoteError) e.dayUsePackageId = dayUse.quoteError;
      else if (dayUse.quoteLoading || !dayUse.quote) e.dayUsePackageId = "Aguarde o cálculo do valor";
    }
  }
  if (step === "personal") {
    if (f.firstName.trim().length < 2) e.firstName = "Informe seu nome";
    if (f.lastName.trim().length < 2) e.lastName = "Informe seu sobrenome";
    const age = ageFrom(f.birthDate);
    if (age === null || age > 120) e.birthDate = "Data inválida";
    else if (age < 18) e.birthDate = "O titular precisa ter 18 anos ou mais";
    if (f.isForeign) {
      if (f.nationality.trim().length < 3) e.nationality = "Informe sua nacionalidade";
      if (f.documentNumber.trim().length < 5) e.documentNumber = "Informe o número do passaporte";
    } else if (!isValidCpf(f.documentNumber)) {
      e.documentNumber = "CPF inválido";
    }
  }
  if (step === "contact") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = "E-mail inválido";
    if (onlyDigits(f.phone).length < 10) e.phone = "Celular com DDD";
    if (f.isForeign) {
      if (!f.city.trim()) e.city = "Informe a cidade";
    } else {
      const cep = onlyDigits(f.zipCode);
      if (f.addressManual) {
        if (cep && cep.length !== 8) e.zipCode = "CEP incompleto";
        if (!f.address.trim()) e.address = "Informe a rua";
        if (!f.city.trim()) e.city = "Informe a cidade";
        if (!f.state) e.state = "UF";
      } else if (cep.length !== 8) {
        e.zipCode = "Informe o CEP";
      } else if (!f.address.trim() || !f.city.trim() || !f.state) {
        e.zipCode = "Aguarde a busca do CEP ou toque em “Não sei meu CEP”";
      }
      if ((f.addressManual || !e.zipCode) && !f.addressNumber.trim()) e.addressNumber = "Informe o número";
    }
    const emergencyPhone = onlyDigits(f.emergencyContactPhone);
    if (emergencyPhone && emergencyPhone.length < 10) e.emergencyContactPhone = "Telefone com DDD";
  }
  if (step === "documents") {
    if (!p.documentFront) e.documentFront = "Fotografe a frente do documento";
    if (!f.isForeign && !p.documentBack) e.documentBack = "Fotografe o verso do documento";
    if (!p.selfie) e.selfie = "Tire uma selfie";
  }
  if (step === "access") {
    if (requirePassword || f.password) {
      if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) {
        e.password = "Mínimo 8 caracteres, com letras e números";
      }
      if (f.password !== f.confirmPassword) e.confirmPassword = "As senhas não conferem";
    }
    if (!f.acceptTerms) e.acceptTerms = "Necessário para concluir o cadastro";
  }
  if (step === "contract") {
    if (!contract.loaded) e.contractAccepted = "Aguarde o contrato carregar";
    else if (!contract.signature) e.signature = "Assine no campo de assinatura";
    else if (!f.contractAccepted) e.contractAccepted = "Confirme que leu e aceita o contrato";
  }
  return e;
}

function Field({
  label,
  error,
  children,
  className,
  htmlFor,
  optional,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
  optional?: boolean;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-[13px] font-medium text-slate-700">
        {label}
        {optional && <span className="ml-1 font-normal text-slate-400">(opcional)</span>}
      </Label>
      {children}
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

function OptionalSection({
  title,
  subtitle,
  icon: Icon,
  defaultOpen = false,
  forceOpen = false,
  children,
}: {
  title: string;
  subtitle: string;
  icon: React.ElementType;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const expanded = open || forceOpen;
  return (
    <section className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/60">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setOpen(!expanded)}
        className="flex w-full items-center gap-3 p-4 text-left sm:p-5"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">
            {title} <span className="text-xs font-normal text-slate-400">(opcional)</span>
          </span>
          <span className="block text-xs text-slate-500">{subtitle}</span>
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-slate-400 transition-transform", expanded && "rotate-180")} />
      </button>
      {expanded && <div className="space-y-4 border-t border-slate-100 p-4 sm:p-5">{children}</div>}
    </section>
  );
}

const inputCls = (error?: string) =>
  cn("h-12 rounded-xl text-base bg-white", error && "border-red-400 focus-visible:ring-red-300");

function ChipGroup({
  options,
  value,
  onChange,
  columns = 2,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  columns?: 2 | 3;
}) {
  return (
    <div className={cn("grid gap-2", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value === value ? "" : o.value)}
          className={cn(
            "min-h-11 rounded-xl border px-2 py-2 text-sm font-medium transition-colors",
            value === o.value
              ? "border-teal-600 bg-teal-50 text-teal-800 ring-1 ring-teal-600"
              : "border-slate-200 bg-white text-slate-700 active:bg-slate-100",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const PROCESSING_MESSAGES = [
  "Enviando suas fotos com segurança…",
  "Conferindo seus dados…",
  "Registrando o contrato assinado…",
  "Preparando a cópia para o seu e-mail…",
];

function ProcessingModal({ email, dayUse }: { email: string; dayUse: boolean }) {
  const [index, setIndex] = useState(0);
  const messages = dayUse ? [...PROCESSING_MESSAGES, "Gerando o pagamento do Day Use…"] : PROCESSING_MESSAGES;

  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => Math.min(i + 1, messages.length - 1)), 2200);
    return () => clearInterval(timer);
  }, [messages.length]);

  useEffect(() => {
    const prevent = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, []);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="processing-title"
      aria-describedby="processing-status"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-4 backdrop-blur-sm sm:items-center"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
        <div className="relative mx-auto h-16 w-16">
          <div className="absolute inset-0 rounded-full border-4 border-teal-100" />
          <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-teal-600" />
          <FileSignature className="absolute inset-0 m-auto h-6 w-6 text-teal-700" />
        </div>
        <h2 id="processing-title" className="mt-4 text-lg font-semibold text-slate-900">
          Processando seu cadastro
        </h2>
        <p id="processing-status" aria-live="polite" className="mt-1 min-h-[1.5rem] text-sm font-medium text-teal-700">
          {messages[index]}
        </p>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-teal-600 transition-all duration-700"
            style={{ width: `${Math.round(((index + 1) / (messages.length + 1)) * 100)}%` }}
          />
        </div>
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          Isso leva alguns segundos. Não feche nem atualize esta página.
          {email ? (
            <>
              {" "}
              Ao terminar, enviamos a cópia do contrato para{" "}
              <strong className="text-slate-700 [overflow-wrap:anywhere]">{email}</strong>.
            </>
          ) : null}
        </p>
      </div>
    </div>
  );
}

function packagePeopleLimits(pkg: DayUsePackage | undefined, maxPerBooking: number) {
  const max = Math.max(1, Math.min(maxPerBooking, pkg?.maxPeople ?? maxPerBooking));
  return { min: Math.min(Math.max(1, pkg?.minPeople ?? 1), max), max };
}

function packageFits(pkg: DayUsePackage, people: number, maxPerBooking: number) {
  const { min, max } = packagePeopleLimits(pkg, maxPerBooking);
  return people >= min && people <= max;
}

/** Ajusta adultos e crianças ao mínimo e máximo de pessoas do pacote (sobra sai primeiro das crianças). */
function fitPartyToPackage(pkg: DayUsePackage | undefined, adults: number, children: number, maxPerBooking: number) {
  const { min, max } = packagePeopleLimits(pkg, maxPerBooking);
  let a = Math.max(1, adults);
  let c = Math.max(0, children);
  if (a + c > max) c = Math.max(0, max - a);
  if (a + c > max) a = Math.max(1, max - c);
  if (a + c < min) a = min - c;
  return { adults: a, children: c };
}

function Counter({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
      <div>
        <p className="text-sm font-medium text-slate-800">{label}</p>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={`Menos ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 text-slate-700 active:bg-slate-100 disabled:opacity-30"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-6 text-center text-lg font-semibold tabular-nums text-slate-900">{value}</span>
        <button
          type="button"
          aria-label={`Mais ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-teal-600 text-teal-700 active:bg-teal-50 disabled:opacity-30"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export default function GuestPortalRegister() {
  const { guestUser, isLoading: authLoading, startSession, refreshGuestUser } = useGuestAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [photos, setPhotos] = useState<Photos>({ documentFront: null, documentBack: null, selfie: null });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [done, setDone] = useState<null | { name: string; email: string; dayUse: DayUseSignupResult | null }>(null);
  const [conflict, setConflict] = useState<null | { message: string; code?: string }>(null);
  const [hydrated, setHydrated] = useState(false);
  const [offer, setOffer] = useState<DayUsePublicOffer | null>(null);
  const [offerLoading, setOfferLoading] = useState(true);
  const [quote, setQuote] = useState<DayUseQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [contract, setContract] = useState<GuestRegistrationContract | null>(null);
  const [contractError, setContractError] = useState<string | null>(null);
  const [contractReload, setContractReload] = useState(0);
  const [signature, setSignature] = useState<string | null>(null);
  const [showFullContract, setShowFullContract] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const isCompleting = Boolean(guestUser) && !done;
  const stepKey: StepKey = STEPS[step].key;
  const dayUseState: DayUseState = { offer, quote, quoteError, quoteLoading };
  const contractState: ContractState = { loaded: Boolean(contract), signature };
  const cepResolved =
    !form.isForeign &&
    !form.addressManual &&
    onlyDigits(form.zipCode).length === 8 &&
    Boolean(form.address.trim() && form.city.trim() && form.state);
  const noAddressNumber = form.addressNumber.trim().toUpperCase() === "S/N";

  const contractStayType = form.stayType === "day_use" ? "day_use" : "apartment";
  useEffect(() => {
    let cancelled = false;
    setContract(null);
    setContractError(null);
    setSignature(null);
    setForm((prev) => (prev.contractAccepted ? { ...prev, contractAccepted: false } : prev));
    api
      .getRegistrationContract(contractStayType)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data) setContract(res.data);
        else setContractError(res.error?.message || "Não foi possível carregar o contrato");
      })
      .catch(() => !cancelled && setContractError("Não foi possível carregar o contrato"));
    return () => {
      cancelled = true;
    };
  }, [contractStayType, contractReload]);

  useEffect(() => {
    api
      .getDayUseOffer(PORTAL_BRAND.propertyId)
      .then((res) => setOffer(res.success && res.data ? res.data : null))
      .catch(() => setOffer(null))
      .finally(() => setOfferLoading(false));
  }, []);

  useEffect(() => {
    if (form.stayType !== "day_use" || !offer?.settings) return;
    const pkg = offer.packages.find((p) => p.id === form.dayUsePackageId);
    if (!pkg) return;
    const fit = fitPartyToPackage(pkg, form.dayUseAdults, form.dayUseChildren, offer.settings.maxGuestsPerBooking);
    if (fit.adults !== form.dayUseAdults || fit.children !== form.dayUseChildren) {
      setForm((prev) => ({ ...prev, dayUseAdults: fit.adults, dayUseChildren: fit.children }));
    }
  }, [form.stayType, form.dayUsePackageId, form.dayUseAdults, form.dayUseChildren, offer]);

  const quoteKey = `${form.stayType}|${form.dayUseDate}|${form.dayUsePackageId}|${form.dayUseAdults}|${form.dayUseChildren}|${form.dayUseFeeIds.join(",")}`;
  useEffect(() => {
    if (form.stayType !== "day_use" || !offer?.available || !form.dayUseDate || !form.dayUsePackageId || form.dayUseAdults < 1) {
      setQuote(null);
      setQuoteError(null);
      setQuoteLoading(false);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    const timer = setTimeout(async () => {
      const res = await api.quoteDayUsePublic(PORTAL_BRAND.propertyId, {
        packageId: form.dayUsePackageId,
        visitDate: form.dayUseDate,
        adults: form.dayUseAdults,
        children: form.dayUseChildren,
        feeIds: form.dayUseFeeIds,
      });
      if (cancelled) return;
      if (res.success && res.data) {
        setQuote(res.data.quote);
        setQuoteError(null);
      } else {
        setQuote(null);
        setQuoteError(res.error?.message || "Não foi possível calcular o valor");
      }
      setQuoteLoading(false);
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey, offer?.available]);

  useEffect(() => {
    if (authLoading) return;
    let draft: { form?: Partial<FormState>; photos?: Partial<Photos>; step?: number } | null = null;
    try {
      draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    } catch {
      draft = null;
    }
    const apply = (base: Partial<FormState>) => {
      setForm((prev) => ({
        ...prev,
        ...base,
        ...(draft?.form || {}),
        password: "",
        confirmPassword: "",
        contractAccepted: false,
      }));
      if (draft?.photos) setPhotos((prev) => ({ ...prev, ...draft!.photos }));
      if (typeof draft?.step === "number") setStep(Math.min(Math.max(draft.step, 0), STEPS.length - 1));
      setHydrated(true);
    };
    if (!guestUser) {
      apply({});
      return;
    }
    Promise.all([api.getGuestMe(), api.getGuestRegistration()])
      .then(([me, reg]) => {
        const g = ((me.data as { guest?: Record<string, unknown> } | undefined)?.guest || {}) as Record<string, any>;
        const r = reg.data?.registration;
        const foreign = Boolean(g.nationality && !["brasil", "brasileira"].includes(String(g.nationality).toLowerCase()));
        apply({
          firstName: g.firstName || "",
          lastName: g.lastName || "",
          birthDate: reg.data?.birthDate || toIsoDate(g.birthDate),
          gender: g.gender || "",
          isForeign: foreign,
          nationality: foreign ? g.nationality : "Brasil",
          documentNumber: foreign ? g.documentNumber || "" : maskCpf(g.documentNumber || ""),
          occupation: g.occupation || "",
          email: g.email || "",
          phone: maskPhone(g.phone || g.whatsapp || ""),
          zipCode: maskCep(g.zipCode || ""),
          addressManual: !foreign && onlyDigits(g.zipCode || "").length !== 8 && Boolean(g.address || g.city),
          address: g.address || "",
          addressNumber: g.addressNumber || "",
          addressComplement: g.addressComplement || "",
          addressNeighborhood: g.addressNeighborhood || "",
          city: g.city || "",
          state: g.state || "",
          country: g.country || "Brasil",
          emergencyContactName: g.emergencyContactName || "",
          emergencyContactPhone: maskPhone(g.emergencyContactPhone || ""),
          emergencyContactRelation: g.emergencyContactRelation || "",
          rgNumber: r?.rgNumber || "",
          rgIssuer: r?.rgIssuer || "SSP",
          rgState: r?.rgState || "",
          travelPurpose: r?.travelPurpose || "",
          stayType: r?.stayType === "day_use" ? "" : r?.stayType || "",
          marketingConsent: Boolean(g.marketingConsent),
        });
        if (r) {
          setPhotos((prev) => ({
            documentFront: prev.documentFront || r.documentFrontUrl,
            documentBack: prev.documentBack || r.documentBackUrl,
            selfie: prev.selfie || r.selfieUrl,
          }));
        }
      })
      .catch(() => apply({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  useEffect(() => {
    if (!hydrated || done) return;
    const { password: _p, confirmPassword: _c, ...safe } = form;
    const localPhotos = Object.fromEntries(
      Object.entries(photos).filter(([, v]) => typeof v === "string" && v.startsWith("data:")),
    );
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ form: safe, photos: localPhotos, step }));
    } catch {
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ form: safe, step }));
      } catch {
        /* armazenamento cheio: segue sem rascunho */
      }
    }
  }, [form, photos, step, hydrated, done]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const setPhoto = (key: keyof Photos, value: string | null) => {
    setPhotos((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const lookupCep = async (raw: string) => {
    const cep = onlyDigits(raw);
    if (cep.length !== 8) return;
    setCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await res.json();
      if (data?.erro) {
        setForm((prev) =>
          prev.addressManual
            ? prev
            : { ...prev, addressManual: true, address: "", addressNeighborhood: "", city: "", state: "" },
        );
        setErrors((prev) => ({ ...prev, zipCode: "CEP não encontrado. Confira o número ou preencha o endereço abaixo." }));
        return;
      }
      const street = String(data.logradouro || "").trim();
      setForm((prev) => ({
        ...prev,
        // CEP de cidade inteira não traz rua: só essa parte é digitada.
        addressManual: !street,
        address: street,
        addressNeighborhood: String(data.bairro || "").trim(),
        city: data.localidade || "",
        state: data.uf || "",
        country: "Brasil",
      }));
      setErrors((prev) => ({ ...prev, zipCode: undefined, address: undefined, city: undefined, state: undefined }));
    } catch {
      setForm((prev) => ({ ...prev, addressManual: true }));
      setErrors((prev) => ({ ...prev, zipCode: "Não conseguimos buscar o CEP agora. Preencha o endereço abaixo." }));
    } finally {
      setCepLoading(false);
    }
  };

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const goNext = () => {
    const e = validateStep(stepKey, form, photos, !isCompleting, dayUseState, contractState);
    setErrors(e);
    if (Object.keys(e).length) {
      toast({ title: "Confira os campos destacados", variant: "destructive" });
      return;
    }
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      scrollTop();
    } else {
      void submit();
    }
  };

  const goBack = () => {
    if (step === 0) {
      navigate(guestUser ? "/guest-portal" : "/guest-portal/login");
      return;
    }
    setStep(step - 1);
    scrollTop();
  };

  const submit = async () => {
    for (let s = 0; s < STEPS.length; s++) {
      const e = validateStep(STEPS[s].key, form, photos, !isCompleting, dayUseState, contractState);
      if (Object.keys(e).length) {
        setErrors(e);
        setStep(s);
        scrollTop();
        toast({ title: "Faltam informações", description: Object.values(e)[0], variant: "destructive" });
        return;
      }
    }
    setSubmitting(true);
    setConflict(null);
    try {
      const fd = new FormData();
      const fields: Record<string, string> = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        birthDate: form.birthDate,
        gender: form.gender,
        nationality: form.isForeign ? form.nationality.trim() : "Brasil",
        documentNumber: form.isForeign ? form.documentNumber.trim() : onlyDigits(form.documentNumber),
        rgNumber: form.isForeign ? "" : form.rgNumber.trim(),
        rgIssuer: form.isForeign ? "" : form.rgIssuer.trim(),
        rgState: form.isForeign ? "" : form.rgState,
        occupation: form.occupation.trim(),
        email: form.email.trim().toLowerCase(),
        phone: onlyDigits(form.phone),
        whatsapp: onlyDigits(form.phone),
        zipCode: form.zipCode,
        address: form.address.trim(),
        addressNumber: form.addressNumber.trim(),
        addressComplement: form.addressComplement.trim(),
        addressNeighborhood: form.addressNeighborhood.trim(),
        city: form.city.trim(),
        state: form.state,
        country: form.isForeign ? form.country.trim() || form.nationality.trim() : "Brasil",
        emergencyContactName: form.emergencyContactName.trim(),
        emergencyContactPhone: onlyDigits(form.emergencyContactPhone),
        emergencyContactRelation: form.emergencyContactRelation.trim(),
        travelPurpose: form.travelPurpose,
        acceptTerms: String(form.acceptTerms),
        marketingConsent: String(form.marketingConsent),
        propertyId: String(PORTAL_BRAND.propertyId),
        stayType: form.stayType,
        contractVersion: contract?.version ?? "",
        contractAccepted: String(form.contractAccepted),
      };
      if (form.stayType === "day_use") {
        fields.dayUseDate = form.dayUseDate;
        fields.dayUsePackageId = String(form.dayUsePackageId);
        fields.dayUseAdults = String(form.dayUseAdults);
        fields.dayUseChildren = String(form.dayUseChildren);
        fields.dayUseFeeIds = JSON.stringify(form.dayUseFeeIds);
      }
      if (form.password) fields.password = form.password;
      Object.entries(fields).forEach(([k, v]) => fd.append(k, v));

      const photoEntries: [keyof Photos, string][] = [
        ["documentFront", "documento-frente.jpg"],
        ["documentBack", "documento-verso.jpg"],
        ["selfie", "selfie.jpg"],
      ];
      for (const [key, name] of photoEntries) {
        const value = photos[key];
        if (value && value.startsWith("data:")) fd.append(key, await dataUrlToFile(value, name));
      }
      if (signature) fd.append("signature", await dataUrlToFile(signature, "assinatura.png"));

      if (isCompleting) {
        const res = await api.guestCompleteRegistration(fd);
        if (!res.success) throw Object.assign(new Error(res.error?.message || "Falha ao salvar"), { code: res.error?.code });
        sessionStorage.removeItem(DRAFT_KEY);
        await refreshGuestUser();
        setDone({ name: form.firstName.trim(), email: form.email.trim().toLowerCase(), dayUse: res.data?.dayUse ?? null });
      } else {
        const res = await api.guestRegisterFull(fd);
        if (!res.success || !res.data) {
          throw Object.assign(new Error(res.error?.message || "Falha no cadastro"), { code: res.error?.code });
        }
        sessionStorage.removeItem(DRAFT_KEY);
        startSession(res.data.token, res.data.guest, false);
        setDone({ name: form.firstName.trim(), email: form.email.trim().toLowerCase(), dayUse: res.data.dayUse ?? null });
      }
      window.scrollTo({ top: 0 });
    } catch (error) {
      const err = error as Error & { code?: string };
      if (err.code && ["EMAIL_HAS_ACCOUNT", "DOCUMENT_HAS_ACCOUNT", "EXISTING_GUEST"].includes(err.code)) {
        setConflict({ message: err.message, code: err.code });
        scrollTop();
      } else if (err.code === "CONTRACT_OUTDATED") {
        setContractReload((n) => n + 1);
        toast({ title: "Contrato atualizado", description: err.message, variant: "destructive" });
        scrollTop();
      } else if (err.code?.startsWith("DAY_USE")) {
        setQuote(null);
        setQuoteError(err.message);
        setErrors({ dayUsePackageId: err.message });
        setStep(0);
        scrollTop();
        toast({ title: "Revise o Day Use", description: err.message, variant: "destructive" });
      } else {
        const technical = /json|fetch|network|load failed/i.test(err.message || "");
        toast({
          title: "Não foi possível concluir",
          description: technical
            ? "Não conseguimos falar com o servidor. Verifique sua internet e tente novamente — seus dados continuam aqui."
            : err.message,
          variant: "destructive",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const progress = useMemo(() => ((step + 1) / STEPS.length) * 100, [step]);

  const dateChips = useMemo(() => {
    if (!offer?.available) return [];
    const toIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const today = new Date(`${offer.window.today}T12:00:00`);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const end = new Date(`${offer.window.maxDate}T12:00:00`);
    const chips: { iso: string; label: string }[] = [];
    for (let d = new Date(`${offer.window.minDate}T12:00:00`); d <= end && chips.length < 6; d.setDate(d.getDate() + 1)) {
      if (!offer.settings.availableDays.includes(d.getDay())) continue;
      const iso = toIso(d);
      const label =
        iso === offer.window.today
          ? "Hoje"
          : iso === toIso(tomorrow)
            ? "Amanhã"
            : d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
      chips.push({ iso, label });
    }
    return chips;
  }, [offer]);

  const minDayUsePrice = useMemo(
    () => (offer?.packages.length ? Math.min(...offer.packages.map((p) => p.priceAdult)) : null),
    [offer],
  );

  if (authLoading || !hydrated) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-teal-600" />
      </div>
    );
  }

  if (done) {
    return (
      <div className="min-h-[100dvh] bg-slate-50">
        <div className="relative h-56 overflow-hidden sm:h-64">
          <img src={PORTAL_BRAND.secondaryImageMobile} alt={PORTAL_BRAND.name} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/20 to-black/60" />
        </div>
        <div className="relative z-10 mx-auto -mt-10 max-w-lg px-4 pb-10">
          <div className="rounded-3xl bg-white p-6 text-center shadow-xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
              <BadgeCheck className="h-9 w-9 text-emerald-600" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold text-slate-900">
              {done.name ? `Tudo certo, ${done.name}!` : "Cadastro enviado!"}
            </h1>
            <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-teal-50 px-3 py-2.5 text-left text-sm text-teal-900">
              <FileSignature className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              <span>
                Contrato assinado. Enviamos uma cópia do cadastro e do contrato para{" "}
                <strong className="[overflow-wrap:anywhere]">{done.email}</strong>.
              </span>
            </div>
            {done.dayUse ? (
              <>
                <p className="mt-2 text-slate-600">
                  {done.dayUse.booking.status === "pending_payment"
                    ? "Cadastro recebido. Agora é só pagar o PIX abaixo para garantir seu Day Use."
                    : "Cadastro e Day Use registrados."}
                </p>
                <div className="mt-5">
                  <DayUsePaymentCard
                    booking={done.dayUse.booking}
                    pix={done.dayUse.pix}
                    pixError={done.dayUse.pixError}
                  />
                </div>
                <p className="mt-4 text-left text-xs text-slate-500">
                  Você também encontra este pagamento no portal, em “Meu cadastro”. Na chegada, apresente o documento
                  original na portaria.
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-slate-600">
                  Recebemos seus dados e documentos. Nossa equipe vai conferir e vincular sua acomodação ao seu cadastro.
                </p>
                <ul className="mt-5 space-y-2.5 text-left text-sm text-slate-600">
                  <li className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    Você já pode entrar no portal com seu e-mail e senha.
                  </li>
                  <li className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    Quando a acomodação for vinculada, ela aparece em “Minhas reservas”.
                  </li>
                  <li className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    Na chegada, é só apresentar o documento original na recepção.
                  </li>
                </ul>
              </>
            )}
            <button
              type="button"
              onClick={() => navigate("/guest-portal")}
              className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 text-base font-semibold text-white active:bg-teal-800"
            >
              Ir para o portal
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const StepIcon = STEPS[step].icon;

  const chooseStay = (type: StayType) => {
    setErrors({});
    if (type !== "day_use" || !offer?.available) {
      set("stayType", type);
      return;
    }
    setForm((prev) => {
      const people = prev.dayUseAdults + prev.dayUseChildren;
      const ordered = [...offer.packages.filter((p) => p.highlight), ...offer.packages.filter((p) => !p.highlight)];
      const fallback =
        ordered.find((p) => packageFits(p, people, offer.settings.maxGuestsPerBooking))?.id || ordered[0]?.id || 0;
      return {
        ...prev,
        stayType: "day_use",
        dayUseDate: prev.dayUseDate || dateChips[0]?.iso || "",
        dayUsePackageId: offer.packages.some((p) => p.id === prev.dayUsePackageId) ? prev.dayUsePackageId : fallback,
      };
    });
  };

  const cancellationText = (() => {
    const s = offer?.settings;
    if (!s) return "";
    if (s.cancellationPolicy === "free") return "Cancelamento gratuito.";
    if (s.cancellationPolicy === "strict") return "Após o pagamento, não há reembolso em caso de cancelamento.";
    return `Cancelamento até ${s.cancellationHours}h antes, com reembolso de ${s.refundPercentage}%.`;
  })();

  const renderStayStep = () => {
    const dayUseOn = form.stayType === "day_use";
    const s = offer?.settings;
    const optionalFees = offer?.fees.filter((f) => !f.isRequired) ?? [];
    const selectedPackage = offer?.packages.find((p) => p.id === form.dayUsePackageId);
    const featuredPackageId = offer?.packages.find((p) => p.highlight)?.id;
    const people = packagePeopleLimits(selectedPackage, s?.maxGuestsPerBooking ?? 10);
    const visitWeekday = form.dayUseDate ? new Date(`${form.dayUseDate}T12:00:00`).getDay() : -1;
    const weekendVisit = visitWeekday === 0 || visitWeekday === 6;
    return (
      <>
        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
          <h2 className="font-semibold text-slate-900">Como você vai aproveitar o resort?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              {
                type: "apartment" as const,
                icon: BedDouble,
                title: "Locação de apartamento",
                text: "Hospedagem com pernoite. A equipe vincula seu apartamento após conferir o cadastro.",
                disabled: false,
                note: null as string | null,
              },
              {
                type: "day_use" as const,
                icon: Sun,
                title: "Day Use",
                text: "Aproveite as piscinas e a estrutura por um dia, sem pernoite.",
                disabled: !offerLoading && !offer?.available,
                note: offerLoading
                  ? "Carregando…"
                  : offer?.available
                    ? minDayUsePrice
                      ? `A partir de ${brl(minDayUsePrice)}`
                      : null
                    : "Indisponível no momento",
              },
            ].map((opt) => {
              const active = form.stayType === opt.type;
              const Icon = opt.icon;
              return (
                <button
                  key={opt.type}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => chooseStay(opt.type)}
                  className={cn(
                    "relative flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all disabled:opacity-50",
                    active ? "border-teal-600 bg-teal-50 shadow-sm" : "border-slate-200 bg-white active:bg-slate-50",
                  )}
                >
                  <div
                    className={cn(
                      "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl",
                      active ? "bg-teal-700 text-white" : opt.type === "day_use" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600",
                    )}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0 flex-1 pr-6">
                    <p className="font-semibold text-slate-900">{opt.title}</p>
                    <p className="mt-0.5 text-sm text-slate-600">{opt.text}</p>
                    {opt.note ? (
                      <p className={cn("mt-1.5 text-xs font-semibold", opt.disabled ? "text-slate-500" : "text-amber-700")}>{opt.note}</p>
                    ) : null}
                  </div>
                  <span
                    className={cn(
                      "absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2",
                      active ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300",
                    )}
                  >
                    {active ? <Check className="h-3.5 w-3.5" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          {errors.stayType && <p className="text-xs font-medium text-red-600">{errors.stayType}</p>}
          {form.stayType === "apartment" && (
            <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              Depois do cadastro, nossa equipe confere seus documentos e vincula o apartamento. Ele aparece em “Minhas
              reservas” no portal.
            </p>
          )}
        </section>

        {dayUseOn && offer?.available && s && (
          <>
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <CalendarDays className="h-4 w-4 text-teal-700" /> Data do Day Use
              </h2>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {dateChips.map((chip) => (
                  <button
                    key={chip.iso}
                    type="button"
                    onClick={() => set("dayUseDate", chip.iso)}
                    className={cn(
                      "h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold capitalize",
                      form.dayUseDate === chip.iso
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-slate-200 bg-white text-slate-700 active:bg-slate-100",
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <Field label="Ou escolha outra data" error={errors.dayUseDate} htmlFor="dayUseDate">
                <Input
                  id="dayUseDate"
                  type="date"
                  min={offer.window.minDate}
                  max={offer.window.maxDate}
                  className={inputCls(errors.dayUseDate)}
                  value={form.dayUseDate}
                  onChange={(e) => set("dayUseDate", e.target.value)}
                />
              </Field>
              {form.dayUseDate ? (
                <p className="flex items-center gap-1.5 text-sm text-slate-600">
                  <Clock className="h-4 w-4 shrink-0 text-teal-700" />
                  {formatVisitDate(form.dayUseDate)} · {quote?.startTime || selectedPackage?.startTime || s.openTime} às{" "}
                  {quote?.endTime || selectedPackage?.endTime || s.closeTime}
                </p>
              ) : null}
            </section>

            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <Sun className="h-4 w-4 text-teal-700" /> Pacote
              </h2>
              <div className="space-y-2.5">
                {offer.packages.map((p) => {
                  const active = form.dayUsePackageId === p.id;
                  const weekendPrice = weekendVisit && p.weekendPriceAdult != null;
                  const adultPrice = weekendPrice ? p.weekendPriceAdult! : p.priceAdult;
                  const childPrice = weekendVisit && p.weekendPriceChild != null ? p.weekendPriceChild : p.priceChild;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => set("dayUsePackageId", p.id)}
                      className={cn(
                        "w-full rounded-2xl border-2 p-4 text-left transition-all",
                        active ? "border-teal-600 bg-teal-50/60" : "border-slate-200 bg-white active:bg-slate-50",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-slate-900">{p.name}</p>
                            {p.id === featuredPackageId && offer.packages.length > 1 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                <Star className="h-3 w-3" /> Mais procurado
                              </span>
                            ) : null}
                          </div>
                          {p.description && p.description.trim().toLowerCase() !== p.name.trim().toLowerCase() ? (
                            <p className="mt-1 text-sm text-slate-600">{p.description}</p>
                          ) : null}
                          {p.minPeople > 1 ? (
                            <p className="mt-1 text-xs font-medium text-slate-500">
                              {p.maxPeople ? `De ${p.minPeople} a ${p.maxPeople} pessoas` : `Mínimo de ${p.minPeople} pessoas`}
                            </p>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-lg font-bold text-teal-800">{brl(adultPrice)}</p>
                          <p className="text-[11px] text-slate-500">
                            {p.pricingType === "per_group" ? `até ${p.groupSize} pessoas` : "por adulto"}
                          </p>
                        </div>
                      </div>
                      {p.pricingType === "per_person" && (childPrice > 0 || p.weekendPriceAdult != null) ? (
                        <p className="mt-1.5 text-xs text-slate-500">
                          {childPrice > 0 ? `Criança ${brl(childPrice)}` : ""}
                          {childPrice > 0 && p.weekendPriceAdult != null ? " · " : ""}
                          {p.weekendPriceAdult == null
                            ? ""
                            : weekendPrice
                              ? "Preço de fim de semana"
                              : `Sáb e dom ${brl(p.weekendPriceAdult)} adulto`}
                        </p>
                      ) : null}
                      {p.includes.length ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {p.includes.map((item) => (
                            <span key={item} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-600 ring-1 ring-slate-200">
                              <Check className="h-3 w-3 text-emerald-600" /> {item}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <User className="h-4 w-4 text-teal-700" /> Quem vai
              </h2>
              <Counter
                label="Adultos"
                hint={`A partir de ${s.childAgeMax + 1} anos`}
                value={form.dayUseAdults}
                min={Math.max(1, people.min - form.dayUseChildren)}
                max={people.max - form.dayUseChildren}
                onChange={(v) => set("dayUseAdults", v)}
              />
              <Counter
                label="Crianças"
                hint={`De ${s.childAgeMin} a ${s.childAgeMax} anos`}
                value={form.dayUseChildren}
                min={Math.max(0, people.min - form.dayUseAdults)}
                max={people.max - form.dayUseAdults}
                onChange={(v) => set("dayUseChildren", v)}
              />
              {selectedPackage && (people.min > 1 || selectedPackage.maxPeople) ? (
                <p className="text-xs text-slate-500">
                  {selectedPackage.name}:{" "}
                  {people.min > 1 ? `de ${people.min} a ${people.max} pessoas` : `até ${people.max} pessoas`} por reserva.
                </p>
              ) : null}
              {s.childAgeMin > 0 ? (
                <p className="text-xs text-slate-500">Crianças com menos de {s.childAgeMin} anos não pagam e não precisam ser informadas.</p>
              ) : null}
            </section>

            {optionalFees.length > 0 && (
              <section className="space-y-2.5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                  <Plus className="h-4 w-4 text-teal-700" /> Adicionais
                </h2>
                {optionalFees.map((fee) => {
                  const on = form.dayUseFeeIds.includes(fee.id);
                  const price =
                    fee.chargeType === "percent"
                      ? `${fee.amount.toLocaleString("pt-BR")}%`
                      : `${brl(fee.amount)}${fee.chargeType === "per_person" ? (fee.appliesTo === "adults" ? "/adulto" : "/pessoa") : ""}`;
                  return (
                    <label
                      key={fee.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-xl border p-3",
                        on ? "border-teal-600 bg-teal-50/60" : "border-slate-200",
                      )}
                    >
                      <Checkbox
                        checked={on}
                        onCheckedChange={() =>
                          set("dayUseFeeIds", on ? form.dayUseFeeIds.filter((id) => id !== fee.id) : [...form.dayUseFeeIds, fee.id])
                        }
                        className="h-5 w-5 border-slate-300 data-[state=checked]:border-teal-700 data-[state=checked]:bg-teal-700"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-800">{fee.name}</span>
                        {fee.description ? <span className="block text-xs text-slate-500">{fee.description}</span> : null}
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-slate-700">{price}</span>
                    </label>
                  );
                })}
              </section>
            )}

            <section className="overflow-hidden rounded-2xl bg-slate-900 text-white shadow-lg">
              <div className="p-4 sm:p-5">
                <p className="text-xs uppercase tracking-wider text-slate-400">Valor do Day Use</p>
                {quoteLoading ? (
                  <p className="flex items-center gap-2 py-3 text-slate-300">
                    <Loader2 className="h-4 w-4 animate-spin" /> Calculando…
                  </p>
                ) : quote ? (
                  <>
                    <p className="mt-1 text-3xl font-bold">{brl(quote.total)}</p>
                    <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
                      {quote.lines.map((l, i) => (
                        <div key={i} className="flex justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <p className="truncate">{l.label}</p>
                            {l.detail ? <p className="text-[11px] text-slate-400">{l.detail}</p> : null}
                          </div>
                          <span className="shrink-0 font-medium">{brl(l.amount)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-amber-200">{quoteError || errors.dayUsePackageId || "Escolha a data e o pacote"}</p>
                )}
              </div>
              <div className="flex items-start gap-2 bg-white/5 px-4 py-3 text-xs text-slate-300 sm:px-5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  {s.paymentMode === "pix_on_signup"
                    ? offer?.pixAutoConfirm
                      ? "Pagamento por PIX ao concluir o cadastro. A confirmação é automática."
                      : "Pagamento por PIX ao concluir o cadastro. A recepção confirma o recebimento."
                    : "Você paga na chegada, na recepção."}{" "}
                  {cancellationText}
                </span>
              </div>
            </section>

            {s.rulesText ? (
              <details className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200/60">
                <summary className="cursor-pointer font-medium text-slate-800">Regras do Day Use</summary>
                <p className="mt-2 whitespace-pre-line text-slate-600">{s.rulesText}</p>
              </details>
            ) : null}
          </>
        )}
      </>
    );
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50">
      {/* Cabeçalho */}
      <div ref={topRef} className="relative overflow-hidden">
        <picture>
          <source media="(min-width: 768px)" srcSet={PORTAL_BRAND.secondaryImage} />
          <img
            src={PORTAL_BRAND.secondaryImageMobile}
            alt={PORTAL_BRAND.name}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/70 via-slate-950/55 to-teal-950/80" />
        <div className="relative mx-auto max-w-2xl px-4 pb-14 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={goBack}
              aria-label="Voltar"
              className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-white active:bg-white/15"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            {!guestUser && (
              <Link to="/guest-portal/login" className="text-sm font-medium text-white/90 underline-offset-4 hover:underline">
                Já tenho conta
              </Link>
            )}
          </div>
          <p className="mt-3 text-xs uppercase tracking-[0.22em] text-teal-100/90">{PORTAL_BRAND.name}</p>
          <h1 className="mt-1 text-2xl font-semibold text-white sm:text-3xl">
            {isCompleting ? "Complete seu cadastro" : "Cadastro do hóspede"}
          </h1>
          <p className="mt-1 text-sm text-white/80">Leva uns 3 minutos. Tenha seu documento em mãos.</p>
        </div>
      </div>

      <div className="relative z-10 mx-auto -mt-9 max-w-2xl px-3 pb-44 sm:px-6">
        {/* Progresso */}
        <div className="rounded-2xl bg-white p-4 shadow-lg ring-1 ring-slate-200/60">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
              <StepIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">
                Etapa {step + 1} de {STEPS.length}
              </p>
              <p className="truncate text-lg font-semibold text-slate-900">{STEPS[step].title}</p>
            </div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-teal-600 transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 grid grid-cols-6 gap-1">
            {STEPS.map((s, i) => (
              <button
                key={s.key}
                type="button"
                disabled={i > step}
                onClick={() => i < step && setStep(i)}
                className={cn(
                  "truncate text-[11px] font-medium",
                  i === step ? "text-teal-700" : i < step ? "text-slate-600" : "text-slate-300",
                )}
              >
                {s.title.split(" ")[0]}
              </button>
            ))}
          </div>
        </div>

        {conflict && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Você já tem cadastro conosco</p>
            <p className="mt-1">{conflict.message}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                to={`/guest-portal/login?tab=email&email=${encodeURIComponent(form.email.trim())}`}
                className="flex h-11 items-center justify-center rounded-xl bg-amber-600 font-semibold text-white"
              >
                Entrar
              </Link>
              <Link
                to={`/guest-portal/login?tab=setpassword&email=${encodeURIComponent(form.email.trim())}`}
                className="flex h-11 items-center justify-center rounded-xl border border-amber-300 bg-white font-semibold text-amber-800"
              >
                Criar senha
              </Link>
            </div>
          </div>
        )}

        <div className="mt-4 space-y-4">
          {stepKey === "stay" && renderStayStep()}

          {stepKey === "personal" && (
            <>
              <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Nome" error={errors.firstName} htmlFor="firstName">
                    <Input
                      id="firstName"
                      autoComplete="given-name"
                      className={inputCls(errors.firstName)}
                      value={form.firstName}
                      onChange={(e) => set("firstName", e.target.value)}
                    />
                  </Field>
                  <Field label="Sobrenome" error={errors.lastName} htmlFor="lastName">
                    <Input
                      id="lastName"
                      autoComplete="family-name"
                      className={inputCls(errors.lastName)}
                      value={form.lastName}
                      onChange={(e) => set("lastName", e.target.value)}
                    />
                  </Field>
                </div>

                <Field label="Data de nascimento" error={errors.birthDate} htmlFor="birthDate">
                  <Input
                    id="birthDate"
                    type="date"
                    autoComplete="bday"
                    max={new Date().toISOString().slice(0, 10)}
                    className={inputCls(errors.birthDate)}
                    value={form.birthDate}
                    onChange={(e) => set("birthDate", e.target.value)}
                  />
                </Field>

                <Field label="Nacionalidade">
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                    {[false, true].map((foreign) => (
                      <button
                        key={String(foreign)}
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            isForeign: foreign,
                            nationality: foreign ? "" : "Brasil",
                            country: foreign ? "" : "Brasil",
                            documentNumber: "",
                          }));
                          setErrors({});
                        }}
                        className={cn(
                          "h-10 rounded-lg text-sm font-medium",
                          form.isForeign === foreign ? "bg-white text-teal-800 shadow-sm" : "text-slate-500",
                        )}
                      >
                        {foreign ? "Estrangeiro(a)" : "Brasileiro(a)"}
                      </button>
                    ))}
                  </div>
                </Field>

                {form.isForeign ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="País de origem" error={errors.nationality} htmlFor="nationality">
                      <Input
                        id="nationality"
                        placeholder="Ex.: Argentina"
                        className={inputCls(errors.nationality)}
                        value={form.nationality}
                        onChange={(e) => set("nationality", e.target.value)}
                      />
                    </Field>
                    <Field label="Nº do passaporte" error={errors.documentNumber} htmlFor="passport">
                      <Input
                        id="passport"
                        autoCapitalize="characters"
                        className={cn(inputCls(errors.documentNumber), "uppercase")}
                        value={form.documentNumber}
                        onChange={(e) => set("documentNumber", e.target.value.toUpperCase())}
                      />
                    </Field>
                  </div>
                ) : (
                  <Field label="CPF" error={errors.documentNumber} htmlFor="cpf">
                    <Input
                      id="cpf"
                      inputMode="numeric"
                      placeholder="000.000.000-00"
                      className={inputCls(errors.documentNumber)}
                      value={form.documentNumber}
                      onChange={(e) => set("documentNumber", maskCpf(e.target.value))}
                    />
                  </Field>
                )}
              </section>

              <OptionalSection
                title="Mais informações"
                subtitle={form.isForeign ? "Gênero e profissão" : "Gênero, RG e profissão"}
                icon={IdCard}
                defaultOpen={Boolean(form.gender || form.rgNumber || form.occupation)}
              >
                <Field label="Gênero">
                  <ChipGroup options={GENDERS} value={form.gender} onChange={(v) => set("gender", v)} />
                </Field>
                {!form.isForeign && (
                  <div className="grid grid-cols-[1fr_88px_80px] gap-2">
                    <Field label="RG" htmlFor="rg">
                      <Input
                        id="rg"
                        inputMode="text"
                        className={inputCls()}
                        value={form.rgNumber}
                        onChange={(e) => set("rgNumber", e.target.value.toUpperCase())}
                      />
                    </Field>
                    <Field label="Órgão" htmlFor="rgIssuer">
                      <Input
                        id="rgIssuer"
                        className={cn(inputCls(), "uppercase px-2")}
                        value={form.rgIssuer}
                        onChange={(e) => set("rgIssuer", e.target.value.toUpperCase())}
                      />
                    </Field>
                    <Field label="UF" htmlFor="rgState">
                      <select
                        id="rgState"
                        className="h-12 w-full rounded-xl border border-input bg-white px-2 text-base"
                        value={form.rgState}
                        onChange={(e) => set("rgState", e.target.value)}
                      >
                        <option value="">—</option>
                        {UFS.map((uf) => (
                          <option key={uf} value={uf}>
                            {uf}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                )}
                <Field label="Profissão" htmlFor="occupation">
                  <Input
                    id="occupation"
                    autoComplete="organization-title"
                    className={inputCls()}
                    value={form.occupation}
                    onChange={(e) => set("occupation", e.target.value)}
                  />
                </Field>
              </OptionalSection>
            </>
          )}

          {stepKey === "contact" && (
            <>
              <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                  <Smartphone className="h-4 w-4 text-teal-700" /> Contato
                </h2>
                <Field label="E-mail" error={errors.email} htmlFor="email">
                  <Input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    className={inputCls(errors.email)}
                    value={form.email}
                    onChange={(e) => set("email", e.target.value)}
                  />
                </Field>
                <Field label="Celular / WhatsApp" error={errors.phone} htmlFor="phone">
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="(11) 90000-0000"
                    className={inputCls(errors.phone)}
                    value={form.phone}
                    onChange={(e) => set("phone", maskPhone(e.target.value))}
                  />
                </Field>
              </section>

              <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                  <MapPin className="h-4 w-4 text-teal-700" /> Endereço
                </h2>
                {form.isForeign ? (
                  <>
                    <Field label="Endereço" optional htmlFor="address">
                      <Input
                        id="address"
                        autoComplete="address-line1"
                        className={inputCls()}
                        value={form.address}
                        onChange={(e) => set("address", e.target.value)}
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Cidade" error={errors.city} htmlFor="city">
                        <Input
                          id="city"
                          autoComplete="address-level2"
                          className={inputCls(errors.city)}
                          value={form.city}
                          onChange={(e) => set("city", e.target.value)}
                        />
                      </Field>
                      <Field label="País" htmlFor="country">
                        <Input
                          id="country"
                          autoComplete="country-name"
                          className={inputCls()}
                          value={form.country}
                          onChange={(e) => set("country", e.target.value)}
                        />
                      </Field>
                    </div>
                  </>
                ) : (
                  <>
                    <Field label="CEP" optional={form.addressManual} error={errors.zipCode} htmlFor="zipCode">
                      <div className="relative">
                        <Input
                          id="zipCode"
                          inputMode="numeric"
                          autoComplete="postal-code"
                          placeholder="00000-000"
                          className={inputCls(errors.zipCode)}
                          value={form.zipCode}
                          onChange={(e) => {
                            const v = maskCep(e.target.value);
                            setForm((prev) =>
                              prev.addressManual
                                ? { ...prev, zipCode: v }
                                : { ...prev, zipCode: v, address: "", addressNeighborhood: "", city: "", state: "" },
                            );
                            if (errors.zipCode) setErrors((prev) => ({ ...prev, zipCode: undefined }));
                            if (onlyDigits(v).length === 8) void lookupCep(v);
                          }}
                        />
                        {cepLoading && (
                          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-teal-700" />
                        )}
                      </div>
                    </Field>
                    {!form.addressManual && !cepResolved && !cepLoading && (
                      <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="text-slate-500">Digite o CEP e completamos o endereço.</span>
                        <button
                          type="button"
                          onClick={() => {
                            set("addressManual", true);
                            setErrors((prev) => ({ ...prev, zipCode: undefined }));
                          }}
                          className="font-semibold text-teal-700"
                        >
                          Não sei meu CEP
                        </button>
                      </div>
                    )}

                    {cepResolved && (
                      <div className="flex items-start gap-3 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="font-medium text-slate-900">{form.address}</p>
                          <p className="text-slate-600">
                            {[form.addressNeighborhood, `${form.city}/${form.state}`].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => set("addressManual", true)}
                          className="shrink-0 text-sm font-semibold text-teal-700"
                        >
                          Alterar
                        </button>
                      </div>
                    )}

                    {form.addressManual && (
                      <>
                        <Field label="Rua" error={errors.address} htmlFor="address">
                          <Input
                            id="address"
                            autoComplete="address-line1"
                            className={inputCls(errors.address)}
                            value={form.address}
                            onChange={(e) => set("address", e.target.value)}
                          />
                        </Field>
                        <Field label="Bairro" optional htmlFor="addressNeighborhood">
                          <Input
                            id="addressNeighborhood"
                            className={inputCls()}
                            value={form.addressNeighborhood}
                            onChange={(e) => set("addressNeighborhood", e.target.value)}
                          />
                        </Field>
                        <div className="grid grid-cols-[1fr_88px] gap-2">
                          <Field label="Cidade" error={errors.city} htmlFor="city">
                            <Input
                              id="city"
                              autoComplete="address-level2"
                              className={inputCls(errors.city)}
                              value={form.city}
                              onChange={(e) => set("city", e.target.value)}
                            />
                          </Field>
                          <Field label="UF" error={errors.state} htmlFor="state">
                            <select
                              id="state"
                              className={cn(
                                "h-12 w-full rounded-xl border border-input bg-white px-2 text-base",
                                errors.state && "border-red-400",
                              )}
                              value={form.state}
                              onChange={(e) => set("state", e.target.value)}
                            >
                              <option value="">—</option>
                              {UFS.map((uf) => (
                                <option key={uf} value={uf}>
                                  {uf}
                                </option>
                              ))}
                            </select>
                          </Field>
                        </div>
                      </>
                    )}

                    {(cepResolved || form.addressManual) && (
                      <>
                        <div className="grid grid-cols-[112px_1fr] gap-2">
                          <Field label="Número" error={errors.addressNumber} htmlFor="addressNumber">
                            <Input
                              id="addressNumber"
                              inputMode="numeric"
                              disabled={noAddressNumber}
                              className={inputCls(errors.addressNumber)}
                              value={form.addressNumber}
                              onChange={(e) => set("addressNumber", e.target.value)}
                            />
                          </Field>
                          <Field label="Complemento" optional htmlFor="addressComplement">
                            <Input
                              id="addressComplement"
                              autoComplete="address-line2"
                              placeholder="Apto, bloco, casa…"
                              className={inputCls()}
                              value={form.addressComplement}
                              onChange={(e) => set("addressComplement", e.target.value)}
                            />
                          </Field>
                        </div>
                        <label className="flex w-fit items-center gap-2 text-sm text-slate-600">
                          <Checkbox
                            checked={noAddressNumber}
                            onCheckedChange={(c) => set("addressNumber", c === true ? "S/N" : "")}
                            className="h-5 w-5 border-slate-300 data-[state=checked]:border-teal-700 data-[state=checked]:bg-teal-700"
                          />
                          Endereço sem número
                        </label>
                      </>
                    )}
                  </>
                )}
              </section>

              <OptionalSection
                title="Mais informações"
                subtitle="Contato de emergência e motivo da viagem"
                icon={ShieldCheck}
                defaultOpen={Boolean(form.emergencyContactName || form.emergencyContactPhone || form.travelPurpose)}
                forceOpen={Boolean(errors.emergencyContactPhone)}
              >
                <p className="text-sm font-medium text-slate-800">Contato de emergência</p>
                <Field label="Nome" htmlFor="emergencyContactName">
                  <Input
                    id="emergencyContactName"
                    className={inputCls()}
                    value={form.emergencyContactName}
                    onChange={(e) => set("emergencyContactName", e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Telefone" error={errors.emergencyContactPhone} htmlFor="emergencyContactPhone">
                    <Input
                      id="emergencyContactPhone"
                      type="tel"
                      inputMode="tel"
                      className={inputCls(errors.emergencyContactPhone)}
                      value={form.emergencyContactPhone}
                      onChange={(e) => set("emergencyContactPhone", maskPhone(e.target.value))}
                    />
                  </Field>
                  <Field label="Parentesco" htmlFor="emergencyContactRelation">
                    <Input
                      id="emergencyContactRelation"
                      placeholder="Ex.: mãe"
                      className={inputCls()}
                      value={form.emergencyContactRelation}
                      onChange={(e) => set("emergencyContactRelation", e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Motivo da viagem">
                  <ChipGroup
                    options={TRAVEL_PURPOSES}
                    value={form.travelPurpose}
                    onChange={(v) => set("travelPurpose", v)}
                    columns={3}
                  />
                </Field>
              </OptionalSection>
            </>
          )}

          {stepKey === "documents" && (
            <>
              <div className="flex items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50 p-4 text-sm text-teal-900">
                <IdCard className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <p>
                  {form.isForeign
                    ? "Fotografe a página de identificação do passaporte e tire uma selfie."
                    : "Fotografe o RG ou a CNH (frente e verso) e tire uma selfie."}{" "}
                  Use um lugar iluminado, sem reflexo, com o documento inteiro na foto.
                </p>
              </div>
              <PhotoCapture
                id="documentFront"
                label={form.isForeign ? "Passaporte" : "Documento — frente"}
                hint={form.isForeign ? "Página com foto e dados" : "Lado com a sua foto"}
                icon={CreditCard}
                facing="environment"
                value={photos.documentFront}
                onChange={(v) => setPhoto("documentFront", v)}
                onError={(m) => toast({ title: m, variant: "destructive" })}
              />
              {errors.documentFront && <p className="-mt-2 px-1 text-xs font-medium text-red-600">{errors.documentFront}</p>}
              <PhotoCapture
                id="documentBack"
                label="Documento — verso"
                hint="Lado com CPF, filiação e órgão emissor"
                icon={CreditCard}
                facing="environment"
                optional={form.isForeign}
                value={photos.documentBack}
                onChange={(v) => setPhoto("documentBack", v)}
                onError={(m) => toast({ title: m, variant: "destructive" })}
              />
              {errors.documentBack && <p className="-mt-2 px-1 text-xs font-medium text-red-600">{errors.documentBack}</p>}
              <PhotoCapture
                id="selfie"
                label="Selfie"
                hint="Rosto centralizado, sem óculos escuros ou boné"
                icon={ScanFace}
                facing="user"
                aspect="portrait"
                value={photos.selfie}
                onChange={(v) => setPhoto("selfie", v)}
                onError={(m) => toast({ title: m, variant: "destructive" })}
              />
              {errors.selfie && <p className="-mt-2 px-1 text-xs font-medium text-red-600">{errors.selfie}</p>}
            </>
          )}

          {stepKey === "access" && (
            <>
              <section className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                  <Lock className="h-4 w-4 text-teal-700" /> {isCompleting ? "Nova senha (opcional)" : "Crie sua senha"}
                </h2>
                <p className="-mt-2 text-sm text-slate-500">
                  Você vai entrar no portal com <strong className="text-slate-700">{form.email || "seu e-mail"}</strong> e esta senha.
                </p>
                <Field label="Senha" error={errors.password} htmlFor="password">
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      className={cn(inputCls(errors.password), "pr-12")}
                      value={form.password}
                      onChange={(e) => set("password", e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 p-3 text-slate-500"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>
                <Field label="Confirmar senha" error={errors.confirmPassword} htmlFor="confirmPassword">
                  <Input
                    id="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    className={inputCls(errors.confirmPassword)}
                    value={form.confirmPassword}
                    onChange={(e) => set("confirmPassword", e.target.value)}
                  />
                </Field>
                <p className="text-xs text-slate-500">Mínimo de 8 caracteres, com letras e números.</p>
              </section>

              <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <h2 className="mb-3 font-semibold text-slate-900">Confira seus dados</h2>
                <dl className="divide-y divide-slate-100 text-sm">
                  {[
                    [
                      "Estadia",
                      form.stayType === "day_use"
                        ? `Day Use · ${quote?.packageName ?? ""} · ${form.dayUseDate ? formatVisitDate(form.dayUseDate, { day: "2-digit", month: "2-digit" }) : ""}`
                        : form.stayType === "apartment"
                          ? "Locação de apartamento"
                          : "",
                    ],
                    ["Nome", `${form.firstName} ${form.lastName}`.trim()],
                    [form.isForeign ? "Passaporte" : "CPF", form.documentNumber],
                    ["Nascimento", form.birthDate ? form.birthDate.split("-").reverse().join("/") : ""],
                    ["Celular", form.phone],
                    ["E-mail", form.email],
                    [
                      "Endereço",
                      [
                        form.address,
                        form.addressNumber,
                        form.addressComplement,
                        form.addressNeighborhood,
                        [form.city, form.state].filter(Boolean).join("/"),
                      ]
                        .map((part) => part.trim())
                        .filter(Boolean)
                        .join(", "),
                    ],
                    ["Emergência", [form.emergencyContactName, form.emergencyContactPhone].filter(Boolean).join(" · ")],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-2">
                      <dt className="shrink-0 text-slate-500">{label}</dt>
                      <dd className="min-w-0 break-words text-right font-medium text-slate-800">{value || "—"}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(["documentFront", "documentBack", "selfie"] as const).map((k) =>
                    photos[k] ? (
                      <img key={k} src={photos[k]!} alt="" className="aspect-square w-full rounded-lg object-cover ring-1 ring-slate-200" />
                    ) : (
                      <div key={k} className="aspect-square rounded-lg bg-slate-100" />
                    ),
                  )}
                </div>
              </section>

              {form.stayType === "day_use" && quote && (
                <section className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                    <Sun className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 text-sm text-amber-900">
                    <p className="font-semibold">
                      Day Use: {brl(quote.total)}
                    </p>
                    <p>
                      {quote.paymentMode === "pix_on_signup"
                        ? "Ao concluir, mostramos o PIX para pagamento."
                        : "Pagamento na chegada, na recepção."}
                    </p>
                  </div>
                </section>
              )}

              <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                <label className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    checked={form.acceptTerms}
                    onCheckedChange={(c) => set("acceptTerms", c === true)}
                    className="mt-0.5 h-5 w-5 border-slate-300 data-[state=checked]:border-teal-700 data-[state=checked]:bg-teal-700"
                  />
                  <span className="text-sm text-slate-700">
                    Autorizo o uso dos meus dados, documento e selfie pelo {PORTAL_BRAND.name} para identificação,
                    registro de hospedagem (FNRH) e segurança, conforme a LGPD.
                  </span>
                </label>
                {errors.acceptTerms && <p className="pl-8 text-xs font-medium text-red-600">{errors.acceptTerms}</p>}
                <label className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    checked={form.marketingConsent}
                    onCheckedChange={(c) => set("marketingConsent", c === true)}
                    className="mt-0.5 h-5 w-5 border-slate-300 data-[state=checked]:border-teal-700 data-[state=checked]:bg-teal-700"
                  />
                  <span className="text-sm text-slate-600">Quero receber novidades e promoções por e-mail e WhatsApp.</span>
                </label>
              </section>
            </>
          )}

          {stepKey === "contract" && (
            <>
              {!contract ? (
                <section className="flex flex-col items-center gap-3 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200/60">
                  {contractError ? (
                    <>
                      <p className="text-sm text-slate-600">{contractError}</p>
                      <button
                        type="button"
                        onClick={() => setContractReload((n) => n + 1)}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 active:bg-slate-100"
                      >
                        Tentar novamente
                      </button>
                    </>
                  ) : (
                    <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
                  )}
                </section>
              ) : (
                <>
                  <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/60">
                    <div className="bg-gradient-to-br from-teal-700 to-teal-900 px-4 py-4 text-white sm:px-5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-100">
                        {PORTAL_BRAND.shortName}
                      </p>
                      <h2 className="mt-1 text-lg font-semibold leading-snug">{contract.title.split(" — ")[0]}</h2>
                      <p className="mt-1 text-sm text-teal-50/90">{contract.subtitle}</p>
                    </div>
                    <dl className="divide-y divide-slate-100 px-4 text-sm sm:px-5">
                      <div className="py-3">
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Locador</dt>
                        <dd className="mt-0.5 text-slate-800">
                          {contract.locador.nome} · CNPJ {contract.locador.documento}
                        </dd>
                      </div>
                      <div className="py-3">
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Locatário</dt>
                        <dd className="mt-0.5 text-slate-800">
                          {`${form.firstName} ${form.lastName}`.trim() || "—"}
                          <span className="block text-xs text-slate-500">
                            {[form.isForeign ? form.documentNumber : form.documentNumber && `CPF ${form.documentNumber}`, form.email, form.phone]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="flex gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
                    <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <p className="text-sm font-medium leading-relaxed text-red-800">{contract.parentsNotice}</p>
                  </section>

                  <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                    <h2 className="mb-3 font-semibold text-slate-900">Regras principais</h2>
                    <ul className="space-y-2.5">
                      {contract.keyRules.map((rule) => (
                        <li key={rule} className="flex gap-2.5 text-sm leading-snug text-slate-700">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                          <span>{rule}</span>
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/60">
                    <button
                      type="button"
                      onClick={() => setShowFullContract((v) => !v)}
                      aria-expanded={showFullContract}
                      className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left active:bg-slate-50 sm:px-5"
                    >
                      <span>
                        <span className="block font-semibold text-slate-900">Contrato completo</span>
                        <span className="text-xs text-slate-500">{contract.clauses.length} cláusulas · leia antes de assinar</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-teal-700">
                        {showFullContract ? "Recolher" : "Ler contrato"}
                      </span>
                    </button>
                    {showFullContract && (
                      <div className="max-h-[60vh] space-y-4 overflow-y-auto border-t border-slate-100 px-4 py-4 sm:px-5">
                        {contract.clauses.map((clause) => (
                          <div key={clause.id}>
                            <h3 className="text-sm font-semibold text-slate-900">{clause.title}</h3>
                            <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{clause.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/60 sm:p-5">
                    <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                      <FileSignature className="h-4 w-4 text-teal-700" /> Sua assinatura
                    </h2>
                    <SignaturePad
                      value={signature}
                      invalid={Boolean(errors.signature)}
                      onChange={(value) => {
                        setSignature(value);
                        if (value && errors.signature) setErrors((prev) => ({ ...prev, signature: undefined }));
                      }}
                    />
                    {errors.signature && <p className="text-xs font-medium text-red-600">{errors.signature}</p>}
                    <p className="text-xs text-slate-500">
                      {`${form.firstName} ${form.lastName}`.trim()} · {new Date().toLocaleDateString("pt-BR")}
                    </p>
                    <label className="flex cursor-pointer items-start gap-3 border-t border-slate-100 pt-3">
                      <Checkbox
                        checked={form.contractAccepted}
                        onCheckedChange={(c) => set("contractAccepted", c === true)}
                        aria-label="Li e aceito o contrato"
                        className="mt-0.5 h-5 w-5 border-slate-300 data-[state=checked]:border-teal-700 data-[state=checked]:bg-teal-700"
                      />
                      <span className="text-sm leading-relaxed text-slate-700">{contract.declaration}</span>
                    </label>
                    {errors.contractAccepted && (
                      <p className="pl-8 text-xs font-medium text-red-600">{errors.contractAccepted}</p>
                    )}
                  </section>

                  <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-slate-500">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Ao concluir, enviamos uma cópia do cadastro e do contrato assinado para{" "}
                      <strong className="text-slate-700">{form.email || "seu e-mail"}</strong> e para{" "}
                      {contract.copyEmail}. A assinatura registra data, hora e IP.
                    </span>
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Barra de ações fixa */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        {form.stayType === "day_use" && (quote || quoteLoading) && (
          <div className="mx-auto flex max-w-2xl items-center justify-between px-4 pt-2 text-sm sm:px-6">
            <span className="text-slate-500">Day Use · {form.dayUseAdults + form.dayUseChildren} pessoa(s)</span>
            <span className="font-bold text-slate-900">
              {quoteLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : quote ? brl(quote.total) : ""}
            </span>
          </div>
        )}
        <div className="mx-auto flex max-w-2xl gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          <button
            type="button"
            onClick={goBack}
            disabled={submitting}
            className="flex h-12 w-24 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 active:bg-slate-100 disabled:opacity-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>
          <button
            type="button"
            onClick={goNext}
            disabled={submitting}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 text-base font-semibold text-white active:bg-teal-800 disabled:opacity-70"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Enviando…
              </>
            ) : step === STEPS.length - 1 ? (
              <>
                <Check className="h-4 w-4" />{" "}
                {form.stayType === "day_use" && quote?.paymentMode === "pix_on_signup"
                  ? "Concluir e pagar"
                  : isCompleting
                    ? "Salvar cadastro"
                    : "Concluir cadastro"}
              </>
            ) : (
              <>
                Continuar <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {submitting && <ProcessingModal email={form.email.trim()} dayUse={form.stayType === "day_use"} />}
    </div>
  );
}
