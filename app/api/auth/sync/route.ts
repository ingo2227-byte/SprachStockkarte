import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createClient, isSupabaseAuthEnabled } from "@/lib/supabase/server";

export async function POST() {
  try {
    if (!isSupabaseAuthEnabled()) {
      return NextResponse.json({ error: "Supabase Auth ist nicht eingerichtet." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
      return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    }

    const user = await prisma.user.upsert({
      where: { id: data.user.id },
      update: {
        email: data.user.email || "",
        displayName:
          (typeof data.user.user_metadata?.display_name === "string" && data.user.user_metadata.display_name.trim()) ||
          (typeof data.user.user_metadata?.full_name === "string" && data.user.user_metadata.full_name.trim()) ||
          null,
      },
      create: {
        id: data.user.id,
        email: data.user.email || "",
        displayName:
          (typeof data.user.user_metadata?.display_name === "string" && data.user.user_metadata.display_name.trim()) ||
          (typeof data.user.user_metadata?.full_name === "string" && data.user.user_metadata.full_name.trim()) ||
          null,
      },
      select: { id: true, email: true, displayName: true },
    });

    return NextResponse.json({ user });
  } catch (error) {
    console.error("POST /api/auth/sync failed:", error);
    return NextResponse.json({ error: "Anmeldung konnte nicht synchronisiert werden." }, { status: 500 });
  }
}
