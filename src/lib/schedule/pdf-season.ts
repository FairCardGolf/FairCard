import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatGolferInitialLastName } from "@/lib/schedule/display-names";
import type { FullSeasonScheduleView } from "@/lib/schedule/types";

function shortDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatClock(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

export async function buildFullSeasonSchedulePdf(
  view: FullSeasonScheduleView
): Promise<Uint8Array> {
  const cols = Math.max(1, view.tee_times.length);
  const landscape = cols > 8 || view.weeks.length > 20;
  const pageSize: [number, number] = landscape ? [792, 612] : [612, 792];
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage(pageSize);
  const margin = 28;
  let y = pageSize[1] - margin;

  const center = (text: string, size: number, bold = false) => {
    const f = bold ? fontBold : font;
    const w = f.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: (pageSize[0] - w) / 2,
      y,
      size,
      font: f,
      color: rgb(0, 0, 0),
    });
    y -= size + 4;
  };

  center(view.clubhouse_name, 12, true);
  center(`${view.season_year} ${view.league_name}`, 11, true);
  center("Season Schedule", 10, false);
  y -= 6;

  const dateColW = 54;
  const tableWidth = pageSize[0] - margin * 2;
  const teeColW =
    view.tee_times.length > 0
      ? (tableWidth - dateColW) / view.tee_times.length
      : tableWidth - dateColW;
  const rowH = 12;
  const headerY = y;

  // Header row
  page.drawRectangle({
    x: margin,
    y: headerY - rowH,
    width: tableWidth,
    height: rowH,
    borderColor: rgb(0, 0, 0),
    borderWidth: 0.6,
  });
  page.drawText("Date", {
    x: margin + 4,
    y: headerY - 9,
    size: 7,
    font: fontBold,
  });
  view.tee_times.forEach((t, i) => {
    const x = margin + dateColW + i * teeColW;
    page.drawLine({
      start: { x, y: headerY },
      end: { x, y: headerY - rowH },
      thickness: 0.5,
      color: rgb(0, 0, 0),
    });
    page.drawText(formatClock(t), {
      x: x + 2,
      y: headerY - 9,
      size: 6.5,
      font: fontBold,
    });
  });
  y = headerY - rowH;

  for (const week of view.weeks) {
    if (y < margin + 120) break; // remaining content on notes; multi-page fallback below
    page.drawRectangle({
      x: margin,
      y: y - rowH,
      width: tableWidth,
      height: rowH,
      borderColor: rgb(0, 0, 0),
      borderWidth: 0.5,
    });
    page.drawText(shortDate(week.event_date), {
      x: margin + 4,
      y: y - 9,
      size: 7,
      font,
    });
    const byTee = new Map(week.cells.map((c) => [c.tee_time, c.label]));
    view.tee_times.forEach((t, i) => {
      const x = margin + dateColW + i * teeColW;
      page.drawLine({
        start: { x, y },
        end: { x, y: y - rowH },
        thickness: 0.4,
        color: rgb(0, 0, 0),
      });
      const label = byTee.get(t) ?? "";
      page.drawText(label, {
        x: x + 2,
        y: y - 9,
        size: 7,
        font,
      });
    });
    y -= rowH;
  }

  y -= 12;
  page.drawText("Partnerships", {
    x: margin,
    y,
    size: 9,
    font: fontBold,
  });
  y -= 12;

  const dirCols = 2;
  const dirColW = (tableWidth - 8) / dirCols;
  const teams = view.teams;
  const perCol = Math.ceil(teams.length / dirCols);
  for (let i = 0; i < teams.length; i += 1) {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    const team = teams[i];
    const names = team.members
      .map((m) => formatGolferInitialLastName(m))
      .join(" / ");
    const text = `${team.team_number}. ${names}`;
    const x = margin + col * dirColW;
    const ty = y - row * 10;
    page.drawText(text, { x, y: ty, size: 7, font, maxWidth: dirColW - 6 });
  }
  y -= perCol * 10 + 10;

  if (view.schedule_notes.trim()) {
    page.drawText("League notes", {
      x: margin,
      y,
      size: 8,
      font: fontBold,
    });
    y -= 10;
    for (const line of view.schedule_notes.split("\n")) {
      page.drawText(line.slice(0, 110), {
        x: margin,
        y,
        size: 7,
        font,
        maxWidth: tableWidth,
      });
      y -= 9;
      if (y < margin + 20) break;
    }
  }

  page.drawText("FairCard Golf", {
    x: margin,
    y: 16,
    size: 8,
    font,
    color: rgb(0.35, 0.35, 0.35),
  });

  return doc.save();
}
