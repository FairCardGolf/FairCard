/**
 * Compact PDF builders for weekly individual/team payouts and prize fund summary.
 */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function formatDisplayDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

type PdfLineFn = (text: string, size: number, bold?: boolean) => void;

async function createLinedDoc(): Promise<{
  doc: PDFDocument;
  line: PdfLineFn;
  finish: () => Promise<Uint8Array>;
}> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [612, 792];
  let page = doc.addPage(pageSize);
  const margin = 36;
  let y = pageSize[1] - margin;

  const line: PdfLineFn = (text, size, bold = false) => {
    if (y < margin + 28) {
      page.drawText("FairCard Golf", {
        x: margin,
        y: 20,
        size: 8,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
      page = doc.addPage(pageSize);
      y = pageSize[1] - margin;
    }
    page.drawText(truncate(text, 95), {
      x: margin,
      y,
      size,
      font: bold ? fontBold : font,
      color: rgb(0, 0, 0),
    });
    y -= size + 6;
  };

  return {
    doc,
    line,
    finish: async () => {
      page.drawText("FairCard Golf", {
        x: margin,
        y: 20,
        size: 8,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
      return doc.save();
    },
  };
}

export type IndividualPayoutPdfRow = {
  position: number;
  flightLabel: string;
  golferName: string;
  handicap: number | null;
  gross: number | null;
  net: number | null;
  prizeDollars: number;
};

export async function buildWeeklyIndividualPayoutsPdf(options: {
  clubhouseName: string;
  leagueName: string;
  weekNumber: number;
  eventDate: string;
  startingFund: number;
  weeklyBudget: number;
  awarded: number;
  retained: number;
  remainingFund: number;
  rows: IndividualPayoutPdfRow[];
}): Promise<Uint8Array> {
  const { line, finish } = await createLinedDoc();
  line(options.leagueName.toUpperCase(), 14, true);
  line(
    `Weekly Individual Payouts · Week ${options.weekNumber} · ${formatDisplayDate(options.eventDate)}`,
    10
  );
  line(options.clubhouseName, 9);
  yGap(line);
  line(
    `Starting fund $${options.startingFund} · Weekly budget $${options.weeklyBudget} · Awarded $${options.awarded} · Retained $${options.retained} · Remaining $${options.remainingFund}`,
    8
  );
  yGap(line);
  line("Pos  Flight     Golfer                    HCP    Gross   Net     Prize", 8, true);
  for (const row of options.rows) {
    const hcp =
      row.handicap != null ? row.handicap.toFixed(2).padStart(6) : "   —  ";
    const gross =
      row.gross != null ? String(row.gross).padStart(5) : "   — ";
    const net =
      row.net != null ? row.net.toFixed(2).padStart(7) : "     — ";
    line(
      `${String(row.position).padStart(3)}  ${truncate(row.flightLabel, 10).padEnd(10)} ${truncate(row.golferName, 24).padEnd(24)} ${hcp} ${gross} ${net}  $${row.prizeDollars}`,
      8
    );
  }
  if (options.rows.length === 0) {
    line("No individual payout lines for this week.", 9);
  }
  return finish();
}

export type TeamPayoutPdfRow = {
  position: number;
  divisionName: string | null;
  teamLabel: string;
  combinedGross: number | null;
  combinedHandicap: number | null;
  combinedNet: number | null;
  prizeDollars: number;
};

export async function buildWeeklyTeamPayoutsPdf(options: {
  clubhouseName: string;
  leagueName: string;
  weekNumber: number;
  eventDate: string;
  scopeLabel: string;
  rows: TeamPayoutPdfRow[];
}): Promise<Uint8Array> {
  const { line, finish } = await createLinedDoc();
  line(options.leagueName.toUpperCase(), 14, true);
  line(
    `Weekly Team Payouts · Week ${options.weekNumber} · ${formatDisplayDate(options.eventDate)}`,
    10
  );
  line(`${options.clubhouseName} · ${options.scopeLabel}`, 9);
  yGap(line);
  line("Pos  Division        Team                      Gross   HCP     Net     Prize", 8, true);
  for (const row of options.rows) {
    const div = truncate(row.divisionName ?? "—", 14).padEnd(14);
    const gross =
      row.combinedGross != null
        ? String(row.combinedGross).padStart(5)
        : "   — ";
    const hcp =
      row.combinedHandicap != null
        ? row.combinedHandicap.toFixed(2).padStart(7)
        : "     — ";
    const net =
      row.combinedNet != null
        ? row.combinedNet.toFixed(2).padStart(7)
        : "     — ";
    line(
      `${String(row.position).padStart(3)}  ${div} ${truncate(row.teamLabel, 24).padEnd(24)} ${gross} ${hcp} ${net}  $${row.prizeDollars}`,
      8
    );
  }
  if (options.rows.length === 0) {
    line("No team payout lines for this week.", 9);
  }
  return finish();
}

export async function buildPrizeFundSummaryPdf(options: {
  clubhouseName: string;
  leagueName: string;
  seasonYear: number;
  startingFund: number;
  weeklyBudget: number;
  awarded: number;
  remaining: number;
  retained: number;
  weeks: Array<{
    weekNumber: number;
    eventDate: string;
    budget: number;
    awarded: number;
    retained: number;
  }>;
}): Promise<Uint8Array> {
  const { line, finish } = await createLinedDoc();
  line(options.leagueName.toUpperCase(), 14, true);
  line(`Season Prize Fund · ${options.seasonYear}`, 10);
  line(options.clubhouseName, 9);
  yGap(line);
  line(`Starting fund: $${options.startingFund}`, 10, true);
  line(`Fixed weekly budget: $${options.weeklyBudget}`, 10);
  line(`Total awarded: $${options.awarded}`, 10);
  line(`Retained / unallocated: $${options.retained}`, 10);
  line(`Remaining fund: $${options.remaining}`, 10, true);
  yGap(line);
  line("Week  Date            Budget  Awarded  Retained", 8, true);
  for (const w of options.weeks) {
    line(
      `${String(w.weekNumber).padStart(4)}  ${formatDisplayDate(w.eventDate).padEnd(14)}  $${String(w.budget).padStart(4)}   $${String(w.awarded).padStart(4)}   $${w.retained}`,
      8
    );
  }
  if (options.weeks.length === 0) {
    line("No weekly payout history yet.", 9);
  }
  return finish();
}

function yGap(line: PdfLineFn) {
  line(" ", 4);
}

export type CombinedWeeklyIndividualRow = {
  flightNumber: number;
  handicapRange: string;
  position: number;
  golferName: string;
  gross: number | null;
  handicap: number | null;
  net: number | null;
  prizeDollars: number;
};

export type CombinedWeeklyTeamRow = {
  divisionName: string;
  position: number;
  partnershipLabel: string;
  substituteNote: string | null;
  combinedGross: number | null;
  combinedHandicap: number | null;
  combinedNet: number | null;
  teamPrizeDollars: number;
  memberShareLabels: string[];
};

/**
 * One complete weekly league results PDF for managers to print and
 * distribute prize money outside FairCard (FairCard does not process payments).
 */
export async function buildWeeklyCombinedResultsPdf(options: {
  clubhouseName: string;
  leagueName: string;
  seasonYear: number;
  weekNumber: number;
  eventDate: string;
  startingFund: number;
  weeklyBudget: number;
  individualAwarded: number;
  teamAwarded: number;
  weeklyUnallocated: number;
  remainingSeasonFund: number;
  individualRows: CombinedWeeklyIndividualRow[];
  teamRows: CombinedWeeklyTeamRow[];
}): Promise<Uint8Array> {
  const { line, finish } = await createLinedDoc();

  line(options.clubhouseName, 11, true);
  line(options.leagueName.toUpperCase(), 13, true);
  line(`Season ${options.seasonYear}`, 10);
  line(
    `Week ${options.weekNumber} · ${formatDisplayDate(options.eventDate)}`,
    10,
    true
  );
  line(
    "Calculated prize allocations only — the clubhouse distributes actual funds.",
    8
  );
  yGap(line);

  line("INDIVIDUAL FLIGHT RESULTS", 10, true);
  if (options.individualRows.length === 0) {
    line("No individual flight payouts recorded for this week.", 9);
  } else {
    let currentFlight = -1;
    for (const row of options.individualRows) {
      if (row.flightNumber !== currentFlight) {
        currentFlight = row.flightNumber;
        yGap(line);
        line(
          `Flight ${row.flightNumber}  (${row.handicapRange || "HCP range n/a"})`,
          9,
          true
        );
        line("Pos  Golfer                     Gross   HCP     Net     Prize", 8, true);
      }
      const hcp =
        row.handicap != null ? row.handicap.toFixed(2).padStart(6) : "   —  ";
      const gross =
        row.gross != null ? String(row.gross).padStart(5) : "   — ";
      const net =
        row.net != null ? row.net.toFixed(2).padStart(7) : "     — ";
      line(
        `${String(row.position).padStart(3)}  ${truncate(row.golferName, 24).padEnd(24)} ${gross} ${hcp} ${net}  $${row.prizeDollars}`,
        8
      );
    }
  }

  yGap(line);
  line("TEAM RESULTS", 10, true);
  if (options.teamRows.length === 0) {
    line("No team payouts recorded for this week.", 9);
  } else {
    let currentDiv = "";
    for (const row of options.teamRows) {
      if (row.divisionName !== currentDiv) {
        currentDiv = row.divisionName;
        yGap(line);
        line(row.divisionName || "League", 9, true);
        line(
          "Pos  Partnership                 Gross   HCP     Net     Prize",
          8,
          true
        );
      }
      const gross =
        row.combinedGross != null
          ? String(row.combinedGross).padStart(5)
          : "   — ";
      const hcp =
        row.combinedHandicap != null
          ? row.combinedHandicap.toFixed(2).padStart(7)
          : "     — ";
      const net =
        row.combinedNet != null
          ? row.combinedNet.toFixed(2).padStart(7)
          : "     — ";
      line(
        `${String(row.position).padStart(3)}  ${truncate(row.partnershipLabel, 26).padEnd(26)} ${gross} ${hcp} ${net}  $${row.teamPrizeDollars}`,
        8
      );
      if (row.substituteNote) {
        line(`     Sub: ${truncate(row.substituteNote, 80)}`, 7);
      }
      if (row.memberShareLabels.length) {
        line(
          `     Attribution: ${truncate(row.memberShareLabels.join("; "), 85)}`,
          7
        );
      }
    }
  }

  yGap(line);
  line("PRIZE FUND SUMMARY", 10, true);
  line(`Starting season prize fund: $${options.startingFund}`, 9);
  line(`Weekly prize budget: $${options.weeklyBudget}`, 9);
  line(`Individual prizes awarded: $${options.individualAwarded}`, 9);
  line(`Team prizes awarded: $${options.teamAwarded}`, 9);
  const weeklyTotal = options.individualAwarded + options.teamAwarded;
  line(`Total weekly prizes awarded: $${weeklyTotal}`, 9, true);
  line(`Weekly unallocated amount: $${options.weeklyUnallocated}`, 9);
  line(
    `Remaining season prize fund (calculated): $${options.remainingSeasonFund}`,
    9,
    true
  );
  yGap(line);
  line("Powered by FairCard Golf", 8);

  return finish();
}
