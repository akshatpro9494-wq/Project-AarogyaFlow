import React from 'react';
import { ExternalLink, MapPin, PhoneCall, ShieldAlert } from 'lucide-react';
import { useAarogya } from '../context/AarogyaContext';
import { TRANSLATIONS } from '../i18n/translations';

export default function EmergencyPage() {
  const { publicHospitals, language } = useAarogya();
  const t = TRANSLATIONS[language];

  const emergencyHospitals = publicHospitals.filter((h) => h.emergencyServicesPublished);
  const unconfirmedHospitals = publicHospitals.filter((h) => !h.emergencyServicesPublished);

  return (
    <div className="space-y-6">
      {/* Immediate 112 Banner — No login, no queue, no chatbot */}
      <section className="bg-red-700 text-white rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-red-100 text-xs font-semibold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4" />
            <span>Immediate Emergency Navigation</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold [text-wrap:balance]">
            {t.emergencyTitle}
          </h1>
          <p className="text-sm text-red-100 leading-relaxed">
            {t.emergencySubtitle}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 shrink-0">
          <a
            href="tel:112"
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-white text-red-700 font-display font-bold text-lg hover:bg-red-50 transition-colors tabular-nums"
          >
            <PhoneCall className="w-5 h-5" />
            <span>Call 112</span>
          </a>
          <a
            href="tel:108"
            className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg border border-red-300 text-white font-semibold text-sm hover:bg-red-800 transition-colors tabular-nums"
          >
            <PhoneCall className="w-4 h-4" />
            <span>Ambulance 108</span>
          </a>
        </div>
      </section>

      {/* Honest Capacity Transparency Notice */}
      <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
        <strong>Published Facility Information vs. Real-Time Bed Capacity:</strong> The directory below lists Jabalpur hospitals with publicly documented emergency departments as of{' '}
        <span className="font-mono">2026-12-01</span>. Real-time ER bed availability is <strong>not electronically confirmed</strong> by these institutions on AarogyaFlow—always call the facility emergency number or <strong>112</strong> while in transit.
      </div>

      {/* Documented Emergency Hospitals */}
      <section className="space-y-4">
        <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
          Jabalpur Hospitals with Published Emergency Departments ({emergencyHospitals.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {emergencyHospitals.map((h) => {
            const dialNumber = h.emergencyPhone || h.phone;
            const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${h.name}, ${h.address}`
            )}`;
            return (
              <article
                key={h.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {h.classification === 'government' ? 'Government Facility' : 'Private Facility'} · {h.locality} · Source-Verified ({h.lastVerifiedDate})
                  </div>
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    {h.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                    <span>{h.address}</span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {h.emergencyDetails}
                  </p>
                  <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">
                    Real-time ER receiving status: Unconfirmed (call facility before arrival)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {dialNumber && (
                    <a
                      href={`tel:${dialNumber.replace(/[^+\d]/g, '')}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 tabular-nums"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call {dialNumber}</span>
                    </a>
                  )}
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>Directions</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={h.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-auto text-xs text-slate-500 dark:text-slate-400 hover:underline"
                  >
                    Official source
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Other Publicly Listed Facilities (Emergency Unconfirmed) */}
      <section className="space-y-3">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
          Additional Listed Facilities (Emergency Services Unconfirmed in Public Directory)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {unconfirmedHospitals.map((h) => (
            <div
              key={h.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4"
            >
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{h.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {h.locality} · {h.emergencyDetails}
                </div>
              </div>
              {h.phone && (
                <a
                  href={`tel:${h.phone.replace(/[^+\d]/g, '')}`}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap shrink-0 tabular-nums"
                >
                  {h.phone}
                </a>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
