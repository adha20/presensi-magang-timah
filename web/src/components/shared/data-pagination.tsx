"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface DataPaginationProps {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
}

export function DataPagination({
  currentPage,
  pageSize,
  totalItems,
  itemLabel = "peserta",
  onPageChange,
}: DataPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end = Math.min(totalItems, currentPage * pageSize);

  const pages: number[] = [];
  for (let i = 1; i <= totalPages; i++) {
    pages.push(i);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default px-6 py-4">
      <p className="text-[13px] text-text-secondary tabular-nums">
        {totalItems === 0
          ? `0 ${itemLabel}`
          : `${start}–${end} dari ${totalItems} ${itemLabel}`}
      </p>

      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-[7px] border border-border-control bg-white text-text-secondary hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              className={cn(
                "flex h-[34px] min-w-[34px] items-center justify-center rounded-[7px] border px-2 text-[13px] font-semibold transition-colors cursor-pointer tabular-nums",
                p === currentPage
                  ? "border-action-blue/40 bg-highlight text-action-blue"
                  : "border-border-control bg-white text-text-secondary hover:bg-surface-subtle"
              )}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className="flex h-[34px] w-[34px] items-center justify-center rounded-[7px] border border-border-control bg-white text-text-secondary hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

