import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ClipboardList,
  Compass,
  FlaskConical,
  PhoneCall,
  Search,
  Stethoscope,
  Users,
} from 'lucide-react';
import { useAarogya } from '../context/AarogyaContext';
import { TRANSLATIONS } from '../i18n/translations';
import { SPECIALITIES, TREATMENT_CONDITIONS } from '../data/jabalpurDirectory';
import { estimateWaitRange } from '../core/queueEngine';

export default function OverviewPage() {
  const {
    publicHospitals,
    publicDoctors,
    demoState,
    firebaseUser,
    familyMembers,
    language,
    setTourOpen,
  } = useAarogya();
  const [searchTerm, setSearchTerm] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const navigate = useNavigate();
  const t = TRANSLATIONS[language];

  const participatingAccepting = demoState.doctors.filter(
    (d) =>
      d.verificationStatus === 'verified' &&
      (d.operationalState === 'available_now' || d.operationalState === 'accepting_appointments')
  ).length;

  const activePatientAppointments = demoState.appointments.filter(
    (a) =>
      a.patientUid === 'demo_patient_1' &&
      a.status !== 'completed' &&
      a.status !== 'cancelled' &&
      a.status !== 'no_show'
  );

  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return null;
    const matchedSpecialities = SPECIALITIES.filter((s) => s.toLowerCase().includes(q)).slice(0, 4);
    const matchedTreatments = TREATMENT_CONDITIONS.filter((tr) =>
      tr.label.toLowerCase().includes(q)
    ).slice(0, 4);
    const matchedHospitals = [...demoState.hospitals, ...publicHospitals]
      .filter((h) => h.name.toLowerCase().includes(q) || h.locality.toLowerCase().includes(q))
      .slice(0, 4);
    const matchedDoctors = [...demoState.doctors, ...publicDoctors]
      .filter(
        (d) =>
          d.fullName.toLowerCase().includes(q) ||
          d.specialisation.toLowerCase().includes(q) ||
          d.hospitalName.toLowerCase().includes(q)
      )
      .slice(0, 5);
    return { matchedSpecialities, matchedTreatments, matchedHospitals, matchedDoctors };
  }, [searchTerm, demoState.hospitals, demoState.doctors, publicHospitals, publicDoctors]);

  const greetingName = firebaseUser?.displayName
    ? firebaseUser.displayName.split(' ')[0]
    : language === 'hi'
      ? 'प्रिय यात्री'
      : 'Welcome';

  return (
    <div className="space-y-8">
      {/* Hero Split Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-teal-800 dark:text-teal-300 tracking-wide">
              {t.cityLabel} · {greetingName}
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white leading-tight [text-wrap:balance] max-w-2xl">
              {t.tagline}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              {language === 'hi'
                ? 'जबलपुर के सत्यापित अस्पतालों, विशेषज्ञ डॉक्टरों, पारदर्शी प्रतीक्षा समय और आपातकालीन 112 सेवाओं से जुड़ें।'
                : 'Coordinate outpatient care across Jabalpur with a source-verified public healthcare directory, clinically supervised priority queues, and transparent wait-time estimates.'}
            </p>
          </div>

          {/* Global Intelligent Search */}
          <div className="relative">
            <label htmlFor="global-healthcare-search" className="sr-only">
              {t.searchPlaceholder}
            </label>
            <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 focus-within:ring-2 focus-within:ring-teal-600">
              <Search className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
              <input
                id="global-healthcare-search"
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => navigate(`/discover?q=${encodeURIComponent(searchTerm)}`)}
                className="m-1 px-4 py-1.5 text-xs font-semibold rounded-md bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                Find Care
              </button>
            </div>

            {searchResults && (
              <div className="mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Quick matches across Jabalpur</span>
                  <button type="button" onClick={() => setSearchTerm('')} className="underline">
                    Clear
                  </button>
                </div>
                {searchResults.matchedSpecialities.length === 0 &&
                searchResults.matchedTreatments.length === 0 &&
                searchResults.matchedHospitals.length === 0 &&
                searchResults.matchedDoctors.length === 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    No direct name matches. Try describing symptoms in our{' '}
                    <button
                      type="button"
                      onClick={() => navigate('/discover')}
                      className="text-teal-700 dark:text-teal-400 underline font-medium"
                    >
                      Care Navigation Assistant
                    </button>
                    .
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {searchResults.matchedDoctors.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => navigate(`/discover?speciality=${encodeURIComponent(d.specialisation)}&q=${encodeURIComponent(d.fullName)}`)}
                        className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">{d.fullName}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {d.specialisation} · {d.hospitalName} · {d.dataCategory === 'demonstration' ? 'Demo' : 'Public Listing'}
                        </div>
                      </button>
                    ))}
                    {searchResults.matchedHospitals.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => navigate(`/hospitals?q=${encodeURIComponent(h.name)}`)}
                        className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">{h.name}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {h.locality} · {h.classification} · {h.dataCategory}
                        </div>
                      </button>
                    ))}
                    {searchResults.matchedTreatments.map((tr) => (
                      <button
                        key={tr.label}
                        type="button"
                        onClick={() => navigate(`/discover?speciality=${encodeURIComponent(tr.speciality)}`)}
                        className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">{tr.label}</div>
                        <div className="text-slate-500 dark:text-slate-400">Department: {tr.speciality}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('/discover')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors"
            >
              <Stethoscope className="w-4 h-4" />
              <span>Select Treatment or Speciality</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Compass className="w-4 h-4" />
              <span>Start Guided Competition Tour</span>
            </button>
          </div>
        </div>

        {/* Hero Image Panel */}
        <div className="lg:col-span-5 min-h-[220px] bg-slate-100 dark:bg-slate-800 relative">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/jabalpur_care_architecture_1796118660980.jpg"
              alt="Modern outpatient healthcare pavilion courtyard in daylight"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-600 dark:text-slate-300">
              <Building2 className="w-10 h-10 mb-2 text-teal-700 dark:text-teal-400" />
              <span className="text-sm font-medium">Jabalpur Outpatient Coordination Network</span>
            </div>
          )}
        </div>
      </section>

      {/* Network Integrity Overview — Strictly Separating Public Directory vs Participating Demo */}
      <section aria-labelledby="network-overview-heading" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h2 id="network-overview-heading" className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            Jabalpur Healthcare Network Overview
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Directory records are never misrepresented as real-time clinic availability.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Publicly Listed Hospitals</p>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {publicHospitals.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Source-verified Jabalpur</p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Publicly Listed Doctors</p>
            <p className="text-2xl font-display font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
              {publicDoctors.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Official hospital rosters</p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Participating Hospitals</p>
            <p className="text-2xl font-display font-bold text-teal-800 dark:text-teal-300 mt-1 tabular-nums">
              {demoState.hospitals.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Competition demo sandbox</p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">Verified Participating Doctors</p>
            <p className="text-2xl font-display font-bold text-teal-800 dark:text-teal-300 mt-1 tabular-nums">
              {demoState.doctors.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Credential-verified demo</p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 col-span-2 sm:col-span-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Currently Accepting Patients</p>
            <p className="text-2xl font-display font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
              {participatingAccepting}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Active demo rosters</p>
          </div>
        </div>
      </section>

      {/* Active Queue & Patient Shortcuts */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Queue Status Card */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Your Appointments & Live Queue (Demo)
            </h2>
            <button
              type="button"
              onClick={() => navigate('/queue')}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              Open Queue & Messages
            </button>
          </div>

          {activePatientAppointments.length === 0 ? (
            <div className="py-6 text-center space-y-3 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <ClipboardList className="w-7 h-7 mx-auto text-slate-400" />
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No active queued appointments yet in your demonstration session.
              </p>
              <button
                type="button"
                onClick={() => navigate('/discover')}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
              >
                Book a Participating Demo Doctor
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {activePatientAppointments.map((apt) => {
                const qEntry = demoState.queue.find((q) => q.appointmentId === apt.id);
                const docQueue = demoState.queue.filter((q) => q.doctorId === apt.doctorId);
                const doc = demoState.doctors.find((d) => d.id === apt.doctorId);
                const est = qEntry
                  ? estimateWaitRange({
                      targetEntryId: qEntry.id,
                      doctorQueue: docQueue,
                      activeDoctors: doc?.operationalState === 'off_duty' ? 0 : 1,
                      avgConsultMinutes: doc?.avgConsultationMinutes || 10,
                      isDoctorOnBreak: doc?.operationalState === 'on_break',
                    })
                  : null;
                return (
                  <div key={apt.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Token <span className="font-mono">{apt.token}</span> · {apt.doctorName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {apt.department} · {apt.slotLabel} · Status: {apt.status.replace('_', ' ')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
                        {est ? est.rangeLabel : 'Awaiting doctor confirmation'}
                      </div>
                      {est && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {est.patientsAhead} ahead · Now seeing {est.currentToken || '—'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Family Profiles & Quick Modules */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Family Profiles & Access
            </h2>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage dependant appointments for children and elderly relatives with guardian consent.
          </p>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {familyMembers.slice(0, 3).map((m) => (
              <li key={m.id} className="py-2 flex items-center justify-between">
                <span className="font-medium text-slate-800 dark:text-slate-200">{m.fullName}</span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">{m.ageYears} yrs</span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/hospitals')}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Hospitals</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/simulation')}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>Sim Lab</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => navigate('/emergency')}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Emergency 112 & Hospital Desks</span>
          </button>
        </div>
      </section>
    </div>
  );
}
