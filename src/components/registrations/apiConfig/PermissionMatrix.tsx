import { useMemo, useState } from "react";
import { ChevronDown, KeyRound, Lock, ShieldCheck, Sparkles, UserRound, Users } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PublicApiAction, PublicApiEndpointInfo, PublicApiModuleInfo } from "@/lib/api";
import { ACTION_LABEL, ACTIONS, AUTH_LABEL, MethodBadge, PERMISSION_PRESETS } from "./apiConfigShared";

const AUTH_ICON = { key: KeyRound, user: Users, guest: UserRound } as const;

export function PermissionMatrix({
  modules,
  endpoints,
  value,
  onChange,
}: {
  modules: PublicApiModuleInfo[];
  endpoints: PublicApiEndpointInfo[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const selected = useMemo(() => new Set(value), [value]);
  const grantable = useMemo(() => endpoints.filter((e) => !e.alwaysAllowed), [endpoints]);

  const byModule = useMemo(() => {
    const map = new Map<string, PublicApiEndpointInfo[]>();
    for (const endpoint of endpoints) {
      const list = map.get(endpoint.module) || [];
      list.push(endpoint);
      map.set(endpoint.module, list);
    }
    return map;
  }, [endpoints]);

  const setMany = (ids: string[], enabled: boolean) => {
    const next = new Set(selected);
    ids.forEach((id) => (enabled ? next.add(id) : next.delete(id)));
    onChange(grantable.map((e) => e.id).filter((id) => next.has(id)));
  };

  const activePreset = PERMISSION_PRESETS.find((preset) => {
    const ids = preset.pick(grantable);
    return ids.length === value.length && ids.every((id) => selected.has(id));
  });

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <Sparkles className="h-3.5 w-3.5" /> Perfis prontos
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {PERMISSION_PRESETS.map((preset) => {
            const active = activePreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(preset.pick(grantable))}
                className={cn(
                  "rounded-xl border p-3 text-left transition-all",
                  active
                    ? "border-zinc-900 bg-zinc-50 shadow-sm ring-1 ring-zinc-900"
                    : "border-zinc-200 bg-white hover:border-zinc-300 hover:shadow-sm",
                )}
              >
                <p className={cn("text-sm font-semibold", active ? "text-zinc-950" : "text-zinc-800")}>{preset.label}</p>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-zinc-500">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-zinc-900" />
            <p className="text-sm font-semibold text-zinc-800">Permissões por módulo</p>
            <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[11px] font-semibold text-white">
              {value.length}/{grantable.length} endpoints
            </span>
          </div>
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => onChange(grantable.map((e) => e.id))}>
              Marcar tudo
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs text-rose-600 hover:text-rose-700" onClick={() => onChange([])}>
              Limpar
            </Button>
          </div>
        </div>

        <div className="hidden grid-cols-[minmax(0,1fr)_repeat(3,88px)_36px] items-center gap-2 border-b border-zinc-100 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 sm:grid">
          <span>Módulo</span>
          {ACTIONS.map((action) => (
            <span key={action} className="text-center">
              {ACTION_LABEL[action]}
            </span>
          ))}
          <span />
        </div>

        <div className="divide-y divide-zinc-100">
          {modules.map((module) => {
            const all = byModule.get(module.id) || [];
            const list = all.filter((e) => !e.alwaysAllowed);
            const enabledCount = list.filter((e) => selected.has(e.id)).length;
            const isOpen = expanded[module.id] ?? false;
            return (
              <div key={module.id}>
                <div className="grid grid-cols-[minmax(0,1fr)_36px] items-center gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_repeat(3,88px)_36px]">
                  <button
                    type="button"
                    className="min-w-0 text-left"
                    onClick={() => setExpanded((prev) => ({ ...prev, [module.id]: !isOpen }))}
                  >
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-zinc-800">{module.name}</p>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                          enabledCount === 0
                            ? "bg-zinc-100 text-zinc-500"
                            : enabledCount === list.length
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-700",
                        )}
                      >
                        {enabledCount}/{list.length}
                      </span>
                    </div>
                    <p className="truncate text-xs text-zinc-500">{module.description}</p>
                  </button>

                  <div className="col-span-2 row-start-2 flex gap-3 sm:col-span-1 sm:row-start-auto sm:contents">
                    {ACTIONS.map((action) => (
                      <ActionCell
                        key={action}
                        action={action}
                        endpoints={list.filter((e) => e.action === action)}
                        selected={selected}
                        onToggle={setMany}
                      />
                    ))}
                  </div>

                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="col-start-2 row-start-1 h-8 w-8 sm:col-start-auto sm:row-start-auto"
                    onClick={() => setExpanded((prev) => ({ ...prev, [module.id]: !isOpen }))}
                  >
                    <ChevronDown className={cn("h-4 w-4 text-zinc-400 transition-transform", isOpen && "rotate-180")} />
                  </Button>
                </div>

                {isOpen ? (
                  <div className="space-y-1.5 bg-zinc-50/70 px-3 pb-3 pt-1 sm:px-4">
                    {all.map((endpoint) => {
                      const AuthIcon = AUTH_ICON[endpoint.auth];
                      const on = selected.has(endpoint.id);
                      if (endpoint.alwaysAllowed) {
                        return (
                          <div
                            key={endpoint.id}
                            className="flex items-center gap-3 rounded-xl border border-dashed border-zinc-300 bg-white/60 px-3 py-2.5"
                          >
                            <MethodBadge method={endpoint.method} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-mono text-xs font-semibold text-zinc-800">{endpoint.path}</p>
                              <p className="truncate text-[11px] text-zinc-500">{endpoint.description}</p>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                              <Lock className="h-3 w-3" /> Sempre liberado
                            </span>
                          </div>
                        );
                      }
                      return (
                        <label
                          key={endpoint.id}
                          className={cn(
                            "flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-3 py-2.5 transition-colors",
                            on ? "border-zinc-300" : "border-zinc-200 opacity-80 hover:opacity-100",
                          )}
                        >
                          <MethodBadge method={endpoint.method} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-mono text-xs font-semibold text-zinc-800">{endpoint.path}</p>
                            <p className="truncate text-[11px] text-zinc-500">{endpoint.description}</p>
                          </div>
                          <span className="hidden items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 lg:inline-flex">
                            <AuthIcon className="h-3 w-3" />
                            {AUTH_LABEL[endpoint.auth]}
                          </span>
                          {endpoint.mutates ? (
                            <span className="hidden items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 md:inline-flex">
                              <Lock className="h-3 w-3" /> Altera dados
                            </span>
                          ) : null}
                          <Switch checked={on} onCheckedChange={(checked) => setMany([endpoint.id], checked)} />
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ActionCell({
  action,
  endpoints,
  selected,
  onToggle,
}: {
  action: PublicApiAction;
  endpoints: PublicApiEndpointInfo[];
  selected: Set<string>;
  onToggle: (ids: string[], enabled: boolean) => void;
}) {
  if (!endpoints.length) {
    return (
      <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-300">
        <span className="sm:hidden">{ACTION_LABEL[action]}</span>—
      </div>
    );
  }
  const count = endpoints.filter((e) => selected.has(e.id)).length;
  const state: boolean | "indeterminate" = count === 0 ? false : count === endpoints.length ? true : "indeterminate";
  return (
    <label className="flex cursor-pointer items-center justify-center gap-1.5">
      <Checkbox
        checked={state}
        onCheckedChange={() => onToggle(endpoints.map((e) => e.id), state !== true)}
        aria-label={ACTION_LABEL[action]}
        className="h-5 w-5 rounded-md data-[state=indeterminate]:border-zinc-900 data-[state=indeterminate]:bg-zinc-200 data-[state=indeterminate]:text-zinc-900"
      />
      <span className="text-xs text-zinc-600 sm:hidden">{ACTION_LABEL[action]}</span>
      <span className="hidden text-[10px] text-zinc-400 sm:inline">{endpoints.length}</span>
    </label>
  );
}
