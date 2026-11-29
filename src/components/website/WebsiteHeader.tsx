import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Menu, X, Layers, ArrowRight, ChevronDown } from "lucide-react";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { cn } from "@/lib/utils";
import heroDashboard from "@/assets/website-hero-dashboard.jpg";
import hotelLobby from "@/assets/website-hotel-lobby.jpg";
import staffTablet from "@/assets/website-staff-tablet.jpg";
import resortAerial from "@/assets/website-resort-aerial.jpg";

const features = [
  {
    title: "Reservas Inteligentes",
    description: "Central de reservas com regras tarifárias, disponibilidade em tempo real e jornada digital.",
    href: "/features#reservas",
    image: heroDashboard,
  },
  {
    title: "Ocupação & Revenue",
    description: "Mapa visual de ocupação com insights para ADR, RevPAR e decisões de precificação.",
    href: "/features#ocupacao",
    image: resortAerial,
  },
  {
    title: "Financeiro Integrado",
    description: "Contas, recebimentos, conciliações e visão consolidada para gestão financeira robusta.",
    href: "/features#financeiro",
    image: staffTablet,
  },
  {
    title: "CRM & Experiência",
    description: "Relacionamento com hóspedes, automações e comunicação em todos os pontos de contato.",
    href: "/features#crm",
    image: hotelLobby,
  },
  {
    title: "Integrações & API",
    description: "Conexão com canais, ERPs, pagamentos e APIs para ampliar eficiência operacional.",
    href: "/features#integracoes",
    image: heroDashboard,
  },
  {
    title: "IA & Automação",
    description: "Assistentes inteligentes para reduzir tarefas manuais e acelerar a operação do dia a dia.",
    href: "/features#ia",
    image: staffTablet,
  },
];

export function WebsiteHeader() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileResourcesOpen, setMobileResourcesOpen] = useState(true);
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path;

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-b border-slate-200/50">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25 group-hover:shadow-blue-500/40 transition-shadow">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent">
              Uni<span className="text-blue-600 mx-1">|</span>Stays
            </span>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center gap-1">
            <NavigationMenu>
              <NavigationMenuList>
                <NavigationMenuItem>
                  <NavigationMenuTrigger className="bg-transparent hover:bg-slate-100 data-[state=open]:bg-slate-100">
                    Recursos
                  </NavigationMenuTrigger>
                  <NavigationMenuContent>
                    <div className="w-[760px] p-4">
                      <div className="grid grid-cols-3 gap-4">
                        <ul className="col-span-2 grid grid-cols-2 gap-2">
                          {features.map((feature) => (
                            <li key={feature.title}>
                              <NavigationMenuLink asChild>
                                <Link
                                  to={feature.href}
                                  className="group block select-none rounded-lg p-2.5 no-underline outline-none transition-colors hover:bg-slate-100/80 focus:bg-slate-100"
                                >
                                  <div className="flex items-start gap-2.5">
                                    <img
                                      src={feature.image}
                                      alt={feature.title}
                                      className="w-8 h-8 rounded-md object-cover border border-slate-200"
                                    />
                                    <div className="min-w-0">
                                      <div className="text-[13px] font-semibold leading-tight text-slate-900 group-hover:text-blue-700 transition-colors">
                                        {feature.title}
                                      </div>
                                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                                        {feature.description}
                                      </p>
                                    </div>
                                  </div>
                                </Link>
                              </NavigationMenuLink>
                            </li>
                          ))}
                        </ul>

                        <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
                          <img
                            src={hotelLobby}
                            alt="Destaque recursos"
                            className="w-full h-28 rounded-lg object-cover"
                          />
                          <div className="mt-2">
                            <p className="text-sm font-semibold text-slate-900">Gestão de Reservas</p>
                            <p className="mt-1 text-xs text-slate-500 leading-relaxed line-clamp-3">
                              Reservas individuais, grupos e corporativas com check-in digital e gestão completa.
                            </p>
                            <Link
                              to="/features"
                              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                            >
                              Ver todos os recursos
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    </div>
                  </NavigationMenuContent>
                </NavigationMenuItem>

                <NavigationMenuItem>
                  <NavigationMenuLink asChild>
                    <Link
                      to="/pricing"
                      className={cn(
                        "group inline-flex h-10 w-max items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-slate-100 focus:bg-slate-100 focus:outline-none",
                        isActive("/pricing") && "bg-slate-100"
                      )}
                    >
                      Preços
                    </Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>

                <NavigationMenuItem>
                  <NavigationMenuLink asChild>
                    <Link
                      to="/screenshots"
                      className={cn(
                        "group inline-flex h-10 w-max items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-slate-100 focus:bg-slate-100 focus:outline-none",
                        isActive("/screenshots") && "bg-slate-100"
                      )}
                    >
                      Screenshots
                    </Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>

                <NavigationMenuItem>
                  <NavigationMenuLink asChild>
                    <Link
                      to="/videos"
                      className={cn(
                        "group inline-flex h-10 w-max items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-slate-100 focus:bg-slate-100 focus:outline-none",
                        isActive("/videos") && "bg-slate-100"
                      )}
                    >
                      Vídeos
                    </Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>

                <NavigationMenuItem>
                  <NavigationMenuLink asChild>
                    <Link
                      to="/contato"
                      className={cn(
                        "group inline-flex h-10 w-max items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-slate-100 focus:bg-slate-100 focus:outline-none",
                        isActive("/contato") && "bg-slate-100"
                      )}
                    >
                      Contato
                    </Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>
              </NavigationMenuList>
            </NavigationMenu>
          </div>

          {/* CTA Buttons */}
          <div className="hidden md:flex items-center gap-3">
            <Link to="/login">
              <Button variant="ghost" className="text-slate-600 hover:text-slate-900">
                Entrar
              </Button>
            </Link>
            <Link to="/contato">
              <Button className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 transition-all">
                Começar Grátis
              </Button>
            </Link>
          </div>

          {/* Mobile Menu Button */}
          <button
            className="md:hidden p-2 rounded-lg hover:bg-slate-100 transition-colors"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? (
              <X className="w-6 h-6 text-slate-600" />
            ) : (
              <Menu className="w-6 h-6 text-slate-600" />
            )}
          </button>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="md:hidden py-4 border-t border-slate-200/50">
            <div className="flex flex-col gap-2">
              <div className="rounded-xl border border-slate-200/70 bg-white overflow-hidden">
                <button
                  type="button"
                  className="w-full px-4 py-3 flex items-center justify-between text-left text-slate-800 font-semibold hover:bg-slate-50"
                  onClick={() => setMobileResourcesOpen((v) => !v)}
                >
                  Recursos
                  <ChevronDown className={`w-4 h-4 transition-transform ${mobileResourcesOpen ? "rotate-180" : ""}`} />
                </button>
                {mobileResourcesOpen ? (
                  <div className="px-3 pb-3 border-t border-slate-100">
                    <div className="space-y-2 mt-2">
                      {features.map((feature) => (
                        <Link
                          key={feature.title}
                          to={feature.href}
                          className="block rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50"
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <div className="flex items-start gap-2.5">
                            <img
                              src={feature.image}
                              alt={feature.title}
                              className="w-10 h-10 rounded-md object-cover border border-slate-200"
                            />
                            <div>
                              <p className="text-[13px] font-semibold text-slate-900">{feature.title}</p>
                              <p className="text-[11px] text-slate-500 leading-snug line-clamp-2 mt-0.5">
                                {feature.description}
                              </p>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                    <div className="rounded-lg border border-slate-200 p-2.5 mt-2">
                      <img src={hotelLobby} alt="Destaque recursos" className="w-full h-24 rounded-md object-cover" />
                      <Link
                        to="/features"
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        Ver todos os recursos
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                ) : null}
              </div>
              <Link
                to="/pricing"
                className="px-4 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                onClick={() => setMobileMenuOpen(false)}
              >
                Preços
              </Link>
              <Link
                to="/screenshots"
                className="px-4 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                onClick={() => setMobileMenuOpen(false)}
              >
                Screenshots
              </Link>
              <Link
                to="/videos"
                className="px-4 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                onClick={() => setMobileMenuOpen(false)}
              >
                Vídeos
              </Link>
              <Link
                to="/contato"
                className="px-4 py-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                onClick={() => setMobileMenuOpen(false)}
              >
                Contato
              </Link>
              <div className="border-t border-slate-200/50 mt-2 pt-4 flex flex-col gap-2">
                <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                  <Button variant="outline" className="w-full">
                    Entrar
                  </Button>
                </Link>
                <Link to="/contato" onClick={() => setMobileMenuOpen(false)}>
                  <Button className="w-full bg-gradient-to-r from-blue-600 to-indigo-600">
                    Começar Grátis
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        )}
      </nav>
    </header>
  );
}
