import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ACTIVE_USER_COOKIE, getCurrentUser } from "@/lib/auth";
import { isSupabaseAuthEnabled } from "@/lib/supabase/server";

export async function GET() {
  try {
    const currentUser = await getCurrentUser();

    if (isSupabaseAuthEnabled()) {
      return NextResponse.json({
        users: currentUser ? [{ ...currentUser, hiveCount: 0 }] : [],
        currentUser,
        authMode: "supabase",
      });
    }

    const users = await prisma.user.findMany({
      orderBy: [{ displayName: "asc" }, { email: "asc" }],
      select: { id: true, email: true, displayName: true, _count: { select: { hives: true } } },
    });

    return NextResponse.json({
      users: users.map((user) => ({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        hiveCount: user._count.hives,
      })),
      currentUser,
      authMode: "legacy",
    });
  } catch (error) {
    console.error("GET /api/users failed:", error);
    return NextResponse.json({ error: "Imker konnten nicht geladen werden." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (isSupabaseAuthEnabled()) {
    return NextResponse.json(
      { error: "Neue Imker werden jetzt über die Supabase-Anmeldung erstellt." },
      { status: 409 }
    );
  }

  try {
    const body = await req.json();
    const displayName = String(body.displayName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();

    if (!displayName) {
      return NextResponse.json({ error: "Bitte einen Namen für den Imker angeben." }, { status: 400 });
    }

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Bitte eine gültige E-Mail-Adresse angeben." }, { status: 400 });
    }

    const user = await prisma.user.upsert({
      where: { email },
      update: { displayName },
      create: { email, displayName },
      select: { id: true, email: true, displayName: true },
    });

    const response = NextResponse.json({ user }, { status: 201 });
    response.cookies.set(ACTIVE_USER_COOKIE, user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 180,
    });
    return response;
  } catch (error) {
    console.error("POST /api/users failed:", error);
    return NextResponse.json({ error: "Imker konnte nicht angelegt werden." }, { status: 500 });
  }
}
