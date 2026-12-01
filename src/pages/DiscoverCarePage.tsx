import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck,
  ExternalLink,
  Filter,
  Info,
  Phone,
  Search,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { useAarogya } from '../context/AarogyaContext';
import {
  JABALPUR_LOCALITIES,
  SPECIALITIES,
  TREATMENT_CONDITIONS,
} from '../data/jabalpurDirectory';
import { rankBookableDoctors } from '../core/recommendationEngine';
import { DoctorRecord, SpecialityCategory } from '../types/aarogyaflow';

type DiscoveryTab = 'speciality' | 'treatment' | 'assistant';
type SortKey = 'best_match' | 'highest_rated' | 'shortest_wait' | 'lowest_fee' | 'most_experienced';

export default function DiscoverCarePage() {
  const [searchParams] = useSearchParams();
  const initialSpec = (searchParams.get('speciality') as SpecialityCategory | null) || 'All';
  const initialQuery = searchParams.get('q') || '';

  const {
    publicDoctors,
    demoState,
    familyMembers,
    language,
    selectedLocality,
    setSelectedLocality,
    bookAppointment,
    markTourStepDone,
  } = useAarogya();

  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('speciality');
  const [selectedSpeciality, setSelectedSpeciality] = useState<string>(initialSpec);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [govFilter, setGovFilter] = useState<'all' | 'government' | 'private'>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available_now' | 'accepting'>('all');
  const [maxFee, setMaxFee] = useState<number | ''>('');
  const [wheelchairOnly, setWheelchairOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('best_match');

  // AI Care Navigation Assistant state
  const [symptomText, setSymptomText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    suggestedDepartments: string[];
    guidanceSummary: string;
    emergencyAlert: boolean;
    safetyNotice: string;
  } | null>(null);

  // Booking Modal state
  const [bookingDoctor, setBookingDoctor] = useState<DoctorRecord | null>(null);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [selectedPatientFor, setSelectedPatientFor] = useState('self');
  const [isElderlyOrChild, setIsElderlyOrChild] = useState(false);
  const [needsWheelchair, setNeedsWheelchair] = useState(false);
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingFeedback, setBookingFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleAiNavigate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (symptomText.trim().length < 3) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: symptomText.trim(), language }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Navigation service unavailable.');
      } else {
        setAiResult(data);
        if (data.suggestedDepartments?.[0]) {
          setSelectedSpeciality(data.suggestedDepartments[0]);
        }
      }
    } catch {
      setAiError('Network error reaching AI navigation service. Please select a speciality below.');
    } finally {
      setAiLoading(false);
    }
  };

  // Ranked Bookable Participating Doctors (Demo/Live)
  const rankedParticipating = useMemo(() => {
    const spec = selectedSpeciality === 'All' ? undefined : (selectedSpeciality as SpecialityCategory);
    let results = rankBookableDoctors(demoState.doctors, {
      speciality: spec,
      requiresWheelchairAccess: wheelchairOnly,
      maxFeeInr: maxFee === '' ? null : Number(maxFee),
      preferredLocality: selectedLocality,
    });

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      results = results.filter(
        (r) =>
          r.doctor.fullName.toLowerCase().includes(q) ||
          r.doctor.hospitalName.toLowerCase().includes(q) ||
          r.doctor.specialisation.toLowerCase().includes(q)
      );
    }
    if (govFilter !== 'all') {
      results = results.filter((r) => r.doctor.hospitalClassification === govFilter);
    }
    if (availabilityFilter === 'available_now') {
      results = results.filter((r) => r.doctor.operationalState === 'available_now');
    }

    if (sortBy === 'highest_rated') {
      results = [...results].sort((a, b) => (b.bayesianRating ?? 0) - (a.bayesianRating ?? 0));
    } else if (sortBy === 'shortest_wait') {
      results = [...results].sort(
        (a, b) => (a.doctor.patientsWaitingCount ?? 99) - (b.doctor.patientsWaitingCount ?? 99)
      );
    } else if (sortBy === 'lowest_fee') {
      results = [...results].sort(
        (a, b) => (a.doctor.consultationFeeInr ?? 99999) - (b.doctor.consultationFeeInr ?? 99999)
      );
    } else if (sortBy === 'most_experienced') {
      results = [...results].sort(
        (a, b) => (b.doctor.experienceYears ?? 0) - (a.doctor.experienceYears ?? 0)
      );
    }

    return results;
  }, [
    demoState.doctors,
    selectedSpeciality,
    wheelchairOnly,
    maxFee,
    selectedLocality,
    searchQuery,
    govFilter,
    availabilityFilter,
    sortBy,
  ]);

  // Separate Source-Verified Public Directory Doctors (Never fake-booked)
  const filteredPublicDoctors = useMemo(() => {
    return publicDoctors.filter((d) => {
      if (selectedSpeciality !== 'All' && d.specialisation !== selectedSpeciality) return false;
      if (govFilter !== 'all' && d.hospitalClassification !== govFilter) return false;
      if (selectedLocality !== 'All Jabalpur' && d.locality !== selectedLocality) return false;
      if (wheelchairOnly && d.wheelchairAccessible !== true) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          d.fullName.toLowerCase().includes(q) ||
          d.hospitalName.toLowerCase().includes(q) ||
          d.specialisation.toLowerCase().includes(q) ||
          (d.qualifications || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [publicDoctors, selectedSpeciality, govFilter, selectedLocality, wheelchairOnly, searchQuery]);

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDoctor || !selectedSlot) return;
    const fam = familyMembers.find((m) => m.id === selectedPatientFor);
    const vTags: ('child' | 'elderly' | 'accessibility')[] = [];
    if (fam?.relationship === 'child') vTags.push('child');
    if (fam?.relationship === 'elderly_dependant' || isElderlyOrChild) vTags.push('elderly');
    if (needsWheelchair || fam?.accessibilityNeeds) vTags.push('accessibility');

    const res = bookAppointment({
      doctorId: bookingDoctor.id,
      slotLabel: selectedSlot,
      familyMemberName: fam ? fam.fullName : undefined,
      notes: bookingNotes,
      vulnerabilityTags: vTags,
      idempotencyKey: `${bookingDoctor.id}_${selectedSlot}_${Date.now()}`,
    });

    if (!res.ok) {
      setBookingFeedback({ ok: false, msg: res.error || 'Booking failed.' });
      return;
    }
    setBookingFeedback({
      ok: true,
      msg: `Appointment requested with token ${res.appointment?.token}. Switch to Doctor Workspace or My Queue to track real-time approval.`,
    });
  };

  const resetFilters = () => {
    setSelectedSpeciality('All');
    setSearchQuery('');
    setGovFilter('all');
    setAvailabilityFilter('all');
    setMaxFee('');
    setWheelchairOnly(false);
    setSelectedLocality('All Jabalpur');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Treatment & Doctor Discovery
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Find care by speciality, known condition, or AI-assisted department navigation.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg self-start">
          {(
            [
              { id: 'speciality', label: '1. Specialities' },
              { id: 'treatment', label: '2. Treatments' },
              { id: 'assistant', label: '3. AI Navigator' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Discovery Mode Panels */}
      {activeTab === 'speciality' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Select Medical Speciality ({SPECIALITIES.length} categories)
            </h2>
            {selectedSpeciality !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedSpeciality('All')}
                className="text-xs text-teal-700 dark:text-teal-400 hover:underline"
              >
                Show All Specialities
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedSpeciality('All')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                selectedSpeciality === 'All'
                  ? 'bg-teal-700 border-teal-700 text-white'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              All ({publicDoctors.length + demoState.doctors.length})
            </button>
            {SPECIALITIES.map((spec) => {
              const count =
                publicDoctors.filter((d) => d.specialisation === spec).length +
                demoState.doctors.filter((d) => d.specialisation === spec).length;
              return (
                <button
                  key={spec}
                  type="button"
                  onClick={() => {
                    setSelectedSpeciality(spec);
                    markTourStepDone(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors tabular-nums ${
                    selectedSpeciality === spec
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-teal-600'
                  }`}
                >
                  {spec} ({count})
                </button>
              );
            })}
          </div>
        </section>
      )}

      {activeTab === 'treatment' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Select a Known Treatment, Follow-Up, or Healthcare Requirement
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {TREATMENT_CONDITIONS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setSelectedSpeciality(item.speciality);
                  markTourStepDone(1);
                }}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  selectedSpeciality === item.speciality
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.label}</div>
                <div className="text-[11px] text-teal-700 dark:text-teal-400 mt-1">{item.speciality}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'assistant' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>AI Healthcare Department Navigation Assistant</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Describe what you are experiencing to find relevant hospital departments. This tool does not diagnose conditions, prescribe medication, or replace emergency care.
              </p>
            </div>
          </div>

          <form onSubmit={handleAiNavigate} className="flex flex-col sm:flex-row gap-3">
            <label htmlFor="ai-symptom-input" className="sr-only">
              Describe symptoms or healthcare need
            </label>
            <input
              id="ai-symptom-input"
              type="text"
              value={symptomText}
              onChange={(e) => setSymptomText(e.target.value)}
              placeholder="e.g., Persistent knee pain while climbing stairs, or child has high fever..."
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={aiLoading || symptomText.trim().length < 3}
              className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
            >
              {aiLoading ? 'Analyzing...' : 'Suggest Departments'}
            </button>
          </form>

          {aiError && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              {aiResult.emergencyAlert && (
                <div className="p-3 rounded-lg bg-red-600 text-white text-xs flex items-center justify-between gap-3">
                  <span className="font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Possible urgent symptoms mentioned — call 112 or visit an Emergency department immediately.
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/emergency')}
                    className="px-3 py-1 bg-white text-red-700 font-semibold rounded shrink-0"
                  >
                    Open 112 Hub
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Suggested Departments:
                </span>
                {aiResult.suggestedDepartments.map((dept) => (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setSelectedSpeciality(dept)}
                    className="px-2.5 py-1 text-xs font-semibold rounded-md bg-teal-700 text-white hover:bg-teal-800"
                  >
                    Filter: {dept}
                  </button>
                ))}
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-200">{aiResult.guidanceSummary}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{aiResult.safetyNotice}</p>
            </div>
          )}
        </section>
      )}

      {/* Filters & Sorting Bar */}
      <section aria-label="Doctor filters and sorting" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div>
          <label htmlFor="doc-search" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Search Doctor / Hospital
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              id="doc-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name or clinic..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <label htmlFor="doc-locality" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Locality
          </label>
          <select
            id="doc-locality"
            value={selectedLocality}
            onChange={(e) => setSelectedLocality(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            {JABALPUR_LOCALITIES.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="doc-sector" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Facility Type
          </label>
          <select
            id="doc-sector"
            value={govFilter}
            onChange={(e) => setGovFilter(e.target.value as typeof govFilter)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <option value="all">All (Govt & Private)</option>
            <option value="government">Government</option>
            <option value="private">Private</option>
          </select>
        </div>

        <div>
          <label htmlFor="doc-avail" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Availability
          </label>
          <select
            id="doc-avail"
            value={availabilityFilter}
            onChange={(e) => setAvailabilityFilter(e.target.value as typeof availabilityFilter)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <option value="all">All Eligible</option>
            <option value="available_now">Available Now</option>
          </select>
        </div>

        <div>
          <label htmlFor="doc-maxfee" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Max OPD Fee (₹)
          </label>
          <input
            id="doc-maxfee"
            type="number"
            min={0}
            value={maxFee}
            onChange={(e) => {
              if (e.target.value === '') {
                setMaxFee('');
                return;
              }
              const val = Number(e.target.value);
              if (Number.isFinite(val)) setMaxFee(Math.max(0, val));
            }}
            placeholder="Any fee"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 tabular-nums"
          />
        </div>

        <div>
          <label htmlFor="doc-sort" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Sort Recommendations
          </label>
          <select
            id="doc-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <option value="best_match">Best Explainable Match</option>
            <option value="shortest_wait">Shortest Estimated Wait</option>
            <option value="highest_rated">Highest Reliability Rating</option>
            <option value="lowest_fee">Lowest Consultation Fee</option>
            <option value="most_experienced">Most Experienced</option>
          </select>
        </div>

        <div className="lg:col-span-6 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={wheelchairOnly}
              onChange={(e) => setWheelchairOnly(e.target.checked)}
              className="rounded border-slate-300 text-teal-700"
            />
            <span>Wheelchair Accessible Facilities Only</span>
          </label>
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" />
            <span>
              {rankedParticipating.length} participating bookable (demo) · {filteredPublicDoctors.length} public directory listings
            </span>
          </span>
        </div>
      </section>

      {/* Section A: Participating Bookable Clinicians (Explainable Ranking) */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            Participating Clinicians Accepting Appointments (Demonstration Namespace)
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Score weights: 40% wait & availability · 30% Bayesian rating · 15% access · 15% cost
          </span>
        </div>

        {rankedParticipating.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-sm text-slate-600 dark:text-slate-300 space-y-3">
            <p>
              No participating demo clinicians match your current speciality or filter criteria. Try resetting filters or browse the Source-Verified Public Jabalpur Directory below.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rankedParticipating.map((rec) => {
              const d = rec.doctor;
              const waitMin =
                d.patientsWaitingCount !== null && d.avgConsultationMinutes !== null
                  ? d.patientsWaitingCount * d.avgConsultationMinutes
                  : null;
              return (
                <article
                  key={d.id}
                  onClick={() => markTourStepDone(2)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs text-teal-800 dark:text-teal-300 font-medium">
                          Demonstration · Verified Platform Clinician · {d.operationalState.replace('_', ' ')}
                        </div>
                        <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white mt-0.5">
                          {d.fullName}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {d.qualifications} · {d.specialisation} · {d.experienceYears} yrs exp
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-mono font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
                          Match {rec.totalScore}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {d.consultationFeeInr !== null ? `₹${d.consultationFeeInr} OPD` : 'Fee unavailable'}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {d.hospitalName} ({d.hospitalClassification}) · {d.locality}
                    </div>

                    <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-100 dark:border-slate-800 text-xs tabular-nums">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Rating</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {d.ratingCount > 0 ? `${d.ratingAverage} (${d.ratingCount})` : 'Not yet rated'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Waiting</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {d.patientsWaitingCount ?? 0} patients
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Est. Wait</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {waitMin !== null ? `${Math.max(5, waitMin)}–${waitMin + 10} min` : 'Unconfirmed'}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 mt-0.5 text-teal-700 dark:text-teal-400 shrink-0" />
                      <span>{rec.explanation}</span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Slots: {(d.availableSlots || []).join(', ') || 'Contact desk'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const taken = new Set(
                          demoState.appointments
                            .filter(
                              (a) =>
                                a.doctorId === d.id &&
                                a.status !== 'cancelled' &&
                                a.status !== 'completed' &&
                                a.status !== 'no_show'
                            )
                            .map((a) => a.slotLabel)
                        );
                        const firstOpen =
                          (d.availableSlots || ['11:00 AM', '11:30 AM']).find((s) => !taken.has(s)) ||
                          d.availableSlots?.[0] ||
                          '11:00 AM';
                        setBookingDoctor(d);
                        setSelectedSlot(firstOpen);
                        setBookingFeedback(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>Book Appointment</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section B: Source-Verified Public Jabalpur Doctor Directory */}
      <section className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
          <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
            Source-Verified Public Jabalpur Doctors ({filteredPublicDoctors.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Non-participating public listings — official hospital profile links and phone desks shown instead of simulated booking.
          </p>
        </div>

        {filteredPublicDoctors.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-sm text-slate-600 dark:text-slate-300 space-y-3">
            <p>No public directory doctors match your current search or filter settings.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredPublicDoctors.map((d) => (
              <article
                key={d.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      Source-Verified · Publicly Listed · {d.lastVerifiedDate}
                    </span>
                    <span
                      title={d.verificationNotes || 'Field-level verification checked'}
                      className={`font-semibold ${
                        d.recordVerificationStatus === 'partially_verified'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {d.recordVerificationStatus === 'partially_verified' ? 'Partially Verified' : 'Verified'}
                    </span>
                  </div>
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{d.fullName}</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {d.qualifications || 'Qualifications unavailable'} · {d.specialisation}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {d.hospitalName} · {d.locality}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Live Queue & Fee: Unavailable (not participating) · Individual rating: Unavailable
                  </p>
                  {d.recordVerificationStatus === 'partially_verified' && d.verificationNotes && (
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">
                      Note: {d.verificationNotes}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1 truncate">
                    <Phone className="w-3 h-3 shrink-0" />
                    <span className="truncate">{d.consultationInfo || 'Call hospital'}</span>
                  </span>
                  {d.profileUrl && (
                    <a
                      href={d.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Official Site</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Appointment Booking Dialog */}
      {bookingDoctor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-dialog-title"
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  Demonstration Booking Request
                </p>
                <h2 id="booking-dialog-title" className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {bookingDoctor.fullName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {bookingDoctor.specialisation} · {bookingDoctor.hospitalName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingDoctor(null)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>

            {bookingFeedback ? (
              <div className="space-y-4">
                <div
                  className={`p-3.5 rounded-lg text-xs border ${
                    bookingFeedback.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
                  }`}
                >
                  {bookingFeedback.msg}
                </div>
                <div className="flex justify-end gap-2">
                  {!bookingFeedback.ok && (
                    <button
                      type="button"
                      onClick={() => setBookingFeedback(null)}
                      className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      Pick Another Slot
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBookingDoctor(null)}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    Done
                  </button>
                  {bookingFeedback.ok && (
                    <button
                      type="button"
                      onClick={() => {
                        setBookingDoctor(null);
                        navigate('/queue');
                      }}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                    >
                      View My Queue Token
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmBooking} className="space-y-4">
                <div>
                  <label htmlFor="booking-patient-for" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Booking For
                  </label>
                  <select
                    id="booking-patient-for"
                    value={selectedPatientFor}
                    onChange={(e) => setSelectedPatientFor(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="self">Priya Sharma (Demo Primary Patient)</option>
                    {familyMembers.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.fullName} ({f.ageYears} yrs · {f.relationship})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Available OPD Windows
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(bookingDoctor.availableSlots || ['11:00 AM', '11:30 AM']).map((slot) => {
                      const isTaken = demoState.appointments.some(
                        (a) =>
                          a.doctorId === bookingDoctor.id &&
                          a.slotLabel === slot &&
                          a.status !== 'cancelled' &&
                          a.status !== 'completed' &&
                          a.status !== 'no_show'
                      );
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={isTaken}
                          onClick={() => setSelectedSlot(slot)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border tabular-nums ${
                            isTaken
                              ? 'border-slate-200 dark:border-slate-800 text-slate-400 line-through cursor-not-allowed'
                              : selectedSlot === slot
                                ? 'bg-teal-700 border-teal-700 text-white'
                                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {slot}{isTaken ? ' (Taken)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isElderlyOrChild}
                      onChange={(e) => setIsElderlyOrChild(e.target.checked)}
                    />
                    <span>Patient is an infant, child, or elderly dependant (requires staff confirmation)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={needsWheelchair}
                      onChange={(e) => setNeedsWheelchair(e.target.checked)}
                    />
                    <span>Request wheelchair / accessibility support</span>
                  </label>
                </div>

                <div>
                  <label htmlFor="booking-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Brief Visit Purpose (avoid sharing private medical records)
                  </label>
                  <input
                    id="booking-notes"
                    type="text"
                    maxLength={140}
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="e.g., Routine follow-up consultation"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setBookingDoctor(null)}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                  >
                    Confirm Appointment Request
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
