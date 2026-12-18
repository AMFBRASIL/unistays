import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LateralSheet, LateralSheetSummary } from "@/components/registrations/LateralSheet";
import { ParkingModal } from "@/components/registrations/ParkingModal";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  Search,
  Car,
  ChevronRight,
  ParkingCircle,
  ShieldCheck,
  Zap,
  Clock,
  Edit,
  Trash2,
  MoreVertical,
  Eye,
  CheckCircle,
  XCircle,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ParkingListModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const typeConfig: Record<string, { label: string; icon: React.ElementType; color: string; bgColor: string }> = {
  covered: { label: "Coberto", icon: ParkingCircle, color: "text-blue-600", bgColor: "from-blue-500 to-cyan-600" },
  uncovered: { label: "Descoberto", icon: Car, color: "text-slate-600", bgColor: "from-slate-500 to-gray-600" },
  valet: { label: "Valet", icon: ShieldCheck, color: "text-amber-600", bgColor: "from-amber-500 to-orange-600" },
  electric: { label: "Elétrico", icon: Zap, color: "text-emerald-600", bgColor: "from-emerald-500 to-teal-600" },
};

const statusConfig: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  active: { label: "Ativo", color: "bg-emerald-500", icon: CheckCircle },
  inactive: { label: "Inativo", color: "bg-gray-500", icon: XCircle },
};

const mockParking = [
  {
    id: "1",
    name: "Estacionamento Coberto Principal",
    type: "covered",
    description: "Garagem coberta com monitoramento 24h",
    priceDaily: 50,
    priceHourly: 15,
    spots: 80,
    availableSpots: 23,
    features: ["Monitorado", "Coberto", "Iluminado", "Segurança"],
    status: "active",
    image: "https://images.unsplash.com/photo-1590674899484-d5640e854abe?w=400",
  },
  {
    id: "2",
    name: "Estacionamento Descoberto",
    type: "uncovered",
    description: "Área externa com fácil acesso",
    priceDaily: 30,
    priceHourly: 8,
    spots: 120,
    availableSpots: 67,
    features: ["Iluminado", "Acesso 24h"],
    status: "active",
    image: "https://images.unsplash.com/photo-1506521781263-d8422e82f27a?w=400",
  },
  {
    id: "3",
    name: "Serviço de Valet",
    type: "valet",
    description: "Manobrista profissional com serviço premium",
    priceDaily: 80,
    priceHourly: 25,
    spots: 30,
    availableSpots: 12,
    features: ["Manobrista", "Lavagem", "Seguro", "Premium"],
    status: "active",
    image: "https://images.unsplash.com/photo-1449965408869-eaa3f722e40d?w=400",
  },
  {
    id: "4",
    name: "Vagas para Veículos Elétricos",
    type: "electric",
    description: "Pontos de recarga para carros elétricos",
    priceDaily: 60,
    priceHourly: 20,
    spots: 10,
    availableSpots: 6,
    features: ["Carregador", "Coberto", "Exclusivo EV"],
    status: "active",
    image: "https://images.unsplash.com/photo-1593941707882-a5bba14938c7?w=400",
  },
];

export function ParkingListModal({ open, onOpenChange }: ParkingListModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [newParkingModalOpen, setNewParkingModalOpen] = useState(false);

  const filteredParking = mockParking.filter((parking) => {
    const matchesSearch = parking.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = filterType === "all" || parking.type === filterType;
    const matchesStatus = filterStatus === "all" || parking.status === filterStatus;
    return matchesSearch && matchesType && matchesStatus;
  });

  const stats = {
    total: mockParking.length,
    active: mockParking.filter(p => p.status === "active").length,
    totalSpots: mockParking.reduce((acc, p) => acc + p.spots, 0),
    availableSpots: mockParking.reduce((acc, p) => acc + p.availableSpots, 0),
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  return (
    <>
      <LateralSheet
        open={open}
        onOpenChange={onOpenChange}
        title="Estacionamento"
        subtitle="Gerencie vagas e tipos de estacionamento"
        badgeIcon={Car}
        progress={stats.total ? Math.min(100, (stats.active / stats.total) * 100) : 10}
        headerMeta={`${stats.total} tipos · ${stats.availableSpots} vagas livres`}
        sidebar={
          <>
            <div className="flex-1 space-y-1 p-4">
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Tipo</p>
              <button
                type="button"
                onClick={() => setFilterType("all")}
                className={cn(
                  "flex w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium transition",
                  filterType === "all" ? "bg-sky-50 ring-1 ring-sky-200 text-sky-900" : "text-slate-700 hover:bg-slate-100"
                )}
              >
                Todos
              </button>
              {Object.entries(typeConfig).map(([key, config]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterType(key)}
                  className={cn(
                    "flex w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium transition",
                    filterType === key ? "bg-sky-50 ring-1 ring-sky-200 text-sky-900" : "text-slate-700 hover:bg-slate-100"
                  )}
                >
                  {config.label}
                </button>
              ))}
            </div>
            <LateralSheetSummary
              rows={[
                { label: "Tipos", value: stats.total },
                { label: "Ativos", value: stats.active, emphasis: true },
                { label: "Vagas totais", value: stats.totalSpots },
                { label: "Disponíveis", value: stats.availableSpots },
              ]}
            />
          </>
        }
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" className="border-slate-200" onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button className="bg-sky-600 text-white hover:bg-sky-700" onClick={() => setNewParkingModalOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Novo Tipo
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        }
        contentClassName="px-6 py-5"
      >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4">
            <div className="p-3 rounded-xl border border-border bg-card">
              <p className="text-xl font-bold text-foreground">{stats.total}</p>
              <p className="text-xs text-muted-foreground">Tipos</p>
            </div>
            <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
              <p className="text-xl font-bold text-emerald-600">{stats.active}</p>
              <p className="text-xs text-muted-foreground">Ativos</p>
            </div>
            <div className="p-3 rounded-xl border border-blue-500/30 bg-blue-500/5">
              <p className="text-xl font-bold text-blue-600">{stats.totalSpots}</p>
              <p className="text-xs text-muted-foreground">Total Vagas</p>
            </div>
            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5">
              <p className="text-xl font-bold text-amber-600">{stats.availableSpots}</p>
              <p className="text-xs text-muted-foreground">Disponíveis</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar estacionamento..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 bg-background border-border"
              />
            </div>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-full sm:w-[160px]">
                <SelectValue placeholder="Tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos Tipos</SelectItem>
                {Object.entries(typeConfig).map(([key, config]) => (
                  <SelectItem key={key} value={key}>
                    {config.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-full sm:w-[140px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos Status</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="inactive">Inativos</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Parking Grid */}
          <div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-6 pr-4">
                {filteredParking.map((parking) => {
                  const typeInfo = typeConfig[parking.type];
                  const statusInfo = statusConfig[parking.status];
                  const TypeIcon = typeInfo?.icon || Car;
                  const occupancyPercent = Math.round(((parking.spots - parking.availableSpots) / parking.spots) * 100);

                  return (
                    <div
                      key={parking.id}
                      className="group rounded-xl border border-border bg-card overflow-hidden transition-all hover:shadow-lg hover:border-primary/30"
                    >
                      {/* Image Header */}
                      <div className="relative h-40 overflow-hidden">
                        <img
                          src={parking.image}
                          alt={parking.name}
                          className="w-full h-full object-cover transition-transform group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
                        
                        {/* Status Badge */}
                        <div className="absolute top-2 right-2">
                          <Badge className={`${statusInfo?.color} text-white border-0`}>
                            {statusInfo?.label}
                          </Badge>
                        </div>

                        {/* Type Badge */}
                        <div className="absolute top-2 left-2">
                          <div className={`p-2 rounded-lg bg-gradient-to-r ${typeInfo?.bgColor} shadow-lg`}>
                            <TypeIcon className="h-4 w-4 text-white" />
                          </div>
                        </div>

                        {/* Parking Name */}
                        <div className="absolute bottom-2 left-2 right-12">
                          <h3 className="font-bold text-white text-lg truncate drop-shadow-lg">
                            {parking.name}
                          </h3>
                        </div>

                        {/* Menu */}
                        <div className="absolute bottom-2 right-2">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="secondary" size="icon" className="h-8 w-8 bg-white/90 hover:bg-white">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem>
                                <Eye className="h-4 w-4 mr-2" />
                                Ver Detalhes
                              </DropdownMenuItem>
                              <DropdownMenuItem>
                                <Edit className="h-4 w-4 mr-2" />
                                Editar
                              </DropdownMenuItem>
                              <DropdownMenuItem className="text-destructive">
                                <Trash2 className="h-4 w-4 mr-2" />
                                Excluir
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      {/* Content */}
                      <div className="p-4 space-y-3">
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {parking.description}
                        </p>

                        {/* Occupancy Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">Ocupação</span>
                            <span className="font-medium">{occupancyPercent}%</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div 
                              className={`h-full rounded-full transition-all ${
                                occupancyPercent > 80 ? 'bg-red-500' : 
                                occupancyPercent > 50 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${occupancyPercent}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{parking.spots - parking.availableSpots} ocupadas</span>
                            <span>{parking.availableSpots} disponíveis</span>
                          </div>
                        </div>

                        {/* Features */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {parking.features.map((feature, i) => (
                            <Badge key={i} variant="outline" className="text-xs">
                              {feature}
                            </Badge>
                          ))}
                        </div>

                        {/* Prices */}
                        <div className="flex items-center justify-between pt-2 border-t border-border">
                          <div className="text-center">
                            <p className="text-lg font-bold text-foreground">{formatCurrency(parking.priceHourly)}</p>
                            <p className="text-xs text-muted-foreground">Por hora</p>
                          </div>
                          <div className="text-center">
                            <p className="text-lg font-bold text-foreground">{formatCurrency(parking.priceDaily)}</p>
                            <p className="text-xs text-muted-foreground">Diária</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredParking.length === 0 && (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Car className="h-16 w-16 text-muted-foreground/30 mb-4" />
                  <h3 className="text-lg font-medium text-foreground">Nenhum estacionamento encontrado</h3>
                  <p className="text-muted-foreground mt-1">
                    Tente ajustar os filtros ou cadastre um novo tipo
                  </p>
                  <Button 
                    onClick={() => setNewParkingModalOpen(true)}
                    className="mt-4"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Novo Tipo
                  </Button>
                </div>
              )}
          </div>
      </LateralSheet>

      <ParkingModal open={newParkingModalOpen} onOpenChange={setNewParkingModalOpen} />
    </>
  );
}
