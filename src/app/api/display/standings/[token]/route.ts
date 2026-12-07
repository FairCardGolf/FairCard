import { NextResponse } from "next/server";
import { loadTvDisplayPayload } from "@/lib/standings/tv-payload";

export const instant = false;

/**
 * Public read-only standings JSON for clubhouse TVs.
 * Authenticated solely by hashed display token — no manager session.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 20) {
    return NextResponse.json(
      { authorized: false, reason: "invalid" },
      { status: 404 }
    );
  }

  const payload = await loadTvDisplayPayload(token);
  if (!payload.authorized) {
    return NextResponse.json(payload, {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
