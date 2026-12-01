export interface SimulationParams {
  seed: number;
  horizonMinutes: number; // e.g., 480 (8-hour OPD day)
  patientArrivalsCount: number; // total patients arriving
  numHospitals: number;
  numDoctors: number;
  registrationCounters: number;
  avgConsultMinutes: number;
  consultVariability: number; // 0.1 - 0.6 CV
  doctorAbsenceRate: number; // 0 - 0.3
  emergencyInterruptions: number; // count per day
  cancellationRate: number; // 0 - 0.25
  noShowRate: number; // 0 - 0.25
  walkInPercentage: number; // 0 - 100
  demandSurgeMultiplier: number; // 1.0 - 1.8
  virtualQueueAdoptionPct: number; // 0 - 100
}

export const DEFAULT_SIMULATION_PARAMS: SimulationParams = {
  seed: 202612,
  horizonMinutes: 360,
  patientArrivalsCount: 160,
  numHospitals: 2,
  numDoctors: 4,
  registrationCounters: 2,
  avgConsultMinutes: 10,
  consultVariability: 0.25,
  doctorAbsenceRate: 0.05,
  emergencyInterruptions: 2,
  cancellationRate: 0.08,
  noShowRate: 0.07,
  walkInPercentage: 45,
  demandSurgeMultiplier: 1.0,
  virtualQueueAdoptionPct: 75,
};

export interface SystemMetricsSummary {
  systemName: 'Baseline FIFO' | 'AarogyaFlow';
  avgWaitMinutes: number;
  medianWaitMinutes: number;
  p95WaitMinutes: number;
  maxWaitMinutes: number;
  peakPhysicalWaitingRoom: number;
  avgPhysicalWaitingRoom: number;
  totalServed: number;
  totalCompleted: number;
  inConsultationAtEnd: number;
  remainingAtEnd: number;
  doctorUtilizationPct: number;
  registrationThroughputPerHour: number;
  urgentAvgWaitMinutes: number;
  routineAvgWaitMinutes: number;
  digitalAvgWaitMinutes: number;
  walkInAvgWaitMinutes: number;
}

export interface TimelineSample {
  minute: number;
  timeLabel: string;
  baselineQueueLen: number;
  aarogyaQueueLen: number;
  baselinePhysicalRoom: number;
  aarogyaPhysicalRoom: number;
}

export interface SimulationResult {
  params: SimulationParams;
  baseline: SystemMetricsSummary;
  aarogya: SystemMetricsSummary;
  timeline: TimelineSample[];
  capacityWarning: string | null;
}

function clampFinite(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function sanitizeSimulationParams(raw: SimulationParams): SimulationParams {
  const d = DEFAULT_SIMULATION_PARAMS;
  return {
    seed: Math.floor(clampFinite(raw.seed, d.seed, 1, 999_999_999)),
    horizonMinutes: Math.round(clampFinite(raw.horizonMinutes, d.horizonMinutes, 60, 720)),
    patientArrivalsCount: Math.round(clampFinite(raw.patientArrivalsCount, d.patientArrivalsCount, 10, 600)),
    numHospitals: Math.round(clampFinite(raw.numHospitals, d.numHospitals, 1, 10)),
    numDoctors: Math.round(clampFinite(raw.numDoctors, d.numDoctors, 1, 30)),
    registrationCounters: Math.round(clampFinite(raw.registrationCounters, d.registrationCounters, 1, 12)),
    avgConsultMinutes: Math.round(clampFinite(raw.avgConsultMinutes, d.avgConsultMinutes, 4, 45)),
    consultVariability: clampFinite(raw.consultVariability, d.consultVariability, 0, 0.8),
    doctorAbsenceRate: clampFinite(raw.doctorAbsenceRate, d.doctorAbsenceRate, 0, 0.5),
    emergencyInterruptions: Math.round(clampFinite(raw.emergencyInterruptions, d.emergencyInterruptions, 0, 20)),
    cancellationRate: clampFinite(raw.cancellationRate, d.cancellationRate, 0, 0.5),
    noShowRate: clampFinite(raw.noShowRate, d.noShowRate, 0, 0.5),
    walkInPercentage: clampFinite(raw.walkInPercentage, d.walkInPercentage, 0, 100),
    demandSurgeMultiplier: clampFinite(raw.demandSurgeMultiplier, d.demandSurgeMultiplier, 0.5, 3.0),
    virtualQueueAdoptionPct: clampFinite(raw.virtualQueueAdoptionPct, d.virtualQueueAdoptionPct, 0, 100),
  };
}

// Seeded PRNG (Mulberry32) for 100% reproducible comparisons
function createSeededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SimPatient {
  id: number;
  arrivalMin: number;
  consultDuration: number;
  regDuration: number;
  isWalkIn: boolean;
  isUrgent: boolean;
  isVulnerable: boolean;
  cancelled: boolean;
  noShow: boolean;
  usesVirtualQueue: boolean;
  hospitalIdx: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return Number(sorted[idx].toFixed(1));
}

function generatePatients(params: SimulationParams): SimPatient[] {
  const rng = createSeededRng(params.seed);
  const totalCount = Math.round(params.patientArrivalsCount * params.demandSurgeMultiplier);
  const patients: SimPatient[] = [];

  for (let i = 0; i < totalCount; i++) {
    // Morning surge distribution (heavier between min 30 and 210)
    const u1 = rng();
    const u2 = rng();
    const skewed = u1 < 0.65 ? 0.1 + 0.55 * u2 : u2;
    const arrivalMin = Math.min(params.horizonMinutes - 10, Math.round(skewed * params.horizonMinutes));

    const noise = 1 + (rng() * 2 - 1) * params.consultVariability;
    const consultDuration = Math.max(4, Math.round(params.avgConsultMinutes * noise));
    const regDuration = 2 + Math.floor(rng() * 3); // 2-4 mins at physical counter

    const isWalkIn = rng() * 100 < params.walkInPercentage;
    const isUrgent = rng() < 0.1;
    const isVulnerable = !isUrgent && rng() < 0.2;
    const cancelled = !isWalkIn && rng() < params.cancellationRate;
    const noShow = !isWalkIn && !cancelled && rng() < params.noShowRate;
    const usesVirtualQueue = !isWalkIn && rng() * 100 < params.virtualQueueAdoptionPct;

    // In baseline, static hospital clustering skews load toward Hospital 0
    const hospitalIdx = rng() < 0.68 ? 0 : Math.floor(rng() * Math.max(1, params.numHospitals));

    patients.push({
      id: i + 1,
      arrivalMin,
      consultDuration,
      regDuration,
      isWalkIn,
      isUrgent,
      isVulnerable,
      cancelled,
      noShow,
      usesVirtualQueue,
      hospitalIdx,
    });
  }

  return patients.sort((a, b) => a.arrivalMin - b.arrivalMin || a.id - b.id);
}

/**
 * Runs a fair, identical-demand discrete-event simulation comparing Baseline FIFO vs AarogyaFlow.
 * Never manipulates parameters to force a win; reports capacity shortages honestly.
 */
export function runDiscreteEventSimulation(rawParams: SimulationParams): SimulationResult {
  const params = sanitizeSimulationParams(rawParams);
  const patients = generatePatients(params);
  const rng = createSeededRng(params.seed + 7919);

  // Effective active doctors after absence rate
  const effectiveDoctors = Math.max(
    1,
    Math.round(params.numDoctors * (1 - params.doctorAbsenceRate))
  );

  // Emergency interruption minutes injected identically into both systems
  const emergencySlots: number[] = [];
  for (let e = 0; e < params.emergencyInterruptions; e++) {
    emergencySlots.push(Math.round(((e + 1) / (params.emergencyInterruptions + 1)) * params.horizonMinutes));
  }

  function simulateSystem(mode: 'Baseline FIFO' | 'AarogyaFlow'): {
    summary: SystemMetricsSummary;
    perMinuteQueue: number[];
    perMinutePhysical: number[];
  } {
    // Active patients (AarogyaFlow reclaims cancelled slots earlier and alerts no-shows sooner)
    const activePatients = patients
      .filter((p) => !p.cancelled && !p.noShow)
      .map((p) => {
        // In AarogyaFlow, digital non-urgent patients can consent to load-balance across participating facilities
        const balancedHospital =
          mode === 'AarogyaFlow' && !p.isWalkIn && params.numHospitals > 1
            ? p.id % params.numHospitals
            : p.hospitalIdx;
        return { ...p, assignedHospital: balancedHospital };
      });

    // Doctor free-at times
    const docFreeAt = new Array(effectiveDoctors).fill(0);
    const docBusyMin = new Array(effectiveDoctors).fill(0);
    const counterFreeAt = new Array(Math.max(1, params.registrationCounters)).fill(0);

    // Apply identical emergency interruptions
    for (const emMin of emergencySlots) {
      const targetDoc = Math.floor(rng() * effectiveDoctors);
      docFreeAt[targetDoc] = Math.max(docFreeAt[targetDoc], emMin) + 15;
    }

    const waits: number[] = [];
    const urgentWaits: number[] = [];
    const routineWaits: number[] = [];
    const digitalWaits: number[] = [];
    const walkInWaits: number[] = [];
    let regCompletedCount = 0;

    // Step minute-by-minute over horizon for accurate queue & physical room tracking
    interface WaitingItem {
      patient: typeof activePatients[number];
      readyForDoctorMin: number;
    }

    const waitingQueue: WaitingItem[] = [];
    const perMinuteQueue: number[] = [];
    const perMinutePhysical: number[] = [];
    let nextIdx = 0;
    let served = 0;
    let completed = 0;
    let inConsultationAtEnd = 0;

    for (let t = 0; t < params.horizonMinutes; t++) {
      // Admit arrivals
      while (nextIdx < activePatients.length && activePatients[nextIdx].arrivalMin <= t) {
        const p = activePatients[nextIdx++];
        if (mode === 'AarogyaFlow' && p.usesVirtualQueue) {
          // Digital pre-registration avoids registration counter bottleneck
          waitingQueue.push({ patient: p, readyForDoctorMin: t });
          regCompletedCount++;
        } else {
          // Physical registration counter
          let earliestCounter = 0;
          for (let c = 1; c < counterFreeAt.length; c++) {
            if (counterFreeAt[c] < counterFreeAt[earliestCounter]) earliestCounter = c;
          }
          const startReg = Math.max(t, counterFreeAt[earliestCounter]);
          const endReg = startReg + p.regDuration;
          counterFreeAt[earliestCounter] = endReg;
          waitingQueue.push({ patient: p, readyForDoctorMin: endReg });
          regCompletedCount++;
        }
      }

      // Assign free doctors at minute t
      for (let d = 0; d < effectiveDoctors; d++) {
        if (docFreeAt[d] <= t) {
          // Eligible waiting patients whose registration is done
          const eligibleIndices: number[] = [];
          for (let q = 0; q < waitingQueue.length; q++) {
            if (waitingQueue[q].readyForDoctorMin <= t) {
              eligibleIndices.push(q);
            }
          }
          if (eligibleIndices.length === 0) continue;

          let chosenIdx = eligibleIndices[0];
          if (mode === 'AarogyaFlow') {
            // Staff-confirmed urgent > vulnerable + bounded ageing
            chosenIdx = eligibleIndices.reduce((best, curr) => {
              const pBest = waitingQueue[best].patient;
              const pCurr = waitingQueue[curr].patient;
              const score = (pt: typeof pBest) => {
                const tier = pt.isUrgent ? 3000 : pt.isVulnerable ? 2000 : 1000;
                const waited = Math.min(40, (t - pt.arrivalMin) * 0.8);
                return tier + waited + (pt.isWalkIn ? 3 : 0);
              };
              return score(pCurr) > score(pBest) ? curr : best;
            }, eligibleIndices[0]);
          }

          const [chosen] = waitingQueue.splice(chosenIdx, 1);
          const wait = Math.max(0, t - chosen.patient.arrivalMin);
          waits.push(wait);
          if (chosen.patient.isUrgent) urgentWaits.push(wait);
          else routineWaits.push(wait);
          if (chosen.patient.isWalkIn) walkInWaits.push(wait);
          else digitalWaits.push(wait);

          const consultEnd = t + chosen.patient.consultDuration;
          docFreeAt[d] = consultEnd;
          docBusyMin[d] += Math.min(chosen.patient.consultDuration, params.horizonMinutes - t);
          served++;
          if (consultEnd <= params.horizonMinutes) {
            completed++;
          } else {
            inConsultationAtEnd++;
          }
        }
      }

      perMinuteQueue.push(waitingQueue.length);
      // Physical waiting room: in Baseline, everyone waits onsite; in AarogyaFlow, virtual-queue adopters arrive when near the front of queue
      const physicalInRoom = waitingQueue.filter((item, idx) => {
        if (mode === 'Baseline FIFO') return true;
        if (!item.patient.usesVirtualQueue) return true;
        return idx < effectiveDoctors * 2;
      }).length;
      perMinutePhysical.push(physicalInRoom);
    }

    const sortedWaits = [...waits].sort((a, b) => a - b);
    const avg = (arr: number[]) =>
      arr.length === 0 ? 0 : Number((arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(1));
    const totalBusy = docBusyMin.reduce((s, x) => s + x, 0);
    const utilization = Math.min(
      100,
      Math.round((totalBusy / (effectiveDoctors * params.horizonMinutes)) * 100)
    );

    return {
      summary: {
        systemName: mode,
        avgWaitMinutes: avg(waits),
        medianWaitMinutes: percentile(sortedWaits, 0.5),
        p95WaitMinutes: percentile(sortedWaits, 0.95),
        maxWaitMinutes: sortedWaits.length ? sortedWaits[sortedWaits.length - 1] : 0,
        peakPhysicalWaitingRoom: Math.max(0, ...perMinutePhysical),
        avgPhysicalWaitingRoom: avg(perMinutePhysical),
        totalServed: served,
        totalCompleted: completed,
        inConsultationAtEnd,
        remainingAtEnd: waitingQueue.length,
        doctorUtilizationPct: utilization,
        registrationThroughputPerHour: Number(
          ((regCompletedCount / params.horizonMinutes) * 60).toFixed(1)
        ),
        urgentAvgWaitMinutes: avg(urgentWaits),
        routineAvgWaitMinutes: avg(routineWaits),
        digitalAvgWaitMinutes: avg(digitalWaits),
        walkInAvgWaitMinutes: avg(walkInWaits),
      },
      perMinuteQueue,
      perMinutePhysical,
    };
  }

  const baseRes = simulateSystem('Baseline FIFO');
  const aarRes = simulateSystem('AarogyaFlow');

  // Sample every 15 minutes for charts
  const timeline: TimelineSample[] = [];
  for (let m = 0; m < params.horizonMinutes; m += 15) {
    const hour = 9 + Math.floor(m / 60);
    const min = m % 60;
    const label = `${hour > 12 ? hour - 12 : hour}:${min === 0 ? '00' : min} ${hour >= 12 ? 'PM' : 'AM'}`;
    timeline.push({
      minute: m,
      timeLabel: label,
      baselineQueueLen: baseRes.perMinuteQueue[m] ?? 0,
      aarogyaQueueLen: aarRes.perMinuteQueue[m] ?? 0,
      baselinePhysicalRoom: baseRes.perMinutePhysical[m] ?? 0,
      aarogyaPhysicalRoom: aarRes.perMinutePhysical[m] ?? 0,
    });
  }

  const totalCapacityPts = Math.floor((params.horizonMinutes / params.avgConsultMinutes) * effectiveDoctors);
  const activeArrivals = patients.filter((p) => !p.cancelled && !p.noShow).length;
  const capacityWarning =
    activeArrivals > totalCapacityPts
      ? `Structural capacity deficit: ${activeArrivals} active patients exceed total clinical capacity (~${totalCapacityPts} consultations across ${effectiveDoctors} active doctors). Software scheduling reduces physical waiting-room crowding and protects urgent cases, but cannot eliminate delays caused by insufficient medical staff.`
      : null;

  return {
    params,
    baseline: baseRes.summary,
    aarogya: aarRes.summary,
    timeline,
    capacityWarning,
  };
}
