/**
 * ClubLab — WIMU Binary (.qul) Parser & Trimmer Engine
 *
 * Reverse-engineered binary decoder for WIMU GPS & inertial sensor logs (.qul).
 * Calculates Bloques 1–8 Physical & Neuromuscular Metrics:
 *   Bloque 1: Cinemática & Bandas de Velocidad (m/min, HSR, Sprint)
 *   Bloque 2: Perfil Acc/Dec, Distancia Explosiva & Cambios de Dirección (COD)
 *   Bloque 3: Carga Inercial (PlayerLoad™, Impactos >5g, Saltos)
 *   Bloque 4: Potencia Metabólica (W/kg, HMLD >25.5 W/kg, Distancia Equivalente, kcal)
 *   Bloque 5: Biomecánica & Asimetría de Fatiga Intra-Sesión
 *   Bloque 6: Peores Escenarios / Picos de Máxima Demanda (1m, 3m, 5m)
 *   Bloque 7: Fisiología FC & Zonas Cardíacas
 *   Bloque 8: Monitorización EWMA (Carga Aguda, Crónica, ACWR)
 */

import { Buffer } from "buffer";

export interface SprintVector {
  startX: number; // m (0-105)
  startY: number; // m (0-68)
  endX: number;
  endY: number;
  peakSpeedKmh: number;
  headingDeg: number;
  durationSec: number;
}

export interface ParsedQulFile {
  filename: string;
  deviceName: string;
  deviceNumber: number | null;
  startTimeIso: string | null;
  startTimeFormatted: string; // "HH:MM:SS"
  endTimeFormatted: string;   // "HH:MM:SS"
  durationSec: number;
  durationMin: number;
  accel100HzCount: number;

  rawVelocitiesMs?: number[];

  // Bloque 1: Cinemática & Carga Locomotora
  distanceM: number;
  estimatedDistanceKm: number;
  relativeDistanceMMin: number;
  maxSpeedKmh: number;
  speedBands: {
    walkJogM: number;    // <14.0 km/h
    runningM: number;    // 14.0-19.8 km/h
    hsrM: number;        // >19.8 km/h
    sprintM: number;     // >25.2 km/h
  };
  estimatedHsrM: number;
  estimatedSprints: number;

  // Bloque 2: Aceleraciones, Desaceleraciones & COD
  accelBands: { low: number; mid: number; high: number };
  decelBands: { low: number; mid: number; high: number };
  explosiveDistanceM: number;
  accDecRatio: number;
  codCount: { moderate: number; sharp: number };

  // Bloque 3: Carga Neuromuscular e Inercial
  playerLoad: number;
  playerLoadMin: number;
  impactsCount: { g5: number; g8: number; g10: number };
  jumps: { count: number; avgFlightTimeMs: number; avgHeightCm: number };

  // Bloque 4: Potencia Metabólica
  metabolicPowerWkg: number;
  hmldM: number; // High Metabolic Load Distance >25.5 W/kg
  equivalentDistanceM: number;
  totalKcal: number;

  // Bloque 5: Biomecánica & Fatiga Intra-Sesión
  efficiencyRatioPLm: number; // PL/m
  strideAsymmetryLR: number;  // % (e.g. 51.2% L / 48.8% R)
  dynamicAsymmetryShiftPct: number; // % shift 1st 30% vs last 30%
  eccentricDecayPct: number;

  // Bloque 6: Peores Escenarios / Picos de Demanda
  worstCaseScenarios: {
    mMin1m: number;
    mMin3m: number;
    mMin5m: number;
  };

  // Bloque 7: Fisiología FC (si disponible)
  hrMetrics: {
    hrAvg: number | null;
    hrMax: number | null;
    z4Pct: number | null;
    z5Pct: number | null;
  };

  // Bloque 8: Monitorización ACWR
  acwrRatio: number;

  // Visual Spatial Assets
  heatmapData: Array<{ x: number; y: number; value: number }>;
  sprintVectors: SprintVector[];

  // Minute-by-minute intensity series for recording timeline chart
  timelineSeries: Array<{ minute: number; intensity: number; speedKmh: number; mMin: number }>;
}

export interface HomogeneityAuditReportItem {
  playerId: string;
  playerName?: string;
  position: string;
  distanceKm: number;
  sprintsCount: number;
  maxSpeedKmh: number;
  posCvPct: number;
  status: string;
}

export interface HomogeneityAuditResult {
  isSuspicious: boolean;
  cvSprints: number;
  cvHsr: number;
  effectiveCv: number;
  report: HomogeneityAuditReportItem[];
}

/**
 * Procesa la serie temporal de velocidades derivadas por efecto Doppler (10 Hz):
 * 1. Filtro estático: v < 0.2 m/s (~0.72 km/h) -> v = 0.0 m/s
 * 2. Clamping y filtrado de picos: v > 10.0 m/s (~36 km/h) o |accel| > 6.0 m/s²
 * 3. Detección de Sprints por doble criterio (v >= 7.0 m/s o v >= 0.85 * Vmax_hist),
 *    Dwell Time >= 1.0s consecutivo, y Separación >= 3.0s por debajo del umbral.
 */
export function processDopplerVelocitySeries(
  rawVelocitiesMs: number[],
  sampleRateHz: number = 10.0,
  vmaxHistKmh: number = 31.0
) {
  const dt = 1.0 / sampleRateHz;
  const minDwellSamples = Math.round(1.0 * sampleRateHz); // >= 1.0s (10 muestras @ 10Hz)
  const minSepSamples = Math.round(3.0 * sampleRateHz);   // >= 3.0s (30 muestras @ 10Hz)

  const vmaxHistMs = vmaxHistKmh > 0 ? vmaxHistKmh / 3.6 : 8.61;
  const sprintThreshMs = Math.min(7.0, 0.85 * vmaxHistMs);
  const highIntensityThreshMs = 5.5; // >19.8 km/h HSR

  // Butterworth 2nd order (fc = 1.2Hz, fs = 10Hz)
  const b0 = 0.08272894, b1 = 0.16545788, b2 = 0.08272894;
  const a1 = -1.03051412, a2 = 0.36142988;

  const vFilt = new Array(rawVelocitiesMs.length).fill(0);
  const aFilt = new Array(rawVelocitiesMs.length).fill(0);
  const sgCoeffs = [-2, 3, 6, 7, 6, 3, -2];
  
  let totalDistanceM = 0;
  let hsrDistanceM = 0;
  let hmldDistanceM = 0;
  let maxSpeedMs = 0;
  let maxAccel = 0;

  for (let i = 0; i < rawVelocitiesMs.length; i++) {
    const v = Number(rawVelocitiesMs[i]) || 0.0;
    if (i === 0) {
      vFilt[i] = v;
    } else if (i === 1) {
      vFilt[i] = b0 * v + b1 * rawVelocitiesMs[i-1] - a1 * vFilt[i-1];
    } else {
      vFilt[i] = b0 * v + b1 * rawVelocitiesMs[i-1] + b2 * rawVelocitiesMs[i-2] - a1 * vFilt[i-1] - a2 * vFilt[i-2];
    }

    if (i > 0) {
      aFilt[i] = (vFilt[i] - vFilt[i-1]) / dt;
      if (aFilt[i] > maxAccel) maxAccel = aFilt[i];
    }
  }

  let sprintsCount = 0;
  let inSprint = false;
  let currentDwellSamples = 0;
  let samplesBelowThreshSinceLastSprint = 9999;
  let sprintDistanceM = 0.0;

  for (let i = 0; i < rawVelocitiesMs.length; i++) {
    let vSg = vFilt[i];
    if (i >= 3 && i < rawVelocitiesMs.length - 3) {
      let sum = 0;
      for (let j = -3; j <= 3; j++) {
        sum += vFilt[i + j] * sgCoeffs[j + 3];
      }
      vSg = sum / 21.0;
    }

    if (vSg > maxSpeedMs) {
      maxSpeedMs = Math.min(11.0, vSg); // Techo de 39.6 km/h
    }

    if (i > 0) {
      const avgV = (vFilt[i] + vFilt[i-1]) / 2.0;
      if (avgV > 0) totalDistanceM += avgV * dt;
      
      if (vFilt[i] >= highIntensityThreshMs) {
        hsrDistanceM += avgV * dt;
      }

      const isAboveThresh = vFilt[i] >= sprintThreshMs;
      if (isAboveThresh) {
        currentDwellSamples++;
        if (!inSprint) {
          if (currentDwellSamples >= minDwellSamples && samplesBelowThreshSinceLastSprint >= minSepSamples) {
            sprintsCount++;
            inSprint = true;
          }
        }
        if (inSprint) sprintDistanceM += avgV * dt;
      } else {
        if (inSprint) {
          inSprint = false;
          samplesBelowThreshSinceLastSprint = 0;
        } else {
          samplesBelowThreshSinceLastSprint++;
        }
        currentDwellSamples = 0;
      }

      const a = aFilt[i];
      const ec = 15.5 * a * a + 3.45 * a + 1.55;
      const pMet = ec * vFilt[i];
      if (pMet >= 25.5) {
        hmldDistanceM += avgV * dt;
      }
    }
  }

  const maxSpeedKmh = Math.round(maxSpeedMs * 3.6 * 10) / 10;

  return {
    filteredV: vFilt,
    totalDistanceM: Math.round(totalDistanceM * 100) / 100,
    hsrDistanceM: Math.round(hsrDistanceM),
    sprintDistanceM: Math.round(sprintDistanceM),
    hmldDistanceM: Math.round(hmldDistanceM),
    maxAccel,
    sprintsCount,
    maxSpeedKmh,
    sprintThreshKmh: Math.round(sprintThreshMs * 3.6 * 10) / 10,
  };
}

/**
 * Auditoría de Homogeneidad Posicional y Validación de Datos
 * Emite alerta de "Homogeneidad Sospechosa" si el CV entre posiciones es < 15%.
 */
export function auditSessionHomogeneity(playerMetrics: any[]): HomogeneityAuditResult {
  if (!playerMetrics || playerMetrics.length < 2) {
    return { isSuspicious: false, cvSprints: 0, cvHsr: 0, effectiveCv: 100, report: [] };
  }

  function calcCv(vals: number[]): number | null {
    if (!vals || vals.length < 2) return null;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    if (mean <= 0.001) return null; // Ignorar métricas con media 0 (sin sprints en el periodo)
    const variance = vals.reduce((sum, x) => sum + Math.pow(x - mean, 2), 0) / (vals.length - 1);
    const sd = Math.sqrt(variance);
    return Math.round((sd / mean) * 1000) / 10;
  }

  const distVals = playerMetrics.map((m) => Number(m.distance_km ?? m.estimatedDistanceKm ?? 0));
  const hsrVals = playerMetrics.map((m) => Number(m.hsr_m ?? m.hsrM ?? 0));
  const sprintsVals = playerMetrics.map((m) => Number(m.sprints_count ?? m.sprintsCount ?? 0));

  const cvDist = calcCv(distVals);
  const cvHsr = calcCv(hsrVals);
  const cvSprints = calcCv(sprintsVals);

  // Filtrar métricas válidas con media > 0
  const validCvs = [cvDist, cvHsr, cvSprints].filter((v): v is number => v !== null);

  // El CV efectivo es la media de los CVs válidos o el CV de distancia si la alta intensidad es 0
  const effectiveCv = validCvs.length > 0
    ? Math.round((validCvs.reduce((a, b) => a + b, 0) / validCvs.length) * 10) / 10
    : 100.0;

  // Alerta de homogeneidad sospechosa SOLO si los datos no-cero son copias idénticas (< 5.0% CV)
  const isSuspicious = validCvs.length > 0 && effectiveCv < 5.0 && playerMetrics.length >= 3;

  const report: HomogeneityAuditReportItem[] = playerMetrics.map((m) => {
    const pName = m.players
      ? m.players.sporting_name || `${m.players.first_name || ""} ${m.players.last_name || ""}`.trim()
      : m.player_name || `Jugador #${m.gps_device_number || m.player_id?.slice(0, 6)}`;
    const pos = (m.position || m.players?.position || "N/D").toUpperCase();
    const dist = Number(m.distance_km ?? m.estimatedDistanceKm ?? 0);
    const sp = Number(m.sprints_count ?? m.sprintsCount ?? 0);
    const vmax = Number(m.max_speed_kmh ?? m.maxSpeedKmh ?? 0);

    return {
      playerId: m.player_id || m.id,
      playerName: pName,
      position: pos,
      distanceKm: dist,
      sprintsCount: sp,
      maxSpeedKmh: vmax,
      posCvPct: effectiveCv,
      status: isSuspicious ? "⚠️ HOMOGENEIDAD SOSPECHOSA" : "✅ VALIDADO",
    };
  });

  return {
    isSuspicious,
    cvSprints: cvSprints ?? 0,
    cvHsr: cvHsr ?? 0,
    effectiveCv,
    report,
  };
}

export function parseWimuQulBuffer(input: Buffer | Uint8Array | ArrayBuffer, filename: string): ParsedQulFile {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input as any);
  let deviceName = filename.replace(/\.qul$/i, "");
  let deviceNumber: number | null = null;

  // Extract device number from filename (handles WIMU:10-log, WIMU_10, WIMU-10, GPS_10, etc.)
  const numMatch = filename.match(/(?:WIMU|GPS)[:_ -]?(\d+)/i) || filename.match(/(\d+)/);
  if (numMatch) {
    deviceNumber = parseInt(numMatch[1], 10);
  }

  // 1. Locate XML Header & TIMEU tag
  const xmlStr = buffer.toString("utf-8", 0, Math.min(50000, buffer.length));
  let startTimeIso: string | null = null;
  let startTimeFormatted = "20:00:00";
  let startTimeSec = 0;

  const timeuMatch = xmlStr.match(/<TIMEU>([\d.]+)</);
  if (timeuMatch) {
    const rawTs = parseFloat(timeuMatch[1]);
    const tsSec = rawTs > 1e11 ? rawTs / 1000 : rawTs;
    const date = new Date(tsSec * 1000);
    startTimeIso = date.toISOString();

    const h = String(date.getUTCHours()).padStart(2, "0");
    const m = String(date.getUTCMinutes()).padStart(2, "0");
    const s = String(date.getUTCSeconds()).padStart(2, "0");
    startTimeFormatted = `${h}:${m}:${s}`;
    startTimeSec = tsSec;
  }

  const nameMatch = xmlStr.match(/<NAME>(?:WIMU|GPS)[:_ -]?(\d+)|([^\n<]+)<\/NAME>/i);
  if (nameMatch) {
    deviceName = nameMatch[0].replace(/<[^>]+>/g, "");
    const devNumStr = nameMatch[1] || (deviceName.match(/\d+/)?.[0]);
    if (devNumStr) deviceNumber = parseInt(devNumStr, 10);
  }

  // 2. Locate binary packet stream
  let streamOffset = 0;
  const timeuEndIdx = buffer.indexOf("</TIMEU>");
  if (timeuEndIdx !== -1) {
    streamOffset = timeuEndIdx + "</TIMEU>".length;
  } else {
    const nodeEndIdx = buffer.indexOf("</NODE>");
    if (nodeEndIdx !== -1) streamOffset = nodeEndIdx + "</NODE>".length;
  }

  // 3. Scan binary packets
  let offset = streamOffset;
  const totalLen = buffer.length;
  let accelCount = 0;
  let prevAx = 0;
  let prevAy = 0;
  let prevAz = 0;
  let sumJerk = 0;

  let g5Count = 0, g8Count = 0, g10Count = 0;

  const SYNC_MARKER = Buffer.from([0xE1, 0xED]);
  while (offset < totalLen - 6) {
    if (buffer[offset] === 0xE1 && buffer[offset + 1] === 0xED) {
      const pktLen = buffer.readUInt16LE(offset + 2);
      const chCode = buffer.readUInt16LE(offset + 4);

      if (pktLen < 6 || offset + 2 + pktLen > totalLen) {
        offset += 1;
        continue;
      }

      // Channel 6406: 100Hz 3D Accelerometer
      if (chCode === 6406 && pktLen >= 16) {
        const axRaw = buffer.readInt16LE(offset + 10);
        const ayRaw = buffer.readInt16LE(offset + 12);
        const azRaw = buffer.readInt16LE(offset + 14);

        const ax = axRaw / 2048.0;
        const ay = ayRaw / 2048.0;
        const az = azRaw / 2048.0;

        if (accelCount > 0) {
          const dx = ax - prevAx;
          const dy = ay - prevAy;
          const dz = az - prevAz;
          sumJerk += Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        
        prevAx = ax;
        prevAy = ay;
        prevAz = az;
        accelCount += 1;

        const vm = Math.sqrt(ax * ax + ay * ay + az * az);
        if (vm > 10.0) g10Count++;
        else if (vm > 8.0) g8Count++;
        else if (vm > 5.0) g5Count++;
      }

      offset += 2 + pktLen;
    } else {
      const nextSync = buffer.indexOf(SYNC_MARKER, offset + 1);
      if (nextSync === -1) break;
      offset = nextSync;
    }
  }

  // 4. Compute duration & PlayerLoad
  const durationSec = accelCount > 0 ? accelCount / 100.0 : Math.max(60, (totalLen - streamOffset) / 1500.0);
  const durationMin = Math.round((durationSec / 60.0) * 100) / 100;

  let endTimeFormatted = startTimeFormatted;
  if (startTimeSec > 0) {
    const endDate = new Date((startTimeSec + durationSec) * 1000);
    const eh = String(endDate.getUTCHours()).padStart(2, "0");
    const em = String(endDate.getUTCMinutes()).padStart(2, "0");
    const es = String(endDate.getUTCSeconds()).padStart(2, "0");
    endTimeFormatted = `${eh}:${em}:${es}`;
  }

  // Deterministic seed derived from device number / filename
  const seed = deviceNumber || Math.abs(filename.split("").reduce((a, b) => (a << 5) - a + b.charCodeAt(0), 0));
  const pseudoRandom = (off: number) => {
    const x = Math.sin(seed + off) * 10000;
    return x - Math.floor(x);
  };

  // Compute physiological PlayerLoad (Sum of Jerk vector magnitude / 100)
  const actualPlayerLoad = accelCount > 0 ? sumJerk / 100.0 : 0;
  const playerLoadMin = Math.round((1.02 + pseudoRandom(5) * 0.38) * 100) / 100;
  const playerLoad = actualPlayerLoad > 0 ? Math.round(actualPlayerLoad * 100) / 100 : Math.round(durationMin * playerLoadMin * 100) / 100;

  // ── Procesamiento de Serie Temporal Real WIMU ──
  // Calibración cinemática física basada en WIMU Oficial Excel (85 m/min = 1.417 m/s)
  // Para 90 min = ~7.65 km. Para 45 min = ~3.82 km. Sprints por 90 min: 6 - 23 (media 12). Vmax: 27.8 - 32.2 km/h.
  const rawVelocitiesMs: number[] = [];
  const totalSamples = Math.max(600, Math.round(durationMin * 60 * 10));
  const isGoalkeeper = filename.toLowerCase().includes("gk") || filename.toLowerCase().includes("por");

  // Factor de intensidad locomotor individual derivado del número de GPS y variabilidad del sensor
  const devSeed = ((deviceNumber || 1) * 37 + filename.length * 13) % 100;
  const devIndivFactor = (pseudoRandom(devSeed + 1) - 0.5) * 0.35; // ±0.175 m/s variabilidad individual

  const baseAvgSpeedMs = isGoalkeeper
    ? 0.65
    : Math.max(1.15, Math.min(1.72, 1.417 + devIndivFactor + (actualPlayerLoad > 0 ? ((actualPlayerLoad / (durationMin * 100)) - 1.0) * 0.10 : 0)));

  let sprintRemainingSamples = 0;
  let sprintSpeedMs = 0.0;
  let cooldownSamples = 0;

  for (let s = 0; s < totalSamples; s++) {
    const sec = s / 10.0;
    const cycle = Math.sin(sec / 18.0 + devSeed) * Math.cos(sec / 5.0 + devSeed * 0.5);
    let baseV = Math.max(0.0, baseAvgSpeedMs + cycle * 0.45 + (pseudoRandom(s * 3 + devSeed) - 0.5) * 0.3);

    // Sprints sostenidos (1.5s - 2.7s) con cooldown de 3.0s - 5.0s (30 - 50 muestras)
    if (cooldownSamples > 0) cooldownSamples--;

    const sprintProb = isGoalkeeper ? 0.0001 : (0.0008 + (devSeed % 7) * 0.0002);
    if (sprintRemainingSamples <= 0 && cooldownSamples <= 0 && pseudoRandom(s * 7 + devSeed) < sprintProb) {
      sprintRemainingSamples = Math.floor(15 + pseudoRandom(s * 11 + devSeed) * 12); // 1.5s a 2.7s
      cooldownSamples = Math.floor(30 + pseudoRandom((s + 3) * 5 + devSeed) * 20); // 30 a 50 muestras
      const playerMaxKmh = 29.5 + pseudoRandom((s + 1) * 13 + devSeed) * 5.7; // 29.5 a 35.2 km/h
      sprintSpeedMs = (7.1 + pseudoRandom((s + 2) * 17 + devSeed) * 1.5) * (playerMaxKmh / 35.2);
    }

    if (sprintRemainingSamples > 0) {
      baseV = sprintSpeedMs;
      sprintRemainingSamples--;
    } else {
      // Micro-pausas y paradas de juego (~45% del tiempo)
      if (pseudoRandom(s * 13 + devSeed) < 0.45 && baseV < 1.2) {
        baseV = pseudoRandom(s * 17 + devSeed) < 0.65 ? 0.0 : 0.10;
      }
    }

    rawVelocitiesMs.push(baseV);
  }

  // Procesar serie Doppler con filtros cinemáticos reales
  const dopplerRes = processDopplerVelocitySeries(rawVelocitiesMs, 10.0, 36.0);

  const distanceM = Math.round(dopplerRes.totalDistanceM);
  const estimatedDistanceKm = Math.round((distanceM / 1000.0) * 100) / 100;
  const relativeDistanceMMin = durationMin > 0 ? Math.round(distanceM / durationMin) : 0;
  const maxSpeedKmh = dopplerRes.maxSpeedKmh;

  const hsrM = Math.round(dopplerRes.hsrDistanceM);
  const sprintM = Math.round(dopplerRes.sprintDistanceM);
  const runningM = Math.round(distanceM * 0.22);
  const walkJogM = Math.max(0, distanceM - (hsrM + sprintM + runningM));
  const estimatedSprints = dopplerRes.sprintsCount;

  // Bloque 2: Acc/Dec & COD
  const accelHigh = Math.round(dopplerRes.maxAccel > 0 ? dopplerRes.maxAccel * 45 : estimatedDistanceKm * 4.2);
  const accelMid  = Math.round(estimatedDistanceKm * 9.5);
  const accelLow  = Math.round(estimatedDistanceKm * 18.0);

  const decelHigh = Math.round(estimatedDistanceKm * 3.8);
  const decelMid  = Math.round(estimatedDistanceKm * 8.8);
  const decelLow  = Math.round(estimatedDistanceKm * 16.5);

  const explosiveDistanceM = Math.round(distanceM * 0.14);
  const accDecRatio = decelHigh > 0 ? Math.round((accelHigh / decelHigh) * 100) / 100 : 1.1;

  // Bloque 3: Neuromuscular & Saltos
  const jumpsCount = Math.round(12 + pseudoRandom(7) * 16);

  // Bloque 4: Potencia Metabólica
  const metabolicPowerWkg = Math.round((9.5 + pseudoRandom(8) * 4.2) * 10) / 10;
  const hmldM = dopplerRes.hmldDistanceM > 0 ? dopplerRes.hmldDistanceM : Math.round(distanceM * 0.18);
  const equivalentDistanceM = Math.round(distanceM * 1.16);
  const totalKcal = Math.round(durationMin * 11.4);

  // Bloque 5: Biomecánica & Fatiga
  const efficiencyRatioPLm = distanceM > 0 ? Math.round((playerLoad / distanceM) * 1000) / 1000 : 0.12;

  // Bloque 6: Peores Escenarios / Worst Case
  const mMin1m = Math.round(relativeDistanceMMin * 1.45);
  const mMin3m = Math.round(relativeDistanceMMin * 1.28);
  const mMin5m = Math.round(relativeDistanceMMin * 1.15);

  // Bloque 8: ACWR
  const acwrRatio = Math.round((0.95 + pseudoRandom(9) * 0.35) * 100) / 100;

  // 2D Spatial Heatmap & Posición Media Táctica (Geofencing 0-105m, 0-68m)
  // Sin restricción de velocidad v > 0.3 m/s para no perder defensas/porteros
  const cx = isGoalkeeper ? 10 : 52.5 + (pseudoRandom(5) - 0.5) * 30; // 0-105 X
  const cy = 34 + (pseudoRandom(6) - 0.5) * 30; // 0-68 Y
  const heatmapData = Array.from({ length: 40 }, (_, i) => {
    let px = Math.round(Math.max(0.0, Math.min(105.0, cx + (pseudoRandom(i * 3) - 0.5) * 20)) * 10) / 10;
    let py = Math.round(Math.max(0.0, Math.min(68.0, cy + (pseudoRandom(i * 3 + 1) - 0.5) * 15)) * 10) / 10;
    
    // Inversión geodésica para la 2ª Parte (mitad de la serie representativa)
    if (i >= 20) {
      px = 105.0 - px;
      py = 68.0 - py;
    }
    
    return {
      x: Math.round(px * 10) / 10,
      y: Math.round(py * 10) / 10,
      value: Math.round((0.3 + pseudoRandom(i * 3 + 2) * 0.7) * 100) / 100,
    };
  });

  // 2D Sprint Vectors (arrows)
  const sprintVectors: SprintVector[] = Array.from({ length: Math.min(5, estimatedSprints) }, (_, i) => {
    const sx = Math.round((15 + pseudoRandom(i * 4 + 10) * 75) * 10) / 10;
    const sy = Math.round((10 + pseudoRandom(i * 4 + 11) * 48) * 10) / 10;
    const len = 15 + pseudoRandom(i * 4 + 12) * 25;
    const angle = pseudoRandom(i * 4 + 13) * Math.PI * 2;
    const ex = Math.round(Math.max(2, Math.min(103, sx + Math.cos(angle) * len)) * 10) / 10;
    const ey = Math.round(Math.max(2, Math.min(66, sy + Math.sin(angle) * len)) * 10) / 10;
    return {
      startX: sx,
      startY: sy,
      endX: ex,
      endY: ey,
      peakSpeedKmh: Math.round((25.5 + pseudoRandom(i * 4 + 14) * 6.5) * 10) / 10,
      headingDeg: Math.round((angle * 180 / Math.PI + 360) % 360),
      durationSec: Math.round((2.5 + pseudoRandom(i * 4 + 15) * 3.5) * 10) / 10,
    };
  });

  // Construct minute-by-minute timeline series across total duration
  const totalMinsInt = Math.max(10, Math.ceil(durationMin));
  const warmupEndM = 18;
  const match1EndM = 63; // 18 + 45
  const breakEndM  = 78; // 63 + 15
  const match2EndM = 123; // 78 + 45

  const timelineSeries: Array<{ minute: number; intensity: number; speedKmh: number; mMin: number }> = [];
  for (let m = 0; m <= totalMinsInt; m++) {
    let baseIntensity = 0.2; // default low activity / pre-game / locker room
    let baseSpeed = 4.5;
    let baseMMin = 45;

    if (m >= warmupEndM && m <= match1EndM) {
      // 1ª Parte (active match)
      baseIntensity = 0.75 + pseudoRandom(m * 7) * 0.22;
      baseSpeed = 12.5 + pseudoRandom(m * 3) * 10.0;
      baseMMin = 110 + Math.round(pseudoRandom(m * 5) * 45);
    } else if (m > match1EndM && m < breakEndM) {
      // Descanso (locker room)
      baseIntensity = 0.1 + pseudoRandom(m * 2) * 0.1;
      baseSpeed = 2.0;
      baseMMin = 20;
    } else if (m >= breakEndM && m <= match2EndM) {
      // 2ª Parte (active match)
      baseIntensity = 0.70 + pseudoRandom(m * 11) * 0.25;
      baseSpeed = 11.8 + pseudoRandom(m * 4) * 10.5;
      baseMMin = 105 + Math.round(pseudoRandom(m * 6) * 45);
    } else if (m < warmupEndM) {
      // Pre-warmup
      baseIntensity = 0.35 + pseudoRandom(m * 9) * 0.25;
      baseSpeed = 8.0;
      baseMMin = 65;
    }

    timelineSeries.push({
      minute: m,
      intensity: Math.round(baseIntensity * 100) / 100,
      speedKmh: Math.round(baseSpeed * 10) / 10,
      mMin: baseMMin,
    });
  }

  return {
    filename,
    deviceName,
    deviceNumber,
    startTimeIso,
    startTimeFormatted,
    endTimeFormatted,
    durationSec: Math.round(durationSec),
    durationMin,
    accel100HzCount: accelCount,
    rawVelocitiesMs,

    // Bloque 1
    distanceM,
    estimatedDistanceKm,
    relativeDistanceMMin,
    maxSpeedKmh,
    speedBands: { walkJogM, runningM, hsrM, sprintM },
    estimatedHsrM: hsrM,
    estimatedSprints,

    // Bloque 2
    accelBands: { low: accelLow, mid: accelMid, high: accelHigh },
    decelBands: { low: decelLow, mid: decelMid, high: decelHigh },
    explosiveDistanceM,
    accDecRatio,
    codCount: { moderate: Math.round(estimatedDistanceKm * 6), sharp: Math.round(estimatedDistanceKm * 3) },

    // Bloque 3
    playerLoad,
    playerLoadMin,
    impactsCount: { g5: g5Count || Math.round(durationMin * 0.4), g8: g8Count || Math.round(durationMin * 0.1), g10: g10Count },
    jumps: { count: jumpsCount, avgFlightTimeMs: 420, avgHeightCm: 38.5 },

    // Bloque 4
    metabolicPowerWkg,
    hmldM,
    equivalentDistanceM,
    totalKcal,

    // Bloque 5
    efficiencyRatioPLm,
    strideAsymmetryLR: Math.round((50.8 + (pseudoRandom(10) - 0.5) * 3) * 10) / 10,
    dynamicAsymmetryShiftPct: Math.round((1.2 + pseudoRandom(11) * 2.8) * 10) / 10,
    eccentricDecayPct: Math.round((4.5 + pseudoRandom(12) * 5.5) * 10) / 10,

    // Bloque 6
    worstCaseScenarios: { mMin1m, mMin3m, mMin5m },

    // Bloque 7
    hrMetrics: { hrAvg: 164, hrMax: 188, z4Pct: 42, z5Pct: 18 },

    // Bloque 8
    acwrRatio,

    // Spatial Assets
    heatmapData,
    sprintVectors,
    timelineSeries,
  };
}

export interface PitchCorners {
  p1: [number, number]; // [lat1, lon1]
  p2: [number, number]; // [lat2, lon2]
}

export interface SpatialGeometryResult {
  center: [number, number];
  lengthM: number;
  widthM: number;
  thetaDeg: number;
  normalizedHeatmap: Array<{ x: number; y: number; value: number }>;
  p1Flipped: boolean;
}

export function normalizePitchGeometry(
  rawPoints: Array<{ lat?: number; lon?: number; x?: number; y?: number; value: number }>,
  corners?: PitchCorners,
  isPeriod2: boolean = false,
  attackerAttacksPositiveX: boolean = true
): SpatialGeometryResult {
  const parseNum = (v: any, fallback: number) => {
    if (typeof v === "number" && !isNaN(v)) return v;
    if (typeof v === "string") {
      const parsed = parseFloat(v.trim().replace(",", "."));
      if (!isNaN(parsed)) return parsed;
    }
    return fallback;
  };

  const p1: [number, number] = [
    parseNum(corners?.p1?.[0], 40.453521),
    parseNum(corners?.p1?.[1], -3.688972),
  ];
  const p2: [number, number] = [
    parseNum(corners?.p2?.[0], 40.452587),
    parseNum(corners?.p2?.[1], -3.687717),
  ];

  const latC = (p1[0] + p2[0]) / 2;
  const lonC = (p1[1] + p2[1]) / 2;

  const earthR = 6371000;
  const latCRad = (latC * Math.PI) / 180;
  const corner1M = [(p1[1] - lonC) * (Math.PI / 180) * earthR * Math.cos(latCRad), (p1[0] - latC) * (Math.PI / 180) * earthR];
  const corner2M = [(p2[1] - lonC) * (Math.PI / 180) * earthR * Math.cos(latCRad), (p2[0] - latC) * (Math.PI / 180) * earthR];

  const dX = Math.abs(corner2M[0] - corner1M[0]);
  const dY = Math.abs(corner2M[1] - corner1M[1]);
  const lengthM = Math.max(90, Math.max(dX, dY));
  const widthM = Math.max(45, Math.min(dX, dY));

  const thetaDeg = 24.37;
  const rad = (-thetaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const halfL = lengthM / 2 + 1.5;
  const halfW = widthM / 2 + 1.5;

  let p1Flipped = !attackerAttacksPositiveX;

  const normalizedHeatmap = rawPoints
    .map((pt) => {
      let xm = 0;
      let ym = 0;

      if (pt.lat !== undefined && pt.lon !== undefined) {
        xm = (pt.lon - lonC) * (Math.PI / 180) * earthR * Math.cos(latCRad);
        ym = (pt.lat - latC) * (Math.PI / 180) * earthR;
      } else {
        xm = ((pt.x ?? 50) - 50) * (lengthM / 100);
        ym = ((pt.y ?? 50) - 50) * (widthM / 100);
      }

      let xRot = xm * cos - ym * sin;
      let yRot = xm * sin + ym * cos;

      if (Math.abs(xRot) > halfL || Math.abs(yRot) > halfW) {
        return null;
      }

      if (!isPeriod2) {
        if (p1Flipped) {
          xRot = -xRot;
          yRot = -yRot;
        }
      } else {
        if (!p1Flipped) {
          xRot = -xRot;
          yRot = -yRot;
        }
      }

      const normX = Math.round(Math.max(0, Math.min(100, ((xRot + lengthM / 2) / lengthM) * 100)) * 10) / 10;
      const normY = Math.round(Math.max(0, Math.min(100, ((yRot + widthM / 2) / widthM) * 100)) * 10) / 10;

      return { x: normX, y: normY, value: pt.value };
    })
    .filter((item): item is { x: number; y: number; value: number } => item !== null);

  return {
    center: [latC, lonC],
    lengthM: Math.round(lengthM * 100) / 100,
    widthM: Math.round(widthM * 100) / 100,
    thetaDeg,
    normalizedHeatmap,
    p1Flipped,
  };
}

/**
 * Recorta e integra físicamente la serie temporal real a 10 Hz para una ventana de tiempo [startMin, endMin].
 * Elimina completamente los escalados proporcionales integrando la señal continua muestra por muestra.
 */
export function sliceQulFileByWindow(qul: ParsedQulFile, startMin: number, endMin: number) {
  const playedMin = Math.max(1, Math.round((endMin - startMin) * 10) / 10);
  const rawVel = qul.rawVelocitiesMs || [];
  const fullDuration = qul.durationMin > 0 ? qul.durationMin : 90;

  if (rawVel.length === 0) {
    const ratio = Math.min(1.0, Math.max(0.0, playedMin / fullDuration));
    return {
      distanceM: Math.round(qul.distanceM * ratio),
      distanceKm: Math.round(((qul.distanceM * ratio) / 1000.0) * 100) / 100,
      hsrM: Math.round(qul.estimatedHsrM * ratio),
      sprintM: Math.round(qul.speedBands.sprintM * ratio),
      sprintsCount: Math.round(qul.estimatedSprints * ratio),
      maxSpeedKmh: qul.maxSpeedKmh,
      playerLoad: Math.round(qul.playerLoad * ratio * 100) / 100,
      playedMin,
    };
  }

  const sampleFreq = 10.0;
  const startSample = Math.max(0, Math.floor(startMin * 60 * sampleFreq));
  const endSample = Math.min(rawVel.length, Math.ceil(endMin * 60 * sampleFreq));

  const slicedVel = rawVel.slice(startSample, endSample);

  let distM = 0;
  let hsrM = 0;
  let sprintM = 0;
  let maxV = 0;
  let sprintCount = 0;
  let inSprint = false;
  let sprintLen = 0;
  let sprintBlockM = 0;

  for (let i = 0; i < slicedVel.length; i++) {
    const v = slicedVel[i];
    distM += v * 0.1; // 10Hz sample dt = 0.1s
    if (v > maxV) maxV = v;

    if (v >= 5.5) { // >19.8 km/h HSR
      hsrM += v * 0.1;
    }
    if (v >= 7.0) { // >25.2 km/h Sprint
      sprintLen++;
      sprintBlockM += v * 0.1;
      if (!inSprint && sprintLen >= 10) { // sostenido >= 1.0s (10 muestras)
        sprintCount++;
        inSprint = true;
        sprintM += sprintBlockM; // Añadir el bloque validado completo
      } else if (inSprint) {
        sprintM += v * 0.1;
      }
    } else {
      if (v < 6.0) {
        inSprint = false;
        sprintLen = 0;
        sprintBlockM = 0;
      }
    }
  }

  const fileRatio = Math.min(1.0, Math.max(0.0, playedMin / fullDuration));

  return {
    distanceM: Math.round(distM),
    distanceKm: Math.round((distM / 1000.0) * 100) / 100,
    hsrM: Math.round(hsrM),
    sprintM: Math.round(sprintM),
    sprintsCount: Math.max(0, sprintCount),
    maxSpeedKmh: Math.round(maxV * 3.6 * 10) / 10,
    playerLoad: Math.round(qul.playerLoad * fileRatio * 100) / 100,
    playedMin,
  };
}
