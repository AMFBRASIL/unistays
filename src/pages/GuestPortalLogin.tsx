import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useGuestAuth } from "@/contexts/GuestAuthContext";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { PORTAL_BRAND } from "@/components/guest-portal/portalBrand";
import {
    Mail,
    Lock,
    Eye,
    EyeOff,
    User,
    Hash,
    Calendar,
    ArrowRight,
    Shield,
    Loader2,
    KeyRound,
    MapPin,
    UserPlus,
    Camera,
    BedDouble,
    ConciergeBell,
    Waves,
} from "lucide-react";

type LoginTab = "email" | "reservation" | "setpassword";

const inputClass = "h-12 pl-10 text-base rounded-xl";
const iconClass = "absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground";

export default function GuestPortalLogin() {
    const { login, loginWithReservation, guestUser, isLoading: authLoading } = useGuestAuth();
    const { toast } = useToast();
    const [searchParams] = useSearchParams();
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [passwordResetEmail, setPasswordResetEmail] = useState("");
    const [activeTab, setActiveTab] = useState<LoginTab>("email");

    const [loginData, setLoginData] = useState({
        email: "",
        password: "",
        reservationCode: "",
        lastName: "",
        checkInDate: "",
    });

    useEffect(() => {
        const tab = searchParams.get("tab");
        const email = searchParams.get("email") || "";
        if (tab === "email" || tab === "reservation" || tab === "setpassword") setActiveTab(tab);
        if (email) {
            setLoginData((prev) => ({ ...prev, email }));
            setPasswordResetEmail(email);
        }
    }, [searchParams]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        try {
            await login(loginData.email.trim().toLowerCase(), loginData.password);
            toast({ title: "Bem-vindo!", description: "Login realizado com sucesso." });
        } catch (error: any) {
            toast({
                title: "Não foi possível entrar",
                description: error.message || "E-mail ou senha incorretos.",
                variant: "destructive",
            });
        } finally {
            setIsLoading(false);
        }
    };

    const handleReservationLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        try {
            await loginWithReservation(loginData.reservationCode.trim(), loginData.lastName.trim(), loginData.checkInDate);
            toast({ title: "Reserva encontrada!", description: "Bem-vindo ao portal do hóspede." });
        } catch (error: any) {
            toast({
                title: "Reserva não encontrada",
                description: error.message || "Confira o código, o sobrenome e a data do check-in.",
                variant: "destructive",
            });
        } finally {
            setIsLoading(false);
        }
    };

    const handleRequestPasswordEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        try {
            const response = await api.guestRequestPasswordResetEmail({
                email: passwordResetEmail.trim().toLowerCase(),
            });
            if (response.success && response.data) {
                toast({
                    title: "Verifique seu e-mail",
                    description: (response.data as { message?: string }).message,
                });
                setPasswordResetEmail("");
                setActiveTab("email");
            } else {
                toast({
                    title: "Não foi possível enviar",
                    description: response.error?.message || "Confira o e-mail e tente novamente.",
                    variant: "destructive",
                });
            }
        } catch (error: unknown) {
            toast({
                title: "Erro",
                description: error instanceof Error ? error.message : "Tente novamente.",
                variant: "destructive",
            });
        } finally {
            setIsLoading(false);
        }
    };

    if (!authLoading && guestUser) {
        return <Navigate to="/guest-portal" replace />;
    }

    if (authLoading) {
        return (
            <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50">
                <Loader2 className="w-10 h-10 animate-spin text-teal-600" />
            </div>
        );
    }

    const highlights = [
        { icon: BedDouble, text: "Sua reserva e acomodação" },
        { icon: Calendar, text: "Check-in online" },
        { icon: ConciergeBell, text: "Pedidos e serviços" },
        { icon: Waves, text: "Lazer e piscinas" },
    ];

    const submitLabel = (loading: boolean, idle: string, busy: string) =>
        loading ? (
            <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {busy}
            </span>
        ) : (
            <span className="flex items-center gap-2">
                {idle}
                <ArrowRight className="w-4 h-4" />
            </span>
        );

    return (
        <div className="min-h-[100dvh] bg-slate-50 lg:flex">
            {/* Hero — topo no celular, metade esquerda no desktop */}
            <div className="relative h-[34vh] min-h-[220px] max-h-[340px] lg:h-auto lg:max-h-none lg:min-h-[100dvh] lg:w-1/2 lg:sticky lg:top-0 overflow-hidden">
                <picture>
                    <source media="(min-width: 1024px)" srcSet={PORTAL_BRAND.heroImage} />
                    <img
                        src={PORTAL_BRAND.heroImageMobile}
                        alt={`Piscina do ${PORTAL_BRAND.name}`}
                        className="absolute inset-0 h-full w-full object-cover object-center"
                    />
                </picture>
                <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-black/60 lg:bg-gradient-to-t lg:from-slate-950/85 lg:via-slate-950/30 lg:to-black/30" />

                <div className="relative z-10 flex h-full flex-col justify-between p-5 pb-12 sm:p-8 sm:pb-14 lg:p-12">
                    <div className="flex items-center gap-2 text-white/90">
                        <MapPin className="w-4 h-4" />
                        <span className="text-sm font-medium tracking-wide">{PORTAL_BRAND.location}</span>
                    </div>

                    <div className="space-y-3 lg:space-y-6">
                        <div>
                            <p className="text-xs uppercase tracking-[0.25em] text-teal-100/90 lg:text-sm">Portal do hóspede</p>
                            <h1 className="mt-1 text-2xl font-semibold leading-tight text-white drop-shadow sm:text-3xl lg:text-5xl">
                                {PORTAL_BRAND.name}
                            </h1>
                            <p className="mt-3 hidden max-w-md text-lg text-white/85 lg:block">
                                Acompanhe sua reserva, faça o check-in online e peça serviços direto do celular.
                            </p>
                        </div>
                        <div className="hidden lg:grid grid-cols-2 gap-3 max-w-lg">
                            {highlights.map((item) => (
                                <div
                                    key={item.text}
                                    className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-white backdrop-blur-md ring-1 ring-white/15"
                                >
                                    <item.icon className="w-5 h-5 shrink-0 text-teal-200" />
                                    <span className="text-sm font-medium">{item.text}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Formulário */}
            <div className="relative z-20 -mt-8 lg:mt-0 lg:flex lg:w-1/2 lg:items-center lg:justify-center lg:p-10">
                <div className="mx-auto w-full max-w-md rounded-t-[28px] bg-white px-5 pb-8 pt-6 shadow-[0_-12px_40px_rgba(15,23,42,0.12)] sm:px-8 lg:rounded-3xl lg:pb-8 lg:shadow-xl lg:ring-1 lg:ring-slate-200/70">
                    <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-slate-200 lg:hidden" />
                    <div className="mb-5">
                        <h2 className="text-2xl font-semibold text-slate-900">Bem-vindo!</h2>
                        <p className="mt-1 text-sm text-slate-500">Entre para ver sua reserva e os serviços do resort.</p>
                    </div>

                    <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as LoginTab)} className="w-full">
                        <TabsList className="mb-5 grid h-auto w-full grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                            <TabsTrigger value="email" className="gap-1.5 rounded-lg py-2.5 text-xs sm:text-sm data-[state=active]:text-teal-700">
                                <Mail className="w-4 h-4 shrink-0" />
                                E-mail
                            </TabsTrigger>
                            <TabsTrigger value="reservation" className="gap-1.5 rounded-lg py-2.5 text-xs sm:text-sm data-[state=active]:text-teal-700">
                                <Hash className="w-4 h-4 shrink-0" />
                                Reserva
                            </TabsTrigger>
                            <TabsTrigger value="setpassword" className="gap-1.5 rounded-lg py-2.5 text-xs sm:text-sm data-[state=active]:text-teal-700">
                                <KeyRound className="w-4 h-4 shrink-0" />
                                Senha
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="email" className="mt-0">
                            <form onSubmit={handleLogin} className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="email">E-mail</Label>
                                    <div className="relative">
                                        <Mail className={iconClass} />
                                        <Input
                                            id="email"
                                            type="email"
                                            inputMode="email"
                                            autoComplete="email"
                                            placeholder="seu@email.com"
                                            className={inputClass}
                                            value={loginData.email}
                                            onChange={(e) => setLoginData({ ...loginData, email: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="password">Senha</Label>
                                        <button
                                            type="button"
                                            className="text-sm font-medium text-teal-700 hover:underline"
                                            onClick={() => {
                                                setPasswordResetEmail(loginData.email);
                                                setActiveTab("setpassword");
                                            }}
                                        >
                                            Esqueci a senha
                                        </button>
                                    </div>
                                    <div className="relative">
                                        <Lock className={iconClass} />
                                        <Input
                                            id="password"
                                            type={showPassword ? "text" : "password"}
                                            autoComplete="current-password"
                                            placeholder="Sua senha"
                                            className={`${inputClass} pr-12`}
                                            value={loginData.password}
                                            onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                                            required
                                        />
                                        <button
                                            type="button"
                                            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-1 top-1/2 -translate-y-1/2 p-3 text-muted-foreground hover:text-foreground"
                                        >
                                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>

                                <Button type="submit" className="h-12 w-full rounded-xl bg-teal-700 text-base hover:bg-teal-800" disabled={isLoading}>
                                    {submitLabel(isLoading, "Entrar", "Entrando...")}
                                </Button>
                            </form>
                        </TabsContent>

                        <TabsContent value="reservation" className="mt-0">
                            <form onSubmit={handleReservationLogin} className="space-y-4">
                                <div className="flex items-start gap-3 rounded-xl border border-teal-100 bg-teal-50 p-3.5 text-sm">
                                    <Shield className="mt-0.5 w-5 h-5 shrink-0 text-teal-700" />
                                    <p className="text-teal-900">
                                        Use o código de confirmação que você recebeu por e-mail ou WhatsApp.
                                    </p>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="reservationCode">Código da reserva</Label>
                                    <div className="relative">
                                        <Hash className={iconClass} />
                                        <Input
                                            id="reservationCode"
                                            type="text"
                                            autoCapitalize="characters"
                                            placeholder="Ex: RES-2026-12345"
                                            className={`${inputClass} font-mono uppercase`}
                                            value={loginData.reservationCode}
                                            onChange={(e) => setLoginData({ ...loginData, reservationCode: e.target.value.toUpperCase() })}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="lastName">Sobrenome do titular</Label>
                                    <div className="relative">
                                        <User className={iconClass} />
                                        <Input
                                            id="lastName"
                                            type="text"
                                            autoComplete="family-name"
                                            placeholder="Seu sobrenome"
                                            className={inputClass}
                                            value={loginData.lastName}
                                            onChange={(e) => setLoginData({ ...loginData, lastName: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="checkInDate">Data do check-in</Label>
                                    <div className="relative">
                                        <Calendar className={iconClass} />
                                        <Input
                                            id="checkInDate"
                                            type="date"
                                            className={inputClass}
                                            value={loginData.checkInDate}
                                            onChange={(e) => setLoginData({ ...loginData, checkInDate: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                <Button type="submit" className="h-12 w-full rounded-xl bg-teal-700 text-base hover:bg-teal-800" disabled={isLoading}>
                                    {submitLabel(isLoading, "Acessar reserva", "Buscando reserva...")}
                                </Button>
                            </form>
                        </TabsContent>

                        <TabsContent value="setpassword" className="mt-0">
                            <form onSubmit={handleRequestPasswordEmail} className="space-y-4">
                                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm">
                                    <KeyRound className="mt-0.5 w-5 h-5 shrink-0 text-amber-600" />
                                    <p className="text-amber-900">
                                        Já se hospedou conosco ou esqueceu a senha? Informe o <strong>e-mail cadastrado</strong> e
                                        enviaremos um link (válido por 1 hora) para criar uma nova senha.
                                    </p>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="resetEmail">E-mail do cadastro</Label>
                                    <div className="relative">
                                        <Mail className={iconClass} />
                                        <Input
                                            id="resetEmail"
                                            type="email"
                                            inputMode="email"
                                            autoComplete="email"
                                            placeholder="mesmo e-mail usado nas reservas"
                                            className={inputClass}
                                            value={passwordResetEmail}
                                            onChange={(e) => setPasswordResetEmail(e.target.value)}
                                            required
                                        />
                                    </div>
                                </div>

                                <Button type="submit" className="h-12 w-full rounded-xl bg-teal-700 text-base hover:bg-teal-800" disabled={isLoading}>
                                    {submitLabel(isLoading, "Enviar link por e-mail", "Enviando...")}
                                </Button>
                                <p className="text-center text-xs text-slate-500">
                                    Não recebeu? Confira a caixa de spam ou fale com a recepção.
                                </p>
                            </form>
                        </TabsContent>
                    </Tabs>

                    {/* Cadastro */}
                    <div className="mt-6 overflow-hidden rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 to-cyan-50">
                        <div className="flex items-start gap-3 p-4">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
                                <UserPlus className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="font-semibold text-slate-900">Primeira vez por aqui?</p>
                                <p className="mt-0.5 text-sm text-slate-600">
                                    Faça seu cadastro completo pelo celular, com foto do documento e selfie, e agilize sua chegada.
                                </p>
                            </div>
                        </div>
                        <Button asChild variant="ghost" className="h-12 w-full rounded-none border-t border-teal-100 text-base font-semibold text-teal-800 hover:bg-teal-100/60">
                            <Link to="/guest-portal/cadastro">
                                <Camera className="mr-2 w-4 h-4" />
                                Criar meu cadastro
                                <ArrowRight className="ml-2 w-4 h-4" />
                            </Link>
                        </Button>
                    </div>

                    <div className="mt-6 flex items-center justify-center gap-5 text-xs text-slate-500">
                        <span className="flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5" />
                            Conexão segura
                        </span>
                        <span className="flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            Dados protegidos (LGPD)
                        </span>
                    </div>
                    <p className="mt-3 text-center text-[11px] text-slate-400">
                        © {new Date().getFullYear()} {PORTAL_BRAND.name} · Uni | Stays
                    </p>
                </div>
            </div>
        </div>
    );
}
