import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ScanFace } from "lucide-react";
import { api, type GuestPortalRegistrationListItem } from "@/lib/api";
import { cn } from "@/lib/utils";

export const GUEST_PORTAL_REGISTRATIONS_QUERY_KEY = ["guest-portal-registrations", "pending_review"] as const;

const fmtDoc = (type: string | null, value: string | null) => {
  if (!value) return "—";
  const d = value.replace(/\D/g, "");
  if (type === "cpf" && d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return value;
};

/** Aviso de cadastros feitos pelo portal do hóspede aguardando conferência. */
export function GuestPortalRegistrationsBanner({
  onOpenGuest,
}: {
  onOpenGuest: (item: GuestPortalRegistrationListItem) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { data } = useQuery({
    queryKey: GUEST_PORTAL_REGISTRATIONS_QUERY_KEY,
    queryFn: async () => {
      const res = await api.listGuestPortalRegistrations({ status: "pending_review" });
      return res.success && res.data ? res.data : { pending: 0, items: [] };
    },
    refetchInterval: 60_000,
  });

  if (!data?.pending) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white">
          <ScanFace className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-950">
            {data.pending} cadastro{data.pending > 1 ? "s" : ""} pelo portal aguardando conferência
          </p>
          <p className="text-xs text-amber-800">
            Confira documento e selfie e vincule a acomodação (Nova reserva) no detalhe do hóspede.
          </p>
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-amber-800 transition-transform", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <ul className="divide-y divide-amber-200/70 border-t border-amber-200 bg-white/60">
          {data.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onOpenGuest(item)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-amber-100/50"
              >
                {item.selfieUrl ? (
                  <img src={item.selfieUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-amber-200" />
                ) : (
                  <div className="h-9 w-9 shrink-0 rounded-full bg-amber-100" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.guest.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {fmtDoc(item.guest.documentType, item.guest.documentNumber)} · {item.guest.phone || item.guest.email || "—"}
                    {item.guest.city ? ` · ${item.guest.city}${item.guest.state ? `/${item.guest.state}` : ""}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-medium text-amber-800">Abrir</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
