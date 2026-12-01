import { DoctorRecord, SpecialityCategory } from '../types/aarogyaflow';

export interface RecommendationWeights {
  availabilityAndWait: number; // 0.40
  reviewReliability: number; // 0.30
  distanceAndAccessibility: number; // 0.15
  costAndPreferences: number; // 0.15
}

export const DEFAULT_RECOMMENDATION_WEIGHTS: RecommendationWeights = {
  availabilityAndWait: 0.4,
  reviewReliability: 0.3,
  distanceAndAccessibility: 0.15,
  costAndPreferences: 0.15,
};

export interface PatientMatchPreferences {
  speciality?: SpecialityCategory;
  isPediatricPatient?: boolean;
  requiresWheelchairAccess?: boolean;
  maxFeeInr?: number | null;
  preferredLocality?: string | null;
  freshnessThresholdMinutes?: number;
}

export interface ScoredDoctorRecommendation {
  doctor: DoctorRecord;
  totalScore: number;
  bayesianRating: number | null;
  breakdown: {
    availabilityScore: number;
    ratingScore: number;
    accessibilityScore: number;
    costScore: number;
  };
  isStale: boolean;
  explanation: string;
}

/**
 * Bayesian damped rating so 1 five-star review does not automatically outrank 140+ 4.8-star reviews.
 */
export function computeBayesianRating(
  avgRating: number | null,
  reviewCount: number,
  priorMean: number = 3.8,
  priorWeight: number = 10
): number | null {
  if (
    avgRating === null ||
    !Number.isFinite(avgRating) ||
    !Number.isFinite(reviewCount) ||
    reviewCount <= 0 ||
    !Number.isFinite(priorMean) ||
    !Number.isFinite(priorWeight) ||
    priorWeight < 0
  ) {
    return null;
  }
  const damped = (reviewCount * avgRating + priorWeight * priorMean) / (reviewCount + priorWeight);
  return Number(damped.toFixed(2));
}

export function isAvailabilityStale(
  lastUpdatedIso: string | null,
  nowMs: number = Date.now(),
  thresholdMinutes: number = 60
): boolean {
  if (!lastUpdatedIso) return true;
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeThreshold = Number.isFinite(thresholdMinutes) && thresholdMinutes >= 0 ? thresholdMinutes : 60;
  const ageMin = (safeNow - Date.parse(lastUpdatedIso)) / 60_000;
  return !Number.isFinite(ageMin) || ageMin > safeThreshold;
}

/**
 * Mandatory eligibility filter BEFORE ranking.
 * Never recommends unverified, off-duty, or wrong-speciality doctors.
 */
export function isDoctorEligibleForBooking(
  doctor: DoctorRecord,
  prefs: PatientMatchPreferences
): boolean {
  if (doctor.verificationStatus !== 'verified') return false;
  if (doctor.participationTier === 'publicly_listed') return false;
  if (
    doctor.operationalState === 'off_duty' ||
    doctor.operationalState === 'temporarily_unavailable' ||
    doctor.operationalState === 'fully_booked' ||
    doctor.operationalState === 'availability_unconfirmed'
  ) {
    return false;
  }
  if (prefs.speciality && doctor.specialisation !== prefs.speciality) return false;
  if (prefs.requiresWheelchairAccess && doctor.wheelchairAccessible === false) return false;
  if (
    prefs.isPediatricPatient &&
    doctor.specialisation !== 'Paediatrics' &&
    doctor.specialisation !== 'Neonatology' &&
    doctor.pediatricFriendly === false
  ) {
    return false;
  }
  return true;
}

export function rankBookableDoctors(
  doctors: DoctorRecord[],
  prefs: PatientMatchPreferences,
  weights: RecommendationWeights = DEFAULT_RECOMMENDATION_WEIGHTS,
  nowMs: number = Date.now()
): ScoredDoctorRecommendation[] {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const eligible = doctors.filter((d) => isDoctorEligibleForBooking(d, prefs));
  const threshold =
    prefs.freshnessThresholdMinutes !== undefined && Number.isFinite(prefs.freshnessThresholdMinutes)
      ? Math.max(0, prefs.freshnessThresholdMinutes)
      : 60;

  return eligible
    .map((doctor) => {
      const stale = isAvailabilityStale(doctor.lastUpdatedIso, safeNowMs, threshold);

      // 1. Availability & Wait (0..100)
      let availabilityScore = 50;
      if (doctor.operationalState === 'available_now') availabilityScore = 95;
      else if (doctor.operationalState === 'accepting_appointments') availabilityScore = 85;
      else if (doctor.operationalState === 'in_consultation') availabilityScore = 72;
      else if (doctor.operationalState === 'on_break') availabilityScore = 45;

      const waitMin =
        doctor.patientsWaitingCount !== null &&
        doctor.avgConsultationMinutes !== null &&
        Number.isFinite(doctor.patientsWaitingCount) &&
        Number.isFinite(doctor.avgConsultationMinutes)
          ? Math.max(0, doctor.patientsWaitingCount) * Math.max(1, doctor.avgConsultationMinutes)
          : null;
      if (waitMin !== null) {
        const waitPenalty = Math.min(45, waitMin * 0.85);
        availabilityScore = Math.max(15, availabilityScore - waitPenalty + 15);
      }
      if (stale) availabilityScore = Math.min(availabilityScore, 40);

      // 2. Bayesian Review Reliability (0..100). Missing reviews get neutral 50 (never penalized or inflated).
      const bayesian = computeBayesianRating(doctor.ratingAverage, doctor.ratingCount);
      const ratingScore = bayesian !== null ? Math.round((bayesian / 5) * 100) : 50;

      // 3. Distance / Accessibility (0..100)
      let accessibilityScore = 60;
      if (prefs.preferredLocality && prefs.preferredLocality !== 'All Jabalpur') {
        accessibilityScore = doctor.locality === prefs.preferredLocality ? 95 : 55;
      }
      if (doctor.wheelchairAccessible) {
        accessibilityScore = Math.min(100, accessibilityScore + 5);
      }

      // 4. Cost & Preference suitability (0..100)
      let costScore = 70;
      if (doctor.consultationFeeInr !== null && Number.isFinite(doctor.consultationFeeInr)) {
        const fee = Math.max(0, doctor.consultationFeeInr);
        if (prefs.maxFeeInr && Number.isFinite(prefs.maxFeeInr) && fee > prefs.maxFeeInr) {
          costScore = 25;
        } else {
          // Lower fee scores higher within reasonable band
          costScore = Math.max(40, Math.min(100, 100 - Math.round(fee / 12)));
        }
      }

      const totalScore = Number(
        (
          availabilityScore * weights.availabilityAndWait +
          ratingScore * weights.reviewReliability +
          accessibilityScore * weights.distanceAndAccessibility +
          costScore * weights.costAndPreferences
        ).toFixed(1)
      );

      const reasons: string[] = [`matches ${doctor.specialisation}`];
      if (waitMin !== null && waitMin <= 25) {
        reasons.push(`shorter estimated wait (~${waitMin} min queue load)`);
      }
      if (bayesian !== null && doctor.ratingCount >= 20) {
        reasons.push(`${bayesian}/5 reliability-adjusted feedback (${doctor.ratingCount} reviews)`);
      } else if (doctor.ratingCount === 0) {
        reasons.push('new participating clinician (not yet rated)');
      }
      if (doctor.consultationFeeInr !== null && doctor.consultationFeeInr <= 200) {
        reasons.push(`affordable ₹${doctor.consultationFeeInr} OPD fee`);
      }
      if (stale) {
        reasons.push('availability update is aging — confirm slot before travel');
      }

      return {
        doctor,
        totalScore,
        bayesianRating: bayesian,
        breakdown: {
          availabilityScore: Math.round(availabilityScore),
          ratingScore,
          accessibilityScore,
          costScore,
        },
        isStale: stale,
        explanation: `Recommended because this clinician ${reasons.join(', ')}.`,
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}
