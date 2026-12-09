import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { api } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import PropertyModal from "@/components/properties/PropertyModal";
import PropertyDetailSheet from "@/components/properties/PropertyDetailSheet";
import CleaningServiceModal from "@/components/properties/CleaningServiceModal";
import OwnerFinancialReportModal from "@/components/properties/OwnerFinancialReportModal";
import {
  Search,
  Plus,
  Building2,
  Hotel,
  Home,
  Building,
  Calendar,
  DollarSign,
  Users,
  Clock,
  Settings,
  TrendingUp,
  FileText,
  Brush,
  CalendarDays,
  CalendarRange,
  User,
  Percent,
  ChevronRight,
  MapPin,
  Phone,
  Mail,
  Star,
  Coffee,
  Wifi,
  Car,
  Dumbbell,
  Waves,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  Loader2,
  Trash2,
  Umbrella,
  Backpack,
} from "lucide-react";

type PropertyType = "hotel" | "apart-hotel" | "loft" | "temporada" | "hostel" | "resort";
type StayType = "daily" | "weekly" | "monthly" | "long-stay";

interface Property {
  id: string;
  name: string;
  type: PropertyType;
  address: string;
  units: number;
  occupancy: number;
  owner?: {
    id?: number;
    name: string;
    email: string;
    phone: string;
    commission: number;
  };
  rates: {
    daily: number;
    weekly: number;
    monthly: number;
  };
  amenities: string[];
  services: {
    cleaning: "per-stay" | "weekly" | "biweekly" | "monthly";
    coworking: boolean;
    rooftop: boolean;
  };
  status: "active" | "maintenance" | "inactive";
  checkInTime?: string;
  checkOutTime?: string;
  images?: string[];
  description?: string;
  zipCode?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  addressNumber?: string;
  email?: string;
  phone?: string;
  website?: string;
  settings?: {
    taxRate?: number;
    serviceFee?: number;
    [key: string]: any;
  };
  wifiNetwork?: string;
  wifiPassword?: string;
}

interface Contract {
  id: string;
  propertyId: string;
  propertyName: string;
  guestName: string;
  type: StayType;
  startDate: string;
  endDate: string;
  value: number;
  status: "active" | "pending" | "expired";
}

const LONG_STAY_TYPES = new Set(["monthly", "long_stay", "longstay", "long-stay"]);
const OCCUPANCY_STATUSES = new Set(["confirmed", "checked_in"]);

const toDateOnly = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const raw = String(value);
  const day = raw.includes("T") ? raw.split("T")[0] : raw.slice(0, 10);
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};

const toIsoDate = (value: unknown): string => {
  const d = toDateOnly(value);
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const guestDisplayName = (guest: any): string => {
  if (!guest) return "Hóspede";
  if (guest.name) return String(guest.name);
  const full = [guest.firstName, guest.lastName].filter(Boolean).join(" ").trim();
  return full || guest.email || "Hóspede";
};

const mapStayType = (raw: unknown): StayType => {
  const value = String(raw || "daily").toLowerCase();
  if (value === "weekly") return "weekly";
  if (value === "monthly") return "monthly";
  if (value === "long_stay" || value === "longstay" || value === "long-stay") return "long-stay";
  return "daily";
};

const isOccupiedToday = (reservation: any, today: Date): boolean => {
  if (!OCCUPANCY_STATUSES.has(String(reservation.status || ""))) return false;
  const checkIn = toDateOnly(reservation.checkIn);
  const checkOut = toDateOnly(reservation.checkOut);
  if (!checkIn || !checkOut) return false;
  return today >= checkIn && today < checkOut;
};

const computeOccupancyByProperty = (
  properties: Property[],
  reservations: any[],
): Record<string, number> => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const occupiedUnits = new Map<string, Set<string>>();

  for (const reservation of reservations) {
    if (!isOccupiedToday(reservation, today)) continue;
    const propertyId = String(reservation.propertyId ?? reservation.property?.id ?? "");
    const unitId = reservation.unitId ?? reservation.unit?.id;
    if (!propertyId || unitId == null) continue;
    if (!occupiedUnits.has(propertyId)) occupiedUnits.set(propertyId, new Set());
    occupiedUnits.get(propertyId)!.add(String(unitId));
  }

  const result: Record<string, number> = {};
  for (const property of properties) {
    const units = property.units || 0;
    const occupied = occupiedUnits.get(property.id)?.size || 0;
    result[property.id] = units > 0 ? Math.round((occupied / units) * 100) : 0;
  }
  return result;
};

const mapReservationToContract = (reservation: any): Contract | null => {
  const stayType = mapStayType(reservation.stayType);
  if (!LONG_STAY_TYPES.has(String(reservation.stayType || "").toLowerCase()) && stayType !== "monthly" && stayType !== "long-stay") {
    return null;
  }
  if (["cancelled", "no_show"].includes(String(reservation.status || ""))) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const checkIn = toDateOnly(reservation.checkIn);
  const checkOut = toDateOnly(reservation.checkOut);
  let status: Contract["status"] = "pending";
  if (checkIn && checkOut) {
    if (today >= checkIn && today < checkOut && OCCUPANCY_STATUSES.has(String(reservation.status || ""))) {
      status = "active";
    } else if (today >= checkOut || reservation.status === "checked_out") {
      status = "expired";
    } else if (reservation.status === "pending" || reservation.status === "confirmed") {
      status = "pending";
    }
  }

  return {
    id: String(reservation.id),
    propertyId: String(reservation.propertyId ?? reservation.property?.id ?? ""),
    propertyName: reservation.property?.name || "Propriedade",
    guestName: guestDisplayName(reservation.guest),
    type: stayType === "monthly" ? "monthly" : "long-stay",
    startDate: toIsoDate(reservation.checkIn),
    endDate: toIsoDate(reservation.checkOut),
    value: Number(reservation.totalAmount ?? reservation.contractValue ?? 0) || 0,
    status,
  };
};

const propertyTypeConfig: Record<
  PropertyType,
  { label: string; icon: React.ComponentType<any>; color: string; bgColor: string }
> = {
  hotel: {
    label: "Hotel",
    icon: Hotel,
    color: "text-blue-400",
    bgColor: "bg-blue-500/20",
  },
  "apart-hotel": {
    label: "Apart-Hotel",
    icon: Building2,
    color: "text-purple-400",
    bgColor: "bg-purple-500/20",
  },
  loft: {
    label: "Loft",
    icon: Home,
    color: "text-amber-400",
    bgColor: "bg-amber-500/20",
  },
  temporada: {
    label: "Temporada",
    icon: Building,
    color: "text-emerald-400",
    bgColor: "bg-emerald-500/20",
  },
  hostel: {
    label: "Hostel",
    icon: Backpack,
    color: "text-orange-400",
    bgColor: "bg-orange-500/20",
  },
  resort: {
    label: "Resort",
    icon: Umbrella,
    color: "text-cyan-400",
    bgColor: "bg-cyan-500/20",
  },
};

const stayTypeConfig: Record<
  StayType,
  { label: string; icon: React.ComponentType<any>; color: string }
> = {
  daily: { label: "Diária", icon: Calendar, color: "text-blue-400" },
  weekly: { label: "Semanal", icon: CalendarDays, color: "text-purple-400" },
  monthly: { label: "Mensal", icon: CalendarRange, color: "text-amber-400" },
  "long-stay": { label: "Long Stay", icon: Clock, color: "text-emerald-400" },
};

const amenityIcons: Record<string, React.ComponentType<any>> = {
  wifi: Wifi,
  pool: Waves,
  gym: Dumbbell,
  parking: Car,
  restaurant: Coffee,
  rooftop: Building,
  kitchenette: Coffee,
  concierge: User,
  bbq: Coffee,
  "beach-access": Waves,
};

// Mapear propriedade do backend para o formato da interface
const mapPropertyFromBackend = (property: any): Property => {
  // Extrair tarifas dos settings ou usar valores padrão
  const rates = property.settings?.rates || {};

  return {
    id: String(property.id),
    name: property.name,
    type: property.type as PropertyType,
    address: property.address || `${property.city || ''}, ${property.state || ''}`.trim() || 'Endereço não informado',
    units: property.unitsCount || 0,
    occupancy: 0, // sobrescrito com ocupação real das reservas
    owner: property.owner ? {
      id: property.owner.id,
      name: property.owner.name,
      email: property.owner.email,
      phone: property.owner.phone || '',
      commission: property.commissionRate || 0,
    } : undefined,
    rates: {
      daily: rates.daily || 0,
      weekly: rates.weekly || 0,
      monthly: rates.monthly || 0,
    },
    amenities: property.settings?.amenities || [],
    services: {
      cleaning: property.cleaningSchedule || 'per-stay',
      coworking: property.services?.coworking || false,
      rooftop: property.services?.rooftop || false,
    },
    status: property.status as "active" | "maintenance" | "inactive",
    checkInTime: property.settings?.checkInTime,
    checkOutTime: property.settings?.checkOutTime,
    images: property.images || [],
    description: property.settings?.description || "",
    zipCode: property.zipCode || property.zip_code || "",
    neighborhood: property.neighborhood || "",
    city: property.city || "",
    state: property.state || "",
    addressNumber: property.addressNumber || property.address_number || "",
    email: property.email || "",
    phone: property.phone || "",
    website: property.website || "",
    settings: {
      ...property.settings,
      taxRate: property.settings?.taxRate,
      serviceFee: property.settings?.serviceFee,
    },
    wifiNetwork: property.wifiNetwork || property.wifi_network || "",
    wifiPassword: property.wifiPassword || property.wifi_password || "",
  };
};

export default function HybridProperties() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("properties");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [isPropertyModalOpen, setIsPropertyModalOpen] = useState(false);
  const [isNewPropertyModalOpen, setIsNewPropertyModalOpen] = useState(false);
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [isCleaningModalOpen, setIsCleaningModalOpen] = useState(false);
  const [isFinancialReportModalOpen, setIsFinancialReportModalOpen] = useState(false);
  const [isEditPropertyModalOpen, setIsEditPropertyModalOpen] = useState(false);
  const [selectedCleaningProperty, setSelectedCleaningProperty] = useState<Property | null>(null);
  const [selectedOwnerProperty, setSelectedOwnerProperty] = useState<Property | null>(null);
  const queryClient = useQueryClient();

  const { data: propertiesData, isLoading, error, refetch } = useQuery({
    queryKey: ["properties"],
    queryFn: async () => {
      const response = await api.getProperties();
      if (response.success && response.data) {
        return response.data.properties.map(mapPropertyFromBackend);
      }
      throw new Error(response.error?.message || "Erro ao carregar propriedades");
    },
  });

  const { data: reservationsData } = useQuery({
    queryKey: ["hybrid-properties-reservations"],
    queryFn: async () => {
      const response = await api.getReservations({
        status: "pending,confirmed,checked_in,checked_out",
      });
      if (response.success && response.data) {
        return (response.data.reservations || []) as any[];
      }
      throw new Error(response.error?.message || "Erro ao carregar reservas");
    },
  });

  const rawProperties = propertiesData || [];
  const reservations = reservationsData || [];

  const occupancyByProperty = useMemo(
    () => computeOccupancyByProperty(rawProperties, reservations),
    [rawProperties, reservations],
  );

  const properties = useMemo(
    () =>
      rawProperties.map((property) => ({
        ...property,
        occupancy: occupancyByProperty[property.id] ?? 0,
      })),
    [rawProperties, occupancyByProperty],
  );

  const contracts = useMemo(() => {
    return reservations
      .map(mapReservationToContract)
      .filter((contract): contract is Contract => Boolean(contract));
  }, [reservations]);

  const filteredProperties = properties.filter((property) => {
    const matchesSearch =
      property.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      property.address.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = selectedType === "all" || property.type === selectedType;
    return matchesSearch && matchesType;
  });

  const stats = {
    totalUnits: properties.reduce((sum, p) => sum + p.units, 0),
    avgOccupancy:
      properties.length > 0
        ? properties.reduce((sum, p) => sum + p.occupancy, 0) / properties.length
        : 0,
    activeContracts: contracts.filter((c) => c.status === "active").length,
    monthlyRevenue: contracts
      .filter((c) => c.status === "active")
      .reduce((sum, c) => sum + c.value, 0),
  };

  const handlePropertyClick = (property: Property) => {
    setSelectedProperty(property);
    setIsPropertyModalOpen(true);
  };

  const liveSelectedProperty =
    selectedProperty
      ? properties.find((p) => p.id === selectedProperty.id) ?? selectedProperty
      : null;

  const propertyContracts = contracts.map((c) => ({
    id: c.id,
    propertyId: c.propertyId,
    guestName: c.guestName,
    type: c.type,
    startDate: c.startDate,
    endDate: c.endDate,
    value: c.value,
    status: c.status,
  }));

  // Mutation para deletar propriedade
  const deletePropertyMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await api.deleteProperty(id);
      if (!response.success) {
        throw new Error(response.error?.message || 'Erro ao deletar propriedade');
      }
    },
    onSuccess: () => {
      toast.success("Propriedade deletada com sucesso");
      queryClient.invalidateQueries({ queryKey: ["properties"] });
      queryClient.invalidateQueries({ queryKey: ["hybrid-properties-reservations"] });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Erro ao deletar propriedade');
    },
  });

  const handleDeleteProperty = (propertyId: string) => {
    if (confirm('Tem certeza que deseja deletar esta propriedade?')) {
      deletePropertyMutation.mutate(Number(propertyId));
    }
  };

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-96">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  if (error) {
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center justify-center h-96 gap-4">
          <p className="text-destructive">Erro ao carregar propriedades</p>
          <Button onClick={() => refetch()}>Tentar novamente</Button>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-purple-400 bg-clip-text text-transparent">
              Gestão Híbrida
            </h1>
            <p className="text-muted-foreground mt-1">
              Hotel • Apart-Hotel • Lofts • Temporada
            </p>
          </div>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => setIsContractModalOpen(true)}
              className="border-border/50 hover:bg-accent"
            >
              <FileText className="h-4 w-4 mr-2" />
              Novo Contrato
            </Button>
            <Button
              onClick={() => setIsNewPropertyModalOpen(true)}
              className="bg-gradient-to-r from-primary to-purple-600 hover:opacity-90"
            >
              <Plus className="h-4 w-4 mr-2" />
              Nova Propriedade
            </Button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="bg-gradient-to-br from-blue-500/10 to-blue-600/5 border-blue-500/20">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total de Unidades</p>
                  <p className="text-2xl font-bold text-blue-400">{stats.totalUnits}</p>
                </div>
                <div className="h-12 w-12 rounded-xl bg-blue-500/20 flex items-center justify-center">
                  <Building2 className="h-6 w-6 text-blue-400" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-emerald-500/10 to-emerald-600/5 border-emerald-500/20">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Ocupação Média</p>
                  <p className="text-2xl font-bold text-emerald-400">
                    {stats.avgOccupancy.toFixed(0)}%
                  </p>
                </div>
                <div className="h-12 w-12 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                  <TrendingUp className="h-6 w-6 text-emerald-400" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-purple-500/10 to-purple-600/5 border-purple-500/20">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Contratos Ativos</p>
                  <p className="text-2xl font-bold text-purple-400">
                    {stats.activeContracts}
                  </p>
                </div>
                <div className="h-12 w-12 rounded-xl bg-purple-500/20 flex items-center justify-center">
                  <FileText className="h-6 w-6 text-purple-400" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-amber-500/10 to-amber-600/5 border-amber-500/20">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Receita Mensal</p>
                  <p className="text-2xl font-bold text-amber-400">
                    R$ {(stats.monthlyRevenue / 1000).toFixed(1)}k
                  </p>
                </div>
                <div className="h-12 w-12 rounded-xl bg-amber-500/20 flex items-center justify-center">
                  <DollarSign className="h-6 w-6 text-amber-400" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar propriedades..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 bg-card/50 border-border/50"
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant={selectedType === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedType("all")}
            >
              Todos
            </Button>
            {Object.entries(propertyTypeConfig).map(([type, config]) => (
              <Button
                key={type}
                variant={selectedType === type ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedType(type)}
                className={selectedType !== type ? "border-border/50" : ""}
              >
                <config.icon className="h-4 w-4 mr-1" />
                {config.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Main Content */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="bg-card/50 border border-border/50">
            <TabsTrigger value="properties">
              <Building2 className="h-4 w-4 mr-2" />
              Propriedades
            </TabsTrigger>
            <TabsTrigger value="contracts">
              <FileText className="h-4 w-4 mr-2" />
              Contratos
            </TabsTrigger>
            <TabsTrigger value="owners">
              <Users className="h-4 w-4 mr-2" />
              Proprietários
            </TabsTrigger>
            <TabsTrigger value="services">
              <Brush className="h-4 w-4 mr-2" />
              Serviços
            </TabsTrigger>
          </TabsList>

          <TabsContent value="properties" className="mt-6">
            {filteredProperties.length === 0 ? (
              <Card className="bg-card/50 border-border/50">
                <CardContent className="py-12 text-center">
                  <Building2 className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">Nenhuma propriedade encontrada</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProperties.map((property) => {
                  const typeConfig = propertyTypeConfig[property.type] || propertyTypeConfig.hotel;
                  const TypeIcon = typeConfig.icon;

                  return (
                    <Card
                      key={property.id}
                      className="bg-card/50 border-border/50 hover:border-primary/50 transition-all cursor-pointer"
                      onClick={() => handlePropertyClick(property)}
                    >
                      <CardContent className="p-5">
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex items-center gap-3">
                            <div
                              className={`h-12 w-12 rounded-xl ${typeConfig.bgColor} flex items-center justify-center`}
                            >
                              <TypeIcon className={`h-6 w-6 ${typeConfig.color}`} />
                            </div>
                            <div>
                              <h4 className="font-semibold">{property.name}</h4>
                              <Badge className={`${typeConfig.bgColor} ${typeConfig.color}`}>
                                {typeConfig.label}
                              </Badge>
                            </div>
                          </div>
                          <Badge
                            variant={property.status === "active" ? "default" : "secondary"}
                            className={
                              property.status === "active"
                                ? "bg-emerald-500/20 text-emerald-400"
                                : ""
                            }
                          >
                            {property.status === "active" ? "Ativo" : "Manutenção"}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-1 text-sm text-muted-foreground mb-4">
                          <MapPin className="h-4 w-4" />
                          {property.address}
                        </div>

                        {/* Rates */}
                        {(property.rates?.daily > 0 || property.rates?.weekly > 0 || property.rates?.monthly > 0) && (
                          <div className="grid grid-cols-3 gap-2 mb-4 p-3 bg-muted/30 rounded-lg">
                            <div className="text-center">
                              <p className="text-xs text-muted-foreground">Diária</p>
                              <p className="font-semibold text-blue-400">
                                {property.rates?.daily > 0 ? `R$ ${property.rates?.daily}` : '-'}
                              </p>
                            </div>
                            <div className="text-center border-x border-border/50">
                              <p className="text-xs text-muted-foreground">Semana</p>
                              <p className="font-semibold text-purple-400">
                                {property.rates?.weekly > 0 ? `R$ ${property.rates?.weekly}` : '-'}
                              </p>
                            </div>
                            <div className="text-center">
                              <p className="text-xs text-muted-foreground">Mês</p>
                              <p className="font-semibold text-amber-400">
                                {property.rates?.monthly > 0 ? `R$ ${(property.rates?.monthly / 1000).toFixed(1)}k` : '-'}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Amenities */}
                        {property.amenities && property.amenities.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-4">
                            {property.amenities.slice(0, 4).map((amenity: string) => {
                              const AmenityIcon = amenityIcons[amenity] || Coffee;
                              return (
                                <Badge
                                  key={amenity}
                                  variant="outline"
                                  className="text-xs gap-1"
                                >
                                  <AmenityIcon className="h-3 w-3" />
                                  {amenity}
                                </Badge>
                              );
                            })}
                            {property.amenities.length > 4 && (
                              <Badge variant="outline" className="text-xs">
                                +{property.amenities.length - 4}
                              </Badge>
                            )}
                          </div>
                        )}

                        {/* Footer Stats */}
                        <div className="flex items-center justify-between pt-4 border-t border-border/50">
                          <div className="flex items-center gap-4">
                            <div>
                              <p className="text-lg font-bold">{property.units}</p>
                              <p className="text-xs text-muted-foreground">Unidades</p>
                            </div>
                            <div>
                              <p className="text-lg font-bold text-emerald-400">
                                {`${property.occupancy}%`}
                              </p>
                              <p className="text-xs text-muted-foreground">Ocupação</p>
                            </div>
                          </div>
                          {property.owner && (
                            <Badge variant="outline" className="gap-1">
                              <User className="h-3 w-3" />
                              {property.owner.commission}%
                            </Badge>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex gap-2 mt-4 pt-4 border-t border-border/50" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            onClick={() => {
                              setSelectedCleaningProperty(property);
                              setIsCleaningModalOpen(true);
                            }}
                          >
                            <Brush className="h-4 w-4 mr-1" />
                            Limpeza
                          </Button>
                          {property.owner && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => {
                                setSelectedOwnerProperty(property);
                                setIsFinancialReportModalOpen(true);
                              }}
                            >
                              <DollarSign className="h-4 w-4 mr-1" />
                              Financeiro
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => handleDeleteProperty(property.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="contracts" className="mt-6">
            <Card className="bg-card/50 border-border/50">
              <CardHeader>
                <CardTitle>Contratos de Long Stay</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {contracts.length === 0 ? (
                    <div className="text-center py-10 text-sm text-muted-foreground">
                      Nenhum contrato long stay encontrado nas reservas.
                    </div>
                  ) : (
                    contracts.map((contract) => {
                      const stayConfig = stayTypeConfig[contract.type] || stayTypeConfig["long-stay"];
                      const StayIcon = stayConfig.icon;

                      return (
                        <div
                          key={contract.id}
                          className="flex items-center justify-between p-4 bg-muted/30 rounded-lg"
                        >
                          <div className="flex items-center gap-4">
                            <div
                              className={`h-10 w-10 rounded-lg bg-${stayConfig.color.split("-")[1]}-500/20 flex items-center justify-center`}
                            >
                              <StayIcon className={`h-5 w-5 ${stayConfig.color}`} />
                            </div>
                            <div>
                              <p className="font-semibold">{contract.guestName}</p>
                              <p className="text-sm text-muted-foreground">
                                {contract.propertyName}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-6">
                            <Badge className={`${stayConfig.color}`}>
                              {stayConfig.label}
                            </Badge>
                            <div className="text-right">
                              <p className="text-sm text-muted-foreground">Período</p>
                              <p className="text-sm">
                                {contract.startDate
                                  ? new Date(contract.startDate).toLocaleDateString("pt-BR")
                                  : "—"}{" "}
                                -{" "}
                                {contract.endDate
                                  ? new Date(contract.endDate).toLocaleDateString("pt-BR")
                                  : "—"}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-sm text-muted-foreground">Valor</p>
                              <p className="font-bold text-emerald-400">
                                R$ {contract.value.toLocaleString("pt-BR")}
                              </p>
                            </div>
                            <Badge
                              className={
                                contract.status === "active"
                                  ? "bg-emerald-500/20 text-emerald-400"
                                  : contract.status === "expired"
                                    ? "bg-slate-500/20 text-slate-400"
                                    : "bg-amber-500/20 text-amber-400"
                              }
                            >
                              {contract.status === "active"
                                ? "Ativo"
                                : contract.status === "expired"
                                  ? "Encerrado"
                                  : "Pendente"}
                            </Badge>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="owners" className="mt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {properties
                .filter((p) => p.owner)
                .map((property) => (
                  <Card key={property.id} className="bg-card/50 border-border/50">
                    <CardContent className="p-5">
                      <div className="flex items-center gap-4 mb-4">
                        <div className="h-14 w-14 rounded-full bg-gradient-to-br from-primary/20 to-purple-500/20 flex items-center justify-center">
                          <User className="h-7 w-7 text-primary" />
                        </div>
                        <div>
                          <h4 className="font-semibold">{property.owner?.name}</h4>
                          <p className="text-sm text-muted-foreground">Proprietário</p>
                        </div>
                      </div>

                      <div className="space-y-2 mb-4">
                        <div className="flex items-center gap-2 text-sm">
                          <Mail className="h-4 w-4 text-muted-foreground" />
                          {property.owner?.email}
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <Phone className="h-4 w-4 text-muted-foreground" />
                          {property.owner?.phone}
                        </div>
                      </div>

                      <div className="p-3 bg-muted/30 rounded-lg mb-4">
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-muted-foreground">Propriedade</span>
                          <span className="font-medium">{property.name}</span>
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-sm text-muted-foreground">Comissão</span>
                          <Badge className="bg-emerald-500/20 text-emerald-400">
                            {property.owner?.commission}%
                          </Badge>
                        </div>
                      </div>

                      <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => {
                          setSelectedOwnerProperty(property);
                          setIsFinancialReportModalOpen(true);
                        }}
                      >
                        Ver Relatório Financeiro
                        <ChevronRight className="h-4 w-4 ml-2" />
                      </Button>
                    </CardContent>
                  </Card>
                ))}
            </div>
          </TabsContent>

          <TabsContent value="services" className="mt-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="bg-card/50 border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Brush className="h-5 w-5 text-primary" />
                    Configuração de Limpeza
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {properties.length === 0 ? (
                      <div className="text-center py-8 text-sm text-muted-foreground">
                        Nenhuma propriedade cadastrada.
                      </div>
                    ) : (
                      properties.map((property) => (
                        <div
                          key={property.id}
                          className="flex items-center justify-between p-3 bg-muted/30 rounded-lg"
                        >
                          <div>
                            <p className="font-medium">{property.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {(propertyTypeConfig[property.type] || propertyTypeConfig.hotel).label}
                            </p>
                          </div>
                          <div className="flex items-center gap-4">
                            <Badge
                              className={
                                property.services.cleaning === "per-stay"
                                  ? "bg-blue-500/20 text-blue-400"
                                  : property.services.cleaning === "weekly"
                                    ? "bg-purple-500/20 text-purple-400"
                                    : "bg-amber-500/20 text-amber-400"
                              }
                            >
                              {property.services.cleaning === "per-stay"
                                ? "Por Estadia"
                                : property.services.cleaning === "weekly"
                                  ? "Semanal"
                                  : property.services.cleaning === "biweekly"
                                    ? "Quinzenal"
                                    : "Mensal"}
                            </Badge>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedCleaningProperty(property);
                                setIsCleaningModalOpen(true);
                              }}
                            >
                              <Settings className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-card/50 border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Building className="h-5 w-5 text-primary" />
                    Serviços Adicionais
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {properties.length === 0 ? (
                      <div className="text-center py-8 text-sm text-muted-foreground">
                        Nenhuma propriedade cadastrada.
                      </div>
                    ) : (
                      properties.map((property) => (
                        <div
                          key={property.id}
                          className="flex items-center justify-between p-3 bg-muted/30 rounded-lg"
                        >
                          <div>
                            <p className="font-medium">{property.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {(propertyTypeConfig[property.type] || propertyTypeConfig.hotel).label}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <Badge
                              variant={property.services.coworking ? "default" : "outline"}
                              className={
                                property.services.coworking
                                  ? "bg-emerald-500/20 text-emerald-400"
                                  : ""
                              }
                            >
                              Coworking
                            </Badge>
                            <Badge
                              variant={property.services.rooftop ? "default" : "outline"}
                              className={
                                property.services.rooftop
                                  ? "bg-purple-500/20 text-purple-400"
                                  : ""
                              }
                            >
                              Rooftop
                            </Badge>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        <PropertyDetailSheet
          key={liveSelectedProperty?.id ?? "property-detail"}
          open={isPropertyModalOpen && !!liveSelectedProperty}
          onOpenChange={setIsPropertyModalOpen}
          property={liveSelectedProperty}
          contracts={propertyContracts}
          typeConfig={propertyTypeConfig}
          amenityIcons={amenityIcons}
          onEdit={() => {
            setIsPropertyModalOpen(false);
            setIsEditPropertyModalOpen(true);
          }}
          onCleaning={() => {
            if (!liveSelectedProperty) return;
            setSelectedCleaningProperty(liveSelectedProperty);
            setIsPropertyModalOpen(false);
            setIsCleaningModalOpen(true);
          }}
          onOwnerReport={() => {
            if (!liveSelectedProperty) return;
            setSelectedOwnerProperty(liveSelectedProperty);
            setIsPropertyModalOpen(false);
            setIsFinancialReportModalOpen(true);
          }}
        />

        {/* Nova propriedade */}
        <PropertyModal
          open={isNewPropertyModalOpen}
          onOpenChange={setIsNewPropertyModalOpen}
          property={null}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["properties"] });
            queryClient.invalidateQueries({ queryKey: ["hybrid-properties-reservations"] });
            toast.success("Propriedade criada com sucesso");
          }}
        />

        {/* Cleaning Service Modal */}
        <CleaningServiceModal
          open={isCleaningModalOpen}
          onOpenChange={setIsCleaningModalOpen}
          property={selectedCleaningProperty}
        />

        {/* Owner Financial Report Modal */}
        <OwnerFinancialReportModal
          open={isFinancialReportModalOpen}
          onOpenChange={setIsFinancialReportModalOpen}
          owner={selectedOwnerProperty?.owner || null}
          propertyName={selectedOwnerProperty?.name || ""}
        />

        {/* Unified Property Modal - Edit Property */}
        <PropertyModal
          open={isEditPropertyModalOpen}
          onOpenChange={setIsEditPropertyModalOpen}
          property={liveSelectedProperty}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["properties"] });
            queryClient.invalidateQueries({ queryKey: ["hybrid-properties-reservations"] });
          }}
        />

        {/* Novo contrato = reserva long stay real em Reservas */}
        <Dialog open={isContractModalOpen} onOpenChange={setIsContractModalOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Novo Contrato de Long Stay</DialogTitle>
            </DialogHeader>

            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                Contratos desta tela são reservas reais com tipo <strong>mensal</strong> ou{" "}
                <strong>long stay</strong>.
              </p>
              <p>
                Crie a reserva em <strong>Reservas</strong> para gravar no banco; ela aparece
                automaticamente aqui e no detalhe da propriedade.
              </p>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsContractModalOpen(false)}>
                Fechar
              </Button>
              <Button
                onClick={() => {
                  setIsContractModalOpen(false);
                  navigate("/reservations");
                }}
              >
                Ir para Reservas
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
