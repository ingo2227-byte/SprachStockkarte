import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ACTIVE_USER_COOKIE } from "@/lib/auth";
import { isSupabaseAuthEnabled } from "@/lib/supabase/server";

export async function POST(req: Request) {
  if (isSupabaseAuthEnabled()) {
    return NextResponse.json(
      { error: "Der Imkerwechsel erfolgt jetzt über die Anmeldung mit E-Mail und Passwort." },
      { status: 409 }
    );
  }

  try {
    const body = await req.json();
    const userId = String(body.userId || "").trim();

    if (!userId) {
      return NextResponse.json({ error: "Bitte einen Imker auswählen." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true },
    });

    if (!user) {
      return NextResponse.json({ error: "Imker nicht gefunden." }, { status: 404 });
    }

    const response = NextResponse.json({ user });
    response.cookies.set(ACTIVE_USER_COOKIE, user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 180,
    });
    return response;
  } catch (error) {
    console.error("POST /api/session failed:", error);
    return NextResponse.json({ error: "Imkerwechsel fehlgeschlagen." }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ACTIVE_USER_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
