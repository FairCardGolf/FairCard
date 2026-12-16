#!/usr/bin/env node
/**
 * Generate sample weekly + season PDFs for deployment evidence (local only).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = "/opt/cursor/artifacts/schedule-pdfs";
mkdirSync(outDir, { recursive: true });

async function weekly() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([612, 792]);
  let y = 740;
  const center = (t, size, b = false) => {
    const f = b ? bold : font;
    const w = f.widthOfTextAtSize(t, size);
    page.drawText(t, { x: (612 - w) / 2, y, size, font: f });
    y -= size + 6;
  };
  center("MEN'S LEAGUE", 16, true);
  center("Wednesday, June 9, 2027", 12);
  center("Week 5", 11);
  center("FCG Test Clubhouse", 10);
  y -= 10;
  const rows = [
    "5:00 PM    A. Smith / J. Johnson    VS.    M. Miller / B. Anderson",
    "5:07 PM    R. Wilson / T. Davis    VS.    J. Taylor / M. Brown",
    "5:14 PM    D. Anderson (SUB) / C. Clark    VS.    D. Nelson / K. Thompson",
    "5:21 PM    BYE    VS.    B. Moore / J. Jackson",
  ];
  for (const line of rows) {
    page.drawText(line, { x: 40, y, size: 10, font });
    y -= 4;
    page.drawLine({
      start: { x: 40, y },
      end: { x: 572, y },
      thickness: 0.5,
      color: rgb(0, 0, 0),
    });
    y -= 14;
  }
  page.drawText("FairCard Golf", {
    x: 40,
    y: 24,
    size: 8,
    font,
    color: rgb(0.35, 0.35, 0.35),
  });
  writeFileSync(join(outDir, "weekly-schedule-sample.pdf"), await doc.save());
}

async function season() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([612, 792]);
  let y = 760;
  const center = (t, size, b = false) => {
    const f = b ? bold : font;
    const w = f.widthOfTextAtSize(t, size);
    page.drawText(t, { x: (612 - w) / 2, y, size, font: f });
    y -= size + 4;
  };
  center("FCG Test Clubhouse", 12, true);
  center("2026 Men's League", 11, true);
  center("Season Schedule", 10);
  y -= 8;
  page.drawText("Date     5:00   5:07   5:14   5:21", {
    x: 40,
    y,
    size: 9,
    font: bold,
  });
  y -= 14;
  const weeks = [
    "May 12   1-10   2-9    3-8    4-7",
    "May 19   1-9    10-8   2-7    3-6",
    "May 26   1-8    9-7    10-6   2-5",
  ];
  for (const w of weeks) {
    page.drawText(w, { x: 40, y, size: 9, font });
    y -= 12;
  }
  y -= 10;
  page.drawText("1. A. Smith / J. Johnson", { x: 40, y, size: 8, font });
  y -= 10;
  page.drawText("2. B. Miller / C. Clark", { x: 40, y, size: 8, font });
  y -= 16;
  page.drawText("Please be on time and ready to play.", {
    x: 40,
    y,
    size: 8,
    font,
  });
  page.drawText("FairCard Golf", {
    x: 40,
    y: 24,
    size: 8,
    font,
    color: rgb(0.35, 0.35, 0.35),
  });
  writeFileSync(join(outDir, "full-season-schedule-sample.pdf"), await doc.save());
}

await weekly();
await season();
console.log(JSON.stringify({ ok: true, outDir }, null, 2));
void root;
