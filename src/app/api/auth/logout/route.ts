import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { refuseCrossSiteMutation } from "@/lib/security/same-origin";

export async function POST(request: Request) {
  const crossSite = refuseCrossSiteMutation(request);
  if (crossSite) return crossSite;

  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
