import React from 'react';
import { ExternalLink, FileText, Lock, ShieldCheck } from 'lucide-react';
import { DATA_PROVENANCE_MANIFEST } from '../data/jabalpurDirectory';
import { useAarogya } from '../context/AarogyaContext';

export default function GovernancePage() {
  const { publicHospitals, publicDoctors, firestoreConnected } = useAarogya();

  return (
    <div className="space-y-8">
      <header className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Data Provenance, Privacy & Clinical Safety Governance
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
          AarogyaFlow strictly separates publicly verified Jabalpur healthcare records from synthetic competition demonstration data.
        </p>
      </header>

      {/* 4-Tier Data Authenticity Model */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="font-semibold text-emerald-800 dark:text-emerald-300">1. Source-Verified</div>
          <p className="text-slate-600 dark:text-slate-300">
            {publicHospitals.length} Jabalpur hospitals and {publicDoctors.length} published doctors documented from official institutional sites and NIC directories.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="font-semibold text-teal-800 dark:text-teal-300">2. Live (Firebase)</div>
          <p className="text-slate-600 dark:text-slate-300">
            Firestore database connection: {firestoreConnected ? 'Active' : firestoreConnected === false ? 'Unavailable' : 'Checking'}. Stores user profiles, dependants, and credential submissions when signed in.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="font-semibold text-blue-800 dark:text-blue-300">3. Demonstration</div>
          <p className="text-slate-600 dark:text-slate-300">
            Isolated <span className="font-mono">demo_*</span> hospitals, clinicians, queues, and appointments for interactive competition evaluation.
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="font-semibold text-slate-700 dark:text-slate-300">4. Unavailable</div>
          <p className="text-slate-600 dark:text-slate-300">
            Consultation fees, ratings, and live queue sizes for non-participating real hospitals are explicitly marked Unavailable and never fabricated.
          </p>
        </div>
      </section>

      {/* Provenance Manifest Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Public Jabalpur Source Verification Manifest
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4 font-semibold">Entity / Directory</th>
                <th className="py-2 px-4 font-semibold">Primary Source</th>
                <th className="py-2 px-4 font-semibold">Verified Date</th>
                <th className="py-2 pl-4 font-semibold">Scope Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {DATA_PROVENANCE_MANIFEST.map((src) => (
                <tr key={src.id}>
                  <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">
                    {src.entityName}
                  </td>
                  <td className="py-2.5 px-4">
                    <a
                      href={src.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      <span>{src.sourceName}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {src.lastVerifiedDate}
                  </td>
                  <td className="py-2.5 pl-4 text-slate-600 dark:text-slate-300">{src.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Clinical Safety, Privacy Policy & Terms */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs text-slate-600 dark:text-slate-300">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>Clinical Safety & Non-Diagnostic Boundaries</span>
          </h2>
          <ul className="list-disc pl-4 space-y-1.5">
            <li>AarogyaFlow does not provide medical diagnoses, prescribe medication, or perform automated clinical triage.</li>
            <li>Urgent priority escalation requires explicit confirmation by authorised hospital staff or clinicians with mandatory audit logging.</li>
            <li>Emergency 112 guidance and verified Jabalpur hospital emergency desks remain accessible immediately without login or queue token.</li>
            <li>All patient-facing live queue screens display anonymous token codes only, never full names or medical details.</li>
          </ul>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>Privacy Policy, Verification Scope & Security Controls</span>
          </h2>
          <ul className="list-disc pl-4 space-y-1.5">
            <li>Public records carry field-level verification indicators (Verified vs Partially Verified) distinguishing direct institutional directories from secondary rosters.</li>
            <li>Live Google Places hospital aggregate ratings are queried uncached via server proxy with mandatory Google attribution and are never copied onto individual doctors.</li>
            <li>Platform Admin roles in Firestore are provisioned out-of-band via /admins/&#123;uid&#125;; ordinary users cannot self-promote or upload real medical documents to Storage.</li>
            <li>Location coordinates are requested only on user click, dependant minors require guardian consent, and this competition prototype holds no formal partnership with listed hospitals.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
