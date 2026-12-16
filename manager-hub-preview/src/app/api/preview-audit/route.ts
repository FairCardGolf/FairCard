import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { assertPreviewIsolation } from "@/lib/isolation";

export async function POST(request: Request) {
  assertPreviewIsolation();

  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "Cross-site writes refused." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    detail?: string;
  } | null;
  const action = body?.action?.trim() ?? "";
  const detail = body?.detail?.trim() ?? "";
  if (action.length < 2) {
    return NextResponse.json({ error: "action required" }, { status: 400 });
  }

  const rows = await sql<{ id: number }>(
    "insert into preview_audit (action, detail) values ($1, $2) returning id",
    [action, detail]
  );
  return NextResponse.json({ ok: true, id: rows[0]?.id ?? null });
}
