import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { getUserInitials, resolveMediaUrl } from "@/lib/mediaUrl";

interface UserAvatarProps {
  name?: string | null;
  avatar?: string | null;
  className?: string;
  fallbackClassName?: string;
}

export function UserAvatar({ name, avatar, className, fallbackClassName }: UserAvatarProps) {
  const src = resolveMediaUrl(avatar);
  return (
    <Avatar className={cn("h-10 w-10", className)}>
      {src ? <AvatarImage src={src} alt={name || "Usuário"} className="object-cover" /> : null}
      <AvatarFallback
        className={cn(
          "bg-gradient-to-br from-sky-600 to-slate-800 text-xs font-semibold text-white",
          fallbackClassName,
        )}
      >
        {getUserInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
