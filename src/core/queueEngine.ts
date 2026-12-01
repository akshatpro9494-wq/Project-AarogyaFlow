import { ClinicalUrgencyLevel, QueueEntry } from '../types/aarogyaflow';

export interface QueuePriorityConfig {
  ageingWeightPerMinute: number;
  maxAgeingBonus: number;
  vulnerabilityBonus: number;
  walkInFairnessBoost: number;
}

export const DEFAULT_QUEUE_CONFIG: QueuePriorityConfig = {
  ageingWeightPerMinute: 0.8,
  maxAgeingBonus: 40, // Bounded strictly so ageing never overrides staff-confirmed urgent clinical tier
  vulnerabilityBonus: 12,
  walkInFairnessBoost: 3, // Ensures physical walk-in patients are never systematically disadvantaged
};

const URGENCY_TIER_RANK: Record<ClinicalUrgencyLevel, number> = {
  emergency_bypass: 4000,
  staff_urgent: 3000,
  priority_vulnerable: 2000,
  routine: 1000,
};

function safeParseMs(iso: string | null | undefined, fallbackMs: number): number {
  if (!iso) return fallbackMs;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : fallbackMs;
}

export function isActiveQueueState(state: QueueEntry['queueState']): boolean {
  return state === 'waiting' || state === 'called' || state === 'emergency_bypass';
}

/**
 * Deterministic patient queue prioritisation engine.
 * Invariant 1: Higher staff-confirmed clinical urgency ALWAYS outranks lower urgency.
 * Invariant 2: Within comparable urgency tiers, clinical vulnerability and bounded waiting-time ageing apply.
 * Invariant 3: Walk-in patients receive parity so lack of smartphone access does not penalise them.
 */
export function computeQueuePriorityScore(
  entry: QueueEntry,
  nowMs: number,
  config: QueuePriorityConfig = DEFAULT_QUEUE_CONFIG
): number {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const effectiveUrgency: ClinicalUrgencyLevel = entry.urgencyConfirmedByStaff
    ? entry.urgencyLevel
    : 'routine';

  const tierBase = URGENCY_TIER_RANK[effectiveUrgency] ?? URGENCY_TIER_RANK.routine;

  const refTimeMs = safeParseMs(entry.checkInTimeIso || entry.registrationTimeIso, safeNowMs);
  const waitedMin = Math.max(0, (safeNowMs - refTimeMs) / 60_000);
  const ageingBonus = Math.min(config.maxAgeingBonus, waitedMin * config.ageingWeightPerMinute);

  const hasVulnerability = Array.isArray(entry.vulnerabilityTags) && entry.vulnerabilityTags.length > 0;
  const vulnScore = hasVulnerability ? config.vulnerabilityBonus : 0;
  const walkInBoost = entry.isWalkIn ? config.walkInFairnessBoost : 0;

  return Number((tierBase + vulnScore + ageingBonus + walkInBoost).toFixed(3));
}

export function sortQueueDeterministically(
  entries: QueueEntry[],
  nowMs: number = Date.now(),
  config: QueuePriorityConfig = DEFAULT_QUEUE_CONFIG
): QueueEntry[] {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const active = entries.filter((e) => isActiveQueueState(e.queueState));
  const inConsultation = entries.filter((e) => e.queueState === 'in_consultation');
  const others = entries.filter(
    (e) => !isActiveQueueState(e.queueState) && e.queueState !== 'in_consultation'
  );

  const sortedActive = [...active].sort((a, b) => {
    // Staff-designated emergency bypass always goes first among waiting patients
    if (a.queueState === 'emergency_bypass' && b.queueState !== 'emergency_bypass') return -1;
    if (b.queueState === 'emergency_bypass' && a.queueState !== 'emergency_bypass') return 1;

    // 'called' patient stays ahead of 'waiting' patients
    if (a.queueState === 'called' && b.queueState !== 'called') return -1;
    if (b.queueState === 'called' && a.queueState !== 'called') return 1;

    const scoreA = computeQueuePriorityScore(a, safeNowMs, config);
    const scoreB = computeQueuePriorityScore(b, safeNowMs, config);
    if (scoreB !== scoreA) return scoreB - scoreA;

    // Deterministic tie-breaker: earlier registration time, then token
    const regA = safeParseMs(a.registrationTimeIso, 0);
    const regB = safeParseMs(b.registrationTimeIso, 0);
    if (regA !== regB) return regA - regB;
    return a.token.localeCompare(b.token);
  });

  return [...inConsultation, ...sortedActive, ...others];
}

export interface WaitTimeEstimate {
  patientsAhead: number;
  estimatedMinMinutes: number;
  estimatedMaxMinutes: number;
  rangeLabel: string;
  currentToken: string | null;
  isAvailable: boolean;
}

/**
 * Transparent service-capacity wait time estimator.
 * Accounts for active doctors, remaining consultation time, patients ahead,
 * individual estimated consultation duration, and doctor break buffer.
 */
export function estimateWaitRange(params: {
  targetEntryId: string;
  doctorQueue: QueueEntry[];
  activeDoctors: number;
  avgConsultMinutes: number;
  isDoctorOnBreak?: boolean;
  breakRemainingMinutes?: number;
  nowMs?: number;
}): WaitTimeEstimate {
  const {
    targetEntryId,
    doctorQueue,
    activeDoctors,
    avgConsultMinutes,
    isDoctorOnBreak = false,
    breakRemainingMinutes = 10,
    nowMs = Date.now(),
  } = params;

  const safeActiveDocs = Number.isFinite(activeDoctors) ? Math.floor(activeDoctors) : 0;
  const safeAvgConsult =
    Number.isFinite(avgConsultMinutes) && avgConsultMinutes > 0 ? avgConsultMinutes : 10;
  const safeBreakMin =
    Number.isFinite(breakRemainingMinutes) && breakRemainingMinutes > 0 ? breakRemainingMinutes : 0;
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();

  if (safeActiveDocs <= 0) {
    return {
      patientsAhead: 0,
      estimatedMinMinutes: 0,
      estimatedMaxMinutes: 0,
      rangeLabel: 'Availability unconfirmed (no active doctor)',
      currentToken: null,
      isAvailable: false,
    };
  }

  const ordered = sortQueueDeterministically(doctorQueue, safeNowMs);
  const currentConsult = ordered.find((q) => q.queueState === 'in_consultation') || null;
  const waitingList = ordered.filter((q) => isActiveQueueState(q.queueState));
  const targetIdx = waitingList.findIndex((q) => q.id === targetEntryId);

  if (currentConsult?.id === targetEntryId) {
    return {
      patientsAhead: 0,
      estimatedMinMinutes: 0,
      estimatedMaxMinutes: 0,
      rangeLabel: 'In consultation now',
      currentToken: currentConsult.token,
      isAvailable: true,
    };
  }

  if (targetIdx === -1) {
    // Not checked in yet: assume end of waiting queue
    const aheadCount = waitingList.length;
    const baseWork = (currentConsult ? safeAvgConsult * 0.5 : 0) + aheadCount * safeAvgConsult;
    const breakAdd = isDoctorOnBreak ? safeBreakMin : 0;
    const expected = (baseWork + breakAdd) / Math.max(1, safeActiveDocs);
    const minM = Math.max(5, Math.round(expected * 0.8));
    const maxM = Math.max(minM + 5, Math.round(expected * 1.25));
    return {
      patientsAhead: aheadCount,
      estimatedMinMinutes: minM,
      estimatedMaxMinutes: maxM,
      rangeLabel: `${minM}–${maxM} minutes`,
      currentToken: currentConsult?.token ?? waitingList[0]?.token ?? null,
      isAvailable: true,
    };
  }

  const aheadEntries = waitingList.slice(0, targetIdx);
  const sumAheadDurations = aheadEntries.reduce((acc, q) => {
    const dur =
      Number.isFinite(q.estimatedDurationMin) && q.estimatedDurationMin > 0
        ? q.estimatedDurationMin
        : safeAvgConsult;
    return acc + dur;
  }, 0);
  const remainingCurrent = currentConsult ? Math.max(2, Math.round(safeAvgConsult * 0.5)) : 0;
  const breakAdd = isDoctorOnBreak ? safeBreakMin : 0;

  const expected = (remainingCurrent + sumAheadDurations + breakAdd) / Math.max(1, safeActiveDocs);
  const minM = Math.max(2, Math.round(expected * 0.8));
  const maxM = Math.max(minM + 5, Math.round(expected * 1.25));

  return {
    patientsAhead: targetIdx,
    estimatedMinMinutes: minM,
    estimatedMaxMinutes: maxM,
    rangeLabel:
      targetIdx === 0 && !currentConsult ? 'Next in line (2–7 minutes)' : `${minM}–${maxM} minutes`,
    currentToken: currentConsult?.token ?? waitingList[0]?.token ?? null,
    isAvailable: true,
  };
}
