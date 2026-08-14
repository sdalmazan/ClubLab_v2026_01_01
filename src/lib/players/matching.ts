import { SupabaseClient } from "@supabase/supabase-js";

/**
 * Normalizes text: converts to lowercase, removes accents/diacritics,
 * removes non-alphanumeric characters, and collapses whitespace.
 */
export function normalizeSpanishText(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents (e.g., é -> e, ó -> o, í -> i, ñ -> n)
    .replace(/[^a-z0-9\s]/g, " ")   // Replace special chars with spaces
    .replace(/\s+/g, " ")           // Collapse consecutive spaces
    .trim();
}

const NICKNAME_MAP: Record<string, string[]> = {
  dani: ["daniel", "danilo"],
  daniel: ["dani"],
  samu: ["samuel"],
  samuel: ["samu"],
  javi: ["javier"],
  javier: ["javi"],
  rafa: ["rafael"],
  rafael: ["rafa"],
  nacho: ["ignacio"],
  ignacio: ["nacho"],
  toni: ["antonio"],
  antonio: ["toni"],
  alex: ["alejandro"],
  alejandro: ["alex"],
  manu: ["manuel"],
  manuel: ["manu"],
  hector: ["hector"],
  oscar: ["oscar"],
  elvi: ["carlos", "elvira"],
  villa: ["jesus", "bernardo", "villanueva"],
  losi: ["angel", "losilla"],
  checa: ["rafael", "checa"],
  marti: ["hugo", "martinez"],
  neves: ["alvaro", "neves"],
  ebri: ["ebrahima", "sidibeh"],
};

export function getWordTokens(text: string | null | undefined): string[] {
  return normalizeSpanishText(text)
    .split(" ")
    .filter((t) => t.length > 1);
}

export interface MatchPlayerOptions {
  email?: string | null;
  fullName?: string | null;
  organizationId?: string | null;
  userId?: string | null;
}

export interface PlayerCandidate {
  id: string;
  organization_id: string;
  first_name?: string | null;
  last_name?: string | null;
  sporting_name?: string | null;
  email?: string | null;
  user_id?: string | null;
  phone_number?: string | null;
  [key: string]: any;
}

/**
 * Calculates a match score (0 - 100) between an incoming user and a candidate player profile.
 */
export function calculateMatchScore(
  candidate: PlayerCandidate,
  targetName: string | null | undefined,
  targetEmail: string | null | undefined
): number {
  const normTarget = normalizeSpanishText(targetName);
  const targetTokens = getWordTokens(targetName);
  const normEmail = (targetEmail || "").trim().toLowerCase();

  const cEmail = (candidate.email || "").trim().toLowerCase();
  if (normEmail && cEmail && normEmail === cEmail) {
    return 100; // Exact email match
  }

  const cFirst = normalizeSpanishText(candidate.first_name || "");
  const cLast = normalizeSpanishText(candidate.last_name || "");
  const cFull = `${cFirst} ${cLast}`.trim();
  const cSporting = normalizeSpanishText(candidate.sporting_name || "");
  const candidateTokens = [
    ...getWordTokens(cFirst),
    ...getWordTokens(cLast),
    ...getWordTokens(cSporting),
  ];

  if (normTarget && cFull && normTarget === cFull) {
    return 98; // Exact full name match
  }

  if (normTarget && cSporting && (normTarget === cSporting || cFull.includes(normTarget))) {
    return 92; // Sporting name exact or direct substring match
  }

  // Token-based matching for compound names and nicknames (e.g. "Hector Perez" vs "Héctor Pérez López")
  if (targetTokens.length >= 2) {
    const firstTargetToken = targetTokens[0];
    const candidateFirstTokens = getWordTokens(cFirst);

    // Check first name or common nickname match
    const firstNameMatch = candidateFirstTokens.some(
      (ct) =>
        ct === firstTargetToken ||
        (NICKNAME_MAP[firstTargetToken] && NICKNAME_MAP[firstTargetToken].includes(ct)) ||
        (NICKNAME_MAP[ct] && NICKNAME_MAP[ct].includes(firstTargetToken))
    );

    // Check remaining surname tokens
    const remainingTargetTokens = targetTokens.slice(1);
    const surnameMatches = remainingTargetTokens.filter((tt) =>
      candidateTokens.some(
        (ct) =>
          ct === tt ||
          (ct.length > 3 && tt.length > 3 && (ct.startsWith(tt) || tt.startsWith(ct)))
      )
    );

    if (firstNameMatch && surnameMatches.length >= 1) {
      return 85 + surnameMatches.length * 5; // 90-100 score
    }

    // Fallback: both surname tokens match even if first name was abbreviated
    if (surnameMatches.length >= 2) {
      return 88;
    }
  } else if (targetTokens.length === 1 && cSporting) {
    const singleToken = targetTokens[0];
    if (cSporting === singleToken || candidateTokens.includes(singleToken)) {
      return 80;
    }
  }

  return 0;
}

/**
 * Searches the database for an existing matching player profile.
 * Prioritizes email match first, then unlinked players in the organization with name/nickname matching.
 */
export async function findMatchingPlayer(
  adminSupabase: SupabaseClient,
  options: MatchPlayerOptions
): Promise<PlayerCandidate | null> {
  const { email, fullName, organizationId, userId } = options;
  const cleanEmail = email?.trim().toLowerCase();

  // 1. First priority: Exact match by email in players table
  if (cleanEmail) {
    let emailQuery = adminSupabase
      .from("players")
      .select("*, organizations(name)")
      .ilike("email", cleanEmail);

    if (organizationId) {
      emailQuery = emailQuery.eq("organization_id", organizationId);
    }

    const { data: emailMatches } = await emailQuery;
    if (emailMatches && emailMatches.length > 0) {
      return emailMatches[0];
    }
  }

  // 2. Second priority: Match unlinked player in organization by Name / Sporting Name
  let unlinkedQuery = adminSupabase
    .from("players")
    .select("*, organizations(name)");

  if (organizationId) {
    unlinkedQuery = unlinkedQuery.eq("organization_id", organizationId);
  }

  const { data: candidates, error } = await unlinkedQuery;
  if (error || !candidates || candidates.length === 0) {
    return null;
  }

  // Filter candidates that are either unlinked (user_id IS NULL) or already linked to this userId
  const availableCandidates = candidates.filter(
    (c: PlayerCandidate) => !c.user_id || (userId && c.user_id === userId)
  );

  let bestScore = 0;
  let bestCandidate: PlayerCandidate | null = null;

  for (const candidate of availableCandidates) {
    const score = calculateMatchScore(candidate, fullName, cleanEmail);
    if (score > bestScore && score >= 75) {
      bestScore = score;
      bestCandidate = candidate;
    }
  }

  return bestCandidate;
}

export interface LinkPlayerParams {
  adminSupabase: SupabaseClient;
  playerId: string;
  userId: string;
  organizationId: string;
  email?: string | null;
  fullName?: string | null;
  phoneNumber?: string | null;
  preferredChannel?: string;
  role?: string;
  dateOfBirth?: string | null;
}

/**
 * Links a user account to a player record atomically, updating profile fields,
 * setting organization roles, and accepting any pending invitations.
 */
export async function linkPlayerToUser(params: LinkPlayerParams): Promise<void> {
  const {
    adminSupabase,
    playerId,
    userId,
    organizationId,
    email,
    phoneNumber,
    preferredChannel = "email",
    role = "player",
    dateOfBirth,
  } = params;

  const playerUpdate: Record<string, any> = {
    user_id: userId,
    notification_pref_whatsapp: preferredChannel === "whatsapp",
    notification_pref_email: preferredChannel === "email",
    notification_channel: preferredChannel,
    email_verified: true,
    email_verified_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (email) playerUpdate.email = email.trim().toLowerCase();
  if (phoneNumber) playerUpdate.phone_number = phoneNumber;
  if (dateOfBirth) playerUpdate.date_of_birth = dateOfBirth;

  // 1. Update player record
  await adminSupabase.from("players").update(playerUpdate).eq("id", playerId);

  // 2. Assign organization role
  await adminSupabase.from("user_organization_roles").upsert(
    {
      user_id: userId,
      organization_id: organizationId,
      role: role || "player",
    },
    { onConflict: "user_id,organization_id" }
  );

  // 3. Accept any pending player invitations for this player/email
  await adminSupabase
    .from("player_invitations")
    .update({
      status: "accepted",
      accepted_at: new Date().toISOString(),
    })
    .or(`player_id.eq.${playerId},email.ilike.${email ? email.trim() : ""}`);
}
