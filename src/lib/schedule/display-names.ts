/** Schedule display helpers — first initial + last name, partnership / VS. labels. */

export type NameParts = {
  first_name: string;
  last_name: string;
};

export function formatGolferInitialLastName(
  golfer: NameParts,
  options?: { isSubstitute?: boolean }
): string {
  const first = (golfer.first_name || "").trim();
  const last = (golfer.last_name || "").trim();
  const initial = first ? `${first.charAt(0).toUpperCase()}.` : "";
  const base = [initial, last].filter(Boolean).join(" ").trim() || "Golfer";
  return options?.isSubstitute ? `${base} (SUB)` : base;
}

export function formatPartnershipLine(
  golfers: Array<NameParts & { isSubstitute?: boolean }>
): string {
  if (golfers.length === 0) return "BYE";
  return golfers
    .map((g) =>
      formatGolferInitialLastName(g, { isSubstitute: g.isSubstitute === true })
    )
    .join(" / ");
}

export function formatMatchupLine(options: {
  sideA: Array<NameParts & { isSubstitute?: boolean }>;
  sideB: Array<NameParts & { isSubstitute?: boolean }> | null;
  isBye?: boolean;
}): string {
  const left = formatPartnershipLine(options.sideA);
  if (options.isBye || !options.sideB || options.sideB.length === 0) {
    return `${left}    VS.    BYE`;
  }
  const right = formatPartnershipLine(options.sideB);
  return `${left}    VS.    ${right}`;
}

export function formatTeeSheetRow(options: {
  teeTime: string;
  sideA: Array<NameParts & { isSubstitute?: boolean }>;
  sideB: Array<NameParts & { isSubstitute?: boolean }> | null;
  isBye?: boolean;
}): string {
  const sideB = options.sideB ?? [];
  const left =
    options.sideA.length === 0 ? "BYE" : formatPartnershipLine(options.sideA);
  const right =
    sideB.length === 0 ? "BYE" : formatPartnershipLine(sideB);

  if (options.isBye) {
    if (options.sideA.length === 0 && sideB.length > 0) {
      return `${options.teeTime}    BYE    VS.    ${right}`;
    }
    if (options.sideA.length > 0 && sideB.length === 0) {
      return `${options.teeTime}    ${left}    VS.    BYE`;
    }
  }

  return `${options.teeTime}    ${left}    VS.    ${right}`;
}
