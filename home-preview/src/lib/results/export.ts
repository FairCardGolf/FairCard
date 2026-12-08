/** CSV helpers with spreadsheet formula-injection protection. */

export function winnerFromRows(
  rows: Array<{
    name: string;
    rank: number;
    tied: boolean;
    grossTotal: number | null;
    netTotal: number | null;
    pointsTotal: number | null;
  }>,
  basis: string
): { name: string | null; scoreLabel: string | null } {
  const leaders = rows.filter((r) => r.rank === 1);
  if (!leaders.length) return { name: null, scoreLabel: null };
  if (leaders.length > 1 || leaders[0]?.tied) {
    return {
      name: leaders.map((l) => l.name).join(" / "),
      scoreLabel: "Tied",
    };
  }
  const top = leaders[0]!;
  const score =
    basis === "points"
      ? top.pointsTotal
      : basis === "net"
        ? top.netTotal
        : top.grossTotal;
  return {
    name: top.name,
    scoreLabel: score == null ? null : String(score),
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  let s = value == null ? "" : String(value);
  // Neutralize formula injection for spreadsheet apps.
  if (/^[=+\-@]/.test(s) || /^[\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replaceAll('"', '""')}"`;
}

export function buildCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  return [headers.map(escapeCsvCell).join(",")]
    .concat(rows.map((row) => row.map(escapeCsvCell).join(",")))
    .join("\n");
}

export function downloadCsvClient(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
