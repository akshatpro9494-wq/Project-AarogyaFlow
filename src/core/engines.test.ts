import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeQueuePriorityScore,
  DEFAULT_QUEUE_CONFIG,
  estimateWaitRange,
  sortQueueDeterministically,
} from './queueEngine';
import {
  computeBayesianRating,
  isAvailabilityStale,
  isDoctorEligibleForBooking,
  rankBookableDoctors,
} from './recommendationEngine';
import {
  canTransitionAppointment,
  isTerminalAppointmentStatus,
  validateBookingSlotConflict,
} from './appointmentMachine';
import { generateDepartmentForecast } from './forecastEngine';
import { DEFAULT_SIMULATION_PARAMS, runDiscreteEventSimulation } from './simulationEngine';
import { VERIFIED_DOCTORS, VERIFIED_HOSPITALS } from '../data/jabalpurDirectory';
import { DEMO_DOCTORS, createInitialDemoState } from '../data/demoDataset';
import { QueueEntry } from '../types/aarogyaflow';

test('Jabalpur real directory meets authenticity & coverage guarantees', () => {
  assert.ok(VERIFIED_HOSPITALS.length >= 12, 'Should have at least 12 verified Jabalpur hospitals');
  assert.ok(VERIFIED_DOCTORS.length >= 50, 'Should have at least 50 verified real Jabalpur doctors');

  // Ensure zero fabricated operational data on real public listings
  for (const doc of VERIFIED_DOCTORS) {
    assert.equal(doc.dataCategory, 'source-verified');
    assert.equal(doc.participationTier, 'publicly_listed');
    assert.equal(doc.ratingAverage, null);
    assert.equal(doc.consultationFeeInr, null);
    assert.equal(doc.patientsWaitingCount, null);
    assert.ok(doc.sourceUrl.startsWith('https://'));
  }

  // Ensure no duplicate hospital IDs or doctor IDs
  const hospIds = new Set(VERIFIED_HOSPITALS.map((h) => h.id));
  assert.equal(hospIds.size, VERIFIED_HOSPITALS.length);
  const docIds = new Set(VERIFIED_DOCTORS.map((d) => d.id));
  assert.equal(docIds.size, VERIFIED_DOCTORS.length);
});

test('Queue invariant: staff-confirmed clinical urgency strictly overrides waiting-time ageing', () => {
  const nowMs = Date.parse('2026-12-01T10:30:00Z');
  const longWaitingRoutine: QueueEntry = {
    id: 'q1',
    appointmentId: 'a1',
    token: 'AF-001',
    patientDisplayCode: 'AF-001',
    patientNameForStaff: 'Routine Long Wait',
    patientUid: 'u1',
    doctorId: 'd1',
    hospitalId: 'h1',
    department: 'Cardiology',
    registrationTimeIso: new Date(nowMs - 240 * 60_000).toISOString(),
    checkInTimeIso: new Date(nowMs - 240 * 60_000).toISOString(),
    appointmentWindow: '08:00 AM',
    urgencyLevel: 'routine',
    urgencyConfirmedByStaff: true,
    vulnerabilityTags: ['elderly'],
    isWalkIn: true,
    queueState: 'waiting',
    estimatedDurationMin: 10,
  };

  const newlyArrivedStaffUrgent: QueueEntry = {
    ...longWaitingRoutine,
    id: 'q2',
    appointmentId: 'a2',
    token: 'AF-002',
    patientNameForStaff: 'Urgent Case',
    registrationTimeIso: new Date(nowMs - 2 * 60_000).toISOString(),
    checkInTimeIso: new Date(nowMs - 2 * 60_000).toISOString(),
    urgencyLevel: 'staff_urgent',
    urgencyConfirmedByStaff: true,
    vulnerabilityTags: [],
    isWalkIn: false,
  };

  // Unconfirmed urgent claim must NOT bypass routine queue until staff confirms
  const unconfirmedUrgentClaim: QueueEntry = {
    ...newlyArrivedStaffUrgent,
    id: 'q3',
    token: 'AF-003',
    urgencyConfirmedByStaff: false,
  };

  const scoreRoutine = computeQueuePriorityScore(longWaitingRoutine, nowMs, DEFAULT_QUEUE_CONFIG);
  const scoreUrgent = computeQueuePriorityScore(newlyArrivedStaffUrgent, nowMs, DEFAULT_QUEUE_CONFIG);
  const scoreUnconfirmed = computeQueuePriorityScore(unconfirmedUrgentClaim, nowMs, DEFAULT_QUEUE_CONFIG);

  assert.ok(scoreUrgent > scoreRoutine, 'Staff-confirmed urgent must outrank long-waiting routine');
  assert.ok(scoreRoutine > scoreUnconfirmed, 'Unconfirmed urgency must be treated as routine');

  const sorted = sortQueueDeterministically(
    [longWaitingRoutine, unconfirmedUrgentClaim, newlyArrivedStaffUrgent],
    nowMs
  );
  assert.equal(sorted[0].token, 'AF-002');
  assert.equal(sorted[1].token, 'AF-001');
  assert.equal(sorted[2].token, 'AF-003');
});

test('Estimated wait-time calculator handles active doctors, breaks, and zero-doctor unavailability', () => {
  const demo = createInitialDemoState();
  const docQueue = demo.queue.filter((q) => q.doctorId === 'demo_doc_deshmukh');

  const est = estimateWaitRange({
    targetEntryId: 'q_demo_3',
    doctorQueue: docQueue,
    activeDoctors: 1,
    avgConsultMinutes: 10,
    isDoctorOnBreak: false,
  });

  assert.equal(est.isAvailable, true);
  assert.equal(est.patientsAhead, 1); // q_demo_2 is priority_vulnerable ahead of q_demo_3; q_demo_1 is in_consultation
  assert.ok(est.estimatedMinMinutes >= 10 && est.estimatedMaxMinutes > est.estimatedMinMinutes);

  const estBreak = estimateWaitRange({
    targetEntryId: 'q_demo_3',
    doctorQueue: docQueue,
    activeDoctors: 1,
    avgConsultMinutes: 10,
    isDoctorOnBreak: true,
    breakRemainingMinutes: 15,
  });
  assert.ok(estBreak.estimatedMinMinutes > est.estimatedMinMinutes);

  const estNone = estimateWaitRange({
    targetEntryId: 'q_demo_3',
    doctorQueue: docQueue,
    activeDoctors: 0,
    avgConsultMinutes: 10,
  });
  assert.equal(estNone.isAvailable, false);
});

test('Bayesian rating damping prevents 1-review 5.0 from beating high-volume 4.8', () => {
  const oneFiveStar = computeBayesianRating(5.0, 1);
  const manyFourEight = computeBayesianRating(4.8, 142);
  const missingReviews = computeBayesianRating(null, 0);

  assert.ok(oneFiveStar !== null && manyFourEight !== null);
  assert.ok(manyFourEight > oneFiveStar);
  assert.equal(missingReviews, null);
});

test('Recommendation engine filters ineligible/public-only doctors and checks staleness', () => {
  const combined = [...VERIFIED_DOCTORS, ...DEMO_DOCTORS];
  const ranked = rankBookableDoctors(combined, { speciality: 'Cardiology' });

  // Must NEVER return publicly_listed doctors in bookable recommendations
  assert.ok(ranked.every((r) => r.doctor.participationTier !== 'publicly_listed'));
  assert.ok(ranked.every((r) => r.doctor.specialisation === 'Cardiology'));
  assert.ok(ranked.length === 2);

  // Dr. Deshmukh (142 reviews, 4.8) vs Dr. Kulkarni (4 reviews, 4.9, shorter wait) both valid
  assert.equal(isDoctorEligibleForBooking(VERIFIED_DOCTORS[0], {}), false);

  const twoHoursAgo = new Date(Date.now() - 120 * 60_000).toISOString();
  assert.equal(isAvailabilityStale(twoHoursAgo, Date.now(), 60), true);
  assert.equal(isAvailabilityStale(new Date().toISOString(), Date.now(), 60), false);
});

test('Appointment state machine prevents invalid transitions and double booking', () => {
  assert.equal(canTransitionAppointment('requested', 'confirmed'), true);
  assert.equal(canTransitionAppointment('completed', 'waiting'), false);
  assert.equal(isTerminalAppointmentStatus('completed'), true);
  assert.equal(isTerminalAppointmentStatus('waiting'), false);

  const existing = [
    { doctorId: 'demo_doc_deshmukh', slotLabel: '10:30 AM', status: 'confirmed' as const },
    { doctorId: 'demo_doc_deshmukh', slotLabel: '11:00 AM', status: 'cancelled' as const },
  ];
  assert.equal(validateBookingSlotConflict(existing, 'demo_doc_deshmukh', '10:30 AM'), false);
  assert.equal(validateBookingSlotConflict(existing, 'demo_doc_deshmukh', '11:00 AM'), true);
});

test('Forecast engine produces bounded curves and staffing recommendations', () => {
  const f = generateDepartmentForecast({
    baseHourlyDemand: 22,
    activeDoctors: 2,
    avgConsultMinutes: 12,
    dayType: 'weekday',
    registrationCounters: 1,
  });
  assert.equal(f.points.length, 12);
  assert.ok(f.recommendations.length >= 1);
  assert.ok(f.points.every((p) => p.upperBoundArrivals >= p.expectedArrivals));
});

test('Discrete-event simulation is deterministic for same seed and honest about capacity limits', () => {
  const run1 = runDiscreteEventSimulation(DEFAULT_SIMULATION_PARAMS);
  const run2 = runDiscreteEventSimulation(DEFAULT_SIMULATION_PARAMS);
  assert.deepEqual(run1, run2);

  // Overload capacity scenario should trigger honest structural capacity warning
  const overloaded = runDiscreteEventSimulation({
    ...DEFAULT_SIMULATION_PARAMS,
    patientArrivalsCount: 400,
    numDoctors: 2,
  });
  assert.ok(overloaded.capacityWarning !== null);
  assert.ok(overloaded.aarogya.remainingAtEnd > 0);
  assert.equal(
    overloaded.aarogya.totalCompleted + overloaded.aarogya.inConsultationAtEnd,
    overloaded.aarogya.totalServed
  );
  assert.equal(
    overloaded.baseline.totalCompleted + overloaded.baseline.inConsultationAtEnd,
    overloaded.baseline.totalServed
  );
});

test('Queue engine keeps emergency_bypass at head of active queue and guards malformed timestamps', () => {
  const nowMs = Date.parse('2026-12-01T11:00:00Z');
  const calledRoutine: QueueEntry = {
    id: 'q_called',
    appointmentId: 'a_called',
    token: 'AF-101',
    patientDisplayCode: 'AF-101',
    patientNameForStaff: 'Called Patient',
    patientUid: 'u1',
    doctorId: 'd1',
    hospitalId: 'h1',
    department: 'Cardiology',
    registrationTimeIso: 'not-a-valid-date',
    checkInTimeIso: null,
    appointmentWindow: '10:30 AM',
    urgencyLevel: 'routine',
    urgencyConfirmedByStaff: true,
    vulnerabilityTags: [],
    isWalkIn: false,
    queueState: 'called',
    estimatedDurationMin: 10,
  };
  const waitingRoutine: QueueEntry = {
    ...calledRoutine,
    id: 'q_wait',
    appointmentId: 'a_wait',
    token: 'AF-102',
    patientNameForStaff: 'Waiting Patient',
    registrationTimeIso: new Date(nowMs - 20 * 60_000).toISOString(),
    queueState: 'waiting',
  };
  const bypassEmergency: QueueEntry = {
    ...calledRoutine,
    id: 'q_bypass',
    appointmentId: 'a_bypass',
    token: 'AF-E99',
    patientNameForStaff: 'Emergency Bypass',
    registrationTimeIso: new Date(nowMs).toISOString(),
    urgencyLevel: 'emergency_bypass',
    urgencyConfirmedByStaff: true,
    queueState: 'emergency_bypass',
  };

  const scoreInvalidTs = computeQueuePriorityScore(calledRoutine, nowMs);
  assert.ok(Number.isFinite(scoreInvalidTs), 'Invalid timestamps must not produce NaN score');

  const sorted = sortQueueDeterministically([waitingRoutine, calledRoutine, bypassEmergency], nowMs);
  assert.equal(sorted[0].id, 'q_bypass');
  assert.equal(sorted[1].id, 'q_called');
  assert.equal(sorted[2].id, 'q_wait');

  const estForWait = estimateWaitRange({
    targetEntryId: 'q_wait',
    doctorQueue: sorted,
    activeDoctors: 1,
    avgConsultMinutes: Number.NaN,
    nowMs,
  });
  assert.equal(estForWait.patientsAhead, 2);
  assert.ok(Number.isFinite(estForWait.estimatedMinMinutes));
});

test('Appointment machine supports excludeAppointmentId on reschedule and repeat rescheduling', () => {
  assert.equal(canTransitionAppointment('rescheduled', 'rescheduled'), true);
  const existing = [
    { id: 'apt_1', doctorId: 'd1', slotLabel: '10:30 AM', status: 'confirmed' as const },
    { id: 'apt_2', doctorId: 'd1', slotLabel: '11:00 AM', status: 'requested' as const },
  ];
  assert.equal(validateBookingSlotConflict(existing, 'd1', '10:30 AM', 'apt_1'), true);
  assert.equal(validateBookingSlotConflict(existing, 'd1', '11:00 AM', 'apt_1'), false);
});

test('Engines handle NaN and boundary inputs safely without throwing or emitting NaN', () => {
  assert.equal(computeBayesianRating(Number.NaN, 5), null);
  assert.equal(isAvailabilityStale('invalid-iso', Date.now(), 60), true);

  const forecast = generateDepartmentForecast({
    baseHourlyDemand: Number.NaN,
    activeDoctors: 0,
    avgConsultMinutes: -5,
    dayType: 'weekday',
    registrationCounters: 0,
  });
  assert.ok(forecast.points.every((p) => Number.isFinite(p.expectedArrivals) && Number.isFinite(p.utilizationPct)));

  const sim = runDiscreteEventSimulation({
    ...DEFAULT_SIMULATION_PARAMS,
    patientArrivalsCount: Number.NaN,
    numDoctors: -3,
    avgConsultMinutes: 0,
  });
  assert.ok(Number.isFinite(sim.aarogya.avgWaitMinutes));
  assert.ok(sim.aarogya.totalServed >= 0);
});
