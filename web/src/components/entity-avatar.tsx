import BoringAvatar from "boring-avatars";
import { cn } from "cn";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

// The pastel series palette, so generated avatars sit in the same colour world as the charts.
const COLORS = ["#38bdf8", "#fb923c", "#a78bfa", "#fbbf24", "#f472b6"];

/** Deterministic generated avatar: beams for people, marble tiles for workspaces. */
export const EntityAvatar = ({
  className,
  image,
  kind = "user",
  name,
}: {
  className?: string;
  image?: string | null;
  kind?: "user" | "workspace";
  name: string;
}) => (
  <Avatar
    className={cn(
      kind === "workspace" && "rounded-md after:rounded-md",
      className
    )}
  >
    {image ? (
      <AvatarImage
        alt=""
        // A logo may be wide: fit it, never crop it.
        className={cn(kind === "workspace" && "rounded-md object-contain")}
        src={image}
      />
    ) : null}
    <AvatarFallback
      className={cn("overflow-hidden", kind === "workspace" && "rounded-md")}
    >
      <BoringAvatar
        // Beats the svg sizing rules of menus and sidebar buttons.
        className="size-full!"
        colors={COLORS}
        name={name}
        square={kind === "workspace"}
        title={false}
        variant={kind === "workspace" ? "marble" : "beam"}
      />
    </AvatarFallback>
  </Avatar>
);
