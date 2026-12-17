/**
 * Compact PDF builders for Weekly Points and Full Season Points.
 */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { SeasonStandingRow } from "@/lib/leagues/points-engine";
import type { WeeklyMatchPointRow } from "@/lib/leagues/standings";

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

export async function buildWeeklyPointsPdf(options: {
  clubhouseName: string;
  leagueName: string;
  divisionName?: string | null;
  weekNumber: number;
  eventDate: string;
  courseSideLabel?: string | null;
  statusLabel?: string | null;
  rows: WeeklyMatchPointRow[];
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [612, 792];
  let page = doc.addPage(pageSize);
  const margin = 36;
  let y = pageSize[1] - margin;

  const line = (text: string, size: number, bold = false) => {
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
    page.drawText(text, {
      x: margin,
      y,
      size,
      font: bold ? fontBold : font,
      color: rgb(0, 0, 0),
    });
    y -= size + 6;
  };

  line(options.leagueName.toUpperCase(), 14, true);
  if (options.divisionName) line(options.divisionName, 11, true);
  line(
    `Weekly Points · Week ${options.weekNumber} · ${formatDisplayDate(options.eventDate)}`,
    10
  );
  const meta = [
    options.courseSideLabel,
    options.statusLabel,
    options.clubhouseName,
  ]
    .filter(Boolean)
    .join(" · ");
  if (meta) line(meta, 9);
  y -= 4;

  line(
    `${"Team 1".padEnd(28)} ${"Points".padEnd(12)} Team 2`,
    9,
    true
  );
  y -= 2;

  if (options.rows.length === 0) {
    line("No matchups for this week.", 9);
  } else {
    for (const row of options.rows) {
      const pts =
        row.pointsA == null || row.pointsB == null
          ? "—"
          : `${row.pointsA} – ${row.pointsB}`;
      const status = row.finalized
        ? "Final"
        : row.pointsA == null
          ? "Unplayed"
          : "Provisional";
      line(
        `${truncate(row.teamAName, 26).padEnd(28)} ${pts.padEnd(12)} ${truncate(row.teamBName, 26)}  (${status})`,
        9
      );
    }
  }

  page.drawText("FairCard Golf", {
    x: margin,
    y: 20,
    size: 8,
    font,
    color: rgb(0.4, 0.4, 0.4),
  });

  return doc.save();
}

export async function buildSeasonPointsPdf(options: {
  clubhouseName: string;
  leagueName: string;
  divisionName?: string | null;
  weekCount: number;
  rows: SeasonStandingRow[];
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Landscape letter for long seasons
  const pageSize: [number, number] = [792, 612];
  let page = doc.addPage(pageSize);
  const margin = 28;
  let y = pageSize[1] - margin;

  const ensureSpace = (need: number) => {
    if (y < margin + need) {
      page.drawText("FairCard Golf", {
        x: margin,
        y: 14,
        size: 8,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
      page = doc.addPage(pageSize);
      y = pageSize[1] - margin;
    }
  };

  const draw = (text: string, x: number, size: number, bold = false) => {
    page.drawText(text, {
      x,
      y,
      size,
      font: bold ? fontBold : font,
      color: rgb(0, 0, 0),
    });
  };

  ensureSpace(40);
  draw(options.leagueName.toUpperCase(), margin, 13, true);
  y -= 16;
  if (options.divisionName) {
    draw(options.divisionName, margin, 11, true);
    y -= 14;
  }
  draw(
    `Full Season Points · ${options.weekCount} weeks · ${options.clubhouseName}`,
    margin,
    9
  );
  y -= 18;

  const teamCol = 120;
  const totalCol = 40;
  const usable = pageSize[0] - margin * 2 - teamCol - totalCol;
  const weekCols = Math.max(1, options.weekCount);
  const weekW = Math.min(28, usable / weekCols);

  ensureSpace(20);
  draw("Team", margin, 8, true);
  for (let i = 0; i < weekCols; i++) {
    draw(`W${i + 1}`, margin + teamCol + i * weekW, 8, true);
  }
  draw("Total", margin + teamCol + weekCols * weekW, 8, true);
  y -= 12;

  if (options.rows.length === 0) {
    ensureSpace(16);
    draw("No finalized season points yet.", margin, 9);
  } else {
    for (const row of options.rows) {
      ensureSpace(14);
      draw(truncate(row.teamName, 22), margin, 8);
      for (let i = 0; i < weekCols; i++) {
        const pts = row.weeklyPoints[i];
        draw(
          pts == null ? "—" : String(pts),
          margin + teamCol + i * weekW,
          8
        );
      }
      draw(
        String(row.totalPoints),
        margin + teamCol + weekCols * weekW,
        8,
        true
      );
      y -= 12;
    }
  }

  page.drawText("FairCard Golf · unplayed weeks shown as —", {
    x: margin,
    y: 14,
    size: 8,
    font,
    color: rgb(0.4, 0.4, 0.4),
  });

  return doc.save();
}
