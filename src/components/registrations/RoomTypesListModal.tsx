import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { LateralSheet, LateralSheetSummary } from "@/components/registrations/LateralSheet";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { toast } from "sonner";
import {
  BedDouble,
  Users,
  Maximize,
  Wifi,
  Tv,
  AirVent,
  Coffee,
  Bath,
  Car,
  UtensilsCrossed,
  Dumbbell,
  Waves,
  Mountain,
  Plus,
  Search,
  Edit,
  Trash2,
  Hotel,
  Building,
  Home,
  Palmtree,
  DollarSign,
  UserCheck,
  Eye,
  MoreVertical,
  Copy,
  Loader2,
  X,
  ChevronRight,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RoomTypeModal } from "./RoomTypeModal";
import { RoomsByTypeModal } from "./RoomsByTypeModal";

interface RoomTypesListModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const amenityIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  wifi: Wifi,
  tv: Tv,
  ac: AirVent,
  coffee: Coffee,
  bath: Bath,
  parking: Car,
  breakfast: UtensilsCrossed,
  gym: Dumbbell,
  pool: Waves,
  view: Mountain,
};

/** Chave canônica → UI (evita Apart-Hotel duplicado) */
const propertyTypeConfig: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; label: string; color: string }
> = {
  hotel: { icon: Hotel, label: "Hotel", color: "from-blue-500 to-blue-600" },
  "apart-hotel": { icon: Building, label: "Apart-Hotel", color: "from-violet-500 to-violet-600" },
  loft: { icon: Home, label: "Loft", color: "from-emerald-500 to-emerald-600" },
  temporada: { icon: Palmtree, label: "Temporada", color: "from-amber-500 to-amber-600" },
  hostel: { icon: Building, label: "Hostel", color: "from-slate-500 to-slate-600" },
  resort: { icon: Palmtree, label: "Resort", color: "from-cyan-500 to-cyan-600" },
};

function normalizePropertyType(raw: string): string {
  const t = (raw || "hotel").toLowerCase().trim();
  if (t === "apart" || t === "apart_hotel" || t === "aparthotel") return "apart-hotel";
  return propertyTypeConfig[t] ? t : "hotel";
}

const PLACEHOLDER_IMAGE =
  "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=400";

export interface RoomTypeDisplay {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  propertyId?: number | null;
  propertyName?: string | null;
  propertyType: string;
  pricingModel: string;
  maxGuests: number;
  maxAdults?: number;
  maxChildren?: number;
  size: number;
  basePrice: number;
  amenities: string[];
  isActive: boolean;
  roomCount: number;
  image: string;
}

function mapApiRoomTypeToDisplay(rt: Record<string, unknown>): RoomTypeDisplay {
  const amenities = (rt.amenities as Array<{ icon?: string; code?: string }>) ?? [];
  const amenityCodes = amenities
    .map((a) => (a?.icon || a?.code || "") as string)
    .filter(Boolean);
  const images = (rt.images as string[] | null) ?? null;
  return {
    id: Number(rt.id),
    name: String(rt.name ?? ""),
    code: String(rt.code ?? ""),
    description: rt.description != null ? String(rt.description) : null,
    propertyId: rt.propertyId != null ? Number(rt.propertyId) : null,
    propertyName: rt.propertyName != null ? String(rt.propertyName) : null,
    propertyType: normalizePropertyType(String(rt.propertyType ?? "hotel")),
    pricingModel: String(rt.pricingStyle ?? "per_unit"),
    maxGuests: Number(rt.maxGuests ?? 2),
    maxAdults: Number(rt.maxAdults ?? 2),
    maxChildren: Number(rt.maxChildren ?? 0),
    size: Number(rt.sizeM2 ?? 0),
    basePrice: Number(rt.basePrice ?? 0),
    amenities: amenityCodes,
    isActive: (rt.status ?? "active") === "active",
    roomCount: 0,
    image: Array.isArray(images) && images[0] ? images[0] : PLACEHOLDER_IMAGE,
  };
}

export function RoomTypesListModal({ open, onOpenChange }: RoomTypesListModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPropertyType, setSelectedPropertyType] = useState<string | null>(null);
  const [newRoomTypeModalOpen, setNewRoomTypeModalOpen] = useState(false);
  const [editingRoomTypeId, setEditingRoomTypeId] = useState<number | null>(null);
  const [roomsByTypeModalOpen, setRoomsByTypeModalOpen] = useState(false);
  const [selectedRoomType, setSelectedRoomType] = useState<RoomTypeDisplay | null>(null);
  const [roomTypes, setRoomTypes] = useState<RoomTypeDisplay[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadRoomTypes = async () => {
    try {
      setIsLoading(true);
      const res = await api.getRoomTypes();
      if (res.success && res.data?.roomTypes) {
        const list = Array.isArray(res.data.roomTypes) ? res.data.roomTypes : [];
        setRoomTypes(list.map((rt: Record<string, unknown>) => mapApiRoomTypeToDisplay(rt)));
      } else {
        setRoomTypes([]);
      }
    } catch (e) {
      console.error(e);
      toast.error("Erro ao carregar tipos de quarto");
      setRoomTypes([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setSearchQuery("");
      setSelectedPropertyType(null);
      void loadRoomTypes();
    }
  }, [open]);

  const handleViewRooms = (roomType: RoomTypeDisplay) => {
    setSelectedRoomType(roomType);
    setRoomsByTypeModalOpen(true);
  };

  const handleEditRoomType = (roomType: RoomTypeDisplay) => {
    setEditingRoomTypeId(roomType.id);
    setNewRoomTypeModalOpen(true);
  };

  const handleOpenNewRoomType = () => {
    setEditingRoomTypeId(null);
    setNewRoomTypeModalOpen(true);
  };

  const filteredRoomTypes = useMemo(
    () =>
      roomTypes.filter((type) => {
        const q = searchQuery.toLowerCase().trim();
        const matchesSearch =
          !q ||
          type.name.toLowerCase().includes(q) ||
          type.code.toLowerCase().includes(q) ||
          (type.description ?? "").toLowerCase().includes(q) ||
          (type.propertyName ?? "").toLowerCase().includes(q);
        const matchesPropertyType =
          !selectedPropertyType || type.propertyType === selectedPropertyType;
        return matchesSearch && matchesPropertyType;
      }),
    [roomTypes, searchQuery, selectedPropertyType],
  );

  const stats = useMemo(
    () => ({
      total: roomTypes.length,
      active: roomTypes.filter((t) => t.isActive).length,
      byType: Object.keys(propertyTypeConfig).reduce(
        (acc, key) => {
          acc[key] = roomTypes.filter((t) => t.propertyType === key).length;
          return acc;
        },
        {} as Record<string, number>,
      ),
    }),
    [roomTypes],
  );

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedPropertyType(null);
  };

  const hasFilters = !!searchQuery.trim() || selectedPropertyType !== null;

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Tipos de Quarto"
        subtitle="Categorias de acomodação e tarifação"
        badge="Cadastros"
        badgeIcon={BedDouble}
        progress={stats.total ? Math.min(100, (stats.active / Math.max(1, stats.total)) * 100) : 10}
        headerMeta={`${stats.total} cadastrados · ${filteredRoomTypes.length} exibindo`}
        maxWidthClass="sm:max-w-5xl"
        contentClassName="p-0 flex flex-col min-h-0"
        sidebar={
          <>
            <div className="flex-1 space-y-1 p-4">
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Propriedade
              </p>
              <button
                type="button"
                onClick={() => setSelectedPropertyType(null)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition",
                  selectedPropertyType === null ? "bg-sky-50 ring-1 ring-sky-200 font-medium text-sky-900" : "hover:bg-slate-100 text-slate-700",
                )}
              >
                Todos
                <span className="text-xs tabular-nums text-slate-400">{stats.total}</span>
              </button>
              {Object.entries(propertyTypeConfig).map(([key, config]) => {
                const count = stats.byType[key] || 0;
                if (count === 0 && selectedPropertyType !== key) return null;
                const Icon = config.icon;
                const cur = selectedPropertyType === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedPropertyType((prev) => (prev === key ? null : key))}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition",
                      cur ? "bg-sky-50 ring-1 ring-sky-200" : "hover:bg-slate-100",
                    )}
                  >
                    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", cur ? "bg-sky-600 text-white" : "bg-slate-200 text-slate-500")}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className={cn("min-w-0 flex-1 text-sm font-medium", cur ? "text-sky-900" : "text-slate-700")}>
                      {config.label}
                    </span>
                    <span className="text-xs tabular-nums text-slate-400">{count}</span>
                  </button>
                );
              })}
            </div>
            <LateralSheetSummary
              rows={[
                { label: "Total", value: stats.total },
                { label: "Ativos", value: stats.active, emphasis: true },
                { label: "Exibindo", value: filteredRoomTypes.length },
              ]}
            />
          </>
        }
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <Button variant="outline" className="border-slate-200" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={handleOpenNewRoomType}>
              <Plus className="mr-1.5 h-4 w-4" />
              Novo tipo
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        }
      >
            <div className="shrink-0 border-b border-slate-200 px-6 py-4 space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Buscar por nome, código, propriedade…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-10 border-slate-200 pl-10"
                />
              </div>
              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 text-muted-foreground">
                  <X className="h-3.5 w-3.5 mr-1" />
                  Limpar filtros
                </Button>
              )}
            </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-20">
                <Loader2 className="h-9 w-9 animate-spin text-blue-500 mb-3" />
                <p className="text-sm text-muted-foreground">Carregando tipos de quarto…</p>
              </div>
            ) : filteredRoomTypes.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <BedDouble className="h-14 w-14 text-muted-foreground/30 mb-3" />
                <h3 className="text-base font-medium">Nenhum tipo encontrado</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                  {roomTypes.length === 0
                    ? "Cadastre o primeiro tipo de quarto para começar."
                    : "Ajuste a busca ou os filtros, ou cadastre um novo tipo."}
                </p>
                <div className="flex gap-2 mt-4">
                  {hasFilters && (
                    <Button variant="outline" onClick={clearFilters}>
                      Limpar filtros
                    </Button>
                  )}
                  <Button onClick={handleOpenNewRoomType}>
                    <Plus className="h-4 w-4 mr-2" />
                    Novo tipo
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pb-2">
                {filteredRoomTypes.map((roomType) => {
                  const propConfig = propertyTypeConfig[roomType.propertyType];
                  const PropIcon = propConfig?.icon || Hotel;

                  return (
                    <div
                      key={roomType.id}
                      className={`group rounded-xl border overflow-hidden bg-card transition-shadow hover:shadow-md ${
                        roomType.isActive ? "border-border" : "border-border/50 opacity-80"
                      }`}
                    >
                      <div className="relative h-32 overflow-hidden">
                        <img
                          src={roomType.image}
                          alt={roomType.name}
                          className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

                        <div className="absolute top-2 left-2 flex flex-wrap gap-1 max-w-[75%]">
                          <Badge
                            className={`bg-gradient-to-r ${propConfig?.color || "from-gray-500 to-gray-600"} text-white border-0 text-[10px]`}
                          >
                            <PropIcon className="h-3 w-3 mr-0.5" />
                            {propConfig?.label}
                          </Badge>
                          {roomType.pricingModel === "per_person" ? (
                            <Badge className="bg-blue-500/90 text-white border-0 text-[10px]">
                              <UserCheck className="h-3 w-3 mr-0.5" />
                              Por pessoa
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-500/90 text-white border-0 text-[10px]">
                              <DollarSign className="h-3 w-3 mr-0.5" />
                              Por unidade
                            </Badge>
                          )}
                        </div>

                        <div className="absolute top-2 right-2">
                          <Badge
                            className={
                              roomType.isActive
                                ? "bg-emerald-500 text-white border-0 text-[10px]"
                                : "bg-gray-500 text-white border-0 text-[10px]"
                            }
                          >
                            {roomType.isActive ? "Ativo" : "Inativo"}
                          </Badge>
                        </div>

                        <div className="absolute bottom-2 left-2 right-2 flex justify-between items-end gap-2">
                          <div className="min-w-0">
                            <p className="text-white font-semibold text-base leading-tight truncate">
                              {roomType.name}
                            </p>
                            <p className="text-white/75 text-xs truncate">
                              {roomType.code}
                              {roomType.propertyName ? ` · ${roomType.propertyName}` : ""}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-white font-semibold text-sm">
                              {roomType.basePrice > 0
                                ? `R$ ${roomType.basePrice.toLocaleString("pt-BR")}`
                                : "—"}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="p-3 space-y-2.5">
                        {roomType.description ? (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {roomType.description}
                          </p>
                        ) : null}

                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" />
                            Até {roomType.maxGuests}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Maximize className="h-3.5 w-3.5" />
                            {roomType.size > 0 ? `${roomType.size} m²` : "—"}
                          </span>
                        </div>

                        {(roomType.amenities?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(roomType.amenities || []).slice(0, 5).map((amenity) => {
                              const AmenityIcon = amenityIcons[amenity];
                              return AmenityIcon ? (
                                <div
                                  key={amenity}
                                  className="p-1 rounded-md bg-muted"
                                  title={amenity}
                                >
                                  <AmenityIcon className="h-3 w-3 text-muted-foreground" />
                                </div>
                              ) : null;
                            })}
                            {(roomType.amenities?.length ?? 0) > 5 && (
                              <div className="px-1.5 py-1 rounded-md bg-muted text-[10px] text-muted-foreground">
                                +{(roomType.amenities?.length ?? 0) - 5}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                          <div className="flex gap-1.5 min-w-0">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8"
                              onClick={() => handleEditRoomType(roomType)}
                            >
                              <Edit className="h-3.5 w-3.5 mr-1" />
                              Editar
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8"
                              onClick={() => handleViewRooms(roomType)}
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              Quartos
                            </Button>
                          </div>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0 shrink-0">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem>
                                <Copy className="h-4 w-4 mr-2" />
                                Duplicar
                              </DropdownMenuItem>
                              <DropdownMenuItem className="text-destructive">
                                <Trash2 className="h-4 w-4 mr-2" />
                                Excluir
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </LateralSheet>

      <RoomTypeModal
        open={newRoomTypeModalOpen}
        editId={editingRoomTypeId}
        onOpenChange={(isOpen) => {
          setNewRoomTypeModalOpen(isOpen);
          if (!isOpen) {
            setEditingRoomTypeId(null);
            void loadRoomTypes();
          }
        }}
      />

      <RoomsByTypeModal
        open={roomsByTypeModalOpen}
        onOpenChange={setRoomsByTypeModalOpen}
        roomType={selectedRoomType}
      />
    </>
  );
}
