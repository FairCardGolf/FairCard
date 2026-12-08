import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ ok: false, manager: null }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    manager: {
      username: session.username,
      email: session.email,
      course_name: session.course_name,
    },
  });
}
