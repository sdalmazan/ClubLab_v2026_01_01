import type { SupabaseClient, User } from "@supabase/supabase-js";

const PER_PAGE = 200;
const MAX_PAGES = 20;

/**
 * Finds a Supabase Auth user by email safely across all pages (avoids the default 50-user cap).
 */
export async function findAuthUserByEmail(
  adminSb: SupabaseClient,
  email: string
): Promise<User | null> {
  const target = email.trim().toLowerCase();
  if (!target) return null;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await adminSb.auth.admin.listUsers({
      page,
      perPage: PER_PAGE,
    });
    if (error || !data?.users?.length) return null;

    const match = data.users.find(
      (u) => (u.email || "").trim().toLowerCase() === target
    );
    if (match) return match;

    if (data.users.length < PER_PAGE) return null;
  }

  return null;
}

/**
 * Fetches Auth users strictly for the provided list of user IDs (no global listUsers scan).
 */
export async function getAuthUsersByIds(
  adminSb: SupabaseClient,
  userIds: string[]
): Promise<Map<string, User>> {
  const map = new Map<string, User>();
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  const results = await Promise.all(
    uniqueIds.map(async (uid) => {
      try {
        const { data } = await adminSb.auth.admin.getUserById(uid);
        return data?.user ?? null;
      } catch {
        return null;
      }
    })
  );

  for (const user of results) {
    if (user) map.set(user.id, user);
  }
  return map;
}

/**
 * Lists all Supabase Auth users with pagination (capped at MAX_PAGES * PER_PAGE).
 * Reserved for the global Super Admin portal.
 */
export async function listAllAuthUsers(
  adminSb: SupabaseClient
): Promise<User[]> {
  const all: User[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await adminSb.auth.admin.listUsers({
      page,
      perPage: PER_PAGE,
    });
    if (error || !data?.users?.length) break;

    all.push(...data.users);
    if (data.users.length < PER_PAGE) break;
  }
  return all;
}
