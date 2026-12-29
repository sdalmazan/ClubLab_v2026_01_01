// ============================================================
// rivalAnalysisEngine.ts
// Motor de análisis en memoria para scouting del rival
// ============================================================

import { didPlayerPlay, isPlayedMatch, isSameClubName } from "./teamUtils";

export interface PlayerImpactProfile {
  name: string;
  matchesPlayed: number;
  starts: number;
  notStartedMatches: number;
  minutesOn: number;
  minutesOff: number;
  goals: number;
  decisiveGoals: number;
  gfOn: number;
  gfPer90On: number;
  gfPer90Off: number | null;
  offensiveDelta: number | null;
  gaOn: number;
  gaPer90On: number;
  gaPer90Off: number | null;
  defensiveDelta: number | null;
  netDiffOn: number;
  netPer90On: number;
  netPer90Off: number | null;
  netDelta: number | null;
  starterRecord: { w: number; d: number; l: number; ppg: number };
  nonStarterRecord: { w: number; d: number; l: number; ppg: number } | null;
  ppgDelta: number | null;
  subAppearances: number;
  subMinutes: number;
  subGoals: number;
  subNetDiff: number;
  subPointsSwing: number;
  cleanSheetMatches: number;
  eligibleFullMatches: number;
  sampleFlags: {
    lowMinutesOn: boolean;
    veryLowMinutesOn: boolean;
    lowMinutesOff: boolean;
    lowStartsSplit: boolean;
    lowSubMinutes: boolean;
    warningReason: string | null;
  };
}

export interface PlayerImpactSummary {
  minSampleMinutes: number;
  minSplitMatches: number;
  reliableMinutes: number;
  reliableSplitMatches: number;
  reliableSubMinutes: number;
  totalTeamMinutes: number;
  players: PlayerImpactProfile[];
  spotlights: {
    offensiveCatalyst: PlayerImpactProfile | null;
    defensiveAnchor: PlayerImpactProfile | null;
    resultDriver: PlayerImpactProfile | null;
    bestRevulsive: PlayerImpactProfile | null;
    topNetImpact: PlayerImpactProfile[];
  };
}

export interface RivalAnalysisResult {
  rivalName: string;
  season: string;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;

  squad: {
    irc: number; // Squad Rotation Index (average changes)
    rfo: number; // Lineup Frequency Ratio
    iji: number; // Important Players Index
    intocables: Array<{ name: string; minutes: number; percentage: number }>;
    stablePairs: {
      centrales: { players: string[]; startsTogether: number; percentage: number } | null;
      pivotes: { players: string[]; startsTogether: number; percentage: number } | null;
      delanteros: { players: string[]; startsTogether: number; percentage: number } | null;
    };
  };

  coach: {
    reactionWindow: number; // average minute of 1st sub
    benchUsage: number; // average number of subs used
    frequentSubs: Array<{ name: string; count: number }>;
    staff: {
      coach: string | null;
      assistant: string | null;
      physio: string | null;
      fitness_coach: string | null;
    } | null;
  };

  dynamics: {
    goalClusters: {
      scored: number[]; // 6 buckets
      conceded: number[]; // 6 buckets
    };
    resilienceIndex: number; // % of points won after conceding first
    comebacks: number; // trailing turned to winning
    chaosMinutes: string;
    timeLeading: {
      winning: number; // percentage of minutes
      drawing: number;
      losing: number;
    };
  };

  discipline: {
    cardsFirstHalf: number;
    cardsSecondHalf: number;
    protestRatio: number; // cards for protest / total cards
    violenceRatio: number; // cards for violence / total cards
    lanceRatio: number; // tactical/lance / total cards
  };

  attack: {
    goalscorerDistribution: {
      defenders: number;
      midfielders: number;
      forwards: number;
    };
    goalDependency: {
      top1: { name: string; goals: number; percentage: number } | null;
      top2: { name: string; goals: number; percentage: number } | null;
    };
  };

  playerImpact: PlayerImpactSummary;

  executiveReport: string;
}

export function calculateRivalAnalysis(
  rivalName: string,
  season: string,
  matches: any[],
  lineups: any[],
  events: any[],
  orgSettings: any,
  influenceRows: any[] = [],
  options?: { isOwnTeam?: boolean }
): RivalAnalysisResult {
  const cleanRivalName = rivalName.toLowerCase().trim();

  // 1. Filtrar y ordenar partidos disputados del rival
  const rivalMatches = matches
    .filter(
      (m) =>
        isPlayedMatch(m) &&
        (isSameClubName(m.home_team, rivalName) || isSameClubName(m.away_team, rivalName))
    )
    .sort((a, b) => a.matchday - b.matchday);

  // Pre-index lineups and events by match_id (O(N) instead of O(N^2))
  const lineupsByMatch = new Map<string, any[]>();
  for (const l of lineups) {
    let list = lineupsByMatch.get(l.match_id);
    if (!list) {
      list = [];
      lineupsByMatch.set(l.match_id, list);
    }
    list.push(l);
  }
  const eventsByMatch = new Map<string, any[]>();
  for (const e of events) {
    let list = eventsByMatch.get(e.match_id);
    if (!list) {
      list = [];
      eventsByMatch.set(e.match_id, list);
    }
    list.push(e);
  }

  const totalMatches = rivalMatches.length;

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;

  for (const m of rivalMatches) {
    const isHome = isSameClubName(m.home_team, rivalName);
    const tScore = Number(isHome ? m.home_score : m.away_score);
    const oScore = Number(isHome ? m.away_score : m.home_score);

    goalsFor += tScore;
    goalsAgainst += oScore;
    if (tScore > oScore) wins++;
    else if (tScore < oScore) losses++;
    else draws++;
  }
  const points = wins * 3 + draws;

  // Cargar overrides del namespace `scouting`
  const scoutingMatches = orgSettings?.scouting?.matches || {};

  // Helper para normalizar nombres
  const normalizeName = (name: string) =>
    name
      .toUpperCase()
      .replace(/[^A-ZÁÉÍÓÚÑ ]/g, "")
      .trim();

  // Helper para clasificar la posición de un jugador
  const getPlayerPositionCategory = (playerName: string, matchId: string) => {
    // 1. Mirar override de la Main DB
    const overridePos = scoutingMatches[matchId]?.overrides?.player_positions?.[playerName];
    if (overridePos) {
      const posUpper = overridePos.toUpperCase();
      if (posUpper.includes("CENTRAL") || posUpper.includes("CB") || posUpper.includes("DEFENSA")) return "DF";
      if (posUpper.includes("PIVOTE") || posUpper.includes("DM") || posUpper.includes("MEDIO") || posUpper.includes("CENTRO")) return "MF";
      if (posUpper.includes("DELANTERO") || posUpper.includes("FW") || posUpper.includes("EXTREMO") || posUpper.includes("PUNTA")) return "FW";
      return "MF";
    }

    // 2. Mirar en lineups de la base de datos de estadísticas
    const lp = (lineupsByMatch.get(matchId) || []).find(
      (l) => isSameClubName(l.team_name, rivalName) && l.player_name === playerName
    );
    if (lp?.position) {
      const posUpper = lp.position.toUpperCase();
      if (posUpper.includes("PORTERO") || posUpper.includes("GOALKEEPER")) return "GK";
      if (posUpper.includes("DEFENSA") || posUpper.includes("CB")) return "DF";
      if (posUpper.includes("CENTRO") || posUpper.includes("PIVOTE") || posUpper.includes("MF")) return "MF";
      if (posUpper.includes("DELANTERO") || posUpper.includes("FW")) return "FW";
    }

    // 3. Fallback basado en el dorsal
    const shirt = lp?.shirt_number;
    if (shirt) {
      if (shirt === 1 || shirt === 13 || shirt === 25) return "GK";
      if (shirt >= 2 && shirt <= 5) return "DF";
      if (shirt === 6 || shirt === 8 || shirt === 10 || shirt === 14 || shirt === 16) return "MF";
      if (shirt === 7 || shirt === 9 || shirt === 11 || shirt === 17 || shirt === 19 || shirt === 21) return "FW";
    }
    return "MF"; // Default
  };

  // ═══ 1. SQUAD METRICS ═══

  // Obtener onces iniciales
  const startingXIs = rivalMatches.map((m) =>
    (lineupsByMatch.get(m.id) || [])
      .filter((l) => isSameClubName(l.team_name, rivalName) && l.is_starter)
      .map((l) => l.player_name)
  );

  // IRC (Squad Rotation Index)
  let totalChanges = 0;
  let rotationPairsCount = 0;
  for (let i = 0; i < startingXIs.length - 1; i++) {
    const s1 = startingXIs[i];
    const s2 = startingXIs[i + 1];
    if (s1.length > 0 && s2.length > 0) {
      // Cuántos de s2 NO están en s1
      const changes = s2.filter((p) => !s1.includes(p)).length;
      totalChanges += changes;
      rotationPairsCount++;
    }
  }
  const irc = rotationPairsCount > 0 ? parseFloat((totalChanges / rotationPairsCount).toFixed(2)) : 0;

  // IJI (Important Players Index)
  const startsCount: Record<string, number> = {};
  for (const xi of startingXIs) {
    for (const player of xi) {
      startsCount[player] = (startsCount[player] || 0) + 1;
    }
  }
  const sortedStarters = Object.entries(startsCount).sort((a, b) => b[1] - a[1]);
  const top11Starts = sortedStarters.slice(0, 11).reduce((acc, curr) => acc + curr[1], 0);
  const totalStartsPossible = totalMatches * 11;
  const iji = totalStartsPossible > 0 ? parseFloat(((top11Starts / totalStartsPossible) * 100).toFixed(1)) : 0;

  // RFO (Lineup Frequency Ratio)
  // Contar cuántas veces se repite el once idéntico (normalizado)
  const lineupFingerprints: Record<string, number> = {};
  for (const xi of startingXIs) {
    if (xi.length === 11) {
      const fingerprint = [...xi].sort().join("|");
      lineupFingerprints[fingerprint] = (lineupFingerprints[fingerprint] || 0) + 1;
    }
  }
  const maxLineupRepetitions = Object.values(lineupFingerprints).reduce((max, val) => (val > max ? val : max), 0);
  const rfo = totalMatches > 0 ? parseFloat(((maxLineupRepetitions / totalMatches) * 100).toFixed(1)) : 0;

  // Intocables (>= 80% de minutos) — usa stat_player_match_influence.minutes_on con fallback a lineups
  const totalMinutesPossible = totalMatches * 90;
  const playerMinutes: Record<string, number> = {};
  const playedMatchIds = new Set<string>(rivalMatches.map((m) => String(m.id)));
  const ownInfluenceRows = (influenceRows || []).filter(
    (r) => playedMatchIds.has(String(r.match_id)) && isSameClubName(r.team_name, rivalName)
  );

  if (ownInfluenceRows.length > 0) {
    for (const r of ownInfluenceRows) {
      playerMinutes[r.player_name] = (playerMinutes[r.player_name] || 0) + Number(r.minutes_on || 0);
    }
  } else {
    for (const m of rivalMatches) {
      const matchLineups = (lineupsByMatch.get(m.id) || []).filter((l) =>
        isSameClubName(l.team_name, rivalName)
      );
      for (const l of matchLineups) {
        const mins =
          typeof l.minutes_on === "number"
            ? l.minutes_on
            : didPlayerPlay(l)
              ? Math.max(0, Number(l.substituted_out_min ?? 90) - Number(l.substituted_in_min ?? 0))
              : 0;
        playerMinutes[l.player_name] = (playerMinutes[l.player_name] || 0) + mins;
      }
    }
  }
  const intocables = Object.entries(playerMinutes)
    .map(([name, mins]) => ({
      name,
      minutes: mins,
      percentage: totalMinutesPossible > 0 ? parseFloat(((mins / totalMinutesPossible) * 100).toFixed(1)) : 0,
    }))
    .filter((p) => p.percentage >= 80)
    .sort((a, b) => b.minutes - a.minutes);

  // Parejas estables
  // Contar cuántas veces empiezan juntos dos jugadores del mismo sector
  const CB_starts: Record<string, number> = {};
  const DM_starts: Record<string, number> = {};
  const FW_starts: Record<string, number> = {};

  for (const m of rivalMatches) {
    const starters = (lineupsByMatch.get(m.id) || []).filter(
      (l) => isSameClubName(l.team_name, rivalName) && l.is_starter
    );

    const cbs = starters.filter((s) => getPlayerPositionCategory(s.player_name, m.id) === "DF").map((s) => s.player_name);
    const dms = starters.filter((s) => getPlayerPositionCategory(s.player_name, m.id) === "MF").map((s) => s.player_name);
    const fws = starters.filter((s) => getPlayerPositionCategory(s.player_name, m.id) === "FW").map((s) => s.player_name);

    const countPairs = (list: string[], record: Record<string, number>) => {
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const pair = [list[i], list[j]].sort().join(" & ");
          record[pair] = (record[pair] || 0) + 1;
        }
      }
    };

    countPairs(cbs, CB_starts);
    countPairs(dms, DM_starts);
    countPairs(fws, FW_starts);
  }

  const getTopPair = (record: Record<string, number>) => {
    const sorted = Object.entries(record).sort((a, b) => b[1] - a[1]);
    if (sorted.length === 0) return null;
    return {
      players: sorted[0][0].split(" & "),
      startsTogether: sorted[0][1],
      percentage: totalMatches > 0 ? parseFloat(((sorted[0][1] / totalMatches) * 100).toFixed(1)) : 0,
    };
  };

  const stablePairs = {
    centrales: getTopPair(CB_starts),
    pivotes: getTopPair(DM_starts),
    delanteros: getTopPair(FW_starts),
  };

  // ═══ 2. COACH METRICS ═══

  let firstSubMinutesSum = 0;
  let matchesWithSubs = 0;
  let totalSubsUsed = 0;
  const subInCounts: Record<string, number> = {};

  for (const m of rivalMatches) {
    const subInEvents = (eventsByMatch.get(m.id) || [])
      .filter(
        (e) =>
          isSameClubName(e.team_name, rivalName) &&
          e.event_type === "substitution_in"
      )
      .sort((a, b) => a.minute - b.minute);

    if (subInEvents.length > 0) {
      firstSubMinutesSum += subInEvents[0].minute;
      matchesWithSubs++;
    }
    totalSubsUsed += subInEvents.length;

    for (const e of subInEvents) {
      subInCounts[e.player_name] = (subInCounts[e.player_name] || 0) + 1;
    }
  }

  const reactionWindow = matchesWithSubs > 0 ? Math.round(firstSubMinutesSum / matchesWithSubs) : 0;
  const benchUsage = totalMatches > 0 ? parseFloat((totalSubsUsed / totalMatches).toFixed(1)) : 0;
  const frequentSubs = Object.entries(subInCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Obtener cuerpo técnico del partido más reciente (override -> stat_matches fallback)
  let staff: RivalAnalysisResult["coach"]["staff"] = null;
  if (rivalMatches.length > 0) {
    const latestMatch = rivalMatches[rivalMatches.length - 1];
    const isHome = isSameClubName(latestMatch.home_team, rivalName);
    const matchScouting = scoutingMatches[latestMatch.id];
    const parsedStaff = isHome
      ? matchScouting?.local_staff ?? latestMatch.local_staff
      : matchScouting?.visitor_staff ?? latestMatch.visitor_staff;

    if (parsedStaff) {
      staff = {
        coach: parsedStaff.coach || null,
        assistant: parsedStaff.assistant || null,
        physio: parsedStaff.physio || null,
        fitness_coach: parsedStaff.fitness_coach || null,
      };
    }
  }

  // ═══ 3. DYNAMICS METRICS ═══

  // Buckets de 15 minutos: 0-15, 16-30, 31-45, 46-60, 61-75, 76-90+
  const scoredClusters = [0, 0, 0, 0, 0, 0];
  const concededClusters = [0, 0, 0, 0, 0, 0];

  const getClusterIndex = (min: number) => {
    if (min <= 15) return 0;
    if (min <= 30) return 1;
    if (min <= 45) return 2;
    if (min <= 60) return 3;
    if (min <= 75) return 4;
    return 5;
  };

  let comebacks = 0;
  let gamesConcededFirst = 0;
  let pointsWonConcededFirst = 0;

  let totalWinMinutes = 0;
  let totalDrawMinutes = 0;
  let totalLoseMinutes = 0;

  // Para contar el caos (goles + tarjetas + cambios en partidos del rival)
  const clusterEventCounts = [0, 0, 0, 0, 0, 0];

  for (const m of rivalMatches) {
    const isHome = isSameClubName(m.home_team, rivalName);
    const matchEvents = [...(eventsByMatch.get(m.id) || [])].sort((a, b) => {
      if (a.minute !== b.minute) return a.minute - b.minute;
      return a.extra_time - b.extra_time;
    });

    // 1. Clusters de goles y eventos de caos
    const goalEvents = matchEvents.filter((e) =>
      ["goal", "own_goal", "penalty_goal"].includes(e.event_type)
    );
    for (const ge of goalEvents) {
      const idx = getClusterIndex(ge.minute);
      clusterEventCounts[idx]++;

      const isRivalGoal =
        (ge.team_name.toLowerCase().trim() === cleanRivalName && ge.event_type !== "own_goal") ||
        (ge.team_name.toLowerCase().trim() !== cleanRivalName && ge.event_type === "own_goal");

      if (isRivalGoal) {
        scoredClusters[idx]++;
      } else {
        concededClusters[idx]++;
      }
    }

    // Registrar cambios y tarjetas en el índice de caos
    const otherEventsForChaos = matchEvents.filter((e) =>
      ["yellow_card", "red_card", "yellow_red_card", "substitution_in"].includes(e.event_type)
    );
    for (const e of otherEventsForChaos) {
      clusterEventCounts[getClusterIndex(e.minute)]++;
    }

    // 2. Resilience y Comebacks
    let concededFirst = false;
    let rivalEverTrailing = false;
    let firstGoalDetected = false;

    for (const ge of goalEvents) {
      const scoreHome = ge.score_home_after ?? 0;
      const scoreAway = ge.score_away_after ?? 0;

      const rivalScore = isHome ? scoreHome : scoreAway;
      const oppScore = isHome ? scoreAway : scoreHome;

      if (!firstGoalDetected) {
        firstGoalDetected = true;
        const isRivalGoal =
          (ge.team_name.toLowerCase().trim() === cleanRivalName && ge.event_type !== "own_goal") ||
          (ge.team_name.toLowerCase().trim() !== cleanRivalName && ge.event_type === "own_goal");
        if (!isRivalGoal) {
          concededFirst = true;
        }
      }

      if (rivalScore < oppScore) {
        rivalEverTrailing = true;
      }
    }

    const teamScore = isHome ? m.home_score : m.away_score;
    const oppScore = isHome ? m.away_score : m.home_score;
    if (teamScore !== null && oppScore !== null) {
      const won = teamScore > oppScore;
      if (concededFirst) {
        gamesConcededFirst++;
        pointsWonConcededFirst += won ? 3 : teamScore === oppScore ? 1 : 0;
      }
      if (rivalEverTrailing && won) {
        comebacks++;
      }
    }

    // 3. Time Leading
    let currentRivalScore = 0;
    let currentOppScore = 0;
    let lastMin = 0;

    for (const ge of goalEvents) {
      const duration = ge.minute - lastMin;
      if (duration > 0) {
        if (currentRivalScore > currentOppScore) totalWinMinutes += duration;
        else if (currentRivalScore < currentOppScore) totalLoseMinutes += duration;
        else totalDrawMinutes += duration;
      }

      const isRivalGoal =
        (ge.team_name.toLowerCase().trim() === cleanRivalName && ge.event_type !== "own_goal") ||
        (ge.team_name.toLowerCase().trim() !== cleanRivalName && ge.event_type === "own_goal");

      if (isRivalGoal) {
        currentRivalScore++;
      } else {
        currentOppScore++;
      }
      lastMin = ge.minute;
    }
    // Añadir tiempo restante hasta el 90
    const remaining = 90 - lastMin;
    if (remaining > 0) {
      if (currentRivalScore > currentOppScore) totalWinMinutes += remaining;
      else if (currentRivalScore < currentOppScore) totalLoseMinutes += remaining;
      else totalDrawMinutes += remaining;
    }
  }

  const resilienceIndex = gamesConcededFirst > 0 ? parseFloat(((pointsWonConcededFirst / (gamesConcededFirst * 3)) * 100).toFixed(1)) : 0;

  const totalTimeMin = totalWinMinutes + totalDrawMinutes + totalLoseMinutes;
  const timeLeading = {
    winning: totalTimeMin > 0 ? parseFloat(((totalWinMinutes / totalTimeMin) * 100).toFixed(1)) : 0,
    drawing: totalTimeMin > 0 ? parseFloat(((totalDrawMinutes / totalTimeMin) * 100).toFixed(1)) : 0,
    losing: totalTimeMin > 0 ? parseFloat(((totalLoseMinutes / totalTimeMin) * 100).toFixed(1)) : 0,
  };

  const clusterLabels = ["0-15'", "16-30'", "31-45'", "46-60'", "61-75'", "76-90+'"];
  const maxChaosIdx = clusterEventCounts.reduce((maxIdx, val, idx, arr) => (val > arr[maxIdx] ? idx : maxIdx), 0);
  const chaosMinutes = clusterLabels[maxChaosIdx];

  // ═══ 4. DISCIPLINE METRICS ═══

  let cardsFirstHalf = 0;
  let cardsSecondHalf = 0;
  let totalCards = 0;
  let protestCards = 0;
  let violenceCards = 0;
  let lanceCards = 0;

  for (const m of rivalMatches) {
    const cardEvents = (eventsByMatch.get(m.id) || []).filter(
      (e) =>
        isSameClubName(e.team_name, rivalName) &&
        ["yellow_card", "red_card", "yellow_red_card"].includes(e.event_type)
    );

    const matchScouting = scoutingMatches[m.id];
    const cardClassifications = matchScouting?.overrides?.card_classifications || {};

    for (const card of cardEvents) {
      totalCards++;
      if (card.minute <= 45) cardsFirstHalf++;
      else cardsSecondHalf++;

      // Generar la clave única de la tarjeta: playerName-minute
      // e.g. "JORGE-48"
      const cardKey = `${card.player_name}-${card.minute}`;
      const classification = cardClassifications[cardKey] || cardClassifications[card.player_name] || null;

      if (classification === "protesta") {
        protestCards++;
      } else if (classification === "violencia") {
        violenceCards++;
      } else if (classification === "lance") {
        lanceCards++;
      } else {
        // Fallback al motivo auto-detectado en la base de datos si existe en los detalles
        const detailsLower = card.detail?.toLowerCase() || "";
        const protestKeywords = ["protestar", "protestas", "dirigirse a mí", "desconsideración", "observación"];
        const violenceKeywords = ["golpear", "empujar", "insultar", "agredir", "conducta violenta", "puño", "patada"];
        
        if (protestKeywords.some((k) => detailsLower.includes(k))) {
          protestCards++;
        } else if (violenceKeywords.some((k) => detailsLower.includes(k))) {
          violenceCards++;
        } else {
          lanceCards++;
        }
      }
    }
  }

  const protestRatio = totalCards > 0 ? parseFloat(((protestCards / totalCards) * 100).toFixed(1)) : 0;
  const violenceRatio = totalCards > 0 ? parseFloat(((violenceCards / totalCards) * 100).toFixed(1)) : 0;
  const lanceRatio = totalCards > 0 ? parseFloat(((lanceCards / totalCards) * 100).toFixed(1)) : 0;

  // ═══ 5. ATTACK METRICS ═══

  let defGoals = 0;
  let midGoals = 0;
  let fwdGoals = 0;
  const playerGoals: Record<string, number> = {};
  let totalGoalsScoredByTeam = 0;

  for (const m of rivalMatches) {
    const goals = (eventsByMatch.get(m.id) || []).filter(
      (e) =>
        isSameClubName(e.team_name, rivalName) &&
        ["goal", "penalty_goal"].includes(e.event_type)
    );

    for (const g of goals) {
      totalGoalsScoredByTeam++;
      playerGoals[g.player_name] = (playerGoals[g.player_name] || 0) + 1;

      const pos = getPlayerPositionCategory(g.player_name, m.id);
      if (pos === "DF") defGoals++;
      else if (pos === "MF") midGoals++;
      else if (pos === "FW") fwdGoals++;
    }
  }

  const sortedScorers = Object.entries(playerGoals).sort((a, b) => b[1] - a[1]);
  const goalDependency = {
    top1:
      sortedScorers.length > 0
        ? {
            name: sortedScorers[0][0],
            goals: sortedScorers[0][1],
            percentage:
              totalGoalsScoredByTeam > 0
                ? parseFloat(((sortedScorers[0][1] / totalGoalsScoredByTeam) * 100).toFixed(1))
                : 0,
          }
        : null,
    top2:
      sortedScorers.length > 1
        ? {
            name: sortedScorers[1][0],
            goals: sortedScorers[1][1],
            percentage:
              totalGoalsScoredByTeam > 0
                ? parseFloat((((sortedScorers[0][1] + sortedScorers[1][1]) / totalGoalsScoredByTeam) * 100).toFixed(1))
                : 0,
          }
        : null,
  };

  const goalscorerDistribution = {
    defenders: defGoals,
    midfielders: midGoals,
    forwards: fwdGoals,
  };

  // ═══ 6. PLAYER IMPACT ANALYTICS (OFFENSIVE, DEFENSIVE, RESULT & REVULSIVE ON/OFF) ═══
  const minSampleMinutes = totalMatches >= 6 ? 180 : 90;
  const minSplitMatches = totalMatches >= 6 ? 3 : 2;
  const reliableMinutes = totalMatches >= 8 ? 360 : totalMatches >= 5 ? 270 : 180;
  const reliableSplitMatches = totalMatches >= 8 ? 4 : 3;
  const reliableSubMinutes = 90;
  const totalTeamMinutes = totalMatches * 90;

  const matchMetaMap = new Map<
    string,
    { isHome: boolean; tScore: number; oScore: number; result: "w" | "d" | "l" }
  >();
  for (const m of rivalMatches) {
    const isHome = isSameClubName(m.home_team, rivalName);
    const tScore = Number(isHome ? m.home_score : m.away_score);
    const oScore = Number(isHome ? m.away_score : m.home_score);
    const result: "w" | "d" | "l" = tScore > oScore ? "w" : tScore < oScore ? "l" : "d";
    matchMetaMap.set(String(m.id), { isHome, tScore, oScore, result });
  }

  // Count decisive goals (goals that equalized or put team 1 goal ahead)
  const decisiveGoalsByPlayer = new Map<string, number>();
  for (const m of rivalMatches) {
    const meta = matchMetaMap.get(String(m.id));
    if (!meta) continue;
    const teamGoals = (eventsByMatch.get(m.id) || []).filter(
      (e) =>
        isSameClubName(e.team_name, rivalName) &&
        ["goal", "penalty_goal"].includes(e.event_type)
    );
    for (const g of teamGoals) {
      if (g.score_home_after === null || g.score_home_after === undefined) continue;
      if (g.score_away_after === null || g.score_away_after === undefined) continue;
      const tAfter = meta.isHome ? Number(g.score_home_after) : Number(g.score_away_after);
      const oAfter = meta.isHome ? Number(g.score_away_after) : Number(g.score_home_after);
      if (tAfter === oAfter || tAfter === oAfter + 1) {
        decisiveGoalsByPlayer.set(
          g.player_name,
          (decisiveGoalsByPlayer.get(g.player_name) || 0) + 1
        );
      }
    }
  }

  const ptsFromScore = (teamPtsScore: number, oppPtsScore: number) =>
    teamPtsScore > oppPtsScore ? 3 : teamPtsScore === oppPtsScore ? 1 : 0;

  const impactAcc = new Map<
    string,
    {
      name: string;
      matchesPlayed: number;
      starts: number;
      minutesOn: number;
      goals: number;
      gfOn: number;
      gaOn: number;
      starterMatchIds: Set<string>;
      subAppearances: number;
      subMinutes: number;
      subGoals: number;
      subNetDiff: number;
      subPointsSwing: number;
      cleanSheetMatches: number;
      eligibleFullMatches: number;
    }
  >();

  for (const r of ownInfluenceRows) {
    const name = String(r.player_name || "").trim();
    if (!name) continue;
    let acc = impactAcc.get(name);
    if (!acc) {
      acc = {
        name,
        matchesPlayed: 0,
        starts: 0,
        minutesOn: 0,
        goals: 0,
        gfOn: 0,
        gaOn: 0,
        starterMatchIds: new Set<string>(),
        subAppearances: 0,
        subMinutes: 0,
        subGoals: 0,
        subNetDiff: 0,
        subPointsSwing: 0,
        cleanSheetMatches: 0,
        eligibleFullMatches: 0,
      };
      impactAcc.set(name, acc);
    }

    const played = didPlayerPlay(r);
    const mins = Number(r.minutes_on || 0);
    const rowGoals = Number(r.goals_scored || 0) + Number(r.penalties_scored || 0);
    const gf = Number(r.goals_for_while_on || 0);
    const ga = Number(r.goals_against_while_on || 0);
    const mId = String(r.match_id);
    const meta = matchMetaMap.get(mId);

    if (played) acc.matchesPlayed += 1;
    if (r.is_starter) {
      acc.starts += 1;
      acc.starterMatchIds.add(mId);
    } else if (played) {
      acc.subAppearances += 1;
      acc.subMinutes += mins;
      acc.subGoals += rowGoals;
      acc.subNetDiff += gf - ga;
      if (
        meta &&
        r.score_home_at_entry !== null &&
        r.score_away_at_entry !== null &&
        r.score_home_at_exit !== null &&
        r.score_away_at_exit !== null
      ) {
        const entryT = meta.isHome ? Number(r.score_home_at_entry) : Number(r.score_away_at_entry);
        const entryO = meta.isHome ? Number(r.score_away_at_entry) : Number(r.score_home_at_entry);
        const exitT = meta.isHome ? Number(r.score_home_at_exit) : Number(r.score_away_at_exit);
        const exitO = meta.isHome ? Number(r.score_away_at_exit) : Number(r.score_home_at_exit);
        acc.subPointsSwing += ptsFromScore(exitT, exitO) - ptsFromScore(entryT, entryO);
      }
    }

    acc.minutesOn += mins;
    acc.goals += rowGoals;
    acc.gfOn += gf;
    acc.gaOn += ga;

    if (mins >= 45) {
      acc.eligibleFullMatches += 1;
      if (ga === 0) acc.cleanSheetMatches += 1;
    }
  }

  const round2 = (n: number) => Number(n.toFixed(2));

  const playerImpactList: PlayerImpactProfile[] = Array.from(impactAcc.values())
    .filter((a) => a.matchesPlayed > 0)
    .map((a) => {
      const minutesOff = Math.max(0, totalTeamMinutes - a.minutesOn);
      const hasOnOffSample = a.minutesOn >= minSampleMinutes && minutesOff >= minSampleMinutes;

      const gfPer90On = a.minutesOn > 0 ? round2((a.gfOn / a.minutesOn) * 90) : 0;
      const gaPer90On = a.minutesOn > 0 ? round2((a.gaOn / a.minutesOn) * 90) : 0;
      const netDiffOn = a.gfOn - a.gaOn;
      const netPer90On = a.minutesOn > 0 ? round2((netDiffOn / a.minutesOn) * 90) : 0;

      const gfOff = Math.max(0, goalsFor - a.gfOn);
      const gaOff = Math.max(0, goalsAgainst - a.gaOn);
      const gfPer90Off = hasOnOffSample ? round2((gfOff / minutesOff) * 90) : null;
      const gaPer90Off = hasOnOffSample ? round2((gaOff / minutesOff) * 90) : null;
      const netPer90Off = hasOnOffSample ? round2(((gfOff - gaOff) / minutesOff) * 90) : null;

      const offensiveDelta = gfPer90Off !== null ? round2(gfPer90On - gfPer90Off) : null;
      const defensiveDelta = gaPer90Off !== null ? round2(gaPer90Off - gaPer90On) : null;
      const netDelta = netPer90Off !== null ? round2(netPer90On - netPer90Off) : null;

      let sw = 0, sd = 0, sl = 0;
      let nw = 0, nd = 0, nl = 0;
      for (const m of rivalMatches) {
        const meta = matchMetaMap.get(String(m.id));
        if (!meta) continue;
        if (a.starterMatchIds.has(String(m.id))) {
          if (meta.result === "w") sw++;
          else if (meta.result === "d") sd++;
          else sl++;
        } else {
          if (meta.result === "w") nw++;
          else if (meta.result === "d") nd++;
          else nl++;
        }
      }
      const starterTotal = sw + sd + sl;
      const nonStarterTotal = nw + nd + nl;
      const starterPpg = starterTotal > 0 ? round2((sw * 3 + sd) / starterTotal) : 0;
      const nonStarterPpg = nonStarterTotal > 0 ? round2((nw * 3 + nd) / nonStarterTotal) : 0;
      const hasSplitSample = starterTotal >= minSplitMatches && nonStarterTotal >= minSplitMatches;

      const veryLowMinutesOn = a.minutesOn < 90;
      const lowMinutesOn = a.minutesOn < reliableMinutes;
      const lowMinutesOff = minutesOff > 0 && minutesOff < reliableMinutes;
      const lowStartsSplit =
        starterTotal < reliableSplitMatches ||
        (nonStarterTotal > 0 && nonStarterTotal < reliableSplitMatches);
      const lowSubMinutes = a.subAppearances > 0 && a.subMinutes < reliableSubMinutes;

      let warningReason: string | null = null;
      if (veryLowMinutesOn) {
        warningReason = `Solo ${a.minutesOn}' jugados: tasas por 90' muy volátiles`;
      } else if (lowMinutesOn) {
        warningReason = `Muestra reducida (${a.minutesOn}' jugados < ${reliableMinutes}' recomendados)`;
      } else if (hasOnOffSample && lowMinutesOff) {
        warningReason = `Comparativa sin él basada en pocos minutos (${minutesOff}' fuera)`;
      } else if (lowStartsSplit && starterTotal > 0 && nonStarterTotal > 0) {
        warningReason = `Bloque titular/suplente con pocos partidos (${starterTotal} tit. / ${nonStarterTotal} sin iniciar)`;
      }

      return {
        name: a.name,
        matchesPlayed: a.matchesPlayed,
        starts: a.starts,
        notStartedMatches: nonStarterTotal,
        minutesOn: a.minutesOn,
        minutesOff,
        goals: a.goals,
        decisiveGoals: decisiveGoalsByPlayer.get(a.name) || 0,
        gfOn: a.gfOn,
        gfPer90On,
        gfPer90Off,
        offensiveDelta,
        gaOn: a.gaOn,
        gaPer90On,
        gaPer90Off,
        defensiveDelta,
        netDiffOn,
        netPer90On,
        netPer90Off,
        netDelta,
        starterRecord: { w: sw, d: sd, l: sl, ppg: starterPpg },
        nonStarterRecord: nonStarterTotal > 0 ? { w: nw, d: nd, l: nl, ppg: nonStarterPpg } : null,
        ppgDelta: hasSplitSample ? round2(starterPpg - nonStarterPpg) : null,
        subAppearances: a.subAppearances,
        subMinutes: a.subMinutes,
        subGoals: a.subGoals,
        subNetDiff: a.subNetDiff,
        subPointsSwing: a.subPointsSwing,
        cleanSheetMatches: a.cleanSheetMatches,
        eligibleFullMatches: a.eligibleFullMatches,
        sampleFlags: {
          lowMinutesOn,
          veryLowMinutesOn,
          lowMinutesOff,
          lowStartsSplit,
          lowSubMinutes,
          warningReason,
        },
      };
    })
    .sort((a, b) => (b.netDelta ?? -999) - (a.netDelta ?? -999) || b.netDiffOn - a.netDiffOn || b.minutesOn - a.minutesOn);

  const offensiveCatalyst =
    [...playerImpactList]
      .filter((p) => p.offensiveDelta !== null && !p.sampleFlags.lowMinutesOn && !p.sampleFlags.lowMinutesOff)
      .sort((a, b) => (b.offensiveDelta ?? -999) - (a.offensiveDelta ?? -999) || b.goals - a.goals)[0] ||
    [...playerImpactList]
      .filter((p) => p.offensiveDelta !== null)
      .sort((a, b) => (b.offensiveDelta ?? -999) - (a.offensiveDelta ?? -999) || b.goals - a.goals)[0] ||
    null;

  const defensiveAnchor =
    [...playerImpactList]
      .filter((p) => p.defensiveDelta !== null && !p.sampleFlags.lowMinutesOn && !p.sampleFlags.lowMinutesOff)
      .sort((a, b) => (b.defensiveDelta ?? -999) - (a.defensiveDelta ?? -999) || b.cleanSheetMatches - a.cleanSheetMatches)[0] ||
    [...playerImpactList]
      .filter((p) => p.defensiveDelta !== null)
      .sort((a, b) => (b.defensiveDelta ?? -999) - (a.defensiveDelta ?? -999) || b.cleanSheetMatches - a.cleanSheetMatches)[0] ||
    null;

  const resultDriver =
    [...playerImpactList]
      .filter((p) => p.ppgDelta !== null && !p.sampleFlags.lowStartsSplit)
      .sort((a, b) => (b.ppgDelta ?? -999) - (a.ppgDelta ?? -999) || b.starts - a.starts)[0] ||
    [...playerImpactList]
      .filter((p) => p.ppgDelta !== null)
      .sort((a, b) => (b.ppgDelta ?? -999) - (a.ppgDelta ?? -999) || b.starts - a.starts)[0] ||
    null;

  const bestRevulsive =
    [...playerImpactList]
      .filter((p) => p.subAppearances >= 2 && p.subMinutes >= reliableSubMinutes)
      .sort(
        (a, b) =>
          b.subNetDiff * 2 + b.subGoals * 3 + b.subPointsSwing -
            (a.subNetDiff * 2 + a.subGoals * 3 + a.subPointsSwing) ||
          b.subGoals - a.subGoals
      )[0] ||
    [...playerImpactList]
      .filter((p) => p.subAppearances >= 2 && p.subMinutes >= 45)
      .sort(
        (a, b) =>
          b.subNetDiff * 2 + b.subGoals * 3 + b.subPointsSwing -
            (a.subNetDiff * 2 + a.subGoals * 3 + a.subPointsSwing) ||
          b.subGoals - a.subGoals
      )[0] ||
    null;

  const topNetImpact = playerImpactList.slice(0, 3);

  const playerImpact: PlayerImpactSummary = {
    minSampleMinutes,
    minSplitMatches,
    reliableMinutes,
    reliableSplitMatches,
    reliableSubMinutes,
    totalTeamMinutes,
    players: playerImpactList,
    spotlights: {
      offensiveCatalyst,
      defensiveAnchor,
      resultDriver,
      bestRevulsive,
      topNetImpact,
    },
  };

  // ═══ GENERAR INFORME TÉCNICO ═══

  const mainCoachName = staff?.coach || "Sin registrar";
  const intocablesNames = intocables.map((p) => p.name).slice(0, 3).join(", ");
  const topScorerName = goalDependency.top1?.name || "Nadie";
  const topScorerPercentage = goalDependency.top1?.percentage || 0;
  const reportTitle = options?.isOwnTeam
    ? `# Análisis Técnico de Equipo: ${rivalName}`
    : `# Informe de Scouting Rival: ${rivalName}`;
  const subjectLabel = options?.isOwnTeam ? "El equipo" : "El rival";

  const fmtSigned = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
  const impactLines: string[] = [];
  if (offensiveCatalyst && offensiveCatalyst.offensiveDelta !== null && offensiveCatalyst.gfPer90Off !== null) {
    const caveat =
      offensiveCatalyst.sampleFlags.lowMinutesOn || offensiveCatalyst.sampleFlags.lowMinutesOff
        ? ` *(muestra reducida: ${offensiveCatalyst.minutesOn}' con / ${offensiveCatalyst.minutesOff}' sin)*`
        : "";
    impactLines.push(
      `- **Catalizador ofensivo**: **${offensiveCatalyst.name}** (${offensiveCatalyst.gfPer90On.toFixed(2)} GF/90 con él vs ${offensiveCatalyst.gfPer90Off.toFixed(2)} sin él, impacto **${fmtSigned(offensiveCatalyst.offensiveDelta)} GF/90**; ${offensiveCatalyst.goals} goles${offensiveCatalyst.decisiveGoals > 0 ? `, ${offensiveCatalyst.decisiveGoals} decisivos` : ""}).${caveat}`
    );
  }
  if (defensiveAnchor && defensiveAnchor.defensiveDelta !== null && defensiveAnchor.gaPer90Off !== null) {
    const caveat =
      defensiveAnchor.sampleFlags.lowMinutesOn || defensiveAnchor.sampleFlags.lowMinutesOff
        ? ` *(muestra reducida: ${defensiveAnchor.minutesOn}' con / ${defensiveAnchor.minutesOff}' sin)*`
        : "";
    impactLines.push(
      `- **Ancla defensiva**: **${defensiveAnchor.name}** (${defensiveAnchor.gaPer90On.toFixed(2)} GC/90 con él vs ${defensiveAnchor.gaPer90Off.toFixed(2)} sin él; encaja **${fmtSigned(defensiveAnchor.defensiveDelta)} GC/90 menos**).${caveat}`
    );
  }
  if (resultDriver && resultDriver.ppgDelta !== null && resultDriver.nonStarterRecord) {
    const caveat = resultDriver.sampleFlags.lowStartsSplit
      ? ` *(muestra reducida: ${resultDriver.starts} tit. / ${resultDriver.notStartedMatches} sin iniciar)*`
      : "";
    impactLines.push(
      `- **Impacto en resultados**: **${resultDriver.name}** suma **${resultDriver.starterRecord.ppg.toFixed(2)} pts/p** como titular (${resultDriver.starterRecord.w}V-${resultDriver.starterRecord.d}E-${resultDriver.starterRecord.l}D) frente a **${resultDriver.nonStarterRecord.ppg.toFixed(2)} pts/p** sin salir de inicio (**${fmtSigned(resultDriver.ppgDelta)} pts/p**).${caveat}`
    );
  }
  if (bestRevulsive) {
    const caveat = bestRevulsive.sampleFlags.lowSubMinutes
      ? ` *(muestra reducida: ${bestRevulsive.subMinutes}' como suplente)*`
      : "";
    impactLines.push(
      `- **Mejor revulsivo**: **${bestRevulsive.name}** (${bestRevulsive.subAppearances} entradas, ${bestRevulsive.subMinutes}', diferencial **${bestRevulsive.subNetDiff > 0 ? "+" : ""}${bestRevulsive.subNetDiff}**, ${bestRevulsive.subGoals} goles desde el banquillo, swing de **${bestRevulsive.subPointsSwing > 0 ? "+" : ""}${bestRevulsive.subPointsSwing} pts**).${caveat}`
    );
  }
  const impactSection =
    impactLines.length > 0
      ? `\n\n## Impacto Individual Determinante\n${impactLines.join("\n")}`
      : "";

  const executiveReport = `
${reportTitle}
**Temporada:** ${season} | **Partidos analizados:** ${totalMatches}

## Resumen de Rendimiento
${subjectLabel} ha disputado **${totalMatches} partidos** cosechando **${wins} victorias**, **${draws} empates** y **${losses} derrotas** (${points} puntos). Ha marcado **${goalsFor} goles** (${(goalsFor / (totalMatches || 1)).toFixed(1)} por partido) y encajado **${goalsAgainst}** (${(goalsAgainst / (totalMatches || 1)).toFixed(1)} por partido).
El entrenador principal registrado es **${mainCoachName}**.${impactSection}

## Análisis Táctico y Gestión de Plantilla
- **Rotación y Continuidad**: Presenta un índice de rotación (IRC) de **${irc} cambios** en el once inicial por jornada. El índice IJI de jerarquía es del **${iji}%**, lo que indica que ${iji > 75 ? "tiene un bloque muy definido y confía principalmente en los titulares habituales" : "realiza rotaciones regulares y tiene una plantilla muy repartida"}.
- **Jugadores Intocables**: Los jugadores que acumulan más carga de minutos son: ${intocablesNames || "ninguno destaca por encima del 80%"}.
- **Parejas Estables**:
  - Centrales habituales: ${stablePairs.centrales ? `${stablePairs.centrales.players.join(" y ")} (${stablePairs.centrales.percentage}% de coincidencia)` : "No se detecta pareja estable"}.
  - Pareja de mediocampo: ${stablePairs.pivotes ? `${stablePairs.pivotes.players.join(" y ")} (${stablePairs.pivotes.percentage}% de coincidencia)` : "No se detecta pareja estable"}.
  - Pareja de delantera: ${stablePairs.delanteros ? `${stablePairs.delanteros.players.join(" y ")} (${stablePairs.delanteros.percentage}% de coincidencia)` : "No se detecta pareja estable"}.

## Dinámica del Entrenador (Reacción)
- La **ventana media de reacción** del entrenador para su primer cambio se sitúa en el minuto **${reactionWindow}'**.
- Suele utilizar una media de **${benchUsage} cambios** de los disponibles por encuentro.
- Los revulsivos habituales que entran desde el banquillo son: ${frequentSubs.map((s) => `${s.name} (${s.count} veces)`).join(", ") || "Ninguno destacado"}.

## Dinámicas de Partido
- **Tiempos de Juego**: El equipo pasa el **${timeLeading.winning}%** de los minutos ganando, el **${timeLeading.drawing}%** empatando y el **${timeLeading.losing}%** perdiendo.
- **Resiliencia e Impacto**: Tiene un índice de resiliencia del **${resilienceIndex}%** (puntos sumados tras encajar el primer gol). Ha conseguido **${comebacks} remontadas** en lo que va de temporada.
- **Minutos de Caos**: Los picos de mayor actividad y de incidencias se agrupan en el tramo de los **${chaosMinutes}**.

## Comportamiento y Disciplina
- El equipo recibe más tarjetas en la **${cardsSecondHalf > cardsFirstHalf ? "Segunda mitad" : "Primera mitad"}** (Primera Parte: ${cardsFirstHalf} | Segunda Parte: ${cardsSecondHalf}).
- **Perfil de Tarjetas**:
  - Ratio de Protestas: **${protestRatio}%** de las amonestaciones totales.
  - Conducta Violenta: **${violenceRatio}%** no vinculada al lance de juego.
  - Lances y Faltas Tácticas: **${lanceRatio}%**.

## Aspecto Ofensivo
- **Distribución del Gol**: Delanteros (${goalscorerDistribution.forwards}), Mediocampistas (${goalscorerDistribution.midfielders}), Defensas (${goalscorerDistribution.defenders}).
- **Dependencia**: Dependencia de gol del **${topScorerPercentage}%** en su máximo realizador (**${topScorerName}**).
`.trim();

  return {
    rivalName,
    season,
    matchesPlayed: totalMatches,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    points,
    squad: {
      irc,
      rfo,
      iji,
      intocables,
      stablePairs,
    },
    coach: {
      reactionWindow,
      benchUsage,
      frequentSubs,
      staff,
    },
    dynamics: {
      goalClusters: {
        scored: scoredClusters,
        conceded: concededClusters,
      },
      resilienceIndex,
      comebacks,
      chaosMinutes,
      timeLeading,
    },
    discipline: {
      cardsFirstHalf,
      cardsSecondHalf,
      protestRatio,
      violenceRatio,
      lanceRatio,
    },
    attack: {
      goalscorerDistribution,
      goalDependency,
    },
    playerImpact,
    executiveReport,
  };
}
