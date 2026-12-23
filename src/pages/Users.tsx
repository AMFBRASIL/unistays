import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NewUserModal } from "@/components/users/NewUserModal";
import { UserAvatar } from "@/components/users/UserAvatar";
import { INTEGRATION_HEADER_IMAGE } from "@/components/integrations/integrationUi";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale/pt-BR";
import { cn } from "@/lib/utils";
import {
  Users as UsersIcon,
  Plus,
  Search,
  MoreHorizontal,
  Edit,
  Trash2,
  Shield,
  Mail,
  UserCheck,
  UserX,
  Key,
  Clock,
  Loader2,
  Ban,
} from "lucide-react";
import { ResetPasswordModal } from "@/components/users/modals/ResetPasswordModal";
import { UserPermissionsModal } from "@/components/users/modals/UserPermissionsModal";
import { SendEmailModal } from "@/components/users/modals/SendEmailModal";

const formatLastAccess = (lastLogin: Date | null | string) => {
  if (!lastLogin) return "Nunca";
  try {
    const date = typeof lastLogin === "string" ? new Date(lastLogin) : lastLogin;
    return formatDistanceToNow(date, { addSuffix: true, locale: ptBR });
  } catch {
    return "Nunca";
  }
};

type UserRow = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  avatar?: string | null;
  status: string;
  lastLogin?: string | null;
  group?: { id: number; name: string } | null;
  properties?: Array<{ id: number; name?: string } | number>;
};

const Users = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [isNewUserModalOpen, setIsNewUserModalOpen] = useState(false);
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);
  const [isSendEmailModalOpen, setIsSendEmailModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      const response = await api.getUsers();
      if (response.success && response.data) {
        return response.data.users as UserRow[];
      }
      throw new Error(response.error?.message || "Erro ao carregar usuários");
    },
  });

  const users = data || [];

  const filteredUsers = users.filter((user) => {
    const haystack = `${user.name || ""} ${user.email || ""} ${user.group?.name || ""}`.toLowerCase();
    const matchesSearch = haystack.includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === "all" || user.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.status === "active").length,
    inactive: users.filter((u) => u.status === "inactive").length,
    suspended: users.filter((u) => u.status === "suspended").length,
  }), [users]);

  const openCreate = () => {
    setEditingUser(null);
    setIsNewUserModalOpen(true);
  };

  const openEdit = (user: UserRow) => {
    setEditingUser(user);
    setIsNewUserModalOpen(true);
  };

  const handleDelete = async (userId: number) => {
    if (!confirm("Tem certeza que deseja excluir este usuário?")) return;
    try {
      const response = await api.deleteUser(userId);
      if (response.success) {
        toast.success("Usuário excluído com sucesso");
        refetch();
      } else {
        toast.error(response.error?.message || "Erro ao excluir usuário");
      }
    } catch {
      toast.error("Erro ao excluir usuário");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">Ativo</Badge>;
      case "inactive":
        return <Badge className="border-slate-200 bg-slate-100 text-slate-600">Inativo</Badge>;
      case "suspended":
        return <Badge className="border-amber-200 bg-amber-50 text-amber-700">Suspenso</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex h-96 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
        </div>
      </DashboardLayout>
    );
  }

  if (error) {
    return (
      <DashboardLayout>
        <div className="flex h-96 flex-col items-center justify-center gap-4">
          <p className="text-destructive">Erro ao carregar usuários</p>
          <Button onClick={() => refetch()}>Tentar novamente</Button>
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
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-100">
                  Equipe · acessos
                </span>
                <h1 className="mt-3 text-3xl font-extrabold tracking-tight">Usuários</h1>
                <p className="mt-1 max-w-xl text-sm text-slate-300">
                  Cadastre a equipe, defina grupo e propriedades, e mantenha a foto de perfil atualizada.
                </p>
              </div>
              <Button className="h-11 gap-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Novo usuário
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {[
                { label: "Total", value: stats.total, icon: UsersIcon },
                { label: "Ativos", value: stats.active, icon: UserCheck },
                { label: "Inativos", value: stats.inactive, icon: UserX },
                { label: "Suspensos", value: stats.suspended, icon: Ban },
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
              placeholder="Buscar por nome, e-mail ou grupo..."
              className="h-11 rounded-xl border-slate-200 pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: "all", label: "Todos" },
              { id: "active", label: "Ativos" },
              { id: "inactive", label: "Inativos" },
              { id: "suspended", label: "Suspensos" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilterStatus(item.id)}
                className={cn(
                  "h-10 rounded-full px-3.5 text-sm font-semibold",
                  filterStatus === item.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {filteredUsers.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="font-medium text-slate-900">Nenhum usuário encontrado</p>
              <p className="mt-1 text-sm text-slate-500">Ajuste a busca ou cadastre um novo membro da equipe.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredUsers.map((user) => (
                <div key={user.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar name={user.name} avatar={user.avatar} className="h-12 w-12" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{user.name}</p>
                      <p className="truncate text-sm text-slate-500">{user.email}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <Badge variant="outline" className="border-slate-200 text-slate-700">
                      {user.group?.name || "Sem grupo"}
                    </Badge>
                    {getStatusBadge(user.status)}
                    <span className="hidden items-center gap-1 text-xs text-slate-500 md:inline-flex">
                      <Clock className="h-3.5 w-3.5" />
                      {formatLastAccess(user.lastLogin || null)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem className="gap-2" onClick={() => openEdit(user)}>
                          <Edit className="h-4 w-4" />
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="gap-2"
                          onClick={() => {
                            setEditingUser(user);
                            setIsResetPasswordModalOpen(true);
                          }}
                        >
                          <Key className="h-4 w-4" />
                          Resetar senha
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="gap-2"
                          onClick={() => {
                            setEditingUser(user);
                            setIsPermissionsModalOpen(true);
                          }}
                        >
                          <Shield className="h-4 w-4" />
                          Permissões
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="gap-2"
                          onClick={() => {
                            setEditingUser(user);
                            setIsSendEmailModalOpen(true);
                          }}
                        >
                          <Mail className="h-4 w-4" />
                          Enviar e-mail
                        </DropdownMenuItem>
                        <DropdownMenuItem className="gap-2 text-destructive" onClick={() => handleDelete(user.id)}>
                          <Trash2 className="h-4 w-4" />
                          Excluir
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <NewUserModal
          open={isNewUserModalOpen}
          onOpenChange={(open) => {
            setIsNewUserModalOpen(open);
          }}
          userData={editingUser}
          onSuccess={() => {
            refetch();
          }}
        />

        {editingUser && (
          <>
            <ResetPasswordModal
              open={isResetPasswordModalOpen}
              onOpenChange={setIsResetPasswordModalOpen}
              userId={editingUser.id}
              userName={editingUser.name}
            />
            <UserPermissionsModal
              open={isPermissionsModalOpen}
              onOpenChange={setIsPermissionsModalOpen}
              user={editingUser}
              onSuccess={refetch}
            />
            <SendEmailModal
              open={isSendEmailModalOpen}
              onOpenChange={setIsSendEmailModalOpen}
              user={editingUser}
            />
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default Users;
