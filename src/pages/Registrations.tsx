import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import {
  MapPin,
  Search,
  Filter,
  BedDouble,
  Building2,
  Truck,
  Tag,
  Percent,
  Calendar,
  Settings2,
  ChevronRight,
  FileText,
  Package,
  Utensils,
  Car,
  Wifi,
  Sparkles,
  ShieldCheck,
  Layers,
  Globe,
  MonitorSmartphone,
  CalendarCheck,
  Hotel,
  Receipt,
  Calculator,
  FileSpreadsheet,
  Warehouse,
  ShoppingBag,
  Smartphone,
  Ruler,
  Cog,
  Landmark,
  Mail,
  Chrome,
  Webhook,
  Code2,
  Puzzle,
  HardDrive,
  Cloud,
  FileSignature,
  Zap,
  KeyRound,
  ConciergeBell,
} from "lucide-react";
import { SMTPConfigModal } from "@/components/registrations/SMTPConfigModal";
import { OAuthGoogleModal } from "@/components/registrations/OAuthGoogleModal";
import { WebhooksModal } from "@/components/registrations/WebhooksModal";
import { APIConfigModal } from "@/components/registrations/APIConfigModal";
import { ConnectedAppsModal } from "@/components/registrations/ConnectedAppsModal";
import { NewRegistrationModal } from "@/components/registrations/NewRegistrationModal";
import { RoomTypesListModal } from "@/components/registrations/RoomTypesListModal";
import { RoomModal } from "@/components/registrations/RoomModal";
import { CompaniesListModal } from "@/components/registrations/CompaniesListModal";
import { PaymentIntegrationsListModal } from "@/components/registrations/PaymentIntegrationsListModal";
import { RatePlansListModal } from "@/components/registrations/RatePlansListModal";
import { PromotionsListModal } from "@/components/registrations/PromotionsListModal";
import { SuppliersListModal } from "@/components/registrations/SuppliersListModal";
import { SeasonsListModal } from "@/components/registrations/SeasonsListModal";
import { ExtrasListModal } from "@/components/registrations/ExtrasListModal";
import { MealsModal } from "@/components/registrations/MealsModal";
import { ParkingModal } from "@/components/registrations/ParkingModal";
import { AmenitiesModal } from "@/components/registrations/AmenitiesModal";
import { PoliciesModal } from "@/components/registrations/PoliciesModal";
import { DocumentsModal } from "@/components/registrations/DocumentsModal";
import { GeneralSettingsModal } from "@/components/registrations/GeneralSettingsModal";
import { WebCheckinModal } from "@/components/registrations/WebCheckinModal";
import { DayUseSettingsSheet } from "@/components/registrations/DayUseSettingsSheet";
import { BookingEngineModal } from "@/components/registrations/BookingEngineModal";
import { ChartOfAccountsModal } from "@/components/registrations/ChartOfAccountsModal";
import { FinancialCategoryModal } from "@/components/registrations/FinancialCategoryModal";
import { InvoiceParamsModal } from "@/components/registrations/InvoiceParamsModal";
import { FiscalParamsModal } from "@/components/registrations/FiscalParamsModal";
import { StockConfigModal } from "@/components/registrations/StockConfigModal";
import { StorageLocationsModal } from "@/components/registrations/StorageLocationsModal";
import { ProductsModal } from "@/components/registrations/ProductsModal";
import { UnitsModal } from "@/components/registrations/UnitsModal";
import { ProductCategoriesModal } from "@/components/registrations/ProductCategoriesModal";
import { ProductConfigModal } from "@/components/registrations/ProductConfigModal";
import { StorageConfigModal } from "@/components/registrations/StorageConfigModal";
import { EmailTemplateModal } from "@/components/registrations/EmailTemplateModal";
import { AIModal } from "@/components/registrations/AIModal";
import { EquipmentsListModal } from "@/components/registrations/EquipmentsListModal";
import { SalesChannelsModal } from "@/components/registrations/BookingChannelsListModal";
import { ContractsModal } from "@/components/registrations/ContractsModal";
import { BankAccountsModal } from "@/components/registrations/BankAccountsModal";
import { DiscountAuthorizationSheet } from "@/components/registrations/DiscountAuthorizationSheet";
import { GuestServicesSheet } from "@/components/registrations/GuestServicesSheet";

interface RegistrationCategory {
  id: string;
  icon: React.ElementType;
  title: string;
  description: string;
  count: number;
  color: string;
  bgColor: string;
}

const registrationCategories: RegistrationCategory[] = [
  {
    id: "contracts",
    icon: FileSignature,
    title: "Contratos",
    description: "Modelos contratuais com variaveis dinamicas por modulo",
    count: 0,
    color: "text-violet-600",
    bgColor: "bg-violet-500/10",
  },
  {
    id: "room-types",
    icon: BedDouble,
    title: "Tipos de Quarto",
    description: "Categorias e tipos de acomodação",
    count: 8,
    color: "text-blue-600",
    bgColor: "bg-blue-500/10",
  },

  {
    id: "companies",
    icon: Building2,
    title: "Empresas",
    description: "Empresas e agências parceiras",
    count: 34,
    color: "text-violet-600",
    bgColor: "bg-violet-500/10",
  },
  {
    id: "booking-channels",
    icon: Globe,
    title: "Canais de Venda",
    description: "OTAs, agências e canal direto",
    count: 0,
    color: "text-rose-600",
    bgColor: "bg-rose-500/10",
  },
  {
    id: "payment-integrations",
    icon: Zap,
    title: "Integração de Pagamentos",
    description: "Efí, Cielo ou Mercado Pago — métodos do provedor ativo valem no sistema inteiro",
    count: 0,
    color: "text-emerald-600",
    bgColor: "bg-emerald-500/10",
  },
  {
    id: "suppliers",
    icon: Truck,
    title: "Fornecedores",
    description: "Fornecedores e prestadores",
    count: 22,
    color: "text-orange-600",
    bgColor: "bg-orange-500/10",
  },
  {
    id: "rate-plans",
    icon: Tag,
    title: "Planos Tarifários",
    description: "Tarifas e políticas de preço",
    count: 12,
    color: "text-pink-600",
    bgColor: "bg-pink-500/10",
  },
  {
    id: "promotions",
    icon: Percent,
    title: "Promoções",
    description: "Ofertas e descontos especiais",
    count: 5,
    color: "text-rose-600",
    bgColor: "bg-rose-500/10",
  },
  {
    id: "seasons",
    icon: Calendar,
    title: "Temporadas",
    description: "Períodos sazonais e feriados",
    count: 8,
    color: "text-teal-600",
    bgColor: "bg-teal-500/10",
  },
  {
    id: "extras",
    icon: Package,
    title: "Extras e Serviços",
    description: "Serviços adicionais disponíveis",
    count: 15,
    color: "text-indigo-600",
    bgColor: "bg-indigo-500/10",
  },
  {
    id: "guest-services",
    icon: ConciergeBell,
    title: "Serviços do Hóspede",
    description: "O que o hóspede solicita pelo app: toalhas, limpeza, manutenção…",
    count: 0,
    color: "text-teal-600",
    bgColor: "bg-teal-500/10",
  },
  {
    id: "meals",
    icon: Utensils,
    title: "Refeições",
    description: "Opções de alimentação",
    count: 4,
    color: "text-yellow-600",
    bgColor: "bg-yellow-500/10",
  },
  {
    id: "parking",
    icon: Car,
    title: "Estacionamento",
    description: "Vagas e tipos de estacionamento",
    count: 3,
    color: "text-slate-600",
    bgColor: "bg-slate-500/10",
  },
  {
    id: "amenities",
    icon: Wifi,
    title: "Amenidades",
    description: "Comodidades dos quartos",
    count: 28,
    color: "text-sky-600",
    bgColor: "bg-sky-500/10",
  },
  {
    id: "policies",
    icon: ShieldCheck,
    title: "Políticas",
    description: "Regras e políticas do hotel",
    count: 6,
    color: "text-red-600",
    bgColor: "bg-red-500/10",
  },
  {
    id: "documents",
    icon: FileText,
    title: "Documentos",
    description: "Tipos de documentos aceitos",
    count: 5,
    color: "text-gray-600",
    bgColor: "bg-gray-500/10",
  },
  {
    id: "settings",
    icon: Settings2,
    title: "Configurações Gerais",
    description: "Parâmetros do sistema",
    count: 12,
    color: "text-purple-600",
    bgColor: "bg-purple-500/10",
  },
  {
    id: "discount-authorization",
    icon: KeyRound,
    title: "Autorização de Descontos",
    description: "Senha, limites e auditoria dos descontos nas reservas",
    count: 1,
    color: "text-amber-600",
    bgColor: "bg-amber-500/10",
  },
  {
    id: "email-templates",
    icon: Mail,
    title: "Template de Emails",
    description: "Templates de e-mail transacionais",
    count: 8,
    color: "text-indigo-600",
    bgColor: "bg-indigo-500/10",
  },
  {
    id: "ai-config",
    icon: Sparkles,
    title: "IA",
    description: "Configuração de Inteligência Artificial",
    count: 1,
    color: "text-purple-600",
    bgColor: "bg-purple-500/10",
  },
  // Web
  {
    id: "webcheckin",
    icon: MonitorSmartphone,
    title: "Web Check-in",
    description: "Cadastro de webcheckin do cliente",
    count: 1,
    color: "text-cyan-600",
    bgColor: "bg-cyan-500/10",
  },
  {
    id: "dayuse-params",
    icon: CalendarCheck,
    title: "Parametrização Day Use",
    description: "Pacotes, taxas, horários e cobrança do Day Use",
    count: 8,
    color: "text-sky-600",
    bgColor: "bg-sky-500/10",
  },
  {
    id: "booking-engine-params",
    icon: Hotel,
    title: "Motor de Reserva",
    description: "Parametrização do motor de reservas",
    count: 15,
    color: "text-blue-600",
    bgColor: "bg-blue-500/10",
  },
  // Financeiro
  {
    id: "bank-accounts",
    icon: Landmark,
    title: "Contas Bancárias",
    description: "Contas por propriedade para recebimento",
    count: 0,
    color: "text-emerald-600",
    bgColor: "bg-emerald-500/10",
  },
  {
    id: "chart-of-accounts",
    icon: Receipt,
    title: "Plano de Conta",
    description: "Estrutura de contas financeiras",
    count: 42,
    color: "text-emerald-600",
    bgColor: "bg-emerald-500/10",
  },
  {
    id: "financial-categories",
    icon: Tag,
    title: "Categorias Financeiras",
    description: "Categorias para receitas e despesas na tela Financeiro",
    count: 0,
    color: "text-teal-600",
    bgColor: "bg-teal-500/10",
  },
  // Fiscal
  {
    id: "invoice-params",
    icon: FileSpreadsheet,
    title: "Parâmetros de Nota Fiscal",
    description: "Configurações de emissão de NF",
    count: 6,
    color: "text-orange-600",
    bgColor: "bg-orange-500/10",
  },
  {
    id: "fiscal-params",
    icon: Calculator,
    title: "Parâmetros Fiscais",
    description: "Configurações fiscais e tributárias",
    count: 12,
    color: "text-amber-600",
    bgColor: "bg-amber-500/10",
  },
  // Estoque
  {
    id: "stock-config",
    icon: Warehouse,
    title: "Configuração de Estoque",
    description: "Parâmetros e regras de estoque",
    count: 8,
    color: "text-violet-600",
    bgColor: "bg-violet-500/10",
  },
  {
    id: "stock-locations",
    icon: MapPin,
    title: "Locais de Estoque",
    description: "Locais de armazenamento físico",
    count: 0,
    color: "text-violet-600",
    bgColor: "bg-violet-500/10",
  },
  // Produtos
  {
    id: "products",
    icon: ShoppingBag,
    title: "Produtos",
    description: "Cadastro completo para desktop",
    count: 156,
    color: "text-pink-600",
    bgColor: "bg-pink-500/10",
  },
  {
    id: "products-mobile",
    icon: Smartphone,
    title: "Produtos Mobile",
    description: "Tela mobile: lista, câmera, XML, PDF e foto",
    count: 156,
    color: "text-sky-600",
    bgColor: "bg-sky-500/10",
  },
  {
    id: "units",
    icon: Ruler,
    title: "Unidades",
    description: "Unidades de medida",
    count: 12,
    color: "text-rose-600",
    bgColor: "bg-rose-500/10",
  },
  {
    id: "product-categories",
    icon: Tag,
    title: "Categorias de Produtos",
    description: "Categorias simples para produtos",
    count: 6,
    color: "text-pink-600",
    bgColor: "bg-pink-500/10",
  },
  {
    id: "product-config",
    icon: Cog,
    title: "Config. de Produtos",
    description: "Configurações gerais de produtos",
    count: 5,
    color: "text-purple-600",
    bgColor: "bg-purple-500/10",
  },
  // Armazenamento
  {
    id: "storage",
    icon: HardDrive,
    title: "Armazenamento",
    description: "Configurações de armazenamento de arquivos",
    count: 1,
    color: "text-slate-600",
    bgColor: "bg-slate-500/10",
  },
  // Manutenção
  {
    id: "equipments",
    icon: Package,
    title: "Equipamentos",
    description: "Cadastro e controle de equipamentos",
    count: 8,
    color: "text-blue-600",
    bgColor: "bg-blue-500/10",
  },
  // Integrações
  {
    id: "smtp-config",
    icon: Mail,
    title: "Configuração de E-mail",
    description: "SMTP, API e templates de envio",
    count: 1,
    color: "text-blue-600",
    bgColor: "bg-blue-500/10",
  },
  {
    id: "oauth-google",
    icon: Chrome,
    title: "OAuth Google",
    description: "Autenticação via Google",
    count: 1,
    color: "text-red-600",
    bgColor: "bg-red-500/10",
  },
  {
    id: "webhooks",
    icon: Webhook,
    title: "Webhooks",
    description: "Endpoints de notificação",
    count: 3,
    color: "text-orange-600",
    bgColor: "bg-orange-500/10",
  },
  {
    id: "api",
    icon: Code2,
    title: "API REST",
    description: "Chaves de API e documentação",
    count: 2,
    color: "text-violet-600",
    bgColor: "bg-violet-500/10",
  },
  {
    id: "connected-apps",
    icon: Puzzle,
    title: "Apps Conectados",
    description: "Integrações com serviços externos",
    count: 5,
    color: "text-cyan-600",
    bgColor: "bg-cyan-500/10",
  },
];

const filterOptions = [
  { id: "all", label: "Todos" },
  { id: "accommodation", label: "Hospedagem" },
  { id: "financial", label: "Financeiro" },
  { id: "fiscal", label: "Fiscal" },
  { id: "services", label: "Serviços" },
  { id: "web", label: "Web" },
  { id: "stock", label: "Estoque" },
  { id: "products", label: "Produtos" },
  { id: "integrations", label: "Integrações" },
  { id: "system", label: "Sistema" },
];

export default function Registrations() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [categories, setCategories] = useState(registrationCategories);

  const refreshBookingChannelsCount = useCallback(async () => {
    try {
      const res = await api.getBookingChannels({ all: true });
      const list = (res?.data as { channels?: unknown[] })?.channels ?? [];
      const n = Array.isArray(list) ? list.length : 0;
      setCategories((prev) =>
        prev.map((c) => (c.id === "booking-channels" ? { ...c, count: n } : c)),
      );
    } catch {
      /* mantém contagem atual */
    }
  }, []);

  const refreshProductsCount = useCallback(async () => {
    try {
      const res = await api.getProducts();
      const list = (res?.data as { products?: unknown[] })?.products ?? res?.data ?? [];
      const n = Array.isArray(list) ? list.length : 0;
      setCategories((prev) =>
        prev.map((c) =>
          c.id === "products" || c.id === "products-mobile" ? { ...c, count: n } : c,
        ),
      );
    } catch {
      /* mantém contagem atual */
    }
  }, []);

  const updateGuestServicesCount = useCallback((count: number) => {
    setCategories((prev) => prev.map((c) => (c.id === "guest-services" ? { ...c, count } : c)));
  }, []);

  useEffect(() => {
    void refreshBookingChannelsCount();
    void refreshProductsCount();
    void api.getGuestServices().then((res) => {
      if (res.success && Array.isArray(res.data?.services)) updateGuestServicesCount(res.data.services.length);
    });
  }, [refreshBookingChannelsCount, refreshProductsCount, updateGuestServicesCount]);

  // Modal states
  const [smtpModalOpen, setSmtpModalOpen] = useState(false);
  const [oauthModalOpen, setOauthModalOpen] = useState(false);
  const [webhooksModalOpen, setWebhooksModalOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [appsModalOpen, setAppsModalOpen] = useState(false);
  const [newRegistrationModalOpen, setNewRegistrationModalOpen] = useState(false);
  const [roomTypesListModalOpen, setRoomTypesListModalOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [companiesListModalOpen, setCompaniesListModalOpen] = useState(false);
  const [paymentIntegrationsModalOpen, setPaymentIntegrationsModalOpen] = useState(false);
  const [ratePlansListModalOpen, setRatePlansListModalOpen] = useState(false);
  const [promotionsListModalOpen, setPromotionsListModalOpen] = useState(false);
  const [suppliersListModalOpen, setSuppliersListModalOpen] = useState(false);
  const [seasonsListModalOpen, setSeasonsListModalOpen] = useState(false);
  const [extrasListModalOpen, setExtrasListModalOpen] = useState(false);
  const [mealsListModalOpen, setMealsListModalOpen] = useState(false);
  const [parkingListModalOpen, setParkingListModalOpen] = useState(false);
  const [amenitiesListModalOpen, setAmenitiesListModalOpen] = useState(false);
  const [policiesModalOpen, setPoliciesModalOpen] = useState(false);
  const [documentsModalOpen, setDocumentsModalOpen] = useState(false);
  const [generalSettingsModalOpen, setGeneralSettingsModalOpen] = useState(false);
  const [webCheckinModalOpen, setWebCheckinModalOpen] = useState(false);
  const [dayUseListModalOpen, setDayUseListModalOpen] = useState(false);
  const [bookingEngineModalOpen, setBookingEngineModalOpen] = useState(false);
  const [chartOfAccountsModalOpen, setChartOfAccountsModalOpen] = useState(false);
  const [financialCategoryModalOpen, setFinancialCategoryModalOpen] = useState(false);
  const [invoiceParamsModalOpen, setInvoiceParamsModalOpen] = useState(false);
  const [fiscalParamsModalOpen, setFiscalParamsModalOpen] = useState(false);
  const [stockConfigModalOpen, setStockConfigModalOpen] = useState(false);
  const [stockLocationsModalOpen, setStockLocationsModalOpen] = useState(false);
  const [productsModalOpen, setProductsModalOpen] = useState(false);
  const [unitsListModalOpen, setUnitsListModalOpen] = useState(false);
  const [productCategoriesModalOpen, setProductCategoriesModalOpen] = useState(false);
  const [productConfigModalOpen, setProductConfigModalOpen] = useState(false);
  const [storageConfigModalOpen, setStorageConfigModalOpen] = useState(false);
  const [emailTemplateModalOpen, setEmailTemplateModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [equipmentsListModalOpen, setEquipmentsListModalOpen] = useState(false);
  const [bookingChannelsModalOpen, setBookingChannelsModalOpen] = useState(false);
  const [contractsModalOpen, setContractsModalOpen] = useState(false);
  const [bankAccountsModalOpen, setBankAccountsModalOpen] = useState(false);
  const [discountAuthOpen, setDiscountAuthOpen] = useState(false);
  const [guestServicesOpen, setGuestServicesOpen] = useState(false);

  const filteredCategories = categories.filter((category) => {
    const matchesSearch = category.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      category.description.toLowerCase().includes(searchTerm.toLowerCase());

    if (activeFilter === "all") return matchesSearch;

    const filterMapping: Record<string, string[]> = {
      accommodation: ["room-types", "rooms", "amenities", "policies"],
      financial: ["payment-integrations", "rate-plans", "promotions", "seasons", "chart-of-accounts", "financial-categories", "bank-accounts", "discount-authorization"],
      fiscal: ["invoice-params", "fiscal-params"],
      services: ["guest-services", "extras", "meals", "parking", "suppliers", "equipment-categories", "equipments"],
      web: ["guest-services", "webcheckin", "dayuse-params", "booking-engine-params"],
      stock: ["stock-config", "stock-locations"],
      products: ["products", "products-mobile", "units", "product-categories", "product-config"],
      integrations: ["smtp-config", "oauth-google", "webhooks", "api", "connected-apps", "booking-channels", "payment-integrations"],
      system: ["companies", "documents", "settings", "storage", "email-templates", "ai-config", "contracts", "discount-authorization"],
    };

    return matchesSearch && filterMapping[activeFilter]?.includes(category.id);
  });

  const totalRecords = categories.reduce((acc, cat) => acc + cat.count, 0);

  const handleCategoryClick = (categoryId: string) => {
    switch (categoryId) {
      case "room-types":
        setRoomTypesListModalOpen(true);
        break;
      case "rooms":
        setRoomModalOpen(true);
        break;
      case "companies":
        setCompaniesListModalOpen(true);
        break;
      case "payment-integrations":
      case "payment-methods":
        setPaymentIntegrationsModalOpen(true);
        break;
      case "rate-plans":
        setRatePlansListModalOpen(true);
        break;
      case "promotions":
        setPromotionsListModalOpen(true);
        break;
      case "suppliers":
        setSuppliersListModalOpen(true);
        break;
      case "seasons":
        setSeasonsListModalOpen(true);
        break;
      case "extras":
        setExtrasListModalOpen(true);
        break;
      case "meals":
        setMealsListModalOpen(true);
        break;
      case "parking":
        setParkingListModalOpen(true);
        break;
      case "amenities":
        setAmenitiesListModalOpen(true);
        break;
      case "policies":
        setPoliciesModalOpen(true);
        break;
      case "documents":
        setDocumentsModalOpen(true);
        break;
      case "settings":
        setGeneralSettingsModalOpen(true);
        break;
      case "webcheckin":
        setWebCheckinModalOpen(true);
        break;
      case "dayuse-params":
        setDayUseListModalOpen(true);
        break;
      case "booking-engine-params":
        setBookingEngineModalOpen(true);
        break;
      case "chart-of-accounts":
        setChartOfAccountsModalOpen(true);
        break;
      case "bank-accounts":
        setBankAccountsModalOpen(true);
        break;
      case "financial-categories":
        setFinancialCategoryModalOpen(true);
        break;
      case "invoice-params":
        setInvoiceParamsModalOpen(true);
        break;
      case "fiscal-params":
        setFiscalParamsModalOpen(true);
        break;
      case "stock-config":
        setStockConfigModalOpen(true);
        break;
      case "stock-locations":
        setStockLocationsModalOpen(true);
        break;
      case "products":
        setProductsModalOpen(true);
        break;
      case "products-mobile":
        navigate("/registrations/produtos-mobile");
        break;
      case "units":
        setUnitsListModalOpen(true);
        break;
      case "product-categories":
        setProductCategoriesModalOpen(true);
        break;
      case "product-config":
        setProductConfigModalOpen(true);
        break;
      case "storage":
        setStorageConfigModalOpen(true);
        break;
      case "email-templates":
        setEmailTemplateModalOpen(true);
        break;
      case "ai-config":
        setAiModalOpen(true);
        break;
      case "smtp-config":
        setSmtpModalOpen(true);
        break;
      case "oauth-google":
        setOauthModalOpen(true);
        break;
      case "webhooks":
        setWebhooksModalOpen(true);
        break;
      case "api":
        setApiModalOpen(true);
        break;
      case "connected-apps":
        setAppsModalOpen(true);
        break;
      case "equipments":
        setEquipmentsListModalOpen(true);
        break;
      case "booking-channels":
        setBookingChannelsModalOpen(true);
        break;
      case "contracts":
        setContractsModalOpen(true);
        break;
      case "discount-authorization":
        setDiscountAuthOpen(true);
        break;
      case "guest-services":
        setGuestServicesOpen(true);
        break;
      default:
        // Handle other categories
        break;
    }
  };

  return (
    <DashboardLayout>
      <div className="w-full space-y-5 pb-8">
        <div
          className="relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 text-white shadow-xl"
          style={{
            backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.92) 0%, rgba(15,23,42,.78) 48%, rgba(12,74,110,.72) 100%), url("${INTEGRATION_HEADER_IMAGE}")`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="relative space-y-5 p-5 sm:p-7">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                Cadastros · catálogo
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Cadastros Geral</h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-300">
                Gerencie todos os cadastros do sistema em um só lugar, com acesso rápido a cada módulo.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {[
                { label: "Categorias", value: registrationCategories.length, icon: Layers },
                { label: "Registros", value: totalRecords.toLocaleString(), icon: FileText },
                { label: "Completude", value: "98%", icon: Sparkles },
                { label: "Status", value: "Ativo", icon: Settings2 },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3">
                  <div className="flex items-center gap-2 text-slate-300">
                    <kpi.icon className="h-4 w-4" strokeWidth={1.5} />
                    <p className="text-[10px] uppercase tracking-wider">{kpi.label}</p>
                  </div>
                  <p className="mt-1 text-2xl font-bold">{kpi.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={1.5} />
                <Input
                  placeholder="Buscar cadastros..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-11 rounded-xl border-slate-200 bg-white pl-9"
                />
              </div>
              <p className="px-1 text-sm text-slate-500 sm:shrink-0">{filteredCategories.length} no filtro</p>
            </div>
            <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
              <Filter className="h-3.5 w-3.5 shrink-0 text-slate-400" strokeWidth={1.5} />
              {filterOptions.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setActiveFilter(filter.id)}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center rounded-full border px-3 text-sm font-medium transition",
                    activeFilter === filter.id
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filteredCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => handleCategoryClick(category.id)}
              className={cn(
                "group flex h-full flex-col rounded-2xl border bg-white p-4 text-left shadow-[0_1px_0_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm",
                category.id === "products-mobile" ? "border-sky-200" : "border-slate-200",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-slate-200/70", category.bgColor)}>
                  <category.icon className={cn("h-[18px] w-[18px]", category.color)} strokeWidth={1.5} />
                </div>
                <div className="flex items-center gap-1.5">
                  {category.id === "products-mobile" ? (
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
                      Mobile
                    </span>
                  ) : null}
                  {category.id === "products" ? (
                    <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:inline-flex">
                      Desktop
                    </span>
                  ) : null}
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                    {category.count}
                  </span>
                </div>
              </div>
              <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-slate-900">{category.title}</h3>
              <p className="mt-1 line-clamp-2 text-sm leading-5 text-slate-500">{category.description}</p>
              <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium text-slate-500 transition group-hover:text-slate-800">
                <span>Acessar</span>
                <ChevronRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" strokeWidth={1.5} />
              </div>
            </button>
          ))}
        </div>

        {filteredCategories.length === 0 && (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
            <Search className="mx-auto h-8 w-8 text-slate-300" strokeWidth={1.5} />
            <h3 className="mt-3 font-semibold text-slate-800">Nenhum cadastro encontrado</h3>
            <p className="mt-1 text-sm text-slate-500">Ajuste a busca ou o filtro.</p>
          </div>
        )}
      </div>

      {/* Modals */}
      <RoomTypesListModal open={roomTypesListModalOpen} onOpenChange={setRoomTypesListModalOpen} />
      <RoomModal open={roomModalOpen} onOpenChange={setRoomModalOpen} />
      <CompaniesListModal open={companiesListModalOpen} onOpenChange={setCompaniesListModalOpen} />
      <PaymentIntegrationsListModal open={paymentIntegrationsModalOpen} onOpenChange={setPaymentIntegrationsModalOpen} />
      <RatePlansListModal open={ratePlansListModalOpen} onOpenChange={setRatePlansListModalOpen} />
      <PromotionsListModal open={promotionsListModalOpen} onOpenChange={setPromotionsListModalOpen} />
      <SuppliersListModal open={suppliersListModalOpen} onOpenChange={setSuppliersListModalOpen} />
      <SeasonsListModal open={seasonsListModalOpen} onOpenChange={setSeasonsListModalOpen} />
      <ExtrasListModal open={extrasListModalOpen} onOpenChange={setExtrasListModalOpen} />
      <MealsModal open={mealsListModalOpen} onOpenChange={setMealsListModalOpen} />
      <ParkingModal open={parkingListModalOpen} onOpenChange={setParkingListModalOpen} />
      <AmenitiesModal open={amenitiesListModalOpen} onOpenChange={setAmenitiesListModalOpen} />
      <PoliciesModal open={policiesModalOpen} onOpenChange={setPoliciesModalOpen} />
      <DocumentsModal open={documentsModalOpen} onOpenChange={setDocumentsModalOpen} />
      <GeneralSettingsModal open={generalSettingsModalOpen} onOpenChange={setGeneralSettingsModalOpen} />
      <WebCheckinModal open={webCheckinModalOpen} onOpenChange={setWebCheckinModalOpen} />
      <DayUseSettingsSheet open={dayUseListModalOpen} onOpenChange={setDayUseListModalOpen} />
      <BookingEngineModal open={bookingEngineModalOpen} onOpenChange={setBookingEngineModalOpen} />
      <ChartOfAccountsModal open={chartOfAccountsModalOpen} onOpenChange={setChartOfAccountsModalOpen} />
      <FinancialCategoryModal open={financialCategoryModalOpen} onOpenChange={setFinancialCategoryModalOpen} />
      <InvoiceParamsModal open={invoiceParamsModalOpen} onOpenChange={setInvoiceParamsModalOpen} />
      <FiscalParamsModal open={fiscalParamsModalOpen} onOpenChange={setFiscalParamsModalOpen} />
      <StockConfigModal open={stockConfigModalOpen} onOpenChange={setStockConfigModalOpen} />
      <StorageLocationsModal open={stockLocationsModalOpen} onOpenChange={setStockLocationsModalOpen} />
      <ProductsModal
        open={productsModalOpen}
        onOpenChange={(open) => {
          setProductsModalOpen(open);
          if (!open) void refreshProductsCount();
        }}
      />
      <UnitsModal open={unitsListModalOpen} onOpenChange={setUnitsListModalOpen} />
      <ProductCategoriesModal open={productCategoriesModalOpen} onOpenChange={setProductCategoriesModalOpen} />
      <ProductConfigModal open={productConfigModalOpen} onOpenChange={setProductConfigModalOpen} />
      <EquipmentsListModal open={equipmentsListModalOpen} onOpenChange={setEquipmentsListModalOpen} />
      <StorageConfigModal open={storageConfigModalOpen} onOpenChange={setStorageConfigModalOpen} />
      <EmailTemplateModal open={emailTemplateModalOpen} onOpenChange={setEmailTemplateModalOpen} />
      <AIModal open={aiModalOpen} onOpenChange={setAiModalOpen} />
      <SMTPConfigModal open={smtpModalOpen} onOpenChange={setSmtpModalOpen} />
      <OAuthGoogleModal open={oauthModalOpen} onOpenChange={setOauthModalOpen} />
      <WebhooksModal open={webhooksModalOpen} onOpenChange={setWebhooksModalOpen} />
      <APIConfigModal open={apiModalOpen} onOpenChange={setApiModalOpen} />
      <ConnectedAppsModal open={appsModalOpen} onOpenChange={setAppsModalOpen} />
      <SalesChannelsModal
        open={bookingChannelsModalOpen}
        onOpenChange={(open) => {
          setBookingChannelsModalOpen(open);
          if (!open) void refreshBookingChannelsCount();
        }}
        onSuccess={() => void refreshBookingChannelsCount()}
      />
      <ContractsModal open={contractsModalOpen} onOpenChange={setContractsModalOpen} />
      <BankAccountsModal open={bankAccountsModalOpen} onOpenChange={setBankAccountsModalOpen} />
      <DiscountAuthorizationSheet open={discountAuthOpen} onOpenChange={setDiscountAuthOpen} />
      <GuestServicesSheet open={guestServicesOpen} onOpenChange={setGuestServicesOpen} onCountChange={updateGuestServicesCount} />
      <NewRegistrationModal open={newRegistrationModalOpen} onOpenChange={setNewRegistrationModalOpen} />
    </DashboardLayout>
  );
}
