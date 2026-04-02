import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createClient as createSupabaseServerClient, isSupabaseAuthEnabled } from "@/lib/supabase/server";

export const ACTIVE_USER_COOKIE = "voicehive_user_id";

export type AppUser = {
  id: string;
  email: string;
  displayName: string | null;
};

function toAppUser(user: { id: string; email: string; displayName: string | null }): AppUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
  };
}

export async function getCurrentUser(): Promise<AppUser | null> {
  if (isSupabaseAuthEnabled()) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user || !data.user.email) {
      return null;
    }

    const displayName =
      (typeof data.user.user_metadata?.display_name === "string" && data.user.user_metadata.display_name.trim()) ||
      (typeof data.user.user_metadata?.full_name === "string" && data.user.user_metadata.full_name.trim()) ||
      null;

    const user = await prisma.user.upsert({
      where: { id: data.user.id },
      update: {
        email: data.user.email,
        displayName,
      },
      create: {
        id: data.user.id,
        email: data.user.email,
        displayName,
      },
      select: { id: true, email: true, displayName: true },
    });

    return toAppUser(user);
  }

  const store = await cookies();
  const userId = store.get(ACTIVE_USER_COOKIE)?.value;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, displayName: true },
  });

  return user ? toAppUser(user) : null;
}

export async function getCurrentUserOrThrow(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("NO_ACTIVE_USER");
  }
  return user;
}
