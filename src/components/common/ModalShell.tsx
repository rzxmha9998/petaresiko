"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  variant?: "dark" | "light";
  children: ReactNode;
}

export default function ModalShell({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-md",
  variant = "dark",
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const isLight = variant === "light";

  return (
    <div
      className={`fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm ${
        isLight ? "bg-slate-900/45" : "bg-black/70"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal-enter flex max-h-[calc(100dvh-1.5rem)] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl p-4 sm:p-6 shadow-2xl ${
          isLight
            ? "border border-slate-200 bg-white text-slate-900"
            : "glass-panel text-zinc-100"
        }`}
      >
        <div className="mb-3 sm:mb-4 flex shrink-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              className={`text-sm font-bold tracking-tight ${
                isLight ? "text-slate-900" : "text-zinc-100"
              }`}
            >
              {title}
            </h2>
            {subtitle && (
              <p
                className={`mt-0.5 text-xs ${
                  isLight ? "text-slate-500" : "text-zinc-400"
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`btn-tactile flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl sm:h-8 sm:w-8 ${
              isLight
                ? "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
            }`}
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto pr-0.5">
          {children}
        </div>
      </div>
    </div>
  );
}
