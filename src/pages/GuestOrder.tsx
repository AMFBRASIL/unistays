import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api, API_BASE_URL } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useGuestAuth } from "@/contexts/GuestAuthContext";
import {
  Beer,
  CheckCircle2,
  Copy,
  FileImage,
  KeyRound,
  Loader2,
  LogIn,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Upload,
  UserRound,
  UtensilsCrossed,
  Wine,
  X,
} from "lucide-react";

type AccessMode = "choose" | "guest" | "member";

type MenuProduct = {
  id: number;
  name: string;
  description?: string | null;
  price: number;
  image?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  isFeatured?: boolean;
  isPromotion?: boolean;
  bucket: "bebidas" | "alimentos" | "outros";
  stockQuantity: number;
  trackInventory?: boolean;
};

type MenuCategory = {
  id: number | null;
  name: string;
  count: number;
};

function categoryLabel(product: MenuProduct): string {
  return String(product.categoryName || "").trim() || "Outros";
}

function resolveMenuImage(src?: string | null): string | null {
  const value = String(src || "").trim();
  if (!value) return null;
  try {
    if (/^https?:\/\//i.test(value)) {
      const parsed = new URL(value);
      if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return `${parsed.pathname}${parsed.search}`;
      }
    }
  } catch {
    return value;
  }
  return value;
}

function menuImageUrl(src: string | null | undefined, size: "thumb" | "preview"): string | null {
  const resolved = resolveMenuImage(src);
  if (!resolved) return null;
  if (resolved.startsWith("data:")) return resolved;
  return `${API_BASE_URL}/public-orders/image?size=${size}&src=${encodeURIComponent(resolved)}`;
}

function ProductThumb({
  src,
  fallbackSrc,
  fallback,
  priority = false,
}: {
  src?: string | null;
  fallbackSrc?: string | null;
  fallback: ReactNode;
  priority?: boolean;
}) {
  const resolved = String(src || "").trim() || null;
  const backup = String(fallbackSrc || "").trim() || null;
  const [current, setCurrent] = useState(resolved);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setCurrent(resolved);
    setFailed(false);
    setLoaded(false);
  }, [resolved]);

  if (!current || failed) {
    return <div className="flex h-full w-full items-center justify-center">{fallback}</div>;
  }

  return (
    <>
      {!loaded ? <div className="absolute inset-0 animate-pulse bg-slate-200/80" aria-hidden /> : null}
      <img
        src={current}
        alt=""
        width={64}
        height={64}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : "low"}
        referrerPolicy="no-referrer"
        className={cn(
          "h-full w-full object-cover object-center transition-opacity duration-300",
          loaded ? "opacity-100" : "opacity-0",
        )}
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(false);
          if (backup && current !== backup) {
            setCurrent(backup);
            return;
          }
          setFailed(true);
        }}
      />
    </>
  );
}

type CartLine = { product: MenuProduct; quantity: number };

type PixPayload = {
  provider: string;
  txid: string | null;
  brCode: string;
  qrCodeDataUrl: string;
  amount: number;
  description: string;
};

type StayInfo = {
  reservationId: number;
  reservationNumber: string;
  status: string;
  checkIn: string;
  checkOut: string;
  unitId: number | null;
  unitNumber: string | null;
  unitName: string | null;
  guestName: string;
};

type PaymentOptions = {
  provider: string | null;
  integrationId: number | null;
  integrationName: string | null;
  pixAvailable: boolean;
  pixMode?: "immediate" | "static" | null;
  guestCheckoutAvailable?: boolean;
  guestCheckoutMethods?: Array<{
    id: number;
    name: string;
    code: string | null;
    type: string;
    mode?: "immediate" | "static" | "manual";
  }>;
  enabledMethodTypes: string[];
  methods: Array<{ id: number; name: string; code: string | null; type: string }>;
};

const PROVIDER_LABELS: Record<string, string> = {
  efi: "Efí Pay",
  custom: "Personalizada",
  cielo: "Cielo",
  mercadopago: "Mercado Pago",
  stripe: "Stripe",
};

const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type PersistedCartLine = { productId: number; quantity: number };
type PersistedSession = {
  guestName?: string;
  cart?: PersistedCartLine[];
  category?: string;
  bucket?: string;
};

function readOrderSession(routeKey: string): PersistedSession {
  try {
    const raw = sessionStorage.getItem(`guest_order_session_${routeKey || "x"}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedSession;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeOrderSession(routeKey: string, data: PersistedSession) {
  try {
    sessionStorage.setItem(`guest_order_session_${routeKey || "x"}`, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

function clearOrderSessionCart(routeKey: string) {
  try {
    const cur = readOrderSession(routeKey);
    writeOrderSession(routeKey, { ...cur, cart: [] });
  } catch {
    /* ignore */
  }
}

export default function GuestOrder() {
  const { propertyId: propertyIdParam, unitNumber: unitNumberParam } = useParams();
  const [searchParams] = useSearchParams();
  const { guestUser, isAuthenticated, isLoading: authLoading, login } = useGuestAuth();

  // /pedir/:slug  OU legado /pedir/:propertyId(/:unitNumber)
  const routeKey = String(propertyIdParam || "").trim();
  const numericPropertyId = /^\d+$/.test(routeKey) ? Number(routeKey) : 0;
  const slug = numericPropertyId ? undefined : routeKey || undefined;
  const unitFromUrl = String(unitNumberParam || searchParams.get("unit") || "").trim();

  const modeKey = `guest_order_mode_${routeKey || "x"}`;
  const [mode, setMode] = useState<AccessMode>(() => {
    try {
      const saved = sessionStorage.getItem(`guest_order_mode_${routeKey || "x"}`);
      if (saved === "guest" || saved === "member") return saved;
    } catch {
      /* ignore */
    }
    return "choose";
  });
  const setAccessMode = (next: AccessMode) => {
    setMode(next);
    try {
      if (next === "choose") sessionStorage.removeItem(modeKey);
      else sessionStorage.setItem(modeKey, next);
    } catch {
      /* ignore */
    }
  };
  const [loading, setLoading] = useState(true);
  const [propertyId, setPropertyId] = useState(numericPropertyId || 0);
  const [propertySlug, setPropertySlug] = useState(slug || "");
  const [propertyName, setPropertyName] = useState("UniStays");
  const [unitNumber, setUnitNumber] = useState(unitFromUrl);
  const [unitLabel, setUnitLabel] = useState(unitFromUrl);
  const [products, setProducts] = useState<MenuProduct[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [categoryFilter, setCategoryFilter] = useState(() => {
    const saved = String(readOrderSession(routeKey).category || "").trim();
    return saved || "all";
  });
  const [guestName, setGuestName] = useState(() => String(readOrderSession(routeKey).guestName || ""));
  const [nameConfirmed, setNameConfirmed] = useState(
    () => String(readOrderSession(routeKey).guestName || "").trim().length >= 2,
  );
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [preview, setPreview] = useState<{ name: string; src: string; original: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pixOpen, setPixOpen] = useState(false);
  const [pix, setPix] = useState<(PixPayload & { orderUuid: string; orderNumber: string }) | null>(null);
  const [polling, setPolling] = useState(false);
  const [proofStep, setProofStep] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [analyzingProof, setAnalyzingProof] = useState(false);
  const [tracking, setTracking] = useState<{
    orderUuid: string;
    orderNumber: string;
    status: string;
    total: number;
    guestName?: string;
    unitNumber?: string | null;
    items?: Array<{ name: string; price: number; quantity: number }>;
    summary?: string | null;
  } | null>(() => {
    try {
      const raw = sessionStorage.getItem(`guest_order_tracking_${routeKey || "x"}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.orderUuid) return parsed;
    } catch {
      /* ignore */
    }
    return null;
  });
  const [error, setError] = useState<string | null>(null);
  const [stay, setStay] = useState<StayInfo | null>(null);
  const [stayLoading, setStayLoading] = useState(false);
  const [stayMessage, setStayMessage] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [paymentOptions, setPaymentOptions] = useState<PaymentOptions | null>(null);
  const [selectedPayType, setSelectedPayType] = useState<string>("pix");

  useEffect(() => {
    const id = "guest-order-fonts";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Syne:wght@600;700;800&display=swap";
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    if (!routeKey) {
      setError("Link incompleto. Use a URL do empreendimento.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getPublicOrderMenu({
          propertyId: numericPropertyId || undefined,
          slug: slug || undefined,
          unitNumber: unitFromUrl || undefined,
        });
        if (!res.success || !res.data) {
          throw new Error(res.error?.message || "Não foi possível carregar o cardápio.");
        }
        if (cancelled) return;
        setPropertyId(res.data.property.id);
        setPropertySlug(res.data.property.slug || slug || String(res.data.property.id));
        setPropertyName(res.data.property.name);
        if (res.data.unit) {
          setUnitNumber(res.data.unit.number);
          setUnitLabel(
            res.data.unit.name
              ? `${res.data.unit.number} · ${res.data.unit.name}`
              : res.data.unit.number,
          );
        }
        setProducts(res.data.products as MenuProduct[]);
        setCategories(
          (res.data.categories || []).map((category) => ({
            id: category.id ?? null,
            name: String(category.name || "Outros"),
            count: Number(category.count) || 0,
          })),
        );
        const opts = (res.data.paymentOptions || {
          provider: null,
          integrationId: null,
          integrationName: null,
          pixAvailable: !!res.data.pixAvailable,
          guestCheckoutAvailable: !!res.data.guestCheckoutAvailable || !!res.data.pixAvailable,
          guestCheckoutMethods: res.data.pixAvailable
            ? [{ id: 0, name: "PIX", code: "pix", type: "pix", mode: "immediate" as const }]
            : [],
          enabledMethodTypes: res.data.pixAvailable ? ["pix"] : [],
          methods: [],
        }) as PaymentOptions;
        setPaymentOptions(opts);
        const first =
          opts.guestCheckoutMethods?.[0]?.type ||
          (opts.pixAvailable ? "pix" : opts.enabledMethodTypes[0] || "pix");
        setSelectedPayType(first);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || "Falha ao carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routeKey, numericPropertyId, slug, unitFromUrl]);

  useEffect(() => {
    if (mode !== "member" || !isAuthenticated || !propertyId) return;
    let cancelled = false;
    (async () => {
      setStayLoading(true);
      setStayMessage(null);
      try {
        const res = await api.getPublicOrderMyStay({
          propertyId,
          slug: propertySlug || undefined,
        });
        if (cancelled) return;
        if (!res.success) {
          setStay(null);
          setStayMessage(res.error?.message || "Não foi possível localizar sua estadia.");
          return;
        }
        setStay(res.data?.stay || null);
        setStayMessage(res.data?.stay ? null : res.data?.message || null);
        if (res.data?.stay) {
          const u = res.data.stay.unitNumber || "";
          const label = res.data.stay.unitName
            ? `${u} · ${res.data.stay.unitName}`
            : u;
          setUnitNumber(u);
          setUnitLabel(label);
          if (res.data.stay.guestName) setGuestName(res.data.stay.guestName);
        }
      } catch (e: any) {
        if (!cancelled) {
          setStay(null);
          setStayMessage(e?.message || "Erro ao buscar estadia.");
        }
      } finally {
        if (!cancelled) setStayLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, isAuthenticated, propertyId, propertySlug]);

  useEffect(() => {
    if (guestUser && !guestName) {
      const n =
        guestUser.name ||
        `${guestUser.firstName || ""} ${guestUser.lastName || ""}`.trim();
      if (n) setGuestName(n);
    }
  }, [guestUser, guestName]);

  // Restaura carrinho da sessão quando o cardápio carrega
  useEffect(() => {
    if (loading || cartHydrated) return;
    const saved = readOrderSession(routeKey).cart || [];
    if (!saved.length || products.length === 0) {
      setCartHydrated(true);
      return;
    }
    const byId = new Map(products.map((p) => [p.id, p]));
    const restored: CartLine[] = [];
    for (const line of saved) {
      const product = byId.get(Number(line.productId));
      const qty = Math.floor(Number(line.quantity) || 0);
      if (!product || qty < 1) continue;
      const max =
        product.trackInventory === false
          ? 999
          : Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
      if (max < 1) continue;
      restored.push({ product, quantity: Math.min(qty, max) });
    }
    if (restored.length) setCart(restored);
    setCartHydrated(true);
  }, [loading, products, cartHydrated, routeKey]);

  // Persiste carrinho + nome + filtro na sessão do navegador
  useEffect(() => {
    if (!cartHydrated) {
      // ainda hidratando — não sobrescrever o carrinho salvo
      writeOrderSession(routeKey, {
        ...readOrderSession(routeKey),
        guestName: guestName.trim() || undefined,
        category: categoryFilter,
      });
      return;
    }
    writeOrderSession(routeKey, {
      guestName: guestName.trim() || undefined,
      category: categoryFilter,
      cart: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
    });
  }, [cart, guestName, categoryFilter, routeKey, cartHydrated]);

  const clearCartAndSession = () => {
    setCart([]);
    clearOrderSessionCart(routeKey);
  };

  useEffect(() => {
    if (!preview) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [preview]);

  const menuCategories = useMemo(() => {
    if (categories.length) return categories.filter((category) => category.count > 0);
    const map = new Map<string, MenuCategory>();
    for (const product of products) {
      const name = categoryLabel(product);
      const existing = map.get(name);
      if (existing) existing.count += 1;
      else map.set(name, { id: product.categoryId ?? null, name, count: 1 });
    }
    return [...map.values()];
  }, [categories, products]);

  useEffect(() => {
    if (categoryFilter === "all") return;
    if (!menuCategories.length) return;
    if (!menuCategories.some((category) => category.name === categoryFilter)) {
      setCategoryFilter("all");
    }
  }, [categoryFilter, menuCategories]);

  const filtered = useMemo(() => {
    const list =
      categoryFilter === "all"
        ? products
        : products.filter((product) => categoryLabel(product) === categoryFilter);
    return [...list].sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured));
  }, [products, categoryFilter]);

  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);
  const cartTotal = cart.reduce((s, l) => s + l.product.price * l.quantity, 0);
  const guestPayReady =
    !!paymentOptions?.pixAvailable ||
    !!paymentOptions?.guestCheckoutAvailable ||
    (paymentOptions?.guestCheckoutMethods || []).some((m) => m.type === "pix");
  const payMethodLabel =
    (paymentOptions?.guestCheckoutMethods || []).find((m) => m.type === selectedPayType)?.name ||
    "PIX";
  const providerLabel = paymentOptions?.provider
    ? PROVIDER_LABELS[paymentOptions.provider] ||
      paymentOptions.integrationName ||
      paymentOptions.provider
    : null;
  const paymentCaption =
    mode === "member"
      ? unitLabel
        ? `Unidade ${unitLabel}`
        : "Conta da hospedagem"
      : !guestPayReady
        ? "Pagamento offline"
        : providerLabel && !payMethodLabel.toLowerCase().includes(providerLabel.toLowerCase())
          ? `${payMethodLabel} · ${providerLabel}`
          : payMethodLabel;
  const qtyOf = (id: number) => cart.find((c) => c.product.id === id)?.quantity || 0;

  const maxQtyFor = (product: MenuProduct) => {
    if (product.trackInventory === false) return 999;
    return Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
  };

  const canAddMore = (product: MenuProduct, currentQty: number) =>
    currentQty < maxQtyFor(product);

  const addProduct = (product: MenuProduct) => {
    const max = maxQtyFor(product);
    if (max < 1) {
      toast.error("Produto sem estoque no momento.");
      return;
    }
    setCart((prev) => {
      const i = prev.findIndex((l) => l.product.id === product.id);
      if (i >= 0) {
        const nextQty = prev[i].quantity + 1;
        if (nextQty > max) {
          toast.error(`Estoque disponível: ${max}`);
          return prev;
        }
        const next = [...prev];
        next[i] = { ...next[i], quantity: nextQty, product };
        return next;
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const setQty = (productId: number, quantity: number, product?: MenuProduct) => {
    setCart((prev) => {
      const line = prev.find((l) => l.product.id === productId);
      const p = product || line?.product;
      if (!p) return prev;
      if (quantity <= 0) return prev.filter((l) => l.product.id !== productId);
      const max = maxQtyFor(p);
      const capped = Math.min(quantity, max);
      if (capped < quantity) toast.error(`Estoque disponível: ${max}`);
      if (capped <= 0) return prev.filter((l) => l.product.id !== productId);
      return prev.map((l) =>
        l.product.id === productId ? { ...l, quantity: capped, product: p } : l,
      );
    });
  };

  const handleMemberLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    try {
      sessionStorage.setItem(
        "guest_post_login_redirect",
        window.location.pathname + window.location.search,
      );
      await login(loginEmail.trim(), loginPassword);
      toast.success("Login realizado!");
    } catch (err: any) {
      toast.error(err?.message || "Email ou senha incorretos.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      toast.error("Adicione itens ao pedido.");
      return;
    }

    if (mode === "member") {
      if (!isAuthenticated) {
        toast.error("Faça login para lançar na conta da hospedagem.");
        return;
      }
      if (!stay) {
        toast.error("Nenhuma estadia ativa. Use o modo Convidado com PIX.");
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.createPublicRoomCharge({
          propertyId,
          slug: propertySlug || undefined,
          guestName: guestName.trim() || stay.guestName,
          items: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
        });
        if (!res.success || !res.data) {
          throw new Error(res.error?.message || "Não foi possível lançar o consumo.");
        }
        const track = {
          orderUuid: res.data.orderUuid,
          orderNumber: res.data.orderNumber,
          status: res.data.status || "paid",
          total: res.data.total,
          guestName: res.data.guestName || guestName,
          unitNumber: res.data.unitNumber || unitLabel || null,
          items: (res.data.items || []) as Array<{ name: string; price: number; quantity: number }>,
          summary: "Consumo lançado na conta da hospedagem.",
        };
        setTracking(track);
        try {
          sessionStorage.setItem(`guest_order_tracking_${routeKey || "x"}`, JSON.stringify(track));
        } catch {
          /* ignore */
        }
        clearCartAndSession();
        setCartOpen(false);
        toast.success(res.data.message || "Consumo lançado na conta da hospedagem.");
      } catch (e: any) {
        toast.error(e?.message || "Erro ao lançar na conta.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Convidado → meio da integração ativa (hoje: PIX)
    if (!guestName.trim() || guestName.trim().length < 2) {
      toast.error("Informe seu nome para identificar o pedido.");
      setCartOpen(false);
      setNameConfirmed(false);
      return;
    }
    const pixOk =
      paymentOptions?.pixAvailable ||
      paymentOptions?.guestCheckoutAvailable ||
      (paymentOptions?.guestCheckoutMethods || []).some((m) => m.type === "pix");
    if (!pixOk || selectedPayType !== "pix") {
      toast.error(
        paymentOptions?.integrationName
          ? `PIX não está disponível na integração "${paymentOptions.integrationName}". Ative PIX em Cadastros → Integração de Pagamentos.`
          : "Nenhum meio de pagamento ativo para convidados. Configure a Integração de Pagamentos em Cadastros.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createPublicOrder({
        propertyId,
        slug: propertySlug || undefined,
        unitNumber: unitNumber || undefined,
        guestName: guestName.trim(),
        items: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
      });
      if (!res.success || !res.data?.pix) {
        throw new Error(res.error?.message || "Não foi possível gerar o PIX.");
      }
      setPix({
        ...res.data.pix,
        orderUuid: res.data.orderUuid,
        orderNumber: res.data.orderNumber,
      });
      setPixOpen(true);
      setCartOpen(false);
      setProofStep(false);
      setProofFile(null);
      toast.success("PIX gerado! Escaneie ou copie o código.");
    } catch (e: any) {
      toast.error(e?.message || "Erro ao criar pedido.");
    } finally {
      setSubmitting(false);
    }
  };

  // Poll status enquanto acompanha o pedido no bar (até entregue/cancelado)
  useEffect(() => {
    const orderUuid = tracking?.orderUuid;
    if (!orderUuid) return;
    const terminal =
      tracking?.status === "delivered" || tracking?.status === "cancelled";
    if (terminal) return;

    let cancelled = false;
    const tick = async () => {
      try {
        const res = await api.getPublicOrder(orderUuid);
        if (cancelled || !res.success || !res.data) return;
        const nextStatus = String(res.data.status || "");
        setTracking((prev) => {
          if (!prev || prev.orderUuid !== orderUuid) return prev;
          if (
            prev.status === nextStatus &&
            prev.total === (res.data!.total ?? prev.total) &&
            JSON.stringify(prev.items) === JSON.stringify(res.data!.items || prev.items)
          ) {
            return prev;
          }
          if (prev.status !== nextStatus) {
            const label =
              nextStatus === "paid"
                ? "Pedido liberado"
                : nextStatus === "preparing"
                  ? "Bar preparando seu pedido"
                  : nextStatus === "delivered"
                    ? "Pedido entregue"
                    : nextStatus === "cancelled"
                      ? "Pedido cancelado"
                      : `Situação: ${nextStatus}`;
            toast.message(label, { description: prev.orderNumber });
          }
          // Mensagem do comprovante só vale enquanto aguarda validação
          const summary =
            nextStatus === "awaiting_proof" || nextStatus === "pending_payment"
              ? prev.summary
              : null;
          const next = {
            ...prev,
            status: nextStatus,
            total: res.data!.total ?? prev.total,
            guestName: res.data!.guestName || prev.guestName,
            unitNumber: res.data!.unitNumber ?? prev.unitNumber,
            items: Array.isArray(res.data!.items)
              ? (res.data!.items as Array<{ name: string; price: number; quantity: number }>)
              : prev.items,
            summary,
          };
          try {
            sessionStorage.setItem(`guest_order_tracking_${routeKey || "x"}`, JSON.stringify(next));
          } catch {
            /* ignore */
          }
          return next;
        });
      } catch {
        /* ignore */
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 2000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tracking?.orderUuid, tracking?.status, routeKey]);

  /** Abre a tela de acompanhamento (código, situação, Novo Pedido) — já existia */
  const goToOrderTracking = (track: {
    orderUuid: string;
    orderNumber: string;
    status: string;
    total: number;
    guestName?: string;
    unitNumber?: string | null;
    items?: Array<{ name: string; price: number; quantity: number }>;
    summary?: string | null;
  }) => {
    clearCartAndSession();
    try {
      sessionStorage.setItem(`guest_order_tracking_${routeKey || "x"}`, JSON.stringify(track));
    } catch {
      /* ignore */
    }
    setTracking(track);
    setPixOpen(false);
    setProofStep(false);
    setProofFile(null);
    setPolling(false);
  };

  // Consulta Efí a cada 10s: se CONCLUIDA, libera e abre acompanhamento
  useEffect(() => {
    if (!pixOpen || !pix?.orderUuid || tracking || proofStep || analyzingProof) return;

    let cancelled = false;
    let advancing = false;

    const tick = async () => {
      try {
        const res = await api.getPublicOrder(pix.orderUuid);
        if (cancelled || advancing || !res.success || !res.data) return;
        const st = String(res.data.status || "");
        if (st === "paid" || st === "preparing" || st === "delivered" || res.data.paymentConfirmed) {
          advancing = true;
          toast.success("Pagamento confirmado!", {
            description: `${pix.orderNumber} · acompanhe a situação do pedido`,
          });
          goToOrderTracking({
            orderUuid: pix.orderUuid,
            orderNumber: pix.orderNumber,
            status: st || "paid",
            total: pix.amount,
            guestName: guestName || undefined,
            unitNumber: unitNumber || null,
            items: Array.isArray(res.data.items)
              ? (res.data.items as Array<{ name: string; price: number; quantity: number }>)
              : undefined,
            summary: null,
          });
        }
      } catch {
        /* ignore poll errors */
      }
    };

    setPolling(true);
    void tick();
    const timer = setInterval(() => void tick(), 10_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      setPolling(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goToOrderTracking usa estado atual do pix
  }, [
    pixOpen,
    pix?.orderUuid,
    pix?.orderNumber,
    pix?.amount,
    tracking,
    proofStep,
    analyzingProof,
    guestName,
    unitNumber,
    routeKey,
  ]);

  /** Efí: consulta agora; estático: pede comprovante */
  const handleConfirmPaidClick = async () => {
    if (!pix?.orderUuid) return;
    if (pix.provider === "efi") {
      setSubmitting(true);
      try {
        const res = await api.confirmPublicOrderPaid(pix.orderUuid);
        if (!res.success) {
          throw new Error(res.error?.message || "Pagamento ainda não identificado.");
        }
        const st = String(res.data?.status || "");
        if (st === "paid" || st === "preparing" || st === "delivered" || res.data?.alreadyPaid) {
          toast.success("Pagamento confirmado pela Efí!");
          goToOrderTracking({
            orderUuid: pix.orderUuid,
            orderNumber: pix.orderNumber,
            status: st === "awaiting_proof" ? "paid" : st || "paid",
            total: pix.amount,
            guestName: guestName || undefined,
            unitNumber: unitNumber || null,
            summary: null,
          });
          return;
        }
        toast.message("Ainda não identificamos o PIX. Continue aguardando a confirmação automática.");
      } catch (e: any) {
        toast.error(e?.message || "Pagamento ainda não identificado na Efí.");
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setProofStep(true);
    setProofFile(null);
  };

  const submitProofFile = async () => {
    if (!pix?.orderUuid) return;
    if (!proofFile) {
      toast.error("Selecione a imagem ou o PDF do comprovante.");
      return;
    }
    setAnalyzingProof(true);
    setSubmitting(true);
    try {
      // PIX estático / Efí: se ainda pending, move para awaiting_proof antes (confirm-paid)
      try {
        await api.confirmPublicOrderPaid(pix.orderUuid);
      } catch {
        /* se já estiver awaiting_proof, segue para upload */
      }

      const res = await api.submitPublicOrderProof(pix.orderUuid, proofFile);
      if (!res.success || !res.data) {
        throw new Error(res.error?.message || "Não foi possível analisar o comprovante.");
      }

      goToOrderTracking({
        orderUuid: res.data.orderUuid,
        orderNumber: res.data.orderNumber || pix.orderNumber,
        status: res.data.status || "awaiting_proof",
        total: pix.amount,
        guestName: guestName || undefined,
        unitNumber: unitNumber || null,
        summary: res.data.summary || null,
      });

      if (res.data.autoLiberated || res.data.status === "paid") {
        toast.success("Comprovante validado pela IA! Pedido liberado.");
      } else {
        toast.message("Comprovante enviado. Acompanhe o status do pedido.");
      }
    } catch (e: any) {
      toast.error(e?.message || "Falha ao enviar comprovante.");
    } finally {
      setAnalyzingProof(false);
      setSubmitting(false);
    }
  };

  const startNewOrder = () => {
    setTracking(null);
    setPix(null);
    setPixOpen(false);
    setProofStep(false);
    setProofFile(null);
    clearCartAndSession();
    try {
      sessionStorage.removeItem(`guest_order_tracking_${routeKey || "x"}`);
    } catch {
      /* ignore */
    }
  };

  const trackingSteps = [
    {
      id: "awaiting_proof",
      label: tracking?.status === "awaiting_proof" ? "Comprovante" : "Pagamento",
      hint:
        tracking?.status === "awaiting_proof"
          ? "Aguardando validação no bar"
          : "PIX confirmado",
    },
    { id: "paid", label: "Liberado", hint: "Pedido liberado para o bar" },
    { id: "preparing", label: "Preparando", hint: "Bar em produção" },
    { id: "delivered", label: "Entregue", hint: "Pedido concluído" },
  ] as const;

  const trackingStatusIndex = (() => {
    const st = tracking?.status || "";
    if (st === "cancelled") return -1;
    if (st === "delivered") return 3;
    if (st === "preparing") return 2;
    if (st === "paid") return 1;
    if (st === "awaiting_proof") return 0;
    if (st === "pending_payment") return 0;
    return 0;
  })();

  if (loading || authLoading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-[#062a2e] text-white"
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-teal-300" />
          <p className="text-sm text-teal-100/80">Carregando cardápio…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-[#062a2e] text-white p-6"
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        <div className="max-w-md text-center space-y-3">
          <p className="text-2xl font-bold" style={{ fontFamily: "Syne, sans-serif" }}>
            UniStays
          </p>
          <p className="text-teal-100/90">{error}</p>
        </div>
      </div>
    );
  }

  // Tela de acompanhamento do pedido no bar
  if (tracking) {
    const cancelled = tracking.status === "cancelled";
    const isDelivered = tracking.status === "delivered";
    const statusTitle =
      cancelled
        ? "Pedido cancelado"
        : isDelivered
          ? "Pedido entregue"
          : tracking.status === "preparing"
            ? "Preparando no bar"
            : tracking.status === "paid"
              ? "Liberado — aguardando preparo"
              : "Aguardando comprovante no bar";

    const statusDetail =
      cancelled
        ? "Este pedido foi cancelado pelo bar."
        : isDelivered
          ? "Tudo certo — seu pedido foi entregue. Bom aproveite!"
          : tracking.status === "preparing"
            ? "O bar está preparando o seu pedido agora."
            : tracking.status === "paid"
              ? "Pagamento confirmado. Em breve o bar inicia o preparo."
              : tracking.summary ||
                "Comprovante enviado. Aguarde a validação no bar.";

    return (
      <div
        className="min-h-screen text-slate-900 flex flex-col"
        style={{
          fontFamily: "'DM Sans', sans-serif",
          background:
            "radial-gradient(1000px 500px at 10% -10%, #1aa6a0 0%, transparent 55%), linear-gradient(180deg, #073a40 0%, #0b4a52 32%, #f3f6f4 32%)",
        }}
      >
        <header className="px-5 pt-8 pb-8 text-white max-w-lg mx-auto w-full">
          <p className="text-[11px] uppercase tracking-[0.25em] text-teal-100/80 mb-2">
            Acompanhe seu pedido
          </p>
          <h1
            className="text-3xl sm:text-4xl font-extrabold leading-none"
            style={{ fontFamily: "Syne, sans-serif" }}
          >
            UniStays
          </h1>
          <p className="mt-2 text-teal-50/90 text-sm">{propertyName}</p>
        </header>

        <main className="flex-1 max-w-lg mx-auto w-full px-4 -mt-2 pb-36">
          <div className="rounded-3xl bg-white shadow-xl border border-teal-900/5 p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400 font-semibold">Pedido</p>
                <p className="text-lg font-bold text-slate-900" style={{ fontFamily: "Syne, sans-serif" }}>
                  {tracking.orderNumber}
                </p>
              </div>
              <p className="text-lg font-extrabold text-[#0b4a52]">{money(tracking.total)}</p>
            </div>

            <div
              className={cn(
                "rounded-2xl px-4 py-3 text-sm font-semibold",
                cancelled
                  ? "bg-rose-50 text-rose-800 border border-rose-200"
                  : isDelivered || tracking.status === "paid"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : tracking.status === "preparing"
                      ? "bg-sky-50 text-sky-900 border border-sky-200"
                      : "bg-amber-50 text-amber-950 border border-amber-200",
              )}
            >
              <div className="flex items-center gap-2">
                {(isDelivered || tracking.status === "paid") && (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{statusTitle}</span>
              </div>
              <p className="mt-1 font-normal text-xs opacity-90">{statusDetail}</p>
              <p className="mt-2 font-normal text-[11px] uppercase tracking-wide opacity-70">
                Situação: {tracking.status}
              </p>
            </div>

            {!cancelled && (
              <ol className="space-y-0">
                {trackingSteps.map((step, idx) => {
                  // Entregue = todas as etapas concluídas (sem spinner na última)
                  const done = isDelivered || trackingStatusIndex > idx;
                  const current = !isDelivered && trackingStatusIndex === idx;
                  return (
                    <li key={step.id} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span
                          className={cn(
                            "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold border-2",
                            done || current
                              ? "bg-[#0b4a52] border-[#0b4a52] text-white"
                              : "bg-white border-slate-200 text-slate-400",
                          )}
                        >
                          {done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                        </span>
                        {idx < trackingSteps.length - 1 ? (
                          <span
                            className={cn(
                              "w-0.5 flex-1 min-h-[28px]",
                              done || trackingStatusIndex > idx ? "bg-[#0b4a52]" : "bg-slate-200",
                            )}
                          />
                        ) : null}
                      </div>
                      <div className={cn("pb-5", current && "pt-0.5")}>
                        <p
                          className={cn(
                            "font-bold text-sm",
                            current || done ? "text-slate-900" : "text-slate-400",
                          )}
                        >
                          {step.label}
                          {current ? (
                            <Loader2 className="inline h-3.5 w-3.5 ml-1.5 animate-spin text-teal-600" />
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{step.hint}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {(tracking.guestName || tracking.unitNumber) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {tracking.guestName ? (
                  <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">
                    {tracking.guestName}
                  </span>
                ) : null}
                {tracking.unitNumber ? (
                  <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-900">
                    Un. {tracking.unitNumber}
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-500">Convidado</span>
                )}
              </div>
            )}

            {tracking.items && tracking.items.length > 0 ? (
              <ul className="space-y-2 border-t pt-4">
                {tracking.items.map((it, i) => (
                  <li key={`${it.name}-${i}`} className="flex justify-between gap-2 text-sm">
                    <span className="text-slate-700">
                      <span className="font-bold text-teal-700 mr-1">{it.quantity}×</span>
                      {it.name}
                    </span>
                    <span className="text-slate-500 shrink-0">{money(it.price * it.quantity)}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <p className="text-[11px] text-center text-slate-400">
              {isDelivered || cancelled
                ? "Status final do pedido."
                : "Atualiza automaticamente a cada poucos segundos."}
            </p>
          </div>
        </main>

        <div className="fixed bottom-0 inset-x-0 z-40 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={startNewOrder}
            className="mx-auto max-w-lg w-full rounded-2xl bg-[#073a40] text-white font-extrabold text-lg py-4 shadow-2xl shadow-teal-900/40"
          >
            Novo Pedido
          </button>
        </div>
      </div>
    );
  }

  if (mode === "choose") {
    return (
      <div
        className="min-h-screen text-white flex flex-col"
        style={{
          fontFamily: "'DM Sans', sans-serif",
          background:
            "radial-gradient(1000px 500px at 20% -10%, #1aa6a0 0%, transparent 55%), linear-gradient(165deg, #062a2e 0%, #0b4a52 55%, #073a40 100%)",
        }}
      >
        <div className="flex-1 flex flex-col justify-center px-5 py-12 max-w-lg mx-auto w-full">
          <p className="text-[11px] uppercase tracking-[0.25em] text-teal-100/70 mb-3">
            Pedidos do empreendimento
          </p>
          <h1
            className="text-4xl sm:text-5xl font-extrabold leading-none tracking-tight"
            style={{ fontFamily: "Syne, sans-serif" }}
          >
            UniStays
          </h1>
          <p className="mt-4 text-teal-50/90 text-base">{propertyName}</p>
          <p className="mt-2 text-sm text-teal-100/70 max-w-sm">
            Escolha como deseja pedir. Hóspedes logados lançam o consumo na conta da estadia;
            convidados usam o pagamento ativo do hotel
            {providerLabel ? ` (${providerLabel})` : ""}.
          </p>

          <div className="mt-10 space-y-3">
            <button
              type="button"
              onClick={() => setAccessMode("guest")}
              className="w-full rounded-2xl bg-white text-[#073a40] px-5 py-5 text-left shadow-xl hover:bg-teal-50 transition flex items-start gap-4"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-100">
                <UserRound className="h-6 w-6 text-teal-700" />
              </span>
              <span>
                <span className="block font-bold text-lg" style={{ fontFamily: "Syne, sans-serif" }}>
                  Continuar como convidado
                </span>
                <span className="block text-sm text-slate-500 mt-1">
                  {guestPayReady
                    ? `Sem conta UniStays — pague com ${payMethodLabel} na hora`
                    : "Sem conta UniStays — pagamento via integração do hotel"}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAccessMode("member")}
              className="w-full rounded-2xl bg-amber-400 text-[#073a40] px-5 py-5 text-left shadow-xl hover:bg-amber-300 transition flex items-start gap-4"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/40">
                <LogIn className="h-6 w-6" />
              </span>
              <span>
                <span className="block font-bold text-lg" style={{ fontFamily: "Syne, sans-serif" }}>
                  Já sou cliente
                </span>
                <span className="block text-sm text-[#073a40]/80 mt-1">
                  Login e senha — consumo na unidade da sua hospedagem
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (mode === "guest" && !nameConfirmed) {
    const trimmedName = guestName.trim();
    const nameOk = trimmedName.length >= 2;
    return (
      <div
        className="min-h-screen text-white flex flex-col"
        style={{
          fontFamily: "'DM Sans', sans-serif",
          background:
            "radial-gradient(1000px 500px at 20% -10%, #1aa6a0 0%, transparent 55%), linear-gradient(165deg, #062a2e 0%, #0b4a52 55%, #073a40 100%)",
        }}
      >
        <div className="flex-1 flex flex-col justify-center px-5 py-10 max-w-md mx-auto w-full">
          <button
            type="button"
            onClick={() => setAccessMode("choose")}
            className="text-sm text-teal-200/80 mb-6 self-start hover:text-white"
          >
            ← Voltar
          </button>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
            <UserRound className="h-7 w-7 text-teal-100" />
          </span>
          <h1 className="mt-5 text-3xl font-extrabold leading-tight" style={{ fontFamily: "Syne, sans-serif" }}>
            Como devemos te chamar?
          </h1>
          <p className="mt-2 text-teal-100/80 text-sm">
            É o nome que a equipe vai chamar na entrega e que identifica o seu pagamento.
          </p>
          <form
            className="mt-8 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!nameOk) {
                toast.error("Informe seu nome para identificar o pedido.");
                return;
              }
              setGuestName(trimmedName);
              setNameConfirmed(true);
              window.scrollTo({ top: 0 });
            }}
          >
            <div>
              <label htmlFor="guest-order-name" className="text-xs uppercase tracking-wide text-teal-200/70">
                Seu nome
              </label>
              <input
                id="guest-order-name"
                autoFocus
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="go"
                maxLength={60}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Ex.: Maria"
                className="mt-1.5 h-14 w-full rounded-xl border border-white/20 bg-white/10 px-4 text-lg text-white placeholder:text-white/40 outline-none focus:ring-2 focus:ring-teal-400/40"
              />
            </div>
            <button
              type="submit"
              disabled={!nameOk}
              className="w-full rounded-2xl bg-amber-400 text-[#073a40] font-bold py-4 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ShoppingBag className="h-5 w-5" />
              Ver cardápio
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Member not logged in → login form
  if (mode === "member" && !isAuthenticated) {
    return (
      <div
        className="min-h-screen text-white flex flex-col"
        style={{
          fontFamily: "'DM Sans', sans-serif",
          background: "linear-gradient(165deg, #062a2e 0%, #0b4a52 100%)",
        }}
      >
        <div className="flex-1 flex flex-col justify-center px-5 py-10 max-w-md mx-auto w-full">
          <button
            type="button"
            onClick={() => setAccessMode("choose")}
            className="text-sm text-teal-200/80 mb-6 self-start hover:text-white"
          >
            ← Voltar
          </button>
          <h1 className="text-3xl font-extrabold" style={{ fontFamily: "Syne, sans-serif" }}>
            Entrar
          </h1>
          <p className="mt-2 text-teal-100/80 text-sm">
            Use o login de cliente UniStays para vincular o pedido à sua estadia em {propertyName}.
          </p>
          <form onSubmit={(e) => void handleMemberLogin(e)} className="mt-8 space-y-4">
            <div>
              <label className="text-xs uppercase tracking-wide text-teal-200/70">Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/40 outline-none focus:ring-2 focus:ring-teal-400/40"
                placeholder="seu@email.com"
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wide text-teal-200/70">Senha</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-white placeholder:text-white/40 outline-none focus:ring-2 focus:ring-teal-400/40"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={loginBusy}
              className="w-full rounded-2xl bg-amber-400 text-[#073a40] font-bold py-4 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loginBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <KeyRound className="h-5 w-5" />}
              Entrar e pedir
            </button>
          </form>
          <button
            type="button"
            className="mt-6 text-sm text-teal-200/80 underline underline-offset-2"
            onClick={() => setAccessMode("guest")}
          >
            Prefiro continuar como convidado (PIX)
          </button>
        </div>
      </div>
    );
  }

  // Member logged in but no stay
  if (mode === "member" && isAuthenticated && !stayLoading && !stay) {
    return (
      <div
        className="min-h-screen text-white flex flex-col items-center justify-center px-5"
        style={{
          fontFamily: "'DM Sans', sans-serif",
          background: "linear-gradient(165deg, #062a2e 0%, #0b4a52 100%)",
        }}
      >
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-2xl font-bold" style={{ fontFamily: "Syne, sans-serif" }}>
            Sem hospedagem ativa
          </h1>
          <p className="text-teal-100/85 text-sm">
            {stayMessage ||
              `Não encontramos uma estadia ativa sua em ${propertyName}. Você pode pedir como convidado e pagar com PIX.`}
          </p>
          <button
            type="button"
            onClick={() => setAccessMode("guest")}
            className="rounded-2xl bg-white text-[#073a40] font-bold px-6 py-3"
          >
            Continuar como convidado
          </button>
          <button
            type="button"
            onClick={() => setAccessMode("choose")}
            className="block mx-auto text-sm text-teal-200/70"
          >
            Voltar
          </button>
        </div>
      </div>
    );
  }

  if (mode === "member" && stayLoading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-[#062a2e] text-white"
        style={{ fontFamily: "'DM Sans', sans-serif" }}
      >
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-teal-300" />
          <p className="text-sm text-teal-100/80">Localizando sua hospedagem…</p>
        </div>
      </div>
    );
  }

  const checkoutLabel =
    mode === "member"
      ? `Lançar na conta · ${money(cartTotal)}`
      : guestPayReady
        ? `Pagar com ${payMethodLabel} · ${money(cartTotal)}`
        : "Pagamento indisponível";

  return (
    <div
      className="min-h-screen bg-[#f3f6f4] text-slate-900"
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      <header className="sticky top-0 z-30 bg-[#073a40] px-4 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] text-white shadow-md shadow-teal-950/20">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setAccessMode("choose");
                clearCartAndSession();
              }}
              className="shrink-0 text-xs font-medium text-teal-100/80 hover:text-white"
            >
              ← Modo
            </button>
            <p className="min-w-0 truncate text-right text-xs text-teal-50/90">{propertyName}</p>
          </div>
          <div className="mt-1.5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h1
                className="text-xl font-extrabold leading-none tracking-tight"
                style={{ fontFamily: "Syne, sans-serif" }}
              >
                Cardápio
              </h1>
              <p className="mt-1 truncate text-[11px] text-teal-100/80">
                {mode === "member" ? "Consumo na conta da estadia" : "Pedido convidado"}
              </p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold",
                mode === "guest" && !guestPayReady
                  ? "bg-amber-400 text-[#073a40]"
                  : "bg-white/15 text-white",
              )}
            >
              {paymentCaption}
              {mode === "guest" && paymentOptions?.pixMode === "static" ? " estático" : ""}
            </span>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-lg px-3 pb-32 pt-3">
        {mode === "guest" && (
          <div className="mb-3 flex items-center gap-3 rounded-xl border border-teal-900/5 bg-white px-3 py-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-50">
              <UserRound className="h-4 w-4 text-teal-700" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-slate-500">Pedido em nome de</p>
              <p className="truncate font-semibold text-slate-800">{guestName.trim()}</p>
            </div>
            <button
              type="button"
              onClick={() => setNameConfirmed(false)}
              className="shrink-0 text-xs font-semibold text-teal-700 hover:underline"
            >
              Alterar
            </button>
          </div>
        )}

        {mode === "member" && stay && (
          <div className="mb-3 rounded-xl border border-teal-900/5 bg-white px-3 py-2.5 text-sm">
            <p className="font-semibold text-slate-800">{stay.guestName}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Reserva {stay.reservationNumber}
              {stay.unitNumber ? ` · Unidade ${stay.unitNumber}` : ""}
            </p>
          </div>
        )}

        <div className="sticky top-[5.6rem] z-20 -mx-3 mb-3 flex gap-2 overflow-x-auto bg-[#f3f6f4]/95 px-3 py-1.5 backdrop-blur">
          {(
            [
              { id: "all", label: "Todos", icon: ShoppingBag },
              ...menuCategories.map((category) => {
                const name = category.name.toLowerCase();
                const icon = /bebid|drink|bar|cervej/.test(name)
                  ? Wine
                  : /aliment|comida|lanche|espet/.test(name)
                    ? UtensilsCrossed
                    : ShoppingBag;
                return { id: category.name, label: category.name, icon };
              }),
            ]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCategoryFilter(tab.id)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition",
                  active
                    ? "bg-[#073a40] text-white shadow-md"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-teal-400",
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border bg-white p-8 text-center text-slate-500">
              Nenhum produto disponível nesta categoria.
            </div>
          ) : (
            filtered.map((p, idx) => {
              const qty = qtyOf(p.id);
              return (
                <article
                  key={p.id}
                  className="flex gap-0 overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm animate-in fade-in slide-in-from-bottom-2"
                  style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}
                >
                  {(() => {
                    const originalSrc = resolveMenuImage(p.image);
                    const previewSrc = menuImageUrl(p.image, "preview") || originalSrc;
                    const thumb = (
                      <ProductThumb
                        src={menuImageUrl(p.image, "thumb")}
                        fallbackSrc={originalSrc}
                        priority={idx < 8}
                        fallback={
                          p.bucket === "bebidas" ? (
                            <Beer className="h-8 w-8 text-teal-600/40" />
                          ) : (
                            <UtensilsCrossed className="h-8 w-8 text-amber-600/40" />
                          )
                        }
                      />
                    );
                    const frameClass =
                      "relative m-2.5 flex h-16 w-16 shrink-0 items-center justify-center self-center overflow-hidden rounded-xl bg-gradient-to-br from-teal-50 to-amber-50";
                    if (!previewSrc) {
                      return <div className={frameClass}>{thumb}</div>;
                    }
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          setPreview({
                            name: p.name,
                            src: previewSrc,
                            original: originalSrc || previewSrc,
                          })
                        }
                        aria-label={`Ampliar foto de ${p.name}`}
                        className={`${frameClass} active:scale-[0.98]`}
                      >
                        {thumb}
                      </button>
                    );
                  })()}
                  <div className="flex min-w-0 flex-1 flex-col py-2.5 pr-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 font-semibold leading-snug text-slate-900">{p.name}</h3>
                        {(p.isPromotion || p.isFeatured) ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {p.isPromotion ? (
                              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                Promoção
                              </span>
                            ) : null}
                            {p.isFeatured ? (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                Destaque
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        {p.categoryName && (
                          <p className="mt-0.5 text-[11px] uppercase tracking-wide text-slate-400">
                            {p.categoryName}
                          </p>
                        )}
                      </div>
                      <p className="shrink-0 font-bold text-[#0b4a52]">{money(p.price)}</p>
                    </div>
                    {p.description && (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-500">{p.description}</p>
                    )}
                    <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                      <p
                        className={cn(
                          "text-[11px] font-semibold",
                          maxQtyFor(p) <= 0
                            ? "text-rose-500"
                            : maxQtyFor(p) <= 3
                              ? "text-amber-600"
                              : "text-slate-500",
                        )}
                      >
                        {p.trackInventory === false
                          ? "Disponível"
                          : maxQtyFor(p) <= 0
                            ? "Sem estoque"
                            : `Estoque: ${maxQtyFor(p)}`}
                      </p>
                      {qty === 0 ? (
                        <button
                          type="button"
                          disabled={!canAddMore(p, 0)}
                          onClick={() => addProduct(p)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0b4a52] px-3.5 text-sm font-semibold text-white transition hover:bg-[#073a40] disabled:pointer-events-none disabled:bg-slate-400 disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" />{" "}
                          {maxQtyFor(p) <= 0 ? "Indisponível" : "Adicionar"}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50/80 p-1">
                          <button
                            type="button"
                            onClick={() => setQty(p.id, qty - 1, p)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-8 text-center font-bold text-sm">{qty}</span>
                          <button
                            type="button"
                            disabled={!canAddMore(p, qty)}
                            onClick={() => setQty(p.id, qty + 1, p)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0b4a52] text-white disabled:pointer-events-none disabled:bg-slate-400 disabled:opacity-40"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </main>

      {cartCount > 0 && !pixOpen && !tracking && (
        <div className="fixed bottom-0 inset-x-0 z-40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            onClick={() => setCartOpen(true)}
            className="mx-auto flex h-14 w-full max-w-lg items-center justify-between rounded-2xl bg-[#073a40] px-5 text-white shadow-2xl shadow-teal-900/40"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-[#073a40] text-sm font-bold">
                {cartCount}
              </span>
              Ver pedido
            </span>
            <span className="font-bold">{money(cartTotal)}</span>
          </button>
        </div>
      )}

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <button className="absolute inset-0 bg-black/50" onClick={() => setCartOpen(false)} aria-label="Fechar" />
          <div className="relative w-full max-w-lg max-h-[85vh] overflow-auto rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold" style={{ fontFamily: "Syne, sans-serif" }}>
                Seu pedido
              </h2>
              <button onClick={() => setCartOpen(false)} className="p-2 rounded-full hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="space-y-3 mb-5">
              {cart.map((l) => {
                const max = maxQtyFor(l.product);
                return (
                <li key={l.product.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-medium leading-snug">{l.product.name}</p>
                    <p className="text-xs text-slate-500">
                      {money(l.product.price)} · un.
                      {l.product.trackInventory !== false ? ` · estoque ${max}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQty(l.product.id, l.quantity - 1, l.product)}
                      className="flex h-9 w-9 items-center justify-center rounded-full border"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center font-bold">{l.quantity}</span>
                    <button
                      type="button"
                      disabled={!canAddMore(l.product, l.quantity)}
                      onClick={() => setQty(l.product.id, l.quantity + 1, l.product)}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0b4a52] text-white disabled:pointer-events-none disabled:bg-slate-400 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
              })}
            </ul>
            <div className="flex items-center justify-between text-lg font-bold mb-4">
              <span>Total</span>
              <span className="text-[#0b4a52]">{money(cartTotal)}</span>
            </div>

            {mode === "guest" && (
              <div className="mb-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Forma de pagamento
                </p>
                {(paymentOptions?.guestCheckoutMethods || []).length > 0 ? (
                  <div className="grid gap-2">
                    {(paymentOptions?.guestCheckoutMethods || []).map((m) => {
                      const selected = selectedPayType === m.type;
                      return (
                        <button
                          key={`${m.type}-${m.id}`}
                          type="button"
                          onClick={() => setSelectedPayType(m.type)}
                          className={cn(
                            "flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition",
                            selected
                              ? "border-teal-500 bg-teal-50 ring-1 ring-teal-200"
                              : "border-slate-200 bg-white hover:border-slate-300",
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <span
                              className={cn(
                                "flex h-9 w-9 items-center justify-center rounded-xl",
                                selected ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-500",
                              )}
                            >
                              <QrCode className="h-4 w-4" />
                            </span>
                            <span>
                              <span className="block text-sm font-semibold text-slate-900">{m.name}</span>
                              <span className="block text-xs text-slate-500">
                                {m.mode === "immediate"
                                  ? "QR dinâmico"
                                  : m.mode === "static"
                                    ? "Chave cadastrada"
                                    : providerLabel || "Integração ativa"}
                              </span>
                            </span>
                          </span>
                          <span
                            className={cn(
                              "flex h-5 w-5 items-center justify-center rounded-full border",
                              selected
                                ? "border-teal-600 bg-teal-600 text-white"
                                : "border-slate-300 text-transparent",
                            )}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    Nenhum meio ativo para convidados. Em Cadastros → Integração de Pagamentos, ative a
                    integração e habilite PIX.
                  </div>
                )}
              </div>
            )}

            <button
              disabled={submitting || (mode === "guest" && !guestPayReady)}
              onClick={() => void handleCheckout()}
              className="w-full rounded-2xl bg-gradient-to-r from-teal-600 to-[#073a40] text-white font-bold py-4 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : mode === "member" ? (
                <ShoppingBag className="h-5 w-5" />
              ) : (
                <QrCode className="h-5 w-5" />
              )}
              {checkoutLabel}
            </button>
          </div>
        </div>
      )}

      {pixOpen && pix && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/55" />
          <div className="relative w-full max-w-lg max-h-[92vh] overflow-auto rounded-t-3xl sm:rounded-3xl bg-white p-5 shadow-2xl">
            {proofStep ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold" style={{ fontFamily: "Syne, sans-serif" }}>
                    Enviar comprovante
                  </h2>
                  <button
                    onClick={() => {
                      setProofStep(false);
                      setProofFile(null);
                    }}
                    className="p-2 rounded-full hover:bg-slate-100"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <p className="text-sm text-slate-600">
                  Pedido <strong>{pix.orderNumber}</strong> · {money(pix.amount)}
                  <br />
                  Anexe a <strong>imagem</strong> ou o <strong>PDF</strong> do comprovante PIX. Nossa IA
                  confere valor e data; se não conseguir, o bar aprova manualmente.
                </p>
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/50 px-4 py-8 cursor-pointer hover:bg-teal-50 transition">
                  <FileImage className="h-10 w-10 text-teal-700" />
                  <span className="text-sm font-semibold text-[#073a40]">
                    {proofFile ? proofFile.name : "Toque para escolher arquivo"}
                  </span>
                  <span className="text-xs text-slate-500">JPG, PNG, WEBP ou PDF · até 10 MB</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  />
                </label>
                <button
                  disabled={submitting || analyzingProof || !proofFile}
                  onClick={() => void submitProofFile()}
                  className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {analyzingProof ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" /> Analisando com IA…
                    </>
                  ) : (
                    <>
                      <Upload className="h-5 w-5" /> Enviar e analisar comprovante
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="w-full text-sm text-slate-500 underline"
                  onClick={() => setProofStep(false)}
                >
                  Voltar ao QR Code
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xl font-bold" style={{ fontFamily: "Syne, sans-serif" }}>
                    Pagamento PIX
                  </h2>
                  <button onClick={() => setPixOpen(false)} className="p-2 rounded-full hover:bg-slate-100">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <p className="text-sm text-slate-500 mb-4">
                  Pedido <strong>{pix.orderNumber}</strong> · {money(pix.amount)}
                  {polling ? " · verificando a cada 10s…" : ""}
                </p>
                <div className="flex flex-col items-center gap-4">
                  {pix.qrCodeDataUrl ? (
                    <img
                      src={pix.qrCodeDataUrl}
                      alt="QR Code PIX"
                      className="w-56 h-56 rounded-xl border object-contain"
                    />
                  ) : null}
                  <div className="w-full rounded-xl bg-slate-50 border p-3">
                    <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-1">
                      PIX copia e cola
                    </p>
                    <p className="font-mono text-[11px] break-all text-slate-700">{pix.brCode}</p>
                  </div>
                  <button
                    className="w-full rounded-xl border border-teal-200 bg-teal-50 text-[#073a40] font-semibold py-3 inline-flex items-center justify-center gap-2"
                    onClick={() => {
                      void navigator.clipboard.writeText(pix.brCode);
                      toast.success("Código PIX copiado!");
                    }}
                  >
                    <Copy className="h-4 w-4" /> Copiar código PIX
                  </button>

                  {pix.provider === "efi" ? (
                    <div className="w-full rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-3 text-left">
                      <p className="text-xs font-bold uppercase tracking-wide text-teal-800 mb-1 flex items-center gap-1.5">
                        {polling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        Confirmação automática
                      </p>
                      <p className="text-sm text-teal-950/90 leading-snug">
                        Assim que a Efí confirmar o PIX, esta tela libera o pedido sozinha. Você também
                        pode tocar em <strong>Já paguei — confirmar</strong> se preferir.
                      </p>
                    </div>
                  ) : (
                    <div className="w-full rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-left">
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-800 mb-1">
                        Importante
                      </p>
                      <p className="text-sm text-amber-950/90 leading-snug">
                        Depois de pagar, toque em <strong>Já paguei — confirmar</strong> e anexe o{" "}
                        <strong>comprovante</strong> (foto ou PDF). A IA confere valor e data. Se não
                        conseguir validar, o pedido fica no bar para o funcionário aprovar.
                      </p>
                    </div>
                  )}

                  <button
                    disabled={submitting}
                    onClick={() => void handleConfirmPaidClick()}
                    className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                    Já paguei — confirmar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {preview && (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-black/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]"
          role="dialog"
          aria-modal="true"
          aria-label={`Foto de ${preview.name}`}
        >
          <button
            type="button"
            className="absolute inset-0"
            onClick={() => setPreview(null)}
            aria-label="Fechar foto ampliada"
          />
          <div className="relative z-10 flex items-center justify-between gap-3 text-white">
            <p className="min-w-0 truncate text-sm font-semibold">{preview.name}</p>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-slate-900 shadow-lg"
            >
              <X className="h-4 w-4" />
              Fechar
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPreview(null)}
            className="relative z-10 mt-3 flex min-h-0 flex-1 items-center justify-center"
            aria-label="Fechar foto ampliada"
          >
            <img
              src={preview.src}
              alt={preview.name}
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl"
              onError={(event) => {
                const img = event.currentTarget;
                const original = img.dataset.original || "";
                if (original && img.src !== original) img.src = original;
              }}
              data-original={preview.original || ""}
            />
          </button>
          <p className="relative z-10 mt-3 text-center text-xs text-white/70">
            Toque na foto, fora dela ou em Fechar para voltar ao cardápio.
          </p>
        </div>
      )}
    </div>
  );
}
