/**
 * Status operacional exibido / usado para bloquear reserva.
 * Alinha mapa de quartos e nova reserva com governança (limpo, sujo, limpeza, manutenção).
 */
export type UnitOperationalStatus =
  | "available"
  | "occupied"
  | "checkout"
  | "cleaning"
  | "maintenance"
  | "blocked"
  | "arrangement";

const KNOWN = new Set<UnitOperationalStatus>([
  "available",
  "occupied",
  "checkout",
  "cleaning",
  "maintenance",
  "blocked",
  "arrangement",
]);

export function resolveUnitOperationalStatus(options: {
  unitStatus?: string | null;
  activeTask?: { category?: string | null } | null;
  isOccupiedByReservation?: boolean;
  isCheckoutPassed?: boolean;
}): UnitOperationalStatus {
  const raw = String(options.unitStatus || "available").toLowerCase() as UnitOperationalStatus;
  const unitStatus: UnitOperationalStatus = KNOWN.has(raw) ? raw : "available";

  // Bloqueio e manutenção explícitos na unidade têm prioridade
  if (unitStatus === "blocked" || unitStatus === "maintenance") {
    return unitStatus;
  }

  // Tarefa ativa de governança
  if (options.activeTask?.category) {
    const category = String(options.activeTask.category).toLowerCase();
    if (category === "cleaning" || category === "limpeza") return "cleaning";
    if (category === "maintenance" || category === "manutencao" || category === "manutenção") {
      return "maintenance";
    }
    if (category === "arrangement" || category === "arrumacao" || category === "arrumação") {
      return "arrangement";
    }
  }

  // Hóspede presente (antes do horário de check-out)
  if (options.isOccupiedByReservation) {
    return "occupied";
  }

  // Check-out já passou → precisa limpeza
  if (options.isCheckoutPassed) {
    return "cleaning";
  }

  // Status de governança gravado na unidade (limpo / sujo / limpeza / arrumação)
  if (
    unitStatus === "available" ||
    unitStatus === "checkout" ||
    unitStatus === "cleaning" ||
    unitStatus === "arrangement"
  ) {
    return unitStatus;
  }

  return "available";
}
