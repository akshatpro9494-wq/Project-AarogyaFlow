export interface HourlyForecastPoint {
  hourLabel: string;
  hour24: number;
  expectedArrivals: number;
  lowerBoundArrivals: number;
  upperBoundArrivals: number;
  consultationCapacity: number;
  projectedQueuePressure: 'low' | 'moderate' | 'high';
  utilizationPct: number;
}

export interface ResourceRecommendation {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  explanation: string;
  statBasis: string;
}

const JABALPUR_OPD_CURVE: Record<number, number> = {
  8: 0.45,
  9: 0.95,
  10: 1.35,
  11: 1.45,
  12: 1.2,
  13: 0.75,
  14: 0.65,
  15: 0.8,
  16: 0.9,
  17: 1.05,
  18: 0.85,
  19: 0.55,
};

/**
 * Interpretable statistical arrival and queue pressure model.
 * Explicitly synthetic/operational-curve based (not claiming historical Jabalpur EHR training).
 */
export function generateDepartmentForecast(params: {
  baseHourlyDemand: number;
  activeDoctors: number;
  avgConsultMinutes: number;
  dayType: 'weekday' | 'saturday' | 'sunday';
  registrationCounters: number;
}): {
  points: HourlyForecastPoint[];
  recommendations: ResourceRecommendation[];
  peakHour: string;
} {
  const baseHourlyDemand = Number.isFinite(params.baseHourlyDemand)
    ? Math.max(1, Math.min(200, params.baseHourlyDemand))
    : 18;
  const activeDoctors = Number.isFinite(params.activeDoctors)
    ? Math.max(1, Math.min(50, Math.floor(params.activeDoctors)))
    : 1;
  const avgConsultMinutes = Number.isFinite(params.avgConsultMinutes)
    ? Math.max(4, Math.min(60, params.avgConsultMinutes))
    : 10;
  const registrationCounters = Number.isFinite(params.registrationCounters)
    ? Math.max(1, Math.min(20, Math.floor(params.registrationCounters)))
    : 1;
  const { dayType } = params;
  const dayFactor = dayType === 'weekday' ? 1.0 : dayType === 'saturday' ? 1.12 : 0.45;
  const capacityPerHour = Math.max(1, Math.floor((60 / avgConsultMinutes) * activeDoctors));
  const counterCapacityPerHour = Math.max(1, registrationCounters * 18);

  const points: HourlyForecastPoint[] = Object.entries(JABALPUR_OPD_CURVE).map(([hStr, mult]) => {
    const hour24 = Number(hStr);
    const expected = Math.max(1, Math.round(baseHourlyDemand * mult * dayFactor));
    const spread = Math.max(2, Math.round(expected * 0.18));
    const util = Math.round((expected / capacityPerHour) * 100);
    const pressure: 'low' | 'moderate' | 'high' =
      util >= 100 ? 'high' : util >= 75 ? 'moderate' : 'low';

    const h12 = hour24 > 12 ? `${hour24 - 12}:00 PM` : hour24 === 12 ? '12:00 PM' : `${hour24}:00 AM`;
    return {
      hourLabel: h12,
      hour24,
      expectedArrivals: expected,
      lowerBoundArrivals: Math.max(0, expected - spread),
      upperBoundArrivals: expected + spread,
      consultationCapacity: capacityPerHour,
      projectedQueuePressure: pressure,
      utilizationPct: util,
    };
  });

  const sortedByArrivals = [...points].sort((a, b) => b.expectedArrivals - a.expectedArrivals);
  const peak = sortedByArrivals[0];

  const recommendations: ResourceRecommendation[] = [];
  if (peak.expectedArrivals > counterCapacityPerHour) {
    recommendations.push({
      id: 'rec_counter',
      severity: 'warning',
      title: 'Consider opening an additional registration counter',
      explanation: `Projected ${peak.hourLabel} arrival demand (${peak.expectedArrivals} pts/hr) exceeds current counter throughput (~${counterCapacityPerHour} pts/hr across ${registrationCounters} counter(s)).`,
      statBasis: 'Poisson arrival curve vs counter service rate',
    });
  }
  if (peak.utilizationPct >= 105) {
    recommendations.push({
      id: 'rec_staffing',
      severity: 'critical',
      title: 'Review clinician staffing during predicted peak hours',
      explanation: `Expected demand at ${peak.hourLabel} reaches ${peak.utilizationPct}% of consultation capacity (${capacityPerHour} pts/hr). Offer consenting non-urgent patients afternoon windows (2:00–4:00 PM).`,
      statBasis: 'Demand-to-capacity ratio >= 105%',
    });
  } else {
    recommendations.push({
      id: 'rec_balanced',
      severity: 'info',
      title: 'Department capacity aligned with projected arrivals',
      explanation: `Current doctor capacity (${capacityPerHour} pts/hr) covers peak demand (${peak.expectedArrivals} pts/hr) with manageable virtual queuing.`,
      statBasis: 'Demand-to-capacity ratio < 105%',
    });
  }

  return {
    points,
    recommendations,
    peakHour: peak.hourLabel,
  };
}
