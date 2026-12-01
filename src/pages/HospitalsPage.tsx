import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  ExternalLink,
  List,
  Map as MapIcon,
  MapPin,
  Navigation,
  Phone,
  Search,
  Star,
} from 'lucide-react';
import { useAarogya } from '../context/AarogyaContext';
import { JABALPUR_LOCALITIES, SPECIALITIES } from '../data/jabalpurDirectory';
import { HospitalRecord } from '../types/aarogyaflow';

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s))).toFixed(1));
}

export default function HospitalsPage() {
  const [searchParams] = useSearchParams();
  const {
    publicHospitals,
    publicDoctors,
    demoState,
    selectedLocality,
    setSelectedLocality,
    userCoords,
    requestUserLocation,
  } = useAarogya();

  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || '');
  const [deptFilter, setDeptFilter] = useState('All');
  const [sectorFilter, setSectorFilter] = useState<'all' | 'government' | 'private'>('all');
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const [participatingOnly, setParticipatingOnly] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [activeHospital, setActiveHospital] = useState<HospitalRecord | null>(null);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesResult, setPlacesResult] = useState<{
    available: boolean;
    rating?: number;
    userRatingCount?: number | null;
    googleMapsUri?: string | null;
    attribution?: string;
    reason?: string;
    error?: string;
  } | null>(null);

  const selectHospital = (h: HospitalRecord | null) => {
    setActiveHospital(h);
    setPlacesResult(null);
    setPlacesLoading(false);
  };

  const resetHospitalFilters = () => {
    setSearchTerm('');
    setDeptFilter('All');
    setSectorFilter('all');
    setEmergencyOnly(false);
    setParticipatingOnly(false);
    setSelectedLocality('All Jabalpur');
  };

  const handleFetchLivePlacesRating = async (h: HospitalRecord) => {
    setPlacesLoading(true);
    setPlacesResult(null);
    try {
      const qs = new URLSearchParams({
        hospitalName: h.name,
        locality: h.locality,
      });
      const res = await fetch(`/api/places/ratings?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      setPlacesResult(data);
    } catch {
      setPlacesResult({
        available: false,
        error: 'Unable to reach live Google Places lookup endpoint.',
        attribution: 'Powered by Google',
      });
    } finally {
      setPlacesLoading(false);
    }
  };

  const allHospitals = useMemo(
    () => [...demoState.hospitals, ...publicHospitals],
    [demoState.hospitals, publicHospitals]
  );

  const filteredHospitals = useMemo(() => {
    return allHospitals.filter((h) => {
      if (participatingOnly && !h.participatingOnPlatform) return false;
      if (sectorFilter !== 'all' && h.classification !== sectorFilter) return false;
      if (emergencyOnly && !h.emergencyServicesPublished) return false;
      if (selectedLocality !== 'All Jabalpur' && h.locality !== selectedLocality) return false;
      if (deptFilter !== 'All' && !h.departments.includes(deptFilter as never)) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          h.name.toLowerCase().includes(q) ||
          h.locality.toLowerCase().includes(q) ||
          h.address.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allHospitals, participatingOnly, sectorFilter, emergencyOnly, selectedLocality, deptFilter, searchTerm]);

  const handleRequestGeo = async () => {
    const msg = await requestUserLocation();
    setLocationNotice(msg);
  };

  // Bounding box for Jabalpur coordinate plot (23.13..23.22 lat, 79.87..80.05 lng)
  const projectCoords = (c: { lat: number; lng: number }) => {
    const minLat = 23.135;
    const maxLat = 23.22;
    const minLng = 79.87;
    const maxLng = 80.05;
    const x = ((c.lng - minLng) / (maxLng - minLng)) * 720 + 40;
    const y = ((maxLat - c.lat) / (maxLat - minLat)) * 340 + 30;
    return { x: Math.max(30, Math.min(770, x)), y: Math.max(25, Math.min(375, y)) };
  };

  const doctorsForHospital = (hospId: string) =>
    [...demoState.doctors, ...publicDoctors].filter((d) => d.hospitalId === hospId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Jabalpur Hospitals Directory & Map
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Browse {publicHospitals.length} source-verified Jabalpur hospitals and {demoState.hospitals.length} demonstration facilities.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRequestGeo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{userCoords ? 'Location Active' : 'Use My Location'}</span>
          </button>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${
                viewMode === 'map'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Map View</span>
            </button>
          </div>
        </div>
      </div>

      {locationNotice && (
        <div className="bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-2 text-xs text-slate-700 dark:text-slate-300">
          {locationNotice}
        </div>
      )}

      {/* Filter Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="hosp-search" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Search Hospital or Locality
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              id="hosp-search"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Victoria, Apollo, Vijay Nagar..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <label htmlFor="hosp-locality" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Manual Jabalpur Locality
          </label>
          <select
            id="hosp-locality"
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
          <label htmlFor="hosp-dept" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Department
          </label>
          <select
            id="hosp-dept"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <option value="All">All Departments</option>
            {SPECIALITIES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hosp-sector" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Classification
          </label>
          <select
            id="hosp-sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value as typeof sectorFilter)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          >
            <option value="all">All (Government & Private)</option>
            <option value="government">Government</option>
            <option value="private">Private</option>
          </select>
        </div>

        <div className="lg:col-span-4 flex flex-wrap items-center gap-6 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={emergencyOnly}
              onChange={(e) => setEmergencyOnly(e.target.checked)}
            />
            <span>24/7 Emergency Services Documented</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={participatingOnly}
              onChange={(e) => setParticipatingOnly(e.target.checked)}
            />
            <span>Participating Demo Hospitals Only</span>
          </label>
        </div>
      </section>

      {/* Map View */}
      {viewMode === 'map' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Jabalpur Locality Coordinate Map
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any facility marker to view address, emergency desk, and doctors. External Google Maps links provide live turn-by-turn routing.
              </p>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Teal: Participating Demo · Slate: Source-Verified Public · Red ring: Documented ER
            </div>
          </div>

          <div className="w-full overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-950">
            <svg
              viewBox="0 0 800 400"
              role="img"
              aria-label="Interactive Jabalpur Hospital Locality Map"
              className="w-full h-[360px] min-w-[600px]"
            >
              {/* Subtle coordinate grid */}
              <g stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="1">
                <line x1="0" y1="100" x2="800" y2="100" />
                <line x1="0" y1="200" x2="800" y2="200" />
                <line x1="0" y1="300" x2="800" y2="300" />
                <line x1="200" y1="0" x2="200" y2="400" />
                <line x1="400" y1="0" x2="400" y2="400" />
                <line x1="600" y1="0" x2="600" y2="400" />
              </g>
              {/* Narmada / Garha directional hint */}
              <text x="20" y="385" className="fill-slate-400 text-[11px] font-mono">
                SW: Garha / Tilwara Rd (NSCBMC)
              </text>
              <text x="560" y="25" className="fill-slate-400 text-[11px] font-mono">
                NE: Ranjhi / Khamaria
              </text>

              {filteredHospitals.map((h) => {
                if (!h.coordinates) return null;
                const { x, y } = projectCoords(h.coordinates);
                const isDemo = h.dataCategory === 'demonstration';
                const isSelected = activeHospital?.id === h.id;
                return (
                  <g
                    key={h.id}
                    transform={`translate(${x}, ${y})`}
                    onClick={() => selectHospital(h)}
                    className="cursor-pointer"
                  >
                    {h.emergencyServicesPublished && (
                      <circle r="13" fill="none" stroke="#dc2626" strokeWidth="1.5" strokeDasharray="3 2" />
                    )}
                    <circle
                      r={isSelected ? 9 : 7}
                      className={isDemo ? 'fill-teal-600' : 'fill-slate-800 dark:fill-slate-200'}
                    />
                    <text
                      x="12"
                      y="4"
                      className="fill-slate-700 dark:fill-slate-300 text-[10px] font-medium pointer-events-none"
                    >
                      {h.name.split('(')[0].slice(0, 26)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      )}

      {/* List View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`${activeHospital ? 'lg:col-span-7' : 'lg:col-span-12'} grid grid-cols-1 md:grid-cols-2 gap-4`}>
          {filteredHospitals.length === 0 ? (
            <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-sm text-slate-600 dark:text-slate-300 space-y-3">
              <p>No Jabalpur hospitals match your active filter criteria.</p>
              <button
                type="button"
                onClick={resetHospitalFilters}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            filteredHospitals.map((h) => {
              const distKm =
                userCoords && h.coordinates ? haversineKm(userCoords, h.coordinates) : null;
              const docCount = doctorsForHospital(h.id).length;
              const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${h.name}, ${h.address}`
              )}`;

              return (
                <article
                  key={h.id}
                  className={`bg-white dark:bg-slate-900 border rounded-xl p-5 flex flex-col justify-between gap-3 ${
                    activeHospital?.id === h.id
                      ? 'border-teal-600'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {h.dataCategory === 'demonstration' ? 'Demonstration' : 'Source-Verified'} ·{' '}
                        {h.classification} · {h.locality}
                        {distKm !== null ? ` · ~${distKm} km` : ''}
                      </span>
                      {h.recordVerificationStatus && (
                        <span
                          title={h.verificationNotes || 'Field-level verification status'}
                          className={`font-semibold shrink-0 ${
                            h.recordVerificationStatus === 'partially_verified'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {h.recordVerificationStatus === 'partially_verified' ? 'Partially Verified' : 'Verified'}
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                      {h.name}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                      <span>{h.address}</span>
                    </p>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {h.departments.length} departments · {docCount} listed doctors ·{' '}
                      {h.emergencyServicesPublished ? 'Emergency services published' : 'Emergency unconfirmed'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectHospital(h)}
                        className="px-3 py-1.5 font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
                      >
                        Inspect Roster & Info
                      </button>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span>Directions</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {h.phone && (
                      <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1 tabular-nums">
                        <Phone className="w-3 h-3" />
                        <span>{h.phone}</span>
                      </span>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Hospital Detail Side Panel */}
        {activeHospital && (
          <aside className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 self-start lg:sticky lg:top-20">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                  {activeHospital.dataCategory === 'demonstration'
                    ? 'Demonstration Participating Facility'
                    : `Source-Verified (${activeHospital.lastVerifiedDate})`}
                </div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white mt-0.5">
                  {activeHospital.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => selectHospital(null)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <p><strong>Address:</strong> {activeHospital.address}</p>
              <p><strong>Phone:</strong> {activeHospital.phone || 'Unavailable'}</p>
              <p><strong>Operating Hours:</strong> {activeHospital.operatingHours || 'Unavailable in public listing'}</p>
              <p><strong>Facilities:</strong> {activeHospital.facilities.join(', ')}</p>
              <p><strong>Departments:</strong> {activeHospital.departments.join(', ')}</p>
              {activeHospital.verificationNotes && (
                <p><strong>Verification Scope:</strong> {activeHospital.verificationNotes}</p>
              )}
              {activeHospital.website && (
                <p>
                  <a
                    href={activeHospital.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-teal-700 dark:text-teal-400 underline inline-flex items-center gap-1"
                  >
                    <span>Official Hospital Website</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              )}
            </div>

            {activeHospital.dataCategory === 'source-verified' && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-amber-500" />
                    <span>Live Google Places Facility Rating</span>
                  </span>
                  <button
                    type="button"
                    disabled={placesLoading}
                    onClick={() => handleFetchLivePlacesRating(activeHospital)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {placesLoading ? 'Checking...' : 'Check Live Google Places Aggregate Rating'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Live hospital aggregate lookup only (never cached, and never copied onto individual doctors).
                </p>
                {placesResult && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                    {placesResult.available ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {placesResult.rating} / 5 ({placesResult.userRatingCount ?? 0} reviews)
                        </span>
                        {placesResult.googleMapsUri && (
                          <a
                            href={placesResult.googleMapsUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-teal-700 dark:text-teal-400 underline inline-flex items-center gap-1"
                          >
                            <span>View on Google Maps</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ) : (
                      <p className="text-slate-600 dark:text-slate-300">
                        {placesResult.reason || placesResult.error || 'Aggregate rating unavailable.'}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {placesResult.attribution || 'Powered by Google'}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Associated Doctors ({doctorsForHospital(activeHospital.id).length})
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
                {doctorsForHospital(activeHospital.id).map((d) => (
                  <li key={d.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-white">{d.fullName}</div>
                      <div className="text-slate-500 dark:text-slate-400">{d.specialisation}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/discover?speciality=${encodeURIComponent(d.specialisation)}&q=${encodeURIComponent(d.fullName)}`)}
                      className="text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                    >
                      View
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
