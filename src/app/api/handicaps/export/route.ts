import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listGuestGolfersForManager } from "@/lib/guests/store";
import { listHandicapGolfers } from "@/lib/handicaps/hub-store";
import { formatHandicap } from "@/lib/handicaps/format";

export const runtime = "nodejs";

function csvSafe(value: string): string {
  // Prevent spreadsheet formula injection
  let v = value.replace(/"/g, '""');
  if (/^[=+\-@]/.test(v)) v = `'${v}`;
  return `"${v}"`;
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await requireClubhouseCapability(session, "handicaps.approve");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) {
    return NextResponse.json({ error: "Clubhouse not found" }, { status: 404 });
  }

  const format = req.nextUrl.searchParams.get("format") ?? "csv";
  const guestsOnly = req.nextUrl.searchParams.get("guests") === "1";

  if (guestsOnly) {
    const guests = await listGuestGolfersForManager(session, {
      includeArchived: false,
    });
    if (format === "pdf") {
      const bytes = await buildGuestPdf(clubhouse.name, guests);
      return new NextResponse(Buffer.from(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            'attachment; filename="faircard-guest-handicaps.pdf"',
        },
      });
    }
    const lines = [
      "Last Name,First Name,Handicap,Status",
      ...guests.map(
        (g) =>
          `${csvSafe(g.last_name)},${csvSafe(g.first_name)},${
            g.handicap == null ? "" : formatHandicap(g.handicap)
          },${csvSafe(g.status)}`
      ),
    ];
    return new NextResponse(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="faircard-guest-handicaps.csv"',
      },
    });
  }

  const { rows } = await listHandicapGolfers(session, { limit: 2000 });
  if (format === "pdf") {
    const bytes = await buildRegisteredPdf(clubhouse.name, rows);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="faircard-golfer-handicaps.pdf"',
      },
    });
  }

  const lines = [
    "Last Name,First Name,Current Handicap,Last Update,Rounds,Status",
    ...rows.map(
      (g) =>
        `${csvSafe(g.lastName)},${csvSafe(g.firstName)},${
          g.currentHandicap == null ? "" : formatHandicap(g.currentHandicap)
        },${csvSafe(g.lastHandicapUpdate ?? "")},${g.recordedRounds},${csvSafe(
          g.status
        )}`
    ),
  ];
  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="faircard-golfer-handicaps.csv"',
    },
  });
}

async function buildRegisteredPdf(
  clubhouseName: string,
  rows: Awaited<ReturnType<typeof listHandicapGolfers>>["rows"]
) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([612, 792]);
  let y = 752;
  const drawHeader = () => {
    page.drawText(clubhouseName, {
      x: 40,
      y,
      size: 14,
      font: bold,
    });
    y -= 18;
    page.drawText("Registered Golfer Handicap List", {
      x: 40,
      y,
      size: 12,
      font: bold,
    });
    y -= 14;
    page.drawText(`Generated ${new Date().toLocaleDateString()} · FairCard Golf`, {
      x: 40,
      y,
      size: 9,
      font,
    });
    y -= 20;
  };
  drawHeader();
  for (const g of rows) {
    if (y < 48) {
      page = doc.addPage([612, 792]);
      y = 752;
      drawHeader();
    }
    const line = `${g.lastName}, ${g.firstName}    ${
      g.currentHandicap == null ? "—" : formatHandicap(g.currentHandicap)
    }    ${
      g.lastHandicapUpdate
        ? new Date(g.lastHandicapUpdate).toLocaleDateString()
        : "—"
    }`;
    page.drawText(line.slice(0, 110), { x: 40, y, size: 10, font });
    y -= 14;
  }
  page.drawText("FairCard Golf", { x: 40, y: 28, size: 8, font });
  return doc.save();
}

async function buildGuestPdf(
  clubhouseName: string,
  guests: Awaited<ReturnType<typeof listGuestGolfersForManager>>
) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([612, 792]);
  let y = 752;
  page.drawText(clubhouseName, { x: 40, y, size: 14, font: bold });
  y -= 18;
  page.drawText("Guest Golfer Handicap List", { x: 40, y, size: 12, font: bold });
  y -= 14;
  page.drawText(`Generated ${new Date().toLocaleDateString()} · FairCard Golf`, {
    x: 40,
    y,
    size: 9,
    font,
  });
  y -= 24;
  for (const g of guests) {
    if (y < 48) break;
    page.drawText(
      `${g.last_name}, ${g.first_name}    ${
        g.handicap == null ? "—" : formatHandicap(g.handicap)
      }    ${g.status}`,
      { x: 40, y, size: 10, font }
    );
    y -= 14;
  }
  page.drawText("FairCard Golf — guests are not FairCard accounts", {
    x: 40,
    y: 28,
    size: 8,
    font,
  });
  return doc.save();
}
