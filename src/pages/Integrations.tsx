import { useEffect, useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ConfigureIntegrationModal } from "@/components/integrations/ConfigureIntegrationModal";
import { SelfmartIntegrationModal } from "@/components/integrations/SelfmartIntegrationModal";
import { ChannexIntegrationPanel } from "@/components/integrations/ChannexIntegrationPanel";
import { loadSelfmartConfig } from "@/lib/selfmart";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { SMTPConfigModal } from "@/components/registrations/SMTPConfigModal";
import { OAuthGoogleModal } from "@/components/registrations/OAuthGoogleModal";
import { WebhooksModal } from "@/components/registrations/WebhooksModal";
import { APIConfigModal } from "@/components/registrations/APIConfigModal";
import { ConnectedAppsModal } from "@/components/registrations/ConnectedAppsModal";
import {
  Search,
  Plug,
  CheckCircle2,
  Settings,
  Zap,
  Globe,
  CreditCard,
  Mail,
  MessageSquare,
  Lock,
  Star,
  Calculator,
  Send,
  Webhook,
  Code,
  TrendingUp,
} from "lucide-react";

interface Integration {
  id: string;
  name: string;
  description: string;
  category: string;
  logo: string;
  status: "connected" | "available" | "coming_soon";
  popular?: boolean;
  features?: string[];
}

const integrations: Integration[] = [
  // Channel Manager — Channex is the only CM hub (PMS ↔ OTAs)
  {
    id: "channex",
    name: "Channex",
    description:
      "Channel Manager oficial do Unistays. Conecta o PMS a Booking.com, Airbnb, Expedia e dezenas de OTAs via API Channex.io (ARI + reservas).",
    category: "channel_manager",
    logo: "CX",
    status: "available",
    popular: true,
    features: ["ARI (disponibilidade/preços)", "Booking Revisions Feed", "Webhooks", "Multi-OTA"],
  },
  {
    id: "booking",
    name: "Booking.com",
    description: "Via Channex — sincronize disponibilidade, tarifas e reservas automaticamente.",
    category: "channel_manager",
    logo: "🅱️",
    status: "coming_soon",
    popular: true,
    features: ["Via Channex", "Sync automático", "Reservas em tempo real"],
  },
  {
    id: "airbnb",
    name: "Airbnb",
    description: "Via Channex — inventário e canais mapeados no extranet Channex.",
    category: "channel_manager",
    logo: "🏠",
    status: "coming_soon",
    popular: true,
    features: ["Via Channex", "Mapping OTA"],
  },
  {
    id: "expedia",
    name: "Expedia Group",
    description: "Via Channex — Expedia, Hotels.com, Vrbo e parceiros.",
    category: "channel_manager",
    logo: "✈️",
    status: "coming_soon",
    popular: true,
    features: ["Via Channex", "Multi-site"],
  },
  {
    id: "decolar",
    name: "Decolar",
    description: "Via canais suportados na Channex / mapping regional quando disponível.",
    category: "channel_manager",
    logo: "🌎",
    status: "coming_soon",
    features: ["Mercado LATAM"],
  },
  {
    id: "tripadvisor",
    name: "TripAdvisor",
    description: "Conecte avaliações e disponibilidade (planejado).",
    category: "channel_manager",
    logo: "🦉",
    status: "coming_soon",
    features: ["Reviews sync"],
  },
  {
    id: "google_hotels",
    name: "Google Hotel Ads",
    description: "Metasearch — planejado após Channel Manager estável.",
    category: "channel_manager",
    logo: "🔍",
    status: "coming_soon",
    features: ["Metasearch"],
  },
  {
    id: "hostelworld",
    name: "Hostelworld",
    description: "Ideal para hostels — planejado.",
    category: "channel_manager",
    logo: "🛏️",
    status: "coming_soon",
    features: ["Dorms management"],
  },

  // Revenue Management
  {
    id: "pricelabs",
    name: "PriceLabs",
    description: "Precificação dinâmica baseada em dados de mercado e demanda.",
    category: "revenue",
    logo: "📊",
    status: "connected",
    popular: true,
    features: ["Dynamic pricing", "Market data", "Competitor analysis"],
  },
  {
    id: "beyond_pricing",
    name: "Beyond Pricing",
    description: "Revenue management automatizado para maximizar receita.",
    category: "revenue",
    logo: "💹",
    status: "available",
    features: ["AI pricing", "Demand forecasting"],
  },
  {
    id: "wheelhouse",
    name: "Wheelhouse",
    description: "Estratégias de precificação personalizadas para seu mercado.",
    category: "revenue",
    logo: "🎯",
    status: "available",
    features: ["Custom strategies", "Performance tracking"],
  },
  {
    id: "rategenie",
    name: "RateGenie",
    description: "Otimização de tarifas com inteligência artificial.",
    category: "revenue",
    logo: "🧞",
    status: "coming_soon",
    features: ["AI optimization", "Seasonal adjustments"],
  },

  // Payment Gateways
  {
    id: "stripe",
    name: "Stripe",
    description: "Processamento de pagamentos online seguro e moderno.",
    category: "payments",
    logo: "💳",
    status: "connected",
    popular: true,
    features: ["Cards", "Apple Pay", "Google Pay", "PIX"],
  },
  {
    id: "pagarme",
    name: "Pagar.me",
    description: "Gateway de pagamentos brasileiro com split e recorrência.",
    category: "payments",
    logo: "🇧🇷",
    status: "available",
    popular: true,
    features: ["PIX", "Boleto", "Split payments"],
  },
  {
    id: "mercadopago",
    name: "Mercado Pago",
    description: "Soluções de pagamento do Mercado Livre.",
    category: "payments",
    logo: "🤝",
    status: "available",
    features: ["PIX", "QR Code", "Link de pagamento"],
  },
  {
    id: "paypal",
    name: "PayPal",
    description: "Pagamentos internacionais seguros e reconhecidos mundialmente.",
    category: "payments",
    logo: "🅿️",
    status: "available",
    features: ["International", "Buyer protection"],
  },
  {
    id: "asaas",
    name: "Asaas",
    description: "Gestão financeira completa com cobrança automatizada.",
    category: "payments",
    logo: "💰",
    status: "available",
    features: ["Cobrança recorrente", "Nota fiscal"],
  },

  // Email Marketing
  {
    id: "mailchimp",
    name: "Mailchimp",
    description: "Plataforma líder em email marketing e automação.",
    category: "email_marketing",
    logo: "🐵",
    status: "available",
    popular: true,
    features: ["Automações", "Templates", "Analytics"],
  },
  {
    id: "sendinblue",
    name: "Brevo (Sendinblue)",
    description: "Email marketing, SMS e chat em uma única plataforma.",
    category: "email_marketing",
    logo: "📧",
    status: "available",
    popular: true,
    features: ["Email + SMS", "Transactional", "CRM"],
  },
  {
    id: "rdstation",
    name: "RD Station",
    description: "Marketing digital e automação para o mercado brasileiro.",
    category: "email_marketing",
    logo: "🚀",
    status: "available",
    features: ["Landing pages", "Lead scoring", "Automação"],
  },
  {
    id: "activecampaign",
    name: "ActiveCampaign",
    description: "Automação avançada de marketing e vendas.",
    category: "email_marketing",
    logo: "⚡",
    status: "coming_soon",
    features: ["Advanced automation", "CRM integration"],
  },

  // Messaging
  {
    id: "whatsapp_business",
    name: "WhatsApp Business API",
    description: "Comunicação direta com hóspedes via WhatsApp oficial.",
    category: "messaging",
    logo: "💬",
    status: "connected",
    popular: true,
    features: ["Templates", "Automações", "Chatbot"],
  },
  {
    id: "twilio",
    name: "Twilio",
    description: "SMS, voz e WhatsApp programável para comunicações.",
    category: "messaging",
    logo: "📱",
    status: "available",
    features: ["SMS", "Voice", "WhatsApp"],
  },
  {
    id: "zenvia",
    name: "Zenvia",
    description: "Plataforma brasileira de comunicação multicanal.",
    category: "messaging",
    logo: "🔔",
    status: "available",
    features: ["SMS", "WhatsApp", "RCS"],
  },
  {
    id: "intercom",
    name: "Intercom",
    description: "Chat ao vivo e suporte ao cliente integrado.",
    category: "messaging",
    logo: "💭",
    status: "available",
    features: ["Live chat", "Bots", "Help center"],
  },

  // Smart Locks
  {
    id: "nuki",
    name: "Nuki Smart Lock",
    description: "Fechaduras inteligentes com acesso remoto.",
    category: "smart_locks",
    logo: "🔐",
    status: "available",
    popular: true,
    features: ["Auto-unlock", "Access logs", "Remote control"],
  },
  {
    id: "ttlock",
    name: "TTLock",
    description: "Sistema de fechaduras eletrônicas com códigos temporários.",
    category: "smart_locks",
    logo: "🔑",
    status: "available",
    features: ["Temp codes", "Bluetooth", "WiFi gateway"],
  },
  {
    id: "yale",
    name: "Yale Smart",
    description: "Fechaduras inteligentes da marca Yale.",
    category: "smart_locks",
    logo: "🏠",
    status: "available",
    features: ["Pin codes", "App control", "History"],
  },
  {
    id: "igloohome",
    name: "Igloohome",
    description: "Acesso sem internet com códigos PIN offline.",
    category: "smart_locks",
    logo: "🐻‍❄️",
    status: "coming_soon",
    features: ["Offline codes", "No WiFi needed"],
  },

  // Accounting / ERP
  {
    id: "omie",
    name: "Omie",
    description: "ERP completo para gestão empresarial.",
    category: "accounting",
    logo: "📋",
    status: "available",
    popular: true,
    features: ["NF-e", "Financeiro", "Estoque"],
  },
  {
    id: "bling",
    name: "Bling",
    description: "Sistema de gestão online para pequenas empresas.",
    category: "accounting",
    logo: "🔔",
    status: "available",
    features: ["NF-e", "Vendas", "PDV"],
  },
  {
    id: "conta_azul",
    name: "Conta Azul",
    description: "Gestão financeira simplificada para PMEs.",
    category: "accounting",
    logo: "🔵",
    status: "available",
    features: ["Conciliação", "DRE", "Fluxo de caixa"],
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    description: "Software de contabilidade da Intuit.",
    category: "accounting",
    logo: "📊",
    status: "coming_soon",
    features: ["Invoicing", "Reports", "Tax"],
  },

  // Reviews & Reputation
  {
    id: "trustyou",
    name: "TrustYou",
    description: "Gestão de reputação e análise de avaliações.",
    category: "reviews",
    logo: "⭐",
    status: "available",
    features: ["Review aggregation", "Sentiment analysis"],
  },
  {
    id: "revinate",
    name: "Revinate",
    description: "CRM e gestão de reputação para hotelaria.",
    category: "reviews",
    logo: "🏆",
    status: "available",
    features: ["Guest feedback", "Surveys", "CRM"],
  },
  {
    id: "reviewpro",
    name: "ReviewPro",
    description: "Inteligência de hóspedes e gestão de reputação.",
    category: "reviews",
    logo: "📈",
    status: "coming_soon",
    features: ["ORM", "Guest intelligence"],
  },

  // Developers / API
  {
    id: "selfmart",
    name: "Selfmart",
    description: "Mini mercado independente com relatorio proprio de produtos e estoque.",
    category: "developers",
    logo: "🛒",
    status: "available",
    popular: true,
    features: ["Estoque", "Produtos", "Relatorio separado"],
  },
  {
    id: "smtp-config",
    name: "Configuração SMTP",
    description: "Configure servidor de e-mail e templates transacionais.",
    category: "developers",
    logo: "📧",
    status: "connected",
    popular: true,
    features: ["SMTP", "API Providers", "Templates"],
  },
  {
    id: "oauth-google",
    name: "OAuth Google",
    description: "Autenticação via Google para usuários e hóspedes.",
    category: "developers",
    logo: "🔐",
    status: "connected",
    popular: true,
    features: ["OAuth 2.0", "SSO", "Auto-criação"],
  },
  {
    id: "api-rest",
    name: "API REST",
    description: "Gerencie chaves de API e acesse a documentação completa.",
    category: "developers",
    logo: "🔌",
    status: "connected",
    popular: true,
    features: ["REST API", "API Keys", "Documentação"],
  },
  {
    id: "connected-apps",
    name: "Apps Conectados",
    description: "Gerencie integrações com serviços externos e apps.",
    category: "developers",
    logo: "🧩",
    status: "connected",
    popular: true,
    features: ["OAuth 2.0", "Sync automático", "Gestão centralizada"],
  },
  {
    id: "webhooks",
    name: "Webhooks",
    description: "Receba notificações em tempo real sobre eventos.",
    category: "developers",
    logo: "🪝",
    status: "connected",
    features: ["Real-time", "Custom endpoints", "Retry logic"],
  },
  {
    id: "zapier",
    name: "Zapier",
    description: "Conecte com mais de 5.000 aplicativos sem código.",
    category: "developers",
    logo: "⚡",
    status: "available",
    popular: true,
    features: ["No-code", "5000+ apps", "Automations"],
  },
  {
    id: "make",
    name: "Make (Integromat)",
    description: "Automação visual de workflows complexos.",
    category: "developers",
    logo: "🔄",
    status: "available",
    features: ["Visual builder", "Advanced logic"],
  },
  {
    id: "n8n",
    name: "n8n",
    description: "Automação de workflows open-source e self-hosted.",
    category: "developers",
    logo: "🔗",
    status: "available",
    features: ["Open source", "Self-hosted", "Custom nodes"],
  },
];

const categories = [
  { id: "all", name: "Todas", icon: Plug },
  { id: "channel_manager", name: "Channel Manager", icon: Globe },
  { id: "revenue", name: "Revenue Management", icon: TrendingUp },
  { id: "payments", name: "Pagamentos", icon: CreditCard },
  { id: "email_marketing", name: "Email Marketing", icon: Mail },
  { id: "messaging", name: "Mensageria", icon: MessageSquare },
  { id: "smart_locks", name: "Fechaduras", icon: Lock },
  { id: "accounting", name: "Contabilidade", icon: Calculator },
  { id: "reviews", name: "Avaliações", icon: Star },
  { id: "developers", name: "Desenvolvedores", icon: Code },
];

const Integrations = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [showOnlyConnected, setShowOnlyConnected] = useState(false);
  const [selectedIntegration, setSelectedIntegration] = useState<Integration | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [selfmartModalOpen, setSelfmartModalOpen] = useState(false);
  const [selfmartEnabled, setSelfmartEnabled] = useState(false);
  const [channexConnected, setChannexConnected] = useState(false);
  const [channexModalOpen, setChannexModalOpen] = useState(false);
  
  // Developer modals
  const [smtpModalOpen, setSmtpModalOpen] = useState(false);
  const [oauthModalOpen, setOauthModalOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [appsModalOpen, setAppsModalOpen] = useState(false);
  const [webhooksModalOpen, setWebhooksModalOpen] = useState(false);

  const refreshChannexStatus = async () => {
    try {
      const res = await api.getIntegrationConnections({ provider: "channex" });
      const connected = !!(
        res.success &&
        res.data?.connections?.some((c) => c.status === "connected")
      );
      setChannexConnected(connected);
    } catch {
      setChannexConnected(false);
    }
  };

  useEffect(() => {
    const config = loadSelfmartConfig();
    setSelfmartEnabled(config.enabled);
    void refreshChannexStatus();
  }, []);

  const integrationsWithRuntimeStatus = integrations.map((integration) => {
    if (integration.id === "selfmart") {
      return {
        ...integration,
        status: (selfmartEnabled ? "connected" : "available") as Integration["status"],
      };
    }
    if (integration.id === "channex") {
      return {
        ...integration,
        status: (channexConnected ? "connected" : "available") as Integration["status"],
      };
    }
    return integration;
  });

  const handleConfigureClick = (integration: Integration) => {
    // Handle developer-specific integrations
    switch (integration.id) {
      case "channex":
        setChannexModalOpen(true);
        return;
      case "selfmart":
        setSelfmartModalOpen(true);
        return;
      case "smtp-config":
        setSmtpModalOpen(true);
        return;
      case "oauth-google":
        setOauthModalOpen(true);
        return;
      case "api-rest":
        setApiModalOpen(true);
        return;
      case "connected-apps":
        setAppsModalOpen(true);
        return;
      case "webhooks":
        setWebhooksModalOpen(true);
        return;
      default:
        // Handle other integrations with generic modal
        setSelectedIntegration(integration);
        setIsConfigModalOpen(true);
    }
  };

  const filteredIntegrations = integrationsWithRuntimeStatus.filter((integration) => {
    const matchesSearch =
      integration.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      integration.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory =
      activeCategory === "all" || integration.category === activeCategory;
    const matchesConnected =
      !showOnlyConnected || integration.status === "connected";
    return matchesSearch && matchesCategory && matchesConnected;
  });

  const connectedCount = integrationsWithRuntimeStatus.filter((i) => i.status === "connected").length;
  const availableCount = integrationsWithRuntimeStatus.filter((i) => i.status === "available").length;

  const comingSoonCount = integrationsWithRuntimeStatus.filter((i) => i.status === "coming_soon").length;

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
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                  Gestão · conexões
                </span>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Integrações</h1>
                <p className="mt-1 max-w-2xl text-sm text-slate-300">
                  Conecte o PMS aos canais, pagamentos e serviços da operação, com configuração guiada.
                </p>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap lg:flex-nowrap">
                <Button
                  variant="outline"
                  className="h-11 w-full gap-2 rounded-xl border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white sm:w-auto"
                  onClick={() => setWebhooksModalOpen(true)}
                >
                  <Webhook className="h-4 w-4" />
                  Webhooks
                </Button>
                <Button
                  className="h-11 w-full gap-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 sm:w-auto"
                  onClick={() => setApiModalOpen(true)}
                >
                  <Code className="h-4 w-4" />
                  API Docs
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {[
                { label: "Conectadas", value: connectedCount, icon: CheckCircle2 },
                { label: "Disponíveis", value: availableCount, icon: Plug },
                { label: "Em breve", value: comingSoonCount, icon: Zap },
                { label: "Catálogo", value: integrationsWithRuntimeStatus.length, icon: Globe },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3">
                  <div className="flex items-center gap-2 text-slate-300">
                    <kpi.icon className="h-4 w-4" />
                    <p className="text-[10px] uppercase tracking-wider">{kpi.label}</p>
                  </div>
                  <p className="mt-1 text-2xl font-bold">{kpi.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Buscar integrações..."
              className="h-11 rounded-xl border-slate-200 pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3 px-1 sm:justify-end">
            <div className="flex items-center gap-2">
              <Switch
                checked={showOnlyConnected}
                onCheckedChange={setShowOnlyConnected}
                id="show-connected"
              />
              <label htmlFor="show-connected" className="cursor-pointer text-sm text-slate-600">
                Só conectadas
              </label>
            </div>
            <p className="text-sm text-slate-500">{filteredIntegrations.length} no filtro</p>
          </div>
        </div>

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setActiveCategory(category.id)}
              className={cn(
                "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition",
                activeCategory === category.id
                  ? "bg-slate-900 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
              )}
            >
              <category.icon className="h-4 w-4" />
              {category.name}
            </button>
          ))}
        </div>

        {activeCategory === "all" ? (
          <div className="space-y-8">
            {categories
              .filter((c) => c.id !== "all")
              .map((category) => {
                const categoryIntegrations = filteredIntegrations.filter(
                  (i) => i.category === category.id,
                );
                if (categoryIntegrations.length === 0) return null;
                return (
                  <section key={category.id} className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <category.icon className="h-4 w-4" />
                      </div>
                      <h2 className="text-base font-semibold text-slate-900">{category.name}</h2>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">
                        {categoryIntegrations.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {categoryIntegrations.map((integration) => (
                        <IntegrationCard
                          key={integration.id}
                          integration={integration}
                          onConfigureClick={handleConfigureClick}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filteredIntegrations.map((integration) => (
              <IntegrationCard
                key={integration.id}
                integration={integration}
                onConfigureClick={handleConfigureClick}
              />
            ))}
          </div>
        )}

        {filteredIntegrations.length === 0 && (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
            <Plug className="mx-auto h-8 w-8 text-slate-300" />
            <h3 className="mt-3 font-semibold text-slate-800">Nenhuma integração encontrada</h3>
            <p className="mt-1 text-sm text-slate-500">Ajuste a busca ou a categoria.</p>
          </div>
        )}

        <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">Não encontrou a integração que precisa?</h3>
            <p className="mt-1 text-sm text-slate-500">Solicite uma nova conexão e a equipe avalia o encaixe.</p>
          </div>
          <Button className="w-full gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 sm:w-auto">
            <Send className="h-4 w-4" />
            Solicitar integração
          </Button>
        </div>

        {/* Configure Integration Modal */}
        <ConfigureIntegrationModal
          open={isConfigModalOpen}
          onOpenChange={setIsConfigModalOpen}
          integration={selectedIntegration}
        />

        {/* Developer Modals */}
        <SMTPConfigModal open={smtpModalOpen} onOpenChange={setSmtpModalOpen} />
        <OAuthGoogleModal open={oauthModalOpen} onOpenChange={setOauthModalOpen} />
        <APIConfigModal open={apiModalOpen} onOpenChange={setApiModalOpen} />
        <ConnectedAppsModal open={appsModalOpen} onOpenChange={setAppsModalOpen} />
        <WebhooksModal open={webhooksModalOpen} onOpenChange={setWebhooksModalOpen} />
        <SelfmartIntegrationModal
          open={selfmartModalOpen}
          onOpenChange={setSelfmartModalOpen}
          onSaved={(config) => setSelfmartEnabled(config.enabled)}
        />
        <ChannexIntegrationPanel
          open={channexModalOpen}
          onOpenChange={setChannexModalOpen}
          onConnectionChange={() => void refreshChannexStatus()}
        />
      </div>
    </DashboardLayout>
  );
};

// Integration Card Component
const IntegrationCard = ({
  integration,
  onConfigureClick,
}: {
  integration: Integration;
  onConfigureClick: (integration: Integration) => void;
}) => {
  const isConnected = integration.status === "connected";
  const isComingSoon = integration.status === "coming_soon";
  const canOpenSelfmartDashboard = integration.id === "selfmart" && isConnected;
  const statusLabel =
    integration.status === "connected"
      ? "Conectada"
      : integration.status === "coming_soon"
        ? "Em breve"
        : "Disponível";

  return (
    <article
      className={cn(
        "flex h-full flex-col rounded-2xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
        isConnected ? "border-emerald-100" : "border-slate-200 hover:border-slate-300",
        isComingSoon && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-xl ring-1",
            isConnected ? "bg-emerald-50 ring-emerald-100" : "bg-slate-50 ring-slate-200",
          )}
        >
          {integration.logo}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-slate-900">{integration.name}</h3>
            {integration.popular ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                Popular
              </span>
            ) : null}
          </div>
          <span
            className={cn(
              "mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
              isConnected && "bg-emerald-50 text-emerald-700",
              isComingSoon && "bg-slate-100 text-slate-500",
              !isConnected && !isComingSoon && "bg-sky-50 text-sky-700",
            )}
          >
            {isConnected ? <CheckCircle2 className="h-3 w-3" /> : null}
            {statusLabel}
          </span>
        </div>
      </div>

      <p className="mt-3 line-clamp-2 text-sm text-slate-500">{integration.description}</p>

      {integration.features ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {integration.features.slice(0, 3).map((feature) => (
            <span
              key={feature}
              className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600"
            >
              {feature}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-4 flex gap-2">
        {isConnected ? (
          <>
            <Button
              size="sm"
              variant="outline"
              className="h-10 flex-1 gap-1 rounded-xl"
              onClick={() => onConfigureClick(integration)}
            >
              <Settings className="h-3.5 w-3.5" />
              Configurar
            </Button>
            {canOpenSelfmartDashboard ? (
              <Button
                size="sm"
                variant="outline"
                className="h-10 rounded-xl"
                onClick={() => window.location.assign("/selfmart")}
              >
                Abrir
              </Button>
            ) : null}
          </>
        ) : isComingSoon ? (
          <Button size="sm" variant="outline" className="h-10 flex-1 rounded-xl" disabled>
            Em breve
          </Button>
        ) : (
          <Button
            size="sm"
            className="h-10 flex-1 gap-1 rounded-xl bg-slate-900 hover:bg-slate-800"
            onClick={() => onConfigureClick(integration)}
          >
            <Plug className="h-3.5 w-3.5" />
            Nova
          </Button>
        )}
      </div>
    </article>
  );
};

export default Integrations;
