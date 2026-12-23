import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LateralSheet,
  LateralSheetStepNav,
  LateralSheetSummary,
  type LateralSheetStep,
} from "@/components/registrations/LateralSheet";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Building,
  Building2,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  Hotel,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Shield,
  TreePine,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { persistUploadUrl, resolveMediaUrl } from "@/lib/mediaUrl";
import { UserAvatar } from "@/components/users/UserAvatar";

interface UserProperty {
  id: number;
  name?: string;
  type?: string;
}

interface UserData {
  id?: number;
  name?: string;
  email?: string;
  phone?: string | null;
  avatar?: string | null;
  status?: string;
  group?: { id: number; name?: string } | null;
  properties?: Array<number | UserProperty>;
}

interface NewUserModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userData?: UserData | null;
  onSuccess?: () => void;
}

type PropertyType = "hotel" | "apart-hotel" | "loft" | "temporada" | "hostel" | "resort";

const propertyTypeConfig: Record<PropertyType, { label: string; icon: typeof Hotel; color: string; bgColor: string }> = {
  hotel: { label: "Hotel", icon: Hotel, color: "text-blue-600", bgColor: "bg-blue-50" },
  "apart-hotel": { label: "Apart-Hotel", icon: Building, color: "text-purple-600", bgColor: "bg-purple-50" },
  loft: { label: "Loft", icon: Home, color: "text-amber-600", bgColor: "bg-amber-50" },
  temporada: { label: "Temporada", icon: TreePine, color: "text-emerald-600", bgColor: "bg-emerald-50" },
  hostel: { label: "Hostel", icon: Building2, color: "text-sky-600", bgColor: "bg-sky-50" },
  resort: { label: "Resort", icon: Hotel, color: "text-indigo-600", bgColor: "bg-indigo-50" },
};

const STEPS: LateralSheetStep[] = [
  { id: "info", title: "Informações", description: "Dados pessoais e foto", icon: User },
  { id: "access", title: "Acesso", description: "Grupo e propriedades", icon: Shield },
  { id: "credentials", title: "Credenciais", description: "Senha e status", icon: KeyRound },
];

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

function parseName(fullName?: string) {
  if (!fullName) return { firstName: "", lastName: "" };
  const parts = fullName.trim().split(/\s+/);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") || "" };
}

function propertyIdsFrom(properties?: Array<number | UserProperty>): number[] {
  if (!properties?.length) return [];
  return properties
    .map((item) => (typeof item === "number" ? item : item.id))
    .filter((id): id is number => Number.isFinite(id));
}

function generateTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

function getPropertyConfig(type?: string) {
  return propertyTypeConfig[(type as PropertyType) || "hotel"] || propertyTypeConfig.hotel;
}

export function NewUserModal({ open, onOpenChange, userData, onSuccess }: NewUserModalProps) {
  const isEditMode = !!userData?.id;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [sendInvite, setSendInvite] = useState(true);
  const [propertyTypeFilter, setPropertyTypeFilter] = useState<PropertyType | "all">("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingUser, setLoadingUser] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    groupId: "",
    status: "active",
    selectedProperties: [] as number[],
    allProperties: true,
  });

  const { data: groupsData } = useQuery({
    queryKey: ["userGroups"],
    queryFn: async () => {
      const response = await api.getUserGroups();
      return response.success ? response.data.groups : [];
    },
    enabled: open,
  });

  const { data: propertiesData } = useQuery({
    queryKey: ["properties"],
    queryFn: async () => {
      const response = await api.getProperties();
      return response.success ? response.data.properties : [];
    },
    enabled: open,
  });

  const groups = (groupsData || []) as Array<{ id: number; name: string; description?: string }>;
  const properties = ((propertiesData || []) as Array<{ id: number; name: string; type?: string; units?: unknown[] }>).map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    units: Array.isArray(p.units) ? p.units.length : 0,
  }));

  const resetState = (source?: UserData | null) => {
    const nameParts = parseName(source?.name);
    const selected = propertyIdsFrom(source?.properties);
    setFormData({
      firstName: nameParts.firstName,
      lastName: nameParts.lastName,
      email: source?.email || "",
      phone: source?.phone || "",
      password: "",
      groupId: source?.group?.id ? String(source.group.id) : "",
      status: source?.status || "active",
      selectedProperties: selected,
      allProperties: !source || selected.length === 0,
    });
    setAvatarPreview(source?.avatar || null);
    setAvatarFile(null);
    setAvatarRemoved(false);
    setStep(0);
    setDone(false);
    setSendInvite(!source);
    setShowPassword(false);
    setPropertyTypeFilter("all");
    setInviteSent(false);
    setTempPassword(null);
  };

  useEffect(() => {
    if (!open) return;
    resetState(userData);
    if (!userData?.id) return;

    let cancelled = false;
    setLoadingUser(true);
    api.getUserById(userData.id).then((response) => {
      if (cancelled) return;
      const user = (response.data as { user?: UserData } | undefined)?.user;
      if (response.success && user) resetState(user);
    }).finally(() => {
      if (!cancelled) setLoadingUser(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, userData?.id]);

  const selectedGroup = groups.find((g) => String(g.id) === formData.groupId);
  const fullName = [formData.firstName, formData.lastName].filter(Boolean).join(" ").trim();
  const canProceedStep1 = Boolean(formData.firstName.trim() && formData.email.trim());
  const canProceedStep2 = Boolean(formData.groupId && (formData.allProperties || formData.selectedProperties.length > 0));
  const progress = done ? 100 : Math.round(((step + 1) / STEPS.length) * 100);

  const filteredProperties = propertyTypeFilter === "all"
    ? properties
    : properties.filter((p) => p.type === propertyTypeFilter);

  const accessLabel = formData.allProperties
    ? `Todas (${properties.length})`
    : `${formData.selectedProperties.length} propriedades`;

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Use uma imagem JPEG, PNG ou WEBP");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A foto deve ter no máximo 5 MB");
      return;
    }
    setAvatarFile(file);
    setAvatarRemoved(false);
    const reader = new FileReader();
    reader.onloadend = () => setAvatarPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const clearAvatar = () => {
    setAvatarFile(null);
    setAvatarPreview(null);
    setAvatarRemoved(true);
  };

  const toggleProperty = (propertyId: number) => {
    setFormData((prev) => ({
      ...prev,
      allProperties: false,
      selectedProperties: prev.selectedProperties.includes(propertyId)
        ? prev.selectedProperties.filter((id) => id !== propertyId)
        : [...prev.selectedProperties, propertyId],
    }));
  };

  const resolveAvatarUrl = async (): Promise<string | null> => {
    if (avatarFile) {
      const uploadResponse = await api.uploadImage(avatarFile, "users");
      if (!uploadResponse.success || !uploadResponse.data?.url) {
        throw new Error(uploadResponse.error?.message || "Não foi possível enviar a foto");
      }
      return persistUploadUrl(uploadResponse.data);
    }
    if (avatarRemoved) return null;
    if (avatarPreview && !avatarPreview.startsWith("data:")) return avatarPreview;
    return userData?.avatar || null;
  };

  const handleSubmit = async () => {
    if (!canProceedStep1 || !canProceedStep2) {
      toast.error("Preencha os campos obrigatórios");
      return;
    }

    if (!isEditMode && !sendInvite && formData.password.length < 8) {
      toast.error("A senha deve ter no mínimo 8 caracteres");
      return;
    }
    if (isEditMode && formData.password && formData.password.length < 8) {
      toast.error("A nova senha deve ter no mínimo 8 caracteres");
      return;
    }

    try {
      setIsSubmitting(true);
      const avatarUrl = await resolveAvatarUrl();
      const propertyIds = formData.allProperties ? properties.map((p) => p.id) : formData.selectedProperties;
      const phone = formData.phone.trim().slice(0, 20) || null;

      if (isEditMode && userData?.id) {
        const response = await api.updateUser(userData.id, {
          name: fullName,
          phone,
          avatar: avatarUrl,
          status: formData.status,
          groupId: Number(formData.groupId),
          propertyIds,
          password: formData.password || undefined,
        });
        if (!response.success) {
          toast.error(response.error?.message || "Erro ao atualizar usuário");
          return;
        }
        setDone(true);
        toast.success("Usuário atualizado com sucesso");
        onSuccess?.();
        return;
      }

      const generated = sendInvite ? generateTempPassword() : formData.password;
      const response = await api.createUser({
        email: formData.email.trim(),
        password: generated,
        name: fullName,
        phone,
        avatar: avatarUrl,
        status: formData.status || "active",
        groupId: Number(formData.groupId),
        propertyIds,
      });

      if (!response.success) {
        toast.error(response.error?.message || "Erro ao criar usuário");
        return;
      }

      const created = (response.data as { user?: { id?: number } } | { id?: number } | undefined);
      const createdId = created && "user" in (created as object)
        ? (created as { user?: { id?: number } }).user?.id
        : (created as { id?: number } | undefined)?.id;

      let emailed = false;
      if (sendInvite && createdId) {
        try {
          const mail = await api.sendUserEmail(createdId, {
            subject: "Acesso ao Unistays",
            body: `Olá ${fullName},\n\nSua conta no Unistays foi criada.\n\nE-mail: ${formData.email.trim()}\nSenha temporária: ${generated}\n\nAltere a senha no primeiro acesso.`,
          });
          emailed = !!mail.success;
        } catch {
          emailed = false;
        }
      }

      setInviteSent(emailed);
      setTempPassword(sendInvite && !emailed ? generated : null);
      setDone(true);
      toast.success("Usuário criado com sucesso");
      onSuccess?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o usuário");
    } finally {
      setIsSubmitting(false);
    }
  };

  const goNext = () => {
    if (step === 0 && !canProceedStep1) {
      toast.error("Informe nome e e-mail");
      return;
    }
    if (step === 1 && !canProceedStep2) {
      toast.error("Selecione o grupo e pelo menos uma propriedade");
      return;
    }
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  useEffect(() => {
    if (!open || properties.length === 0) return;
    setFormData((prev) => {
      if (prev.selectedProperties.length === 0) return prev;
      const allSelected = properties.every((property) => prev.selectedProperties.includes(property.id));
      if (allSelected && !prev.allProperties) {
        return { ...prev, allProperties: true };
      }
      return prev;
    });
  }, [open, properties]);

  const previewSrc = avatarPreview?.startsWith("data:") ? avatarPreview : resolveMediaUrl(avatarPreview);

  const sidebar = useMemo(() => (
    <>
      <LateralSheetStepNav
        steps={STEPS}
        currentIndex={done ? STEPS.length : step}
        onStepClick={done ? undefined : (index) => {
          if (index <= step) setStep(index);
        }}
      />
      <LateralSheetSummary
        rows={[
          { label: "Nome", value: fullName || "—" },
          { label: "E-mail", value: formData.email || "—" },
          { label: "Grupo", value: selectedGroup?.name || "—" },
          { label: "Acesso", value: accessLabel, emphasis: true },
        ]}
      />
    </>
  ), [done, step, fullName, formData.email, selectedGroup?.name, accessLabel]);

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title={done ? (isEditMode ? "Usuário atualizado" : "Usuário criado") : isEditMode ? "Editar usuário" : "Novo usuário"}
      subtitle={done ? "Confira o resumo e feche para voltar à lista" : STEPS[step]?.description}
      badge="Usuários"
      badgeIcon={UserPlus}
      progress={progress}
      headerMeta={done ? "Concluído" : `Etapa ${step + 1} de ${STEPS.length} — ${progress}%`}
      headerImage={INTEGRATION_HEADER_IMAGE}
      contentClassName="px-4 py-5 sm:px-6"
      sidebar={sidebar}
      mobileNav={
        !done ? (
          <div className="flex gap-2 px-4 py-3">
            {STEPS.map((item, index) => (
              <button
                key={String(item.id)}
                type="button"
                onClick={() => index <= step && setStep(index)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold",
                  step === index ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
                )}
              >
                {item.title}
              </button>
            ))}
          </div>
        ) : null
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {done ? "Fechar" : "Cancelar"}
          </Button>
          {!done ? (
            <div className="flex gap-2">
              {step > 0 ? (
                <Button variant="outline" onClick={() => setStep((current) => current - 1)}>
                  Voltar
                </Button>
              ) : null}
              {step < STEPS.length - 1 ? (
                <Button className="bg-slate-900 hover:bg-slate-800" onClick={goNext}>
                  Continuar
                </Button>
              ) : (
                <Button className="bg-slate-900 hover:bg-slate-800" onClick={() => void handleSubmit()} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                  {isEditMode ? "Salvar alterações" : "Criar usuário"}
                </Button>
              )}
            </div>
          ) : (
            <Button className="bg-slate-900 hover:bg-slate-800" onClick={() => onOpenChange(false)}>
              Voltar à lista
            </Button>
          )}
        </div>
      }
    >
      {loadingUser ? (
        <div className="flex min-h-[240px] items-center justify-center text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Carregando usuário...
        </div>
      ) : done ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold text-slate-900">
                  {isEditMode ? "Alterações salvas" : "Conta pronta para uso"}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {fullName} · {formData.email}
                </p>
              </div>
            </div>
          </div>

          {!isEditMode && sendInvite ? (
            inviteSent ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
                O convite com a senha temporária foi enviado para <span className="font-medium text-slate-900">{formData.email}</span>.
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-medium text-slate-900">Convite por e-mail não foi enviado</p>
                <p className="mt-1 text-sm text-slate-600">
                  Entregue esta senha temporária ao usuário. Ela aparece só agora.
                </p>
                {tempPassword ? (
                  <code className="mt-3 block rounded-xl bg-white px-3 py-2 font-mono text-sm text-slate-900 ring-1 ring-amber-200">
                    {tempPassword}
                  </code>
                ) : null}
              </div>
            )
          ) : null}

          {!isEditMode && !sendInvite ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              A senha inicial foi definida manualmente. Informe-a ao usuário com segurança.
            </div>
          ) : null}

          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            {previewSrc ? (
              <img src={previewSrc} alt={fullName} className="h-14 w-14 rounded-2xl object-cover" />
            ) : (
              <UserAvatar name={fullName} avatar={null} className="h-14 w-14 rounded-2xl" fallbackClassName="rounded-2xl text-base" />
            )}
            <div>
              <p className="font-semibold text-slate-900">{fullName}</p>
              <p className="text-sm text-slate-500">{selectedGroup?.name || "Sem grupo"} · {accessLabel}</p>
            </div>
          </div>
        </div>
      ) : step === 0 ? (
        <div className="space-y-5">
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-6">
            <div className="relative">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "flex h-28 w-28 items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed border-slate-300 bg-white shadow-sm transition hover:border-sky-400",
                  previewSrc && "border-solid border-sky-300",
                )}
              >
                {previewSrc ? (
                  <img src={previewSrc} alt="Foto do usuário" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-slate-500">
                    <Camera className="h-6 w-6" />
                    <span className="text-[10px] font-semibold uppercase tracking-wide">Foto</span>
                  </div>
                )}
              </button>
              {previewSrc ? (
                <button
                  type="button"
                  onClick={clearAvatar}
                  className="absolute -right-2 -top-2 rounded-full bg-slate-900 p-1 text-white shadow"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarChange}
            />
            <p className="mt-3 text-center text-xs text-slate-500">JPEG, PNG ou WEBP até 5 MB. A foto aparece na lista e no perfil.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Nome *</Label>
              <Input
                className="mt-2 h-11 rounded-xl"
                value={formData.firstName}
                onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                placeholder="João"
              />
            </div>
            <div>
              <Label>Sobrenome</Label>
              <Input
                className="mt-2 h-11 rounded-xl"
                value={formData.lastName}
                onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                placeholder="Silva"
              />
            </div>
          </div>

          <div>
            <Label>E-mail *</Label>
            <div className="relative mt-2">
              <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="email"
                className="h-11 rounded-xl pl-10"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                disabled={isEditMode}
                placeholder="joao@unistays.com"
              />
            </div>
            {isEditMode ? <p className="mt-1 text-xs text-slate-500">O e-mail permanece o mesmo após o cadastro.</p> : null}
          </div>

          <div>
            <Label>Telefone</Label>
            <div className="relative mt-2">
              <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                className="h-11 rounded-xl pl-10"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value.slice(0, 20) })}
                placeholder="(11) 99999-9999"
              />
            </div>
          </div>
        </div>
      ) : step === 1 ? (
        <div className="space-y-5">
          <div>
            <Label>Grupo / perfil *</Label>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {groups.map((group) => {
                const selected = formData.groupId === String(group.id);
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setFormData({ ...formData, groupId: String(group.id) })}
                    className={cn(
                      "rounded-2xl border p-3 text-left transition",
                      selected ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white hover:border-slate-300",
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <Shield className={cn("mt-0.5 h-4 w-4", selected ? "text-sky-200" : "text-slate-500")} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{group.name}</p>
                        <p className={cn("truncate text-xs", selected ? "text-slate-300" : "text-slate-500")}>
                          {group.description || "Sem descrição"}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">Acesso às propriedades</p>
                <p className="text-xs text-slate-500">Defina onde este usuário pode operar</p>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={formData.allProperties}
                  onCheckedChange={() =>
                    setFormData((prev) => ({
                      ...prev,
                      allProperties: !prev.allProperties,
                      selectedProperties: !prev.allProperties ? [] : prev.selectedProperties,
                    }))
                  }
                  id="all-properties"
                />
                <label htmlFor="all-properties" className="cursor-pointer text-sm text-slate-600">
                  Todas
                </label>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant={propertyTypeFilter === "all" ? "default" : "outline"} className="rounded-full" onClick={() => setPropertyTypeFilter("all")}>
                Todas
              </Button>
              {(Object.keys(propertyTypeConfig) as PropertyType[]).map((type) => {
                const config = propertyTypeConfig[type];
                const Icon = config.icon;
                return (
                  <Button
                    key={type}
                    type="button"
                    size="sm"
                    variant={propertyTypeFilter === type ? "default" : "outline"}
                    className="gap-1 rounded-full"
                    onClick={() => setPropertyTypeFilter(type)}
                  >
                    <Icon className="h-3 w-3" />
                    {config.label}
                  </Button>
                );
              })}
            </div>

            <div className="mt-3 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              {filteredProperties.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-slate-500">Nenhuma propriedade neste filtro</p>
              ) : (
                filteredProperties.map((property) => {
                  const config = getPropertyConfig(property.type);
                  const Icon = config.icon;
                  const selected = formData.allProperties || formData.selectedProperties.includes(property.id);
                  return (
                    <button
                      key={property.id}
                      type="button"
                      disabled={formData.allProperties}
                      onClick={() => toggleProperty(property.id)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left",
                        selected ? "bg-white ring-1 ring-slate-200" : "hover:bg-white",
                        formData.allProperties && "cursor-default opacity-80",
                      )}
                    >
                      <Checkbox checked={selected} className="pointer-events-none" />
                      <div className={cn("rounded-lg p-1.5", config.bgColor)}>
                        <Icon className={cn("h-3.5 w-3.5", config.color)} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{property.name}</p>
                        <p className="text-xs text-slate-500">{property.units} unidades</p>
                      </div>
                      <Badge variant="outline" className="text-[10px]">{config.label}</Badge>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {isEditMode ? (
            <div>
              <Label>Status</Label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[
                  { value: "active", label: "Ativo" },
                  { value: "inactive", label: "Inativo" },
                  { value: "suspended", label: "Suspenso" },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setFormData({ ...formData, status: item.value })}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-sm font-medium",
                      formData.status === item.value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-5">
          {!isEditMode ? (
            <>
              <button
                type="button"
                onClick={() => setSendInvite(true)}
                className={cn(
                  "w-full rounded-2xl border p-4 text-left",
                  sendInvite ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">Enviar convite por e-mail</p>
                    <p className="mt-1 text-sm text-slate-500">Gera uma senha temporária e tenta enviar pelo SMTP cadastrado.</p>
                  </div>
                  <Switch checked={sendInvite} onCheckedChange={setSendInvite} />
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSendInvite(false)}
                className={cn(
                  "w-full rounded-2xl border p-4 text-left",
                  !sendInvite ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900">Definir senha agora</p>
                    <p className="mt-1 text-sm text-slate-500">Você informa a senha inicial diretamente ao usuário.</p>
                  </div>
                  <Switch checked={!sendInvite} onCheckedChange={(value) => setSendInvite(!value)} />
                </div>
              </button>
            </>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-sm text-slate-600">
              Deixe a senha em branco para manter a atual. Se preencher, o usuário passa a usar a nova senha.
            </div>
          )}

          {(isEditMode || !sendInvite) && (
            <div>
              <Label>{isEditMode ? "Nova senha (opcional)" : "Senha inicial *"}</Label>
              <div className="relative mt-2">
                <Input
                  type={showPassword ? "text" : "password"}
                  className="h-11 rounded-xl pr-11"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder={isEditMode ? "Manter senha atual" : "Mínimo 8 caracteres"}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <p className="mb-3 font-semibold text-slate-900">Revisão</p>
            <div className="space-y-2">
              <div className="flex justify-between gap-3"><span className="text-slate-500">Nome</span><span className="font-medium">{fullName}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">E-mail</span><span className="font-medium">{formData.email}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Grupo</span><span className="font-medium">{selectedGroup?.name || "—"}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Propriedades</span><span className="font-medium">{accessLabel}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Foto</span><span className="font-medium">{previewSrc ? "Selecionada" : "Iniciais"}</span></div>
            </div>
          </div>
        </div>
      )}
    </LateralSheet>
  );
}
