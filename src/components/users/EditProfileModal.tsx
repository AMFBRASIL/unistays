import { useEffect, useRef, useState } from "react";
import {
  LateralSheet,
  LateralSheetSummary,
} from "@/components/registrations/LateralSheet";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Camera, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Mail, Phone, User, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { persistUploadUrl, resolveMediaUrl } from "@/lib/mediaUrl";
import { UserAvatar } from "@/components/users/UserAvatar";

export interface ProfileEditData {
  name: string;
  email: string;
  phone: string | null;
  avatar: string | null;
  groupName?: string | null;
  status?: string;
}

interface EditProfileModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: ProfileEditData | null;
  onSaved: (profile: ProfileEditData) => void;
}

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

export function EditProfileModal({ open, onOpenChange, profile, onSaved }: EditProfileModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);

  const wantsPasswordChange = Boolean(currentPassword || newPassword || confirmPassword);

  useEffect(() => {
    if (!open || !profile) return;
    setName(profile.name || "");
    setPhone(profile.phone || "");
    setAvatarFile(null);
    setAvatarPreview(profile.avatar || null);
    setAvatarRemoved(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowPasswords(false);
  }, [open, profile?.name, profile?.phone, profile?.avatar, profile?.email]);

  const previewSrc = avatarPreview?.startsWith("data:") ? avatarPreview : resolveMediaUrl(avatarPreview);

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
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

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast.error("Informe o nome");
      return;
    }

    if (wantsPasswordChange) {
      if (!currentPassword) {
        toast.error("Informe a senha atual");
        return;
      }
      if (newPassword.length < 8) {
        toast.error("A nova senha deve ter no mínimo 8 caracteres");
        return;
      }
      if (newPassword !== confirmPassword) {
        toast.error("A confirmação da nova senha não confere");
        return;
      }
    }

    try {
      setIsSubmitting(true);

      if (wantsPasswordChange) {
        const passwordResponse = await api.changeProfilePassword({
          currentPassword,
          newPassword,
        });
        if (!passwordResponse.success) {
          toast.error(passwordResponse.error?.message || "Não foi possível alterar a senha");
          return;
        }
      }

      let avatarUrl = avatarRemoved ? null : profile?.avatar || null;

      if (avatarFile) {
        const uploadResponse = await api.uploadImage(avatarFile, "users");
        if (!uploadResponse.success || !uploadResponse.data?.url) {
          throw new Error(uploadResponse.error?.message || "Não foi possível enviar a foto");
        }
        avatarUrl = persistUploadUrl(uploadResponse.data);
      }

      const response = await api.updateProfile({
        name: name.trim(),
        phone: phone.trim().slice(0, 20) || null,
        avatar: avatarUrl,
      });

      if (!response.success || !response.data) {
        toast.error(response.error?.message || "Não foi possível salvar o perfil");
        return;
      }

      const updated = ((response.data as { user?: ProfileEditData }).user || response.data) as ProfileEditData;
      onSaved({
        name: updated.name || name.trim(),
        email: updated.email || profile?.email || "",
        phone: updated.phone ?? (phone.trim().slice(0, 20) || null),
        avatar: updated.avatar ?? avatarUrl,
        groupName: profile?.groupName,
        status: profile?.status,
      });
      toast.success(wantsPasswordChange ? "Perfil e senha atualizados" : "Perfil atualizado com sucesso");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o perfil");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <LateralSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Editar perfil"
      subtitle="Atualize seus dados pessoais, a foto e a senha da conta"
      badge="Meu perfil"
      badgeIcon={User}
      headerImage={INTEGRATION_HEADER_IMAGE}
      headerMeta="Dados da conta"
      maxWidthClass="sm:max-w-3xl"
      contentClassName="px-4 py-5 sm:px-6"
      sidebar={
        <LateralSheetSummary
          rows={[
            { label: "Nome", value: name.trim() || "—" },
            { label: "E-mail", value: profile?.email || "—" },
            { label: "Grupo", value: profile?.groupName || "—" },
            { label: "Foto", value: previewSrc ? "Definida" : "Iniciais" },
            { label: "Senha", value: wantsPasswordChange ? "Será alterada" : "Manter atual", emphasis: true },
          ]}
        />
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button className="bg-slate-900 hover:bg-slate-800" onClick={() => void handleSubmit()} disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
            Salvar alterações
          </Button>
        </div>
      }
    >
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
                <img src={previewSrc} alt="Foto do perfil" className="h-full w-full object-cover" />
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
                onClick={() => {
                  setAvatarFile(null);
                  setAvatarPreview(null);
                  setAvatarRemoved(true);
                }}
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
          <p className="mt-3 text-center text-xs text-slate-500">JPEG, PNG ou WEBP até 5 MB.</p>
        </div>

        <div>
          <Label>Nome completo *</Label>
          <Input
            className="mt-2 h-11 rounded-xl"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Seu nome"
          />
        </div>

        <div>
          <Label>E-mail</Label>
          <div className="relative mt-2">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input className="h-11 rounded-xl bg-slate-50 pl-10" value={profile?.email || ""} disabled />
          </div>
          <p className="mt-1 text-xs text-slate-500">O e-mail da conta permanece o mesmo.</p>
        </div>

        <div>
          <Label>Telefone</Label>
          <div className="relative mt-2">
            <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="h-11 rounded-xl pl-10"
              value={phone}
              onChange={(event) => setPhone(event.target.value.slice(0, 20))}
              placeholder="(11) 99999-9999"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-slate-900 p-2 text-white">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-900">Alterar senha</p>
              <p className="text-xs text-slate-500">Deixe em branco para manter a senha atual.</p>
            </div>
          </div>
          {[
            { label: "Senha atual", value: currentPassword, onChange: setCurrentPassword, placeholder: "Senha atual" },
            { label: "Nova senha", value: newPassword, onChange: setNewPassword, placeholder: "Mínimo 8 caracteres" },
            { label: "Confirmar nova senha", value: confirmPassword, onChange: setConfirmPassword, placeholder: "Repita a nova senha" },
          ].map((field) => (
            <div key={field.label}>
              <Label>{field.label}</Label>
              <div className="relative mt-2">
                <Input
                  type={showPasswords ? "text" : "password"}
                  className="h-11 rounded-xl pr-11"
                  value={field.value}
                  onChange={(event) => field.onChange(event.target.value)}
                  placeholder={field.placeholder}
                  autoComplete={field.label === "Senha atual" ? "current-password" : "new-password"}
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <UserAvatar name={name} avatar={previewSrc || null} className="h-12 w-12" />
          <div>
            <p className="font-semibold text-slate-900">{name.trim() || "Seu nome"}</p>
            <p className="text-sm text-slate-500">{profile?.groupName || "Conta Unistays"}</p>
          </div>
        </div>
      </div>
    </LateralSheet>
  );
}
