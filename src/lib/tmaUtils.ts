import type { TmaStatusSiaga } from "@/types/database";

export function computeSiagaStatus(
  tinggiCm: number,
  batas3: number,
  batas2: number,
  batas1: number
): TmaStatusSiaga {
  if (tinggiCm >= batas1) return "Siaga 1";
  if (tinggiCm >= batas2) return "Siaga 2";
  if (tinggiCm >= batas3) return "Siaga 3";
  return "Normal";
}

export function getSiagaBadgeStyles(status: TmaStatusSiaga) {
  switch (status) {
    case "Siaga 1":
      return {
        badge: "bg-red-500/15 text-red-400 border-red-500/40",
        bar: "bg-red-500",
        hex: "#ef4444",
        priority: 4,
      };
    case "Siaga 2":
      return {
        badge: "bg-orange-500/15 text-orange-300 border-orange-500/40",
        bar: "bg-orange-500",
        hex: "#f97316",
        priority: 3,
      };
    case "Siaga 3":
      return {
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
        bar: "bg-amber-400",
        hex: "#f59e0b",
        priority: 2,
      };
    case "Normal":
    default:
      return {
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
        bar: "bg-emerald-500",
        hex: "#10b981",
        priority: 1,
      };
  }
}
