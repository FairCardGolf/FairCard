import type { PartnershipGolfer } from "@/lib/partners/types";

/** Build order-independent membership key from golfer IDs. */
export function buildMemberKey(golferIds: string[]): string {
  const unique = [...new Set(golferIds.map((id) => String(id).trim()).filter(Boolean))];
  unique.sort((a, b) => a.localeCompare(b));
  return unique.join(",");
}

/** Auto name: alphabetical last names joined by " / ". */
export function buildPartnershipName(golfers: PartnershipGolfer[]): string {
  const lasts = golfers
    .map((g) => String(g.last_name || "").trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return lasts.join(" / ");
}

export function sortGolfersByName<T extends PartnershipGolfer>(golfers: T[]): T[] {
  return [...golfers].sort((a, b) => {
    const last = a.last_name.localeCompare(b.last_name, undefined, {
      sensitivity: "base",
    });
    if (last !== 0) return last;
    return a.first_name.localeCompare(b.first_name, undefined, {
      sensitivity: "base",
    });
  });
}
