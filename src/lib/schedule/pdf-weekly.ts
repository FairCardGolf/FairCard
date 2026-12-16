import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatTeeSheetRow } from "@/lib/schedule/display-names";
import type { WeekScheduleView } from "@/lib/schedule/types";

function formatDisplayDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatClock(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export async function buildWeeklySchedulePdf(options: {
  clubhouseName: string;
  leagueName: string;
  week: WeekScheduleView;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [612, 792]; // US Letter
  let page = doc.addPage(pageSize);
  const margin = 40;
  let y = pageSize[1] - margin;

  const drawCentered = (text: string, size: number, bold = false) => {
    const f = bold ? fontBold : font;
    const width = f.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: (pageSize[0] - width) / 2,
      y,
      size,
      font: f,
      color: rgb(0, 0, 0),
    });
    y -= size + 6;
  };

  drawCentered(options.leagueName.toUpperCase(), 16, true);
  drawCentered(formatDisplayDate(options.week.event_date), 12, false);
  drawCentered(`Week ${options.week.week_number}`, 11, false);
  if (options.clubhouseName) {
    drawCentered(options.clubhouseName, 10, false);
  }
  y -= 8;

  const rows = options.week.matchups;
  let lastSession = 0;

  for (const matchup of rows) {
    if (y < margin + 40) {
      page.drawText("FairCard Golf", {
        x: margin,
        y: 24,
        size: 8,
        font,
        color: rgb(0.35, 0.35, 0.35),
      });
      page = doc.addPage(pageSize);
      y = pageSize[1] - margin;
    }

    if (matchup.session_index !== lastSession) {
      y -= 14;
      lastSession = matchup.session_index;
    }

    const sideA = matchup.participants
      .filter((p) => p.side === "a")
      .map((p) => ({
        first_name: p.first_name,
        last_name: p.last_name,
        isSubstitute: p.is_substitute,
      }));
    const sideB = matchup.participants
      .filter((p) => p.side === "b")
      .map((p) => ({
        first_name: p.first_name,
        last_name: p.last_name,
        isSubstitute: p.is_substitute,
      }));

    const tee = matchup.tee_time ? formatClock(matchup.tee_time) : "—";
    const line = formatTeeSheetRow({
      teeTime: tee,
      sideA,
      sideB,
      isBye: matchup.is_bye,
    });

    page.drawText(line, {
      x: margin,
      y,
      size: 10,
      font,
      color: rgb(0, 0, 0),
      maxWidth: pageSize[0] - margin * 2,
    });
    y -= 4;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageSize[0] - margin, y },
      thickness: 0.5,
      color: rgb(0, 0, 0),
    });
    y -= 14;
  }

  page.drawText("FairCard Golf", {
    x: margin,
    y: 24,
    size: 8,
    font,
    color: rgb(0.35, 0.35, 0.35),
  });

  return doc.save();
}
