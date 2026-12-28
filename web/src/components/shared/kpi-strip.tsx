import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface KpiItem {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
}

export function KpiStrip({ items }: { items: KpiItem[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-[14px] border border-border-default bg-white overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-border-default">
      {items.map((item) => {
        const inner = (
          <div
            className={cn(
              "flex items-center gap-4 px-6 py-5 transition-colors h-full",
              (item.href || item.onClick) && "hover:bg-surface-subtle cursor-pointer",
              item.active && "bg-highlight/70"
            )}
          >
            <div
              className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[12px]"
              style={{ backgroundColor: item.iconBg, color: item.iconColor }}
            >
              {item.icon}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-text-secondary truncate">
                {item.label}
              </p>
              <p className="mt-0.5 text-[30px] font-bold leading-[36px] tracking-[-0.6px] text-brand-navy tabular-nums">
                {item.value}
              </p>
            </div>
          </div>
        );

        if (item.href) {
          return (
            <Link key={item.label} href={item.href} className="block focus:outline-none">
              {inner}
            </Link>
          );
        }
        if (item.onClick) {
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="block w-full text-left focus:outline-none"
            >
              {inner}
            </button>
          );
        }
        return <div key={item.label}>{inner}</div>;
      })}
    </div>
  );
}

