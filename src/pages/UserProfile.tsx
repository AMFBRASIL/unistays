import { useEffect, useMemo, useRef, useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Edit,
  Loader2,
  Mail,
  Phone,
  Shield,
  User,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { persistUploadUrl, resolveMediaUrl } from "@/lib/mediaUrl";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { UserAvatar } from "@/components/users/UserAvatar";
import { EditProfileModal, type ProfileEditData } from "@/components/users/EditProfileModal";

interface UserProfileData {
  id: number;
  uuid: string;
  email: string;
  name: string;
  phone: string | null;
  avatar: string | null;
  role?: string;
  group?: { id: number; name: string } | null;
  status: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  lastLogin: Date | string | null;
  createdAt: Date | string;
}

const UserProfile = () => {
  const { refreshUser } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [userData, setUserData] = useState<UserProfileData | null>(null);

  useEffect(() => {
    const loadProfile = async () => {
      try {
        setIsLoading(true);
        const response = await api.getProfile();

        if (response.success && response.data) {
          const profileData = (response.data as { user?: UserProfileData }).user || (response.data as UserProfileData);
          setUserData(profileData);
        } else {
          toast.error("Erro ao carregar perfil", {
            description: response.error?.message || "Não foi possível carregar os dados do perfil",
          });
        }
      } catch (error) {
        console.error("Erro ao carregar perfil:", error);
        toast.error("Erro ao carregar perfil", {
          description: "Erro de conexão com o servidor",
        });
      } finally {
        setIsLoading(false);
      }
    };

    loadProfile();
  }, []);

  const applyProfileUpdate = async (updated: Partial<UserProfileData>) => {
    setUserData((current) => (current ? { ...current, ...updated } : current));
    await refreshUser();
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Use uma imagem JPEG, PNG ou WEBP");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A foto deve ter no máximo 5 MB");
      return;
    }

    try {
      setIsUploadingPhoto(true);
      const uploadResponse = await api.uploadImage(file, "users");
      if (!uploadResponse.success || !uploadResponse.data?.url) {
        toast.error(uploadResponse.error?.message || "Não foi possível enviar a foto");
        return;
      }
      const avatarUrl = persistUploadUrl(uploadResponse.data);
      const response = await api.updateProfile({ avatar: avatarUrl });
      if (response.success && response.data) {
        const updatedData = (response.data as { user?: UserProfileData }).user || (response.data as UserProfileData);
        await applyProfileUpdate({ ...updatedData, avatar: updatedData.avatar || avatarUrl });
        toast.success("Foto de perfil atualizada");
      } else {
        toast.error(response.error?.message || "Não foi possível salvar a foto");
      }
    } catch (error) {
      console.error("Erro ao atualizar foto:", error);
      toast.error("Erro ao atualizar a foto de perfil");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const formatDate = (date: Date | string | null): string => {
    if (!date) return "N/A";
    const dateObj = typeof date === "string" ? new Date(date) : date;
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(dateObj);
  };

  const formatRelativeTime = (date: Date | string | null): string => {
    if (!date) return "Nunca";
    const dateObj = typeof date === "string" ? new Date(date) : date;
    const diffInMs = Date.now() - dateObj.getTime();
    const diffInMinutes = Math.floor(diffInMs / 60000);
    const diffInHours = Math.floor(diffInMinutes / 60);
    const diffInDays = Math.floor(diffInHours / 24);

    if (diffInMinutes < 1) return "Agora";
    if (diffInMinutes < 60) return `Há ${diffInMinutes} min`;
    if (diffInHours < 24) return `Há ${diffInHours} h`;
    if (diffInDays < 7) return `Há ${diffInDays} dias`;
    return formatDate(dateObj);
  };

  const statusLabel = userData?.status === "active" ? "Ativo" : userData?.status === "inactive" ? "Inativo" : "Suspenso";
  const groupName = userData?.group?.name || "Sem grupo";
  const editProfile = useMemo<ProfileEditData | null>(() => {
    if (!userData) return null;
    return {
      name: userData.name,
      email: userData.email,
      phone: userData.phone,
      avatar: userData.avatar,
      groupName,
      status: userData.status,
    };
  }, [userData, groupName]);

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[400px] items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
            <p className="text-slate-500">Carregando perfil...</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  if (!userData) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[400px] items-center justify-center">
          <p className="text-slate-500">Erro ao carregar dados do perfil</p>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-5 pb-8">
        <div
          className="relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 text-white shadow-xl"
          style={{
            backgroundImage: `linear-gradient(135deg, rgba(15,23,42,.92) 0%, rgba(15,23,42,.78) 48%, rgba(12,74,110,.72) 100%), url("${INTEGRATION_HEADER_IMAGE}")`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="relative space-y-5 p-5 sm:p-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="relative w-fit">
                  {resolveMediaUrl(userData.avatar) ? (
                    <img
                      src={resolveMediaUrl(userData.avatar)}
                      alt={userData.name}
                      className="h-24 w-24 rounded-3xl object-cover ring-4 ring-white/15 sm:h-28 sm:w-28"
                    />
                  ) : (
                    <UserAvatar
                      name={userData.name}
                      avatar={null}
                      className="h-24 w-24 rounded-3xl ring-4 ring-white/15 sm:h-28 sm:w-28"
                      fallbackClassName="rounded-3xl bg-white/10 text-2xl text-white"
                    />
                  )}
                  <button
                    type="button"
                    className="absolute -bottom-2 -right-2 rounded-full bg-white p-2 text-slate-900 shadow-lg disabled:opacity-60"
                    disabled={isUploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    aria-label="Alterar foto de perfil"
                  >
                    {isUploadingPhoto ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </button>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handlePhotoChange}
                  />
                </div>
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                    Conta · perfil
                  </span>
                  <h1 className="mt-3 text-3xl font-extrabold tracking-tight">{userData.name}</h1>
                  <p className="mt-1 text-sm text-slate-300">{userData.email}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge className="border-white/15 bg-white/10 text-white hover:bg-white/10">{groupName}</Badge>
                    <Badge className="border-emerald-300/30 bg-emerald-400/15 text-emerald-100 hover:bg-emerald-400/15">
                      {statusLabel}
                    </Badge>
                  </div>
                </div>
              </div>
              <Button className="h-11 gap-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100" onClick={() => setEditOpen(true)}>
                <Edit className="h-4 w-4" />
                Editar perfil
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {[
                { label: "Membro desde", value: formatDate(userData.createdAt), icon: Calendar },
                { label: "Último acesso", value: formatRelativeTime(userData.lastLogin), icon: Clock },
                { label: "E-mail", value: userData.emailVerified ? "Verificado" : "Pendente", icon: Mail },
                { label: "2FA", value: userData.twoFactorEnabled ? "Ativado" : "Desativado", icon: Shield },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3">
                  <div className="flex items-center gap-2 text-slate-300">
                    <kpi.icon className="h-4 w-4" />
                    <p className="text-[10px] uppercase tracking-wider">{kpi.label}</p>
                  </div>
                  <p className="mt-1 text-sm font-bold leading-snug sm:text-base">{kpi.value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <div className="rounded-xl bg-slate-900 p-2 text-white">
                <User className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-900">Dados pessoais</h2>
                <p className="text-sm text-slate-500">Informações visíveis na sua conta</p>
              </div>
            </div>
            <div className="space-y-3">
              {[
                { label: "Nome completo", value: userData.name, icon: User },
                { label: "E-mail", value: userData.email, icon: Mail },
                { label: "Telefone", value: userData.phone || "Não informado", icon: Phone },
              ].map((item) => (
                <div key={item.label} className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3">
                  <item.icon className="mt-0.5 h-4 w-4 text-slate-400" />
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-slate-400">{item.label}</p>
                    <p className="break-words font-medium text-slate-900">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <div className="rounded-xl bg-slate-900 p-2 text-white">
                <Shield className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-900">Conta e acesso</h2>
                <p className="text-sm text-slate-500">Grupo, status e segurança da sessão</p>
              </div>
            </div>
            <div className="space-y-3">
              {[
                { label: "Grupo", value: groupName },
                { label: "Status", value: statusLabel },
                { label: "E-mail verificado", value: userData.emailVerified ? "Sim" : "Não" },
                { label: "Autenticação em duas etapas", value: userData.twoFactorEnabled ? "Ativada" : "Desativada" },
                { label: "Identificador", value: userData.uuid },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3">
                  <p className="text-sm text-slate-500">{item.label}</p>
                  <p className="max-w-[60%] break-words text-right text-sm font-medium text-slate-900">{item.value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              Use Editar perfil para atualizar nome, telefone, foto e senha. O e-mail e o grupo são definidos pela administração.
            </div>
          </section>
        </div>
      </div>

      <EditProfileModal
        open={editOpen}
        onOpenChange={setEditOpen}
        profile={editProfile}
        onSaved={(updated) => {
          void applyProfileUpdate({
            name: updated.name,
            phone: updated.phone,
            avatar: updated.avatar,
          });
        }}
      />
    </DashboardLayout>
  );
};

export default UserProfile;
