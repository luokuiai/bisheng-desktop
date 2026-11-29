import { Avatar, type AvatarProps } from "@/components/base/avatar/avatar";

export function WorkspaceTeamAvatar({ size = "md", alt = "" }: Pick<AvatarProps, "size" | "alt">) {
  return <Avatar size={size} src="/desktop-workspace/brand/workspace-avatar.png" alt={alt} className="rounded-md bg-transparent" />;
}
