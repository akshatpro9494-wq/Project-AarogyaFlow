import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DEFAULT_SIMULATION_PARAMS,
  runDiscreteEventSimulation,
  SimulationParams,
} from '../core/simulationEngine';
import { useAarogya } from '../context/AarogyaContext';

export default function SimulationLabPage() {
  const { markTourStepDone } = useAarogya();
  const [params, setParams] = useState<SimulationParams>(DEFAULT_SIMULATION_PARAMS);
  const [appliedParams, setAppliedParams] = useState<SimulationParams>(DEFAULT_SIMULATION_PARAMS);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(2);
  const [playbackCursor, setPlaybackCursor] = useState<number>(999);
  const [diagramFailed, setDiagramFailed] = useState(false);

  const result = useMemo(() => runDiscreteEventSimulation(appliedParams), [appliedParams]);

  const maxSteps = result.timeline.length;
  const visibleCount = Math.min(maxSteps, Math.max(1, playbackCursor));
  const visibleTimeline = result.timeline.slice(0, visibleCount);

  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = playbackSpeed === 4 ? 120 : playbackSpeed === 2 ? 250 : 500;
    const timer = window.setInterval(() => {
      setPlaybackCursor((prev) => {
        if (prev >= maxSteps) {
          setIsPlaying(false);
          return maxSteps;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, playbackSpeed, maxSteps]);

  const handleRunSimulation = () => {
    setAppliedParams({ ...params });
    setPlaybackCursor(maxSteps);
    setIsPlaying(false);
    markTourStepDone(14);
  };

  const handleStartPlayback = () => {
    if (playbackCursor >= maxSteps) setPlaybackCursor(1);
    setIsPlaying(true);
    markTourStepDone(14);
  };

  const handleReset = () => {
    setParams(DEFAULT_SIMULATION_PARAMS);
    setAppliedParams(DEFAULT_SIMULATION_PARAMS);
    setPlaybackCursor(999);
    setIsPlaying(false);
  };

  const updateParam = (key: keyof SimulationParams, raw: string) => {
    const val = Number(raw);
    if (Number.isFinite(val)) {
      setParams((prev) => ({ ...prev, [key]: val }));
    }
  };

  const metricRows = [
    {
      label: 'Average Waiting Time (min)',
      base: result.baseline.avgWaitMinutes,
      af: result.aarogya.avgWaitMinutes,
      unit: 'm',
    },
    {
      label: 'Median Waiting Time (min)',
      base: result.baseline.medianWaitMinutes,
      af: result.aarogya.medianWaitMinutes,
      unit: 'm',
    },
    {
      label: '95th Percentile Wait (P95)',
      base: result.baseline.p95WaitMinutes,
      af: result.aarogya.p95WaitMinutes,
      unit: 'm',
    },
    {
      label: 'Maximum Observed Wait (min)',
      base: result.baseline.maxWaitMinutes,
      af: result.aarogya.maxWaitMinutes,
      unit: 'm',
    },
    {
      label: 'Peak Physical Waiting Room Crowd',
      base: result.baseline.peakPhysicalWaitingRoom,
      af: result.aarogya.peakPhysicalWaitingRoom,
      unit: ' pts',
    },
    {
      label: 'Avg Physical Waiting Room Occupancy',
      base: result.baseline.avgPhysicalWaitingRoom,
      af: result.aarogya.avgPhysicalWaitingRoom,
      unit: ' pts',
    },
    {
      label: 'Total Patients Served (Completed + Active)',
      base: result.baseline.totalServed,
      af: result.aarogya.totalServed,
      unit: '',
    },
    {
      label: 'Consultations Completed',
      base: result.baseline.totalCompleted,
      af: result.aarogya.totalCompleted,
      unit: '',
    },
    {
      label: 'In Consultation at Horizon End',
      base: result.baseline.inConsultationAtEnd,
      af: result.aarogya.inConsultationAtEnd,
      unit: '',
    },
    {
      label: 'Remaining Unserved at Horizon End',
      base: result.baseline.remainingAtEnd,
      af: result.aarogya.remainingAtEnd,
      unit: '',
    },
    {
      label: 'Doctor Utilisation (%)',
      base: result.baseline.doctorUtilizationPct,
      af: result.aarogya.doctorUtilizationPct,
      unit: '%',
    },
    {
      label: 'Registration Throughput (pts/hr)',
      base: result.baseline.registrationThroughputPerHour,
      af: result.aarogya.registrationThroughputPerHour,
      unit: '',
    },
    {
      label: 'Urgent Cases Avg Wait (min)',
      base: result.baseline.urgentAvgWaitMinutes,
      af: result.aarogya.urgentAvgWaitMinutes,
      unit: 'm',
    },
    {
      label: 'Walk-in vs Digital Avg Wait (min)',
      base: `${result.baseline.walkInAvgWaitMinutes} / ${result.baseline.digitalAvgWaitMinutes}`,
      af: `${result.aarogya.walkInAvgWaitMinutes} / ${result.aarogya.digitalAvgWaitMinutes}`,
      unit: '',
    },
  ];

  return (
    <div className="space-y-8">
      <header className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="lg:col-span-8 p-6 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-800 dark:text-teal-300">
            <FlaskConical className="w-4 h-4" />
            <span>Seeded Discrete-Event Simulation · Reproducible Evaluation</span>
          </div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Baseline FIFO vs AarogyaFlow OPD Simulation Lab
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Both systems process the exact same seeded patient arrival stream, consultation variability, doctor absences, and emergency interruptions. When patient demand structurally exceeds clinical capacity, the simulator explicitly reports the bottleneck rather than fabricating zero waits.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleRunSimulation}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-teal-700 text-white hover:bg-teal-800"
            >
              Run Comparative Simulation
            </button>
            <button
              type="button"
              onClick={() => (isPlaying ? setIsPlaying(false) : handleStartPlayback())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause Timeline' : 'Replay Day Timeline'}</span>
            </button>
            <select
              value={playbackSpeed}
              onChange={(e) => setPlaybackSpeed(Number(e.target.value) as 1 | 2 | 4)}
              aria-label="Simulation playback speed"
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value={1}>1x Speed</option>
              <option value={2}>2x Speed</option>
              <option value={4}>4x Speed</option>
            </select>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 min-h-[180px] bg-slate-100 dark:bg-slate-800">
          {!diagramFailed ? (
            <img
              src="/src/assets/images/clinical_coordination_diagram_1796118660961.jpg"
              alt="Diagrammatic illustration of virtual queue coordination reducing physical waiting room congestion"
              referrerPolicy="no-referrer"
              onError={() => setDiagramFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-xs text-slate-600 dark:text-slate-300">
              <FlaskConical className="w-8 h-8 mb-2 text-teal-700 dark:text-teal-400" />
              <span>Virtual Queue vs Physical Waiting Room Flow</span>
            </div>
          )}
        </div>
      </header>

      {result.capacityWarning && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="font-semibold">Honest Structural Capacity Deficit Notice</p>
            <p className="mt-0.5">{result.capacityWarning}</p>
          </div>
        </div>
      )}

      {/* Configurable Parameters + Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Parameter Controls */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Scenario Parameters
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">PRNG Seed</span>
              <input
                type="number"
                value={params.seed}
                onChange={(e) => updateParam('seed', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Patient Arrivals</span>
              <input
                type="number"
                min={30}
                max={400}
                value={params.patientArrivalsCount}
                onChange={(e) => updateParam('patientArrivalsCount', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Active Doctors</span>
              <input
                type="number"
                min={1}
                max={15}
                value={params.numDoctors}
                onChange={(e) => updateParam('numDoctors', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Hospitals</span>
              <input
                type="number"
                min={1}
                max={6}
                value={params.numHospitals}
                onChange={(e) => updateParam('numHospitals', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Reg. Counters</span>
              <input
                type="number"
                min={1}
                max={8}
                value={params.registrationCounters}
                onChange={(e) => updateParam('registrationCounters', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Avg Consult (min)</span>
              <input
                type="number"
                min={5}
                max={30}
                value={params.avgConsultMinutes}
                onChange={(e) => updateParam('avgConsultMinutes', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Walk-in %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={params.walkInPercentage}
                onChange={(e) => updateParam('walkInPercentage', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Virtual Queue %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={params.virtualQueueAdoptionPct}
                onChange={(e) => updateParam('virtualQueueAdoptionPct', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Demand Surge (x)</span>
              <input
                type="number"
                step="0.1"
                min={0.7}
                max={1.8}
                value={params.demandSurgeMultiplier}
                onChange={(e) => updateParam('demandSurgeMultiplier', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-600 dark:text-slate-300">Emergency Interrupts</span>
              <input
                type="number"
                min={0}
                max={8}
                value={params.emergencyInterruptions}
                onChange={(e) => updateParam('emergencyInterruptions', e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
              />
            </label>
          </div>
        </div>

        {/* Comparative Timeline Charts */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Physical Waiting Room Crowding Over OPD Day
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Step {visibleCount} / {maxSteps}
              </span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={visibleTimeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="timeLabel" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="baselinePhysicalRoom"
                    name="Baseline FIFO Physical Room"
                    stroke="#dc2626"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="aarogyaPhysicalRoom"
                    name="AarogyaFlow Physical Room"
                    stroke="#0f766e"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="aarogyaQueueLen"
                    name="AarogyaFlow Total Virtual Queue"
                    stroke="#2563eb"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Comparative KPI Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 overflow-x-auto">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white mb-3">
              Side-by-Side System Outcomes (Seed {appliedParams.seed})
            </h2>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-4 font-semibold">Metric</th>
                  <th className="py-2 px-4 font-semibold text-right">Baseline FIFO</th>
                  <th className="py-2 pl-4 font-semibold text-right text-teal-800 dark:text-teal-300">
                    AarogyaFlow
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {metricRows.map((row) => (
                  <tr key={row.label}>
                    <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">{row.label}</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                      {row.base}
                      {row.unit}
                    </td>
                    <td className="py-2 pl-4 text-right font-mono tabular-nums font-semibold text-teal-800 dark:text-teal-300">
                      {row.af}
                      {row.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
