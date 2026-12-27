import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PublicApiAction, PublicApiEndpointInfo } from "@/lib/api";

export const METHOD_STYLES: Record<string, string> = {
  GET: "bg-white text-zinc-700 ring-zinc-300",
  POST: "bg-zinc-900 text-white ring-zinc-900",
  PUT: "bg-zinc-700 text-white ring-zinc-700",
  PATCH: "bg-zinc-200 text-zinc-800 ring-zinc-300",
  DELETE: "bg-rose-50 text-rose-700 ring-rose-200",
};

export const ACTION_LABEL: Record<PublicApiAction, string> = {
  read: "Leitura",
  write: "Edição",
  delete: "Remoção",
};

export const ACTIONS: PublicApiAction[] = ["read", "write", "delete"];

export const AUTH_LABEL: Record<PublicApiEndpointInfo["auth"], string> = {
  key: "Somente chave",
  user: "Chave + token do usuário",
  guest: "Chave + token do hóspede",
};

export function MethodBadge({ method, className }: { method: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-[58px] shrink-0 justify-center rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ring-1",
        METHOD_STYLES[method] || "bg-zinc-100 text-zinc-600 ring-zinc-200",
        className,
      )}
    >
      {method}
    </span>
  );
}

export async function copyText(value: string, label = "Copiado") {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(label);
    return true;
  } catch {
    toast.error("Não foi possível copiar. Selecione o texto manualmente.");
    return false;
  }
}

export function CopyButton({
  value,
  label = "Copiado para a área de transferência",
  className,
  tone = "light",
  text,
}: {
  value: string;
  label?: string;
  className?: string;
  tone?: "light" | "dark";
  text?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size={text ? "sm" : "icon"}
      variant="ghost"
      className={cn(
        text ? "h-8 gap-1.5 px-2.5 text-xs" : "h-8 w-8",
        tone === "dark" ? "text-zinc-300 hover:bg-white/10 hover:text-white" : "text-zinc-500 hover:text-zinc-900",
        className,
      )}
      onClick={async () => {
        if (await copyText(value, label)) {
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
      {text ? <span>{done ? "Copiado" : text}</span> : <span className="sr-only">Copiar</span>}
    </Button>
  );
}

export function CodeBlock({ code, className }: { code: string; className?: string }) {
  return (
    <div className={cn("group relative overflow-hidden rounded-xl bg-zinc-950 ring-1 ring-zinc-800", className)}>
      <CopyButton value={code} tone="dark" className="absolute right-2 top-2 opacity-80 group-hover:opacity-100" />
      <pre className="overflow-x-auto p-4 pr-12 font-mono text-[11.5px] leading-relaxed text-zinc-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function formatDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function relativeTime(iso: string | null | undefined) {
  if (!iso) return "Nunca usada";
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "—";
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value || 0);
}

export function sampleBody(endpoint: PublicApiEndpointInfo): Record<string, unknown> | null {
  switch (endpoint.id) {
    case "auth.login":
      return { type: "staff", email: "gestor@empresa.com", password: "sua-senha" };
    case "auth.refresh":
      return { refreshToken: "<refreshToken>" };
    case "guest.orders.create":
      return { items: [{ productId: 12, quantity: 2 }], notes: "Sem gelo" };
    case "guest.requests.create":
      return { category: "housekeeping", description: "Toalhas extras, por favor", priority: "normal" };
    default:
      return null;
  }
}

export function buildCurl(baseUrl: string, endpoint: PublicApiEndpointInfo, apiKey = "usk_live_xxxxxxxx") {
  const path = endpoint.path.replace("{id}", "123");
  const lines = [`curl -X ${endpoint.method} "${baseUrl}${path}" \\`, `  -H "X-API-Key: ${apiKey}"`];
  if (endpoint.auth !== "key") {
    lines[lines.length - 1] += " \\";
    lines.push(`  -H "Authorization: Bearer <accessToken>"`);
  }
  const body = sampleBody(endpoint);
  if (body) {
    lines[lines.length - 1] += " \\";
    lines.push(`  -H "Content-Type: application/json" \\`);
    lines.push(`  -d '${JSON.stringify(body)}'`);
  }
  return lines.join("\n");
}

export interface PermissionPreset {
  id: string;
  label: string;
  description: string;
  pick: (endpoints: PublicApiEndpointInfo[]) => string[];
}

export const PERMISSION_PRESETS: PermissionPreset[] = [
  {
    id: "manager",
    label: "App do gestor",
    description: "Login, dashboard, propriedades, reservas, calendário, check-in/out e governança",
    pick: (eps) => eps.filter((e) => e.module !== "guest").map((e) => e.id),
  },
  {
    id: "guest",
    label: "App do hóspede",
    description: "Login, estadia, cardápio, pedidos, solicitações e consumo",
    pick: (eps) => eps.filter((e) => e.module === "guest" || e.module === "auth").map((e) => e.id),
  },
  {
    id: "readonly",
    label: "Somente leitura",
    description: "Todas as consultas GET, sem alterar dados",
    pick: (eps) => eps.filter((e) => e.action === "read" || e.module === "auth").map((e) => e.id),
  },
  {
    id: "full",
    label: "Acesso total",
    description: "Todos os endpoints da v1",
    pick: (eps) => eps.map((e) => e.id),
  },
];
