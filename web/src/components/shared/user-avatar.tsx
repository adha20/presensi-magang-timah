import React from "react";
import { cn, getAvatarPalette, getInitials } from "@/lib/utils";

interface UserAvatarProps {
  name: string;
  seed?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function UserAvatar({
  name,
  seed,
  size = "md",
  className,
}: UserAvatarProps) {
  const palette = getAvatarPalette(seed ?? name);
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-[11px]"
      : size === "lg"
      ? "h-11 w-11 text-[14px]"
      : "h-[39px] w-[39px] text-[12px]";

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-bold tracking-[-0.02em] select-none",
        sizeClass,
        className
      )}
      style={{ backgroundColor: palette.bg, color: palette.text }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}

