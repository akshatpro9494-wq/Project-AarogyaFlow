import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Languages,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAarogya } from '../context/AarogyaContext';
import { estimateWaitRange, sortQueueDeterministically } from '../core/queueEngine';
import { canTransitionAppointment } from '../core/appointmentMachine';
import { JABALPUR_LOCALITIES } from '../data/jabalpurDirectory';

const RESCHEDULE_SLOTS = ['10:45 AM', '11:30 AM', '12:15 PM', '02:30 PM', '04:15 PM'];

export default function PatientQueueAndMessagesPage() {
  const navigate = useNavigate();
  const {
    demoState,
    transitionAppointment,
    sendChatMessage,
    submitReview,
    reportReview,
    familyMembers,
    addFamilyMember,
    removeFamilyMember,
    firebaseUser,
    userRole,
    requestedRole,
    signInWithGoogle,
    updateFirebaseUserRoleOnboarding,
    language,
    markTourStepDone,
  } = useAarogya();

  const patientAppointments = useMemo(
    () => demoState.appointments.filter((a) => a.patientUid === 'demo_patient_1'),
    [demoState.appointments]
  );

  const [selectedAptId, setSelectedAptId] = useState<string>(() => patientAppointments[0]?.id || '');
  const activeApt =
    patientAppointments.find((a) => a.id === selectedAptId) || patientAppointments[0] || null;

  // Messaging state
  const [messageInput, setMessageInput] = useState('');
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [translatedOverrides, setTranslatedOverrides] = useState<Record<string, string>>({});
  const [translateNotice, setTranslateNotice] = useState<string | null>(null);
  const [blockedConvs, setBlockedConvs] = useState<Record<string, boolean>>({});
  const [reportedMsgs, setReportedMsgs] = useState<Record<string, boolean>>({});

  // Reschedule modal state
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Review state
  const [commRating, setCommRating] = useState(5);
  const [profRating, setProfRating] = useState(5);
  const [puncRating, setPuncRating] = useState(4);
  const [expRating, setExpRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  // Family member form
  const [famName, setFamName] = useState('');
  const [famRel, setFamRel] = useState<'child' | 'parent' | 'spouse' | 'elderly_dependant' | 'other'>('child');
  const [famAge, setFamAge] = useState(8);
  const [famConsent, setFamConsent] = useState(true);
  const [famNeeds, setFamNeeds] = useState('');

  // Account onboarding state
  const [onboardRole, setOnboardRole] = useState<'patient' | 'doctor_applicant' | 'hospital_admin_applicant'>(requestedRole);
  const [onboardName, setOnboardName] = useState(firebaseUser?.displayName || '');
  const [onboardLocality, setOnboardLocality] = useState<string>(JABALPUR_LOCALITIES[1]);
  const [onboardSaving, setOnboardSaving] = useState(false);
  const [onboardStatus, setOnboardStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const activeQueueEntry = activeApt
    ? demoState.queue.find((q) => q.appointmentId === activeApt.id) || null
    : null;

  const doctorQueue = activeApt
    ? sortQueueDeterministically(demoState.queue.filter((q) => q.doctorId === activeApt.doctorId))
    : [];

  const activeDoc = activeApt ? demoState.doctors.find((d) => d.id === activeApt.doctorId) : null;

  const waitEstimate = activeQueueEntry
    ? estimateWaitRange({
        targetEntryId: activeQueueEntry.id,
        doctorQueue,
        activeDoctors: activeDoc?.operationalState === 'off_duty' ? 0 : 1,
        avgConsultMinutes: activeDoc?.avgConsultationMinutes || 10,
        isDoctorOnBreak: activeDoc?.operationalState === 'on_break',
      })
    : null;

  const conversationId = activeApt ? `conv_${activeApt.id}` : '';
  const convMessages = demoState.messages.filter((m) => m.conversationId === conversationId);

  const existingReview = activeApt
    ? demoState.reviews.find((r) => r.appointmentId === activeApt.id)
    : undefined;

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversationId || !messageInput.trim() || blockedConvs[conversationId]) return;
    sendChatMessage(conversationId, messageInput, 'patient');
    setMessageInput('');
  };

  const handleTranslateMessage = async (msgId: string, text: string) => {
    setTranslatingId(msgId);
    setTranslateNotice(null);
    const targetLanguage = language === 'hi' ? 'hi' : 'en';
    try {
      const res = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, targetLanguage }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTranslateNotice(data.error || 'Live AI translation unavailable right now.');
      } else if (data.translatedText) {
        setTranslatedOverrides((prev) => ({ ...prev, [msgId]: data.translatedText }));
      }
    } catch {
      setTranslateNotice('Unable to reach translation endpoint.');
    } finally {
      setTranslatingId(null);
    }
  };

  const handleCancelAppointment = () => {
    if (!activeApt) return;
    const res = transitionAppointment(activeApt.id, 'cancelled', 'Priya Sharma (Demo Patient)');
    setActionFeedback(res.ok ? `Appointment ${activeApt.token} cancelled.` : res.error || 'Cannot cancel.');
  };

  const handleReschedule = (slot: string) => {
    if (!activeApt) return;
    const res = transitionAppointment(
      activeApt.id,
      'rescheduled',
      'Priya Sharma (Demo Patient)',
      slot
    );
    setRescheduleOpen(false);
    setActionFeedback(
      res.ok
        ? `Appointment ${activeApt.token} rescheduled to ${slot}.`
        : res.error || 'Reschedule failed.'
    );
  };

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApt) return;
    const overall = Number(((commRating + profRating + puncRating + expRating) / 4).toFixed(1));
    const res = submitReview({
      appointmentId: activeApt.id,
      communication: commRating,
      professionalism: profRating,
      punctuality: puncRating,
      experience: expRating,
      overall,
      comment: reviewComment,
    });
    if (res.ok) {
      setReviewComment('');
      setReviewFeedback('Verified review published to doctor profile.');
    } else {
      setReviewFeedback(res.error || 'Could not submit review.');
    }
  };

  const handleAddFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!famName.trim()) return;
    if (famAge < 18 && !famConsent) return;
    await addFamilyMember({
      fullName: famName.trim(),
      relationship: famRel,
      ageYears: Number(famAge),
      guardianConsent: famConsent,
      accessibilityNeeds: famNeeds.trim() || undefined,
    });
    setFamName('');
    setFamNeeds('');
  };

  const handleSaveOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setOnboardSaving(true);
    setOnboardStatus(null);
    const res = await updateFirebaseUserRoleOnboarding(onboardRole, {
      displayName: onboardName.trim() || firebaseUser.displayName || 'User',
      locality: onboardLocality,
    });
    setOnboardSaving(false);
    if (res.ok) {
      setOnboardStatus({
        ok: true,
        text: `Onboarding preference (${onboardRole.replace(/_/g, ' ')}) saved to Firestore. Verified clinician/admin privileges still require Platform Admin review.`,
      });
    } else {
      setOnboardStatus({
        ok: false,
        text: res.error || 'Could not save onboarding profile to Firestore.',
      });
    }
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            My Queue, Appointments & Messaging
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Track live deterministic queue position, exchange bilingual appointment messages, manage dependants, and rate completed visits.
          </p>
        </div>
        <button
          type="button"
          onClick={() => markTourStepDone(6)}
          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto"
        >
          Mark Queue Tour Step Checked
        </button>
      </header>

      {actionFeedback && (
        <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-xs text-teal-900 dark:text-teal-200 flex items-center justify-between">
          <span>{actionFeedback}</span>
          <button type="button" onClick={() => setActionFeedback(null)} className="underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Appointments Selector + Live Queue Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            Your Appointments (Demo Session)
          </h2>
          {patientAppointments.length === 0 ? (
            <div className="space-y-3 py-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No demonstration appointments booked yet.
              </p>
              <button
                type="button"
                onClick={() => navigate('/discover')}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
              >
                Find & Book Participating Doctor
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {patientAppointments.map((apt) => {
                const isSelected = activeApt?.id === apt.id;
                return (
                  <button
                    key={apt.id}
                    type="button"
                    onClick={() => {
                      setSelectedAptId(apt.id);
                      markTourStepDone(9);
                    }}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                      <span className="font-mono">{apt.token}</span>
                      <span className="capitalize text-teal-700 dark:text-teal-300">
                        {apt.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-100 mt-1">
                      {apt.doctorName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {apt.department} · {apt.slotLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-6">
          {activeApt && (
            <>
              {/* Live Token & Wait-Time Card */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {activeApt.hospitalName} · {activeApt.department}
                    </p>
                    <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                      Token <span className="font-mono text-teal-700 dark:text-teal-400">{activeApt.token}</span> ·{' '}
                      {activeApt.doctorName}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Patient: {activeApt.patientName} · Window: {activeApt.slotLabel} · Urgency:{' '}
                      {activeApt.urgencyLevel.replace('_', ' ')}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Estimated Wait Window</div>
                    <div className="text-2xl font-display font-bold text-teal-800 dark:text-teal-300 tabular-nums">
                      {waitEstimate
                        ? waitEstimate.rangeLabel
                        : activeApt.status === 'completed'
                          ? 'Consultation Completed'
                          : activeApt.status === 'cancelled'
                            ? 'Cancelled'
                            : 'Awaiting Confirmation'}
                    </div>
                    {waitEstimate && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {waitEstimate.patientsAhead} patient(s) ahead · Now serving{' '}
                        <span className="font-mono font-semibold">{waitEstimate.currentToken || '—'}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Anonymous Public Queue Strip */}
                {doctorQueue.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Doctor Queue Order (Anonymous Patient Codes Only)</span>
                      <span className="tabular-nums">{doctorQueue.length} active entries</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      {doctorQueue.slice(0, 8).map((q, idx) => {
                        const isMine = q.appointmentId === activeApt.id;
                        return (
                          <div
                            key={q.id}
                            className={`p-2 rounded-lg border ${
                              isMine
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="font-mono font-semibold">
                              #{idx + 1} · {q.patientDisplayCode}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                              {q.queueState.replace('_', ' ')}
                              {q.isWalkIn ? ' · Walk-in' : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Patient Lifecycle Actions */}
                <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                  {canTransitionAppointment(activeApt.status, 'rescheduled') && (
                    <button
                      type="button"
                      onClick={() => setRescheduleOpen((o) => !o)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Reschedule Window</span>
                    </button>
                  )}
                  {canTransitionAppointment(activeApt.status, 'cancelled') && (
                    <button
                      type="button"
                      onClick={handleCancelAppointment}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel Appointment</span>
                    </button>
                  )}
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Timeline: {activeApt.timeline.map((t) => t.state.replace('_', ' ')).join(' → ')}
                  </span>
                </div>

                {rescheduleOpen && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Select a new time window:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {RESCHEDULE_SLOTS.map((slot) => {
                        const isSame = activeApt.slotLabel === slot;
                        const isTakenByOther = demoState.appointments.some(
                          (a) =>
                            a.id !== activeApt.id &&
                            a.doctorId === activeApt.doctorId &&
                            a.slotLabel === slot &&
                            a.status !== 'cancelled' &&
                            a.status !== 'completed' &&
                            a.status !== 'no_show'
                        );
                        const disabled = isSame || isTakenByOther;
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleReschedule(slot)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border tabular-nums ${
                              disabled
                                ? 'border-slate-200 dark:border-slate-800 text-slate-400 cursor-not-allowed bg-slate-100 dark:bg-slate-900'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-teal-600'
                            }`}
                          >
                            {slot}
                            {isSame ? ' (Current)' : isTakenByOther ? ' (Booked)' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Appointment-Linked EN/HI Messaging */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                      Appointment Coordination Chat (EN / HI)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBlockedConvs((prev) => ({
                        ...prev,
                        [conversationId]: !prev[conversationId],
                      }))
                    }
                    className="text-xs text-slate-500 dark:text-slate-400 hover:underline"
                  >
                    {blockedConvs[conversationId] ? 'Unblock Thread' : 'Block / Mute Thread'}
                  </button>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Use this thread for arrival updates, test prep instructions, or delay notifications. For medical emergencies, call 112 immediately — do not wait for chat replies.
                </p>

                {translateNotice && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">{translateNotice}</p>
                )}

                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {convMessages.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                      No messages in this appointment thread yet.
                    </p>
                  ) : (
                    convMessages.map((msg) => {
                      const shownTranslation = translatedOverrides[msg.id] || msg.translatedText;
                      return (
                        <div
                          key={msg.id}
                          className={`p-3 rounded-lg border text-xs space-y-1 ${
                            msg.senderRole === 'patient'
                              ? 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-900 ml-6'
                              : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 mr-6'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {msg.senderName}
                            </span>
                            <span>{new Date(msg.timestampIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <p className="text-slate-900 dark:text-slate-100">{msg.text}</p>
                          {shownTranslation && (
                            <p className="text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                              Translation: {shownTranslation}
                            </p>
                          )}
                          <div className="flex items-center gap-3 pt-1 text-[11px]">
                            <button
                              type="button"
                              disabled={translatingId === msg.id}
                              onClick={() => handleTranslateMessage(msg.id, msg.text)}
                              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                            >
                              <Languages className="w-3 h-3" />
                              <span>{translatingId === msg.id ? 'Translating...' : 'Translate'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setReportedMsgs((p) => ({ ...p, [msg.id]: true }))}
                              className="text-slate-500 hover:text-red-600 dark:text-slate-400"
                            >
                              {reportedMsgs[msg.id] ? 'Reported' : 'Report'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {!blockedConvs[conversationId] && (
                  <form onSubmit={handleSendMessage} className="flex gap-2">
                    <label htmlFor="patient-chat-input" className="sr-only">
                      Message doctor desk
                    </label>
                    <input
                      id="patient-chat-input"
                      type="text"
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      placeholder={
                        language === 'hi'
                          ? 'अस्पताल/डॉक्टर डेस्क को संदेश लिखें...'
                          : 'Send an arrival or coordination note (English or Hindi)...'
                      }
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </form>
                )}
              </div>

              {/* Verified Completed-Appointment Review */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    Verified Consultation Review
                  </h3>
                  <Star className="w-4 h-4 text-amber-500" />
                </div>

                {activeApt.status !== 'completed' ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Reviews are strictly locked until this appointment reaches <strong className="font-semibold">completed</strong> status. Complete the consultation in Doctor Workspace (Demo) to unlock verified feedback.
                  </p>
                ) : existingReview ? (
                  <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Overall {existingReview.overall}/5 · Verified Visit
                      </span>
                      <button
                        type="button"
                        onClick={() => reportReview(existingReview.id)}
                        className="text-slate-500 hover:text-red-600 underline"
                      >
                        {existingReview.reported ? 'Reported to Moderation' : 'Report Issue'}
                      </button>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{existingReview.comment}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Communication {existingReview.communication}/5 · Professionalism {existingReview.professionalism}/5 · Punctuality {existingReview.punctuality}/5 · Experience {existingReview.experience}/5
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitReview} className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      {[
                        { label: 'Communication', val: commRating, set: setCommRating },
                        { label: 'Professionalism', val: profRating, set: setProfRating },
                        { label: 'Punctuality', val: puncRating, set: setPuncRating },
                        { label: 'Overall Care', val: expRating, set: setExpRating },
                      ].map((item) => (
                        <label key={item.label} className="space-y-1 block">
                          <span className="text-slate-600 dark:text-slate-300 font-medium">{item.label}</span>
                          <select
                            value={item.val}
                            onChange={(e) => item.set(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {n} / 5
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-600 dark:text-slate-300 font-medium">
                        Consultation Experience Comment
                      </span>
                      <textarea
                        rows={2}
                        required
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Share clarity of explanation, waiting room fairness, and staff coordination..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    {reviewFeedback && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">{reviewFeedback}</p>
                    )}
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                    >
                      Submit Verified Review
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Family Profiles + Firebase Account Onboarding */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Family Profiles */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Family Profiles & Dependant Consent</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {firebaseUser ? 'Synced to Firestore' : 'Demo Profile Store'}
            </span>
          </div>

          <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {familyMembers.map((m) => (
              <li key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {m.fullName} · <span className="capitalize">{m.relationship.replace('_', ' ')}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Age {m.ageYears} yrs · Guardian consent: {m.guardianConsent ? 'Confirmed' : 'Pending'}
                    {m.accessibilityNeeds ? ` · ${m.accessibilityNeeds}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeFamilyMember(m.id)}
                  aria-label={`Remove ${m.fullName}`}
                  className="p-1.5 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>

          <form onSubmit={handleAddFamily} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs">
            <p className="font-semibold text-slate-800 dark:text-slate-200">Add Dependant Profile</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="Full Name"
                value={famName}
                onChange={(e) => setFamName(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-slate-900 dark:text-slate-100"
              />
              <input
                type="number"
                min={0}
                max={115}
                required
                value={famAge}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setFamAge(Math.max(0, Math.min(125, val)));
                }}
                placeholder="Age"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={famRel}
                onChange={(e) => setFamRel(e.target.value as typeof famRel)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-slate-900 dark:text-slate-100"
              >
                <option value="child">Child (Minor)</option>
                <option value="elderly_dependant">Elderly Dependant</option>
                <option value="parent">Parent</option>
                <option value="spouse">Spouse</option>
                <option value="other">Other Dependant</option>
              </select>
              <input
                type="text"
                placeholder="Accessibility needs (e.g. Wheelchair)"
                value={famNeeds}
                onChange={(e) => setFamNeeds(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-slate-900 dark:text-slate-100"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={famConsent}
                onChange={(e) => setFamConsent(e.target.checked)}
                required={famAge < 18}
              />
              <span>I confirm guardian / authorised representative consent for managing this dependant profile.</span>
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Family Member</span>
            </button>
          </form>
        </div>

        {/* Account Onboarding & Privacy Controls */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>Live Account & Role Onboarding</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
              Role: {userRole.replace(/_/g, ' ')} · Requested: {requestedRole.replace(/_/g, ' ')}
            </span>
          </div>

          {!firebaseUser ? (
            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <p>
                Sign in with Google to persist family profiles, verification submissions, and user preferences in Firebase Firestore. Competition evaluation works without login in the isolated Demonstration Mode.
              </p>
              <button
                type="button"
                onClick={signInWithGoogle}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
              >
                Sign in with Google (Firebase Auth)
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveOnboarding} className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Signed in with verified Google account</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Display Name</span>
                  <input
                    type="text"
                    value={onboardName}
                    onChange={(e) => setOnboardName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Requested Onboarding Role</span>
                  <select
                    value={onboardRole}
                    onChange={(e) => setOnboardRole(e.target.value as typeof onboardRole)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  >
                    <option value="patient">Patient / Caregiver</option>
                    <option value="doctor_applicant">Doctor Applicant (Requires Verification)</option>
                    <option value="hospital_admin_applicant">Hospital Admin Applicant</option>
                  </select>
                </label>
              </div>
              <label className="space-y-1 block">
                <span className="font-medium text-slate-700 dark:text-slate-300">Jabalpur Locality</span>
                <select
                  value={onboardLocality}
                  onChange={(e) => setOnboardLocality(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                >
                  {JABALPUR_LOCALITIES.filter((l) => l !== 'All Jabalpur').map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </label>
              {onboardStatus && (
                <p
                  className={
                    onboardStatus.ok
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-red-700 dark:text-red-300'
                  }
                >
                  {onboardStatus.text}
                </p>
              )}
              <button
                type="submit"
                disabled={onboardSaving}
                className="px-4 py-2 font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {onboardSaving ? 'Saving...' : 'Save Onboarding Profile'}
              </button>
            </form>
          )}

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700 dark:text-slate-300">Data Retention & Deletion</span>
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen((v) => !v)}
                className="text-red-700 dark:text-red-400 hover:underline"
              >
                Request Account Deletion
              </button>
            </div>
            {deleteConfirmOpen && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Account Erasure Workflow</span>
                </div>
                <p>
                  Active patient PII and family records are purged within 7 days of deletion request while preserving anonymised audit trails as documented in Sources & Trust.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
