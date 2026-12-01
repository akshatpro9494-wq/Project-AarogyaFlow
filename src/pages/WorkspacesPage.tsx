import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileUp,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DemoRole, useAarogya } from '../context/AarogyaContext';
import { sortQueueDeterministically } from '../core/queueEngine';
import { generateDepartmentForecast } from '../core/forecastEngine';
import { SPECIALITIES } from '../data/jabalpurDirectory';
import { ClinicalUrgencyLevel, DoctorOperationalState, SpecialityCategory } from '../types/aarogyaflow';
import {
  loadDemoCertificate,
  StoredDemoCertificate,
  validateSyntheticCertificateFile,
} from '../utils/demoCertStorage';

const OP_STATES: { value: DoctorOperationalState; label: string }[] = [
  { value: 'available_now', label: 'Available Now' },
  { value: 'accepting_appointments', label: 'Accepting Appointments' },
  { value: 'in_consultation', label: 'In Consultation' },
  { value: 'on_break', label: 'On Break' },
  { value: 'fully_booked', label: 'Fully Booked' },
  { value: 'off_duty', label: 'Off Duty' },
];

export default function WorkspacesPage() {
  const {
    demoState,
    demoRole,
    setDemoRole,
    transitionAppointment,
    callNextPatientForDoctor,
    toggleDoctorState,
    registerWalkIn,
    confirmStaffQueuePriority,
    sendChatMessage,
    moderateReview,
    submitDemoDoctorVerification,
    submitLiveDoctorVerification,
    reviewDoctorVerification,
    reviewLiveDoctorVerification,
    liveVerifications,
    firebaseUser,
    isFirestoreAdmin,
    updateHospitalCounters,
    language,
    markTourStepDone,
  } = useAarogya();

  // Synchronise visible workspace tab with demoRole when user switches role
  const activeTab: 'doctor' | 'hospital_admin' | 'platform_admin' =
    demoRole === 'hospital_admin'
      ? 'hospital_admin'
      : demoRole === 'platform_admin'
        ? 'platform_admin'
        : 'doctor';

  const setActiveTab = (tab: 'doctor' | 'hospital_admin' | 'platform_admin') => {
    setDemoRole(tab as DemoRole);
  };

  // Doctor Workspace state
  const [selectedDoctorId, setSelectedDoctorId] = useState(demoState.doctors[0]?.id || '');
  const activeDoctor =
    demoState.doctors.find((d) => d.id === selectedDoctorId) || demoState.doctors[0];
  const [doctorNotice, setDoctorNotice] = useState<string | null>(null);
  const [docReplyConvId, setDocReplyConvId] = useState<string>('');
  const [docReplyText, setDocReplyText] = useState('');

  // Doctor verification onboarding form
  const [verName, setVerName] = useState('');
  const [verQuals, setVerQuals] = useState('MBBS, MD');
  const [verRegNo, setVerRegNo] = useState('');
  const [verCouncil, setVerCouncil] = useState('Madhya Pradesh Medical Council');
  const [verSpec, setVerSpec] = useState<SpecialityCategory>('Cardiology');
  const [verHosp, setVerHosp] = useState('Narmada Valley Multispecialty Hospital (Demo)');
  const [verExp, setVerExp] = useState(8);
  const [verSched, setVerSched] = useState('Mon–Sat · 9:30 AM – 2:00 PM');
  const [verFile, setVerFile] = useState<{
    name: string;
    mime: 'application/pdf' | 'image/jpeg' | 'image/png';
    size: number;
  } | null>(null);
  const [verRawFile, setVerRawFile] = useState<File | null>(null);
  const [verStatusMsg, setVerStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [verSubmitting, setVerSubmitting] = useState(false);

  // Synthetic Certificate Preview Modal state
  const [previewCert, setPreviewCert] = useState<StoredDemoCertificate | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Hospital Admin state
  const [selectedHospId, setSelectedHospId] = useState(demoState.hospitals[0]?.id || '');
  const activeHospital =
    demoState.hospitals.find((h) => h.id === selectedHospId) || demoState.hospitals[0];
  const [walkInName, setWalkInName] = useState('');
  const [walkInDocId, setWalkInDocId] = useState(demoState.doctors[0]?.id || '');
  const [walkInUrgency, setWalkInUrgency] = useState<ClinicalUrgencyLevel>('routine');
  const [walkInVuln, setWalkInVuln] = useState<('infant' | 'child' | 'elderly' | 'accessibility')[]>([]);
  const [walkInReason, setWalkInReason] = useState('');
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  // Staff Priority Override Modal/Form
  const [priorityTargetId, setPriorityTargetId] = useState<string | null>(null);
  const [priorityUrgency, setPriorityUrgency] = useState<ClinicalUrgencyLevel>('staff_urgent');
  const [priorityReason, setPriorityReason] = useState('');

  // Forecast params
  const [dayType, setDayType] = useState<'weekday' | 'saturday' | 'sunday'>('weekday');
  const [baseHourlyDemand, setBaseHourlyDemand] = useState(18);
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);
  const [aiSummaryData, setAiSummaryData] = useState<{
    executiveSummary: string;
    actionSuggestions: string[];
  } | null>(null);
  const [aiSummaryError, setAiSummaryError] = useState<string | null>(null);

  // Platform Admin review notes & feedback
  const [reviewerNotesMap, setReviewerNotesMap] = useState<Record<string, string>>({});
  const [liveAdminNotice, setLiveAdminNotice] = useState<string | null>(null);

  // Doctor Derived Lists
  const docAppointments = useMemo(
    () => (activeDoctor ? demoState.appointments.filter((a) => a.doctorId === activeDoctor.id) : []),
    [demoState.appointments, activeDoctor]
  );
  const pendingRequests = docAppointments.filter((a) => a.status === 'requested');
  const activeDoctorQueue = useMemo(
    () =>
      activeDoctor
        ? sortQueueDeterministically(demoState.queue.filter((q) => q.doctorId === activeDoctor.id))
        : [],
    [demoState.queue, activeDoctor]
  );
  const inConsultationApt = docAppointments.find((a) => a.status === 'in_consultation');
  const docReviews = activeDoctor
    ? demoState.reviews.filter((r) => r.doctorId === activeDoctor.id)
    : [];

  const docThroughputSeries = useMemo(
    () => [
      { window: '9–10 AM', patients: 4, avgMin: activeDoctor?.avgConsultationMinutes || 10 },
      { window: '10–11 AM', patients: 6, avgMin: (activeDoctor?.avgConsultationMinutes || 10) + 1 },
      { window: '11–12 PM', patients: 5, avgMin: activeDoctor?.avgConsultationMinutes || 10 },
      {
        window: 'Now',
        patients: activeDoctorQueue.length,
        avgMin: activeDoctor?.avgConsultationMinutes || 10,
      },
    ],
    [activeDoctor, activeDoctorQueue.length]
  );

  // Hospital Admin Derived Lists
  const hospDoctors = useMemo(
    () =>
      activeHospital
        ? demoState.doctors.filter((d) => d.hospitalId === activeHospital.id)
        : [],
    [demoState.doctors, activeHospital]
  );
  const hospQueue = useMemo(
    () =>
      activeHospital
        ? sortQueueDeterministically(demoState.queue.filter((q) => q.hospitalId === activeHospital.id))
        : [],
    [demoState.queue, activeHospital]
  );

  const forecast = useMemo(
    () =>
      generateDepartmentForecast({
        baseHourlyDemand,
        activeDoctors: Math.max(
          1,
          hospDoctors.filter((d) => d.operationalState !== 'off_duty').length
        ),
        avgConsultMinutes: 10,
        dayType,
        registrationCounters: activeHospital?.registrationCountersOpen || 2,
      }),
    [baseHourlyDemand, hospDoctors, dayType, activeHospital]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) {
      setVerFile(null);
      setVerRawFile(null);
      return;
    }
    const validation = validateSyntheticCertificateFile(f);
    if (!validation.ok) {
      setVerStatusMsg({ ok: false, text: validation.error });
      setVerFile(null);
      setVerRawFile(null);
      return;
    }
    setVerStatusMsg(null);
    setVerRawFile(f);
    setVerFile({
      name: f.name,
      mime: validation.mimeType,
      size: f.size,
    });
  };

  const buildVerificationInput = () => {
    if (!verFile) return null;
    return {
      fullName: verName,
      qualifications: verQuals,
      registrationNumber: verRegNo,
      issuingCouncil: verCouncil,
      specialisation: verSpec,
      hospitalAffiliation: verHosp,
      experienceYears: Number.isFinite(verExp) ? verExp : 0,
      consultationSchedule: verSched,
      certificateFileName: verFile.name,
      certificateMimeType: verFile.mime,
      certificateSizeBytes: verFile.size,
    };
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = buildVerificationInput();
    if (!input) {
      setVerStatusMsg({
        ok: false,
        text: 'Please attach a valid synthetic PDF/JPEG/PNG document (≤ 5 MB).',
      });
      return;
    }
    setVerSubmitting(true);
    const res = await submitDemoDoctorVerification(input, verRawFile);
    setVerSubmitting(false);
    if (res.ok) {
      setVerStatusMsg({
        ok: true,
        text: 'Saved to local Demo Review Queue with status "submitted" (IndexedDB preview attached). Never auto-verified — Platform Admin review is required.',
      });
      setVerName('');
      setVerRegNo('');
      setVerFile(null);
      setVerRawFile(null);
    } else {
      setVerStatusMsg({ ok: false, text: res.error || 'Demo submission failed.' });
    }
  };

  const handleSubmitLiveMetadata = async () => {
    const input = buildVerificationInput();
    if (!input) {
      setVerStatusMsg({
        ok: false,
        text: 'Attach a valid synthetic document first to record its filename, MIME type, and byte size metadata.',
      });
      return;
    }
    if (!verName.trim() || !verRegNo.trim()) {
      setVerStatusMsg({
        ok: false,
        text: 'Please fill in Doctor Full Name and Registration Number before submitting.',
      });
      return;
    }
    setVerSubmitting(true);
    const res = await submitLiveDoctorVerification(input);
    setVerSubmitting(false);
    if (res.ok) {
      setVerStatusMsg({
        ok: true,
        text: 'Live credential metadata saved to Firestore with status "submitted" (no binary file uploaded to Storage). Requires an authorized /admins/{uid} reviewer.',
      });
      setVerName('');
      setVerRegNo('');
      setVerFile(null);
      setVerRawFile(null);
    } else {
      setVerStatusMsg({ ok: false, text: res.error || 'Live Firestore submission failed.' });
    }
  };

  const handleOpenPreview = async (verificationId: string) => {
    setPreviewLoading(true);
    setPreviewError(null);
    const cert = await loadDemoCertificate(verificationId);
    setPreviewLoading(false);
    if (!cert) {
      setPreviewError('No local synthetic document preview is stored in this browser for this submission.');
      setPreviewCert(null);
      return;
    }
    setPreviewCert(cert);
  };

  const handleWalkInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!walkInName.trim() || !walkInDocId) return;
    const res = registerWalkIn({
      patientName: walkInName.trim(),
      doctorId: walkInDocId,
      urgencyLevel: walkInUrgency,
      vulnerabilityTags: walkInVuln,
      reason: walkInReason.trim() || undefined,
    });
    if (res.ok) {
      setAdminFeedback(`Walk-in patient registered with token ${res.token}.`);
      setWalkInName('');
      setWalkInReason('');
      setWalkInVuln([]);
    } else {
      setAdminFeedback(res.error || 'Walk-in registration failed.');
    }
  };

  const handleConfirmPriority = (e: React.FormEvent) => {
    e.preventDefault();
    if (!priorityTargetId) return;
    const res = confirmStaffQueuePriority(
      priorityTargetId,
      priorityUrgency,
      priorityReason,
      'Hospital Admin Desk (Demo)'
    );
    if (res.ok) {
      setAdminFeedback('Staff clinical priority confirmed and logged in immutable audit trail.');
      setPriorityTargetId(null);
      setPriorityReason('');
    } else {
      setAdminFeedback(res.error || 'Priority update rejected.');
    }
  };

  const handleGenerateAiSummary = async () => {
    if (!activeHospital) return;
    setAiSummaryLoading(true);
    setAiSummaryError(null);
    try {
      const peakUtil = Math.max(...forecast.points.map((p) => p.utilizationPct));
      const res = await fetch('/api/ai/admin-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hospitalName: activeHospital.name,
          peakHour: forecast.peakHour,
          totalWaiting: hospQueue.length,
          activeDoctors: hospDoctors.filter((d) => d.operationalState !== 'off_duty').length,
          registrationCounters: activeHospital.registrationCountersOpen || 2,
          peakUtilizationPct: peakUtil,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiSummaryError(data.error || 'AI administrative summary unavailable.');
      } else {
        setAiSummaryData(data);
      }
    } catch {
      setAiSummaryError('Unable to reach AI summary service.');
    } finally {
      setAiSummaryLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Role Tabs */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Operational Role Workspaces (Demo Sandbox)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Isolated demonstration dashboards for Doctor queue control, Hospital Admin triage/forecasting, and Platform Admin credential verification. Demo edits sync across tabs in this browser only.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          {[
            { id: 'doctor' as const, label: 'Doctor Workspace' },
            { id: 'hospital_admin' as const, label: 'Hospital Admin' },
            { id: 'platform_admin' as const, label: 'Platform Admin' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* ==================== DOCTOR WORKSPACE ==================== */}
      {activeTab === 'doctor' && activeDoctor && (
        <div className="space-y-6">
          {/* Doctor Selector & Operational State */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <label htmlFor="workspace-doc-select" className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                Acting as Participating Demo Clinician
              </label>
              <select
                id="workspace-doc-select"
                value={activeDoctor.id}
                onChange={(e) => {
                  setSelectedDoctorId(e.target.value);
                  markTourStepDone(4);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-white"
              >
                {demoState.doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} · {d.specialisation} ({d.hospitalName})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs space-y-1">
                <span className="text-slate-500 dark:text-slate-400 block">Operational Status</span>
                <select
                  value={activeDoctor.operationalState}
                  onChange={(e) =>
                    toggleDoctorState(activeDoctor.id, e.target.value as DoctorOperationalState)
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-white"
                >
                  {OP_STATES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => {
                  const res = callNextPatientForDoctor(activeDoctor.id);
                  setDoctorNotice(
                    res.ok
                      ? `Called token ${res.calledToken} into consultation.`
                      : res.error || 'Could not call next patient.'
                  );
                }}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Call Next Patient</span>
              </button>
            </div>
          </section>

          {doctorNotice && (
            <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between">
              <span>{doctorNotice}</span>
              <button type="button" onClick={() => setDoctorNotice(null)} className="underline ml-4">
                Dismiss
              </button>
            </div>
          )}

          {/* Active Consultation + Pending Requests */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              {/* Current Consultation Card */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    Active Consultation
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Avg {activeDoctor.avgConsultationMinutes || 10} min/visit
                  </span>
                </div>
                {inConsultationApt ? (
                  <div className="p-4 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Token <span className="font-mono">{inConsultationApt.token}</span> · {inConsultationApt.patientName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {inConsultationApt.slotLabel} · Urgency: {inConsultationApt.urgencyLevel.replace('_', ' ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const res = transitionAppointment(
                          inConsultationApt.id,
                          'completed',
                          activeDoctor.fullName
                        );
                        setDoctorNotice(
                          res.ok
                            ? `Consultation ${inConsultationApt.token} completed. Remaining queue recalculated.`
                            : res.error || 'Error completing consultation.'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Complete Consultation</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No patient currently inside consultation room. Click "Call Next Patient" above.
                  </p>
                )}
              </div>

              {/* Today's Sorted Priority Queue */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    Today’s Queue ({activeDoctorQueue.length})
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Deterministic Clinical Order
                  </span>
                </div>
                {activeDoctorQueue.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Queue is empty.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {activeDoctorQueue.map((q, idx) => (
                      <div key={q.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            #{idx + 1} · <span className="font-mono">{q.token}</span> · {q.patientNameForStaff}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {q.appointmentWindow} · State: {q.queueState.replace('_', ' ')} · Urgency:{' '}
                            {q.urgencyLevel.replace('_', ' ')}
                            {q.urgencyConfirmedByStaff ? ' (Staff confirmed)' : ' (Routine default)'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {q.queueState === 'waiting' && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = transitionAppointment(
                                  q.appointmentId,
                                  'in_consultation',
                                  activeDoctor.fullName
                                );
                                setDoctorNotice(
                                  res.ok
                                    ? `Started consultation for ${q.token}.`
                                    : res.error || 'Cannot start.'
                                );
                              }}
                              className="px-2.5 py-1 rounded border border-teal-600 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 font-medium"
                            >
                              Start Consult
                            </button>
                          )}
                          {q.queueState === 'waiting' && (
                            <button
                              type="button"
                              onClick={() =>
                                transitionAppointment(q.appointmentId, 'no_show', activeDoctor.fullName)
                              }
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              No-Show
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Incoming Appointment Requests */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Incoming Appointment Requests ({pendingRequests.length})
                </h2>
                {pendingRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No unconfirmed appointment requests pending.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {pendingRequests.map((apt) => (
                      <div key={apt.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            <span className="font-mono">{apt.token}</span> · {apt.patientName}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            Requested Window: {apt.slotLabel}
                            {apt.vulnerabilityTags.length > 0
                              ? ` · Tags: ${apt.vulnerabilityTags.join(', ')}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              transitionAppointment(apt.id, 'confirmed', activeDoctor.fullName);
                              setDoctorNotice(`Accepted appointment ${apt.token} into live queue.`);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold hover:bg-teal-800"
                          >
                            Accept & Queue
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              transitionAppointment(apt.id, 'cancelled', activeDoctor.fullName)
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Throughput Chart, Replies, Reviews, Credential Upload */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                  OPD Window Throughput (Demo)
                </h3>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={docThroughputSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="window" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="patients" name="Patients" fill="#0f766e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Quick Doctor Reply to Active Appointment Thread */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Reply to Queued Patient</span>
                </h3>
                {docAppointments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No active or upcoming appointments assigned to this clinician yet.
                  </p>
                ) : (
                  <>
                    <select
                      value={docReplyConvId || `conv_${docAppointments[0].id}`}
                      onChange={(e) => setDocReplyConvId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                    >
                      {docAppointments.map((a) => (
                        <option key={a.id} value={`conv_${a.id}`}>
                          {a.token} · {a.patientName}
                        </option>
                      ))}
                    </select>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const conv = docReplyConvId || `conv_${docAppointments[0].id}`;
                        if (!conv || !docReplyText.trim()) return;
                        sendChatMessage(conv, docReplyText, 'doctor');
                        setDocReplyText('');
                        setDoctorNotice('Reply delivered to patient appointment thread.');
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={docReplyText}
                        onChange={(e) => setDocReplyText(e.target.value)}
                        placeholder="Send delay update or prep note..."
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-teal-700 text-white"
                      >
                        <Send className="w-3 h-3" />
                        <span>Send</span>
                      </button>
                    </form>
                  </>
                )}
              </div>

              {/* Doctor Credential Verification Onboarding */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <FileUp className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    Doctor Credential Verification Onboarding
                  </h3>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-950 dark:text-amber-200">
                  Demonstration verification only. Use synthetic documents. Do not upload real medical certificates or confidential information.
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Attach a synthetic PDF, JPEG, or PNG (≤ 5 MB). Stored in browser-local IndexedDB for Demo Platform Admin inspection — never auto-verified and never uploaded to Firebase Storage.
                </p>
                <form onSubmit={handleSubmitVerification} className="space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    placeholder="Doctor Full Name"
                    value={verName}
                    onChange={(e) => setVerName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Registration No. (e.g. MP-29104-DEMO)"
                      value={verRegNo}
                      onChange={(e) => setVerRegNo(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Qualifications"
                      value={verQuals}
                      onChange={(e) => setVerQuals(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={verSpec}
                      onChange={(e) => setVerSpec(e.target.value as SpecialityCategory)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                    >
                      {SPECIALITIES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={verExp}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) setVerExp(Math.max(0, Math.min(75, val)));
                      }}
                      placeholder="Years exp"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 tabular-nums"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Issuing Medical Council"
                    value={verCouncil}
                    onChange={(e) => setVerCouncil(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Hospital / Clinic Affiliation"
                    value={verHosp}
                    onChange={(e) => setVerHosp(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Consultation Schedule"
                    value={verSched}
                    onChange={(e) => setVerSched(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                  <label className="block">
                    <span className="text-slate-600 dark:text-slate-300 block mb-1">
                      Synthetic Registration Document (PDF/JPG/PNG, max 5 MB)
                    </span>
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png"
                      onChange={handleFileChange}
                      className="w-full text-xs file:mr-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:bg-slate-200 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-200"
                    />
                  </label>
                  {verFile && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Attached locally: <span className="font-mono">{verFile.name}</span> ({Math.max(1, Math.round(verFile.size / 1024))} KB)
                    </p>
                  )}
                  {verStatusMsg && (
                    <p
                      className={`text-xs ${
                        verStatusMsg.ok
                          ? 'text-teal-800 dark:text-teal-300'
                          : 'text-red-700 dark:text-red-300'
                      }`}
                    >
                      {verStatusMsg.text}
                    </p>
                  )}
                  <div className="space-y-2">
                    <button
                      type="submit"
                      disabled={verSubmitting}
                      className="w-full py-2 font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50"
                    >
                      {verSubmitting ? 'Submitting...' : 'Submit to Demo Review Queue'}
                    </button>
                    {firebaseUser && (
                      <button
                        type="button"
                        disabled={verSubmitting}
                        onClick={handleSubmitLiveMetadata}
                        className="w-full py-2 font-semibold rounded-lg border border-teal-700 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 disabled:opacity-50"
                      >
                        Submit Metadata to Live Firestore (No File Upload)
                      </button>
                    )}
                  </div>
                </form>
              </div>

              {docReviews.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2 text-xs">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    Recent Verified Patient Reviews
                  </h3>
                  {docReviews.map((r) => (
                    <div key={r.id} className="pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="font-semibold">
                        {r.overall}/5 · {r.patientAlias}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{r.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== HOSPITAL ADMIN WORKSPACE ==================== */}
      {activeTab === 'hospital_admin' && activeHospital && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <label htmlFor="admin-hosp-select" className="text-xs text-slate-500 dark:text-slate-400 block">
                Participating Demo Hospital
              </label>
              <select
                id="admin-hosp-select"
                value={activeHospital.id}
                onChange={(e) => setSelectedHospId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-white"
              >
                {demoState.hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.locality})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Registration Counters Open</span>
                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateHospitalCounters(
                        activeHospital.id,
                        (activeHospital.registrationCountersOpen || 2) - 1
                      )
                    }
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                  >
                    −
                  </button>
                  <span className="font-mono font-bold text-sm tabular-nums">
                    {activeHospital.registrationCountersOpen || 2}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateHospitalCounters(
                        activeHospital.id,
                        (activeHospital.registrationCountersOpen || 2) + 1
                      )
                    }
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                  >
                    +
                  </button>
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Active Queued Patients</span>
                <span className="font-display font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                  {hospQueue.length}
                </span>
              </div>
            </div>
          </section>

          {adminFeedback && (
            <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between">
              <span>{adminFeedback}</span>
              <button type="button" onClick={() => setAdminFeedback(null)} className="underline ml-4">
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Walk-in Assisted Registration + Staff Triage Priority Queue */}
            <div className="lg:col-span-6 space-y-6">
              <form
                onSubmit={handleWalkInSubmit}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs"
              >
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Assisted Walk-In Counter Registration</span>
                </h2>
                <p className="text-slate-500 dark:text-slate-400">
                  Ensures non-smartphone / walk-in patients receive equitable queue tokens and parity protection.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Patient Full Name"
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                  <select
                    value={walkInDocId}
                    onChange={(e) => setWalkInDocId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    {demoState.doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} ({d.specialisation})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    value={walkInUrgency}
                    onChange={(e) => setWalkInUrgency(e.target.value as ClinicalUrgencyLevel)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="routine">Routine OPD</option>
                    <option value="priority_vulnerable">Clinical Vulnerability Priority</option>
                    <option value="staff_urgent">Staff-Confirmed Urgent</option>
                    <option value="emergency_bypass">Emergency Room Bypass</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Triage / Desk Note"
                    value={walkInReason}
                    onChange={(e) => setWalkInReason(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  {(['infant', 'child', 'elderly', 'accessibility'] as const).map((tag) => (
                    <label key={tag} className="inline-flex items-center gap-1.5 cursor-pointer capitalize">
                      <input
                        type="checkbox"
                        checked={walkInVuln.includes(tag)}
                        onChange={(e) =>
                          setWalkInVuln((prev) =>
                            e.target.checked ? [...prev, tag] : prev.filter((t) => t !== tag)
                          )
                        }
                      />
                      <span>{tag}</span>
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                >
                  Issue Walk-In Token
                </button>
              </form>

              {/* Queue Supervision & Staff Priority Confirmation */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Hospital Queue & Staff Clinical Priority Controls
                </h2>
                {hospQueue.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No patients currently queued at {activeHospital.name}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {hospQueue.map((q) => (
                      <div key={q.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            <span className="font-mono">{q.token}</span> · {q.patientNameForStaff}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {q.department} · Urgency: {q.urgencyLevel.replace('_', ' ')}
                            {q.isWalkIn ? ' · Walk-in' : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPriorityTargetId(q.id)}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-teal-600 font-medium self-start sm:self-auto"
                        >
                          Confirm / Adjust Priority
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {priorityTargetId && (
                  <form
                    onSubmit={handleConfirmPriority}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-teal-300 dark:border-teal-800 space-y-2.5 mt-3"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Staff-Confirmed Priority Override (Audit Logged)
                    </p>
                    <select
                      value={priorityUrgency}
                      onChange={(e) => setPriorityUrgency(e.target.value as ClinicalUrgencyLevel)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                    >
                      <option value="staff_urgent">Staff-Confirmed Urgent</option>
                      <option value="priority_vulnerable">Priority Vulnerable</option>
                      <option value="emergency_bypass">Emergency Bypass</option>
                      <option value="routine">Routine</option>
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Mandatory clinical or operational justification..."
                      value={priorityReason}
                      onChange={(e) => setPriorityReason(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold"
                      >
                        Confirm & Log Override
                      </button>
                      <button
                        type="button"
                        onClick={() => setPriorityTargetId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Congestion Forecast, Recommendations, AI Summary & Audit Log */}
            <div className="lg:col-span-6 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                      Hourly Arrival & Congestion Forecast (Synthetic Model)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Peak hour: {forecast.peakHour} · Statistical arrival curve vs active clinician capacity
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <select
                      value={dayType}
                      onChange={(e) => setDayType(e.target.value as typeof dayType)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                    >
                      <option value="weekday">Weekday</option>
                      <option value="saturday">Saturday Peak</option>
                      <option value="sunday">Sunday Reduced</option>
                    </select>
                    <input
                      type="number"
                      min={6}
                      max={60}
                      value={baseHourlyDemand}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setBaseHourlyDemand(Math.max(4, Math.min(80, val)));
                          markTourStepDone(11);
                        }
                      }}
                      aria-label="Base hourly arrival demand"
                      className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 tabular-nums"
                    />
                  </div>
                </div>

                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={forecast.points}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="hourLabel" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="upperBoundArrivals"
                        name="Upper 80% Band"
                        stroke="#94a3b8"
                        fill="#cbd5e1"
                        fillOpacity={0.25}
                      />
                      <Area
                        type="monotone"
                        dataKey="expectedArrivals"
                        name="Expected Arrivals"
                        stroke="#0f766e"
                        fill="#0f766e"
                        fillOpacity={0.2}
                      />
                      <Area
                        type="monotone"
                        dataKey="consultationCapacity"
                        name="Hourly Doctor Capacity"
                        stroke="#d97706"
                        fill="none"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Explainable Resource Recommendations */}
                <div className="space-y-2">
                  {forecast.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      onClick={() => markTourStepDone(12)}
                      className={`p-3 rounded-lg border text-xs space-y-1 ${
                        rec.severity === 'critical'
                          ? 'border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30'
                          : rec.severity === 'warning'
                            ? 'border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-white">{rec.title}</div>
                      <p className="text-slate-600 dark:text-slate-300">{rec.explanation}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Basis: {rec.statBasis}</p>
                    </div>
                  ))}
                </div>

                {/* AI Administrative Summary */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                  <button
                    type="button"
                    disabled={aiSummaryLoading}
                    onClick={handleGenerateAiSummary}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-700 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiSummaryLoading ? 'Summarising...' : 'Generate AI Operational Summary'}</span>
                  </button>
                  {aiSummaryError && <p className="text-xs text-amber-700 dark:text-amber-300">{aiSummaryError}</p>}
                  {aiSummaryData && (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1.5">
                      <p className="text-slate-800 dark:text-slate-200">{aiSummaryData.executiveSummary}</p>
                      <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-0.5">
                        {aiSummaryData.actionSuggestions.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Immutable Override Audit Log */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Queue & Triage Audit Trail
                </h2>
                {demoState.auditLogs.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">No audit events recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto">
                    {demoState.auditLogs.map((ev) => (
                      <div key={ev.id} className="py-2 space-y-0.5">
                        <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                          <span>
                            {ev.action} · <span className="font-mono">{ev.targetToken}</span>
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {new Date(ev.timestampIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{ev.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PLATFORM ADMIN CONSOLE ==================== */}
      {activeTab === 'platform_admin' && (
        <div className="space-y-6">
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200">
            Demonstration verification queue only. Previewed documents are synthetic local browser attachments stored in IndexedDB—real medical certificates or sensitive records must not be uploaded.
          </div>

          {previewError && (
            <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between">
              <span>{previewError}</span>
              <button type="button" onClick={() => setPreviewError(null)} className="underline ml-4">
                Dismiss
              </button>
            </div>
          )}

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Doctor Verification Review Queue */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>Demo Doctor Verification Review Queue</span>
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {demoState.verifications.length} submissions
                  </span>
                </div>

                {demoState.verifications.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No demonstration credential submissions pending review.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {demoState.verifications.map((ver) => (
                      <div key={ver.id} className="py-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-sm text-slate-900 dark:text-white">
                              {ver.fullName}
                            </span>{' '}
                            <span className="text-slate-500 dark:text-slate-400">
                              · {ver.specialisation} · {ver.registrationNumber}
                            </span>
                          </div>
                          <span className="font-semibold capitalize text-teal-800 dark:text-teal-300">
                            {ver.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">
                          {ver.qualifications} · {ver.issuingCouncil} · {ver.hospitalAffiliation} · Certificate:{' '}
                          <span className="font-mono">{ver.certificateFileName}</span>
                        </p>
                        {ver.reviewerNotes && (
                          <p className="text-slate-500 dark:text-slate-400">Notes: {ver.reviewerNotes}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {(ver.hasLocalAttachment || ver.id === 'ver_demo_pending_1') && (
                            <button
                              type="button"
                              disabled={previewLoading}
                              onClick={() => handleOpenPreview(ver.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-teal-600 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 font-medium"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Preview Synthetic Doc</span>
                            </button>
                          )}
                          <input
                            type="text"
                            placeholder="Reviewer notes..."
                            value={reviewerNotesMap[ver.id] || ''}
                            onChange={(e) =>
                              setReviewerNotesMap((p) => ({ ...p, [ver.id]: e.target.value }))
                            }
                            className="flex-1 min-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              reviewDoctorVerification(
                                ver.id,
                                'under_review',
                                reviewerNotesMap[ver.id] || 'Credentials under manual inspection.'
                              )
                            }
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                          >
                            Under Review
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              reviewDoctorVerification(
                                ver.id,
                                'verified',
                                reviewerNotesMap[ver.id] || 'Medical registration certificate verified.'
                              )
                            }
                            className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold"
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              reviewDoctorVerification(
                                ver.id,
                                'rejected',
                                reviewerNotesMap[ver.id] || 'Registration number mismatch.'
                              )
                            }
                            className="px-2.5 py-1 rounded border border-red-300 text-red-700 dark:text-red-300"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              reviewDoctorVerification(
                                ver.id,
                                'suspended',
                                reviewerNotesMap[ver.id] || 'Temporarily suspended pending audit.'
                              )
                            }
                            className="px-2.5 py-1 rounded border border-amber-300 text-amber-800 dark:text-amber-300"
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Isolated Live Firestore Verification Queue (Authenticated Only) */}
              {firebaseUser && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                      Live Authenticated Credential Submissions (Firestore)
                    </h2>
                    <span className="text-slate-500 dark:text-slate-400">
                      {isFirestoreAdmin ? 'Authorized /admins/{uid}' : 'Applicant Read-Only View'}
                    </span>
                  </div>
                  {liveAdminNotice && (
                    <p className="text-teal-800 dark:text-teal-300">{liveAdminNotice}</p>
                  )}
                  {liveVerifications.length === 0 ? (
                    <p className="text-slate-500 dark:text-slate-400">
                      No live Firestore verification metadata submissions found for this account.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {liveVerifications.map((lv) => (
                        <div key={lv.id} className="py-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {lv.fullName} · {lv.specialisation} ({lv.registrationNumber})
                            </span>
                            <span className="capitalize font-semibold text-teal-800 dark:text-teal-300">
                              {lv.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">
                            {lv.qualifications} · {lv.hospitalAffiliation} · Metadata: <span className="font-mono">{lv.certificateFileName}</span>
                          </p>
                          {lv.reviewerNotes && (
                            <p className="text-slate-500 dark:text-slate-400">Notes: {lv.reviewerNotes}</p>
                          )}
                          {isFirestoreAdmin && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <input
                                type="text"
                                placeholder="Live reviewer notes..."
                                value={reviewerNotesMap[lv.id] || ''}
                                onChange={(e) =>
                                  setReviewerNotesMap((p) => ({ ...p, [lv.id]: e.target.value }))
                                }
                                className="flex-1 min-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1"
                              />
                              {(['under_review', 'verified', 'rejected', 'suspended'] as const).map((dec) => (
                                <button
                                  key={dec}
                                  type="button"
                                  onClick={async () => {
                                    const res = await reviewLiveDoctorVerification(
                                      lv.id,
                                      dec,
                                      reviewerNotesMap[lv.id] || `Marked ${dec}`
                                    );
                                    setLiveAdminNotice(
                                      res.ok
                                        ? `Live submission updated to "${dec}".`
                                        : res.error || 'Update denied by Firestore rules.'
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 capitalize"
                                >
                                  {dec.replace('_', ' ')}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Review Moderation & Governance Audit Log */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Review Moderation Queue</span>
                </h2>
                {demoState.reviews.filter((r) => r.reported).length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No flagged reviews pending moderation.
                  </p>
                ) : (
                  demoState.reviews
                    .filter((r) => r.reported)
                    .map((r) => (
                      <div key={r.id} className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 space-y-2">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {r.patientAlias} · {r.overall}/5
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{r.comment}</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => moderateReview(r.id, 'dismiss')}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                          >
                            Dismiss Flag
                          </button>
                          <button
                            type="button"
                            onClick={() => moderateReview(r.id, 'remove')}
                            className="px-2.5 py-1 rounded bg-red-600 text-white"
                          >
                            Remove Review
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Platform Governance Audit Trail</span>
                </h2>
                {demoState.auditLogs.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">No audit entries yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto">
                    {demoState.auditLogs.map((ev) => (
                      <div key={ev.id} className="py-2">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {ev.action} · <span className="font-mono">{ev.targetToken}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">
                          {ev.actorName}: {ev.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Synthetic Certificate Preview Modal (IndexedDB Local Only) */}
      {previewCert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cert-preview-title"
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  Browser-Local Synthetic Document Preview (IndexedDB)
                </p>
                <h2 id="cert-preview-title" className="text-base font-display font-bold text-slate-900 dark:text-white">
                  {previewCert.fileName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {previewCert.mimeType} · {Math.max(1, Math.round(previewCert.sizeBytes / 1024))} KB
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                aria-label="Close certificate preview"
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-950 overflow-hidden max-h-[65vh] flex items-center justify-center">
              {previewCert.mimeType.startsWith('image/') ? (
                <img
                  src={previewCert.dataUrl}
                  alt={`Synthetic certificate ${previewCert.fileName}`}
                  className="max-h-[60vh] w-auto object-contain"
                />
              ) : (
                <object
                  data={previewCert.dataUrl}
                  type="application/pdf"
                  className="w-full h-[55vh]"
                >
                  <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-300 space-y-2">
                    <p>Inline PDF preview is not supported by this browser viewer.</p>
                    <a
                      href={previewCert.dataUrl}
                      download={previewCert.fileName}
                      className="inline-block px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold"
                    >
                      Download Synthetic PDF
                    </a>
                  </div>
                </object>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 text-xs">
              <a
                href={previewCert.dataUrl}
                download={previewCert.fileName}
                className="text-teal-700 dark:text-teal-400 underline"
              >
                Download Local File
              </a>
              <button
                type="button"
                onClick={() => setPreviewCert(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
