import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  ClipboardList,
  FlaskConical,
  Home,
  LayoutDashboard,
  Moon,
  PhoneCall,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  Sun,
  UserCheck,
  WifiOff,
  Languages,
  Accessibility,
  Compass,
} from 'lucide-react';
import { DemoRole, useAarogya } from '../context/AarogyaContext';
import { TRANSLATIONS } from '../i18n/translations';

const TOUR_STEPS = [
  '1. Select a treatment or speciality in Find Care',
  '2. Review explainable doctor ranking & bookable slots',
  '3. Book a participating doctor & receive digital token',
  '4. Switch to Doctor Workspace & inspect Today’s Queue',
  '5. Confirm / accept appointment & start consultation',
  '6. Verify digital token & live wait range in My Queue',
  '7. Exchange bilingual EN/HI messages with doctor',
  '8. Complete consultation & watch queue auto-recalculate',
  '9. Track updated queue position & wait window',
  '10. Switch to Hospital Admin & confirm staff urgent priority',
  '11. Inspect audit trail & congestion forecast',
  '12. Review Hospital Admin resource allocation suggestions',
  '13. Submit verified review on completed appointment',
  '14. Run Baseline vs AarogyaFlow in Simulation Lab',
];

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    demoRole,
    setDemoRole,
    resetDemoState,
    firebaseUser,
    signInWithGoogle,
    signOutUser,
    theme,
    toggleTheme,
    language,
    setLanguage,
    largeText,
    toggleLargeText,
    reducedMotion,
    toggleReducedMotion,
    isOnline,
    tourOpen,
    setTourOpen,
    completedTourSteps,
  } = useAarogya();
  const [a11yOpen, setA11yOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const t = TRANSLATIONS[language];

  const navItems = [
    { to: '/', label: t.navOverview, icon: Home },
    { to: '/discover', label: t.navDiscover, icon: Stethoscope },
    { to: '/hospitals', label: t.navHospitals, icon: Building2 },
    { to: '/queue', label: t.navQueue, icon: ClipboardList },
    { to: '/workspaces', label: t.navWorkspaces, icon: LayoutDashboard },
    { to: '/simulation', label: t.navSimLab, icon: FlaskConical },
    { to: '/governance', label: 'Sources & Trust', icon: ShieldCheck },
  ];

  const handleRoleSwitch = (role: DemoRole) => {
    setDemoRole(role);
    if (role === 'patient') navigate('/queue');
    else navigate('/workspaces');
  };

  const handleAuthClick = async () => {
    setAuthError(null);
    try {
      if (firebaseUser) await signOutUser();
      else await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In could not complete in this browser context.');
    }
  };

  const currentTitle =
    navItems.find((n) => n.to === location.pathname)?.label ||
    (location.pathname === '/emergency' ? t.navEmergency : t.brandName);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <NavLink to="/" className="flex items-center gap-2.5 text-slate-900 dark:text-white font-display font-bold text-lg tracking-tight whitespace-nowrap shrink-0">
            <Activity className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <span>AarogyaFlow</span>
          </NavLink>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.cityLabel}</p>
        </div>

        <nav aria-label="Primary Sidebar Navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
            <NavLink
              to="/emergency"
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-red-600 text-white'
                    : 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950'
                }`
              }
            >
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span>{t.navEmergency}</span>
            </NavLink>
          </div>
        </nav>

        {/* Isolated Demonstration Role Switcher */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.demoModeLabel}
            </span>
            <button
              type="button"
              onClick={resetDemoState}
              aria-label="Reset Demonstration Data"
              title="Reset Demonstration Data"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
          <label htmlFor="demo-role-select" className="sr-only">
            Switch Demonstration Role
          </label>
          <select
            id="demo-role-select"
            value={demoRole}
            onChange={(e) => handleRoleSwitch(e.target.value as DemoRole)}
            className="w-full text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="patient">Patient (Demo)</option>
            <option value="doctor">Doctor (Demo)</option>
            <option value="hospital_admin">Hospital Admin (Demo)</option>
            <option value="platform_admin">Platform Admin (Demo)</option>
          </select>
          <button
            type="button"
            onClick={() => setTourOpen(!tourOpen)}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Guided Tour ({completedTourSteps.length}/14)</span>
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Clean 3-Zone Top Header Bar */}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-6">
            {/* Zone 1: Contextual Location / Mobile Brand */}
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <NavLink to="/" className="lg:hidden font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                AarogyaFlow
              </NavLink>
              <span className="hidden lg:inline text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                Jabalpur · {currentTitle}
              </span>
            </div>

            {/* Zone 2: Concise Accessibility & Language Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLanguage(language === 'en' ? 'hi' : 'en')}
                aria-label={`Switch language to ${language === 'en' ? 'Hindi' : 'English'}`}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Languages className="w-3.5 h-3.5 hidden sm:inline" />
                <span>{language === 'en' ? 'HI/EN' : 'EN/हिं'}</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
                className="p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setA11yOpen((o) => !o)}
                  aria-label="Accessibility display options"
                  aria-expanded={a11yOpen}
                  className="p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <Accessibility className="w-4 h-4" />
                </button>
                {a11yOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-lg space-y-2 z-50">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Accessibility Preferences
                    </p>
                    <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer py-1">
                      <span>Larger Readable Text</span>
                      <input
                        type="checkbox"
                        checked={largeText}
                        onChange={toggleLargeText}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer py-1">
                      <span>Reduce Motion</span>
                      <input
                        type="checkbox"
                        checked={reducedMotion}
                        onChange={toggleReducedMotion}
                        className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                    </label>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleAuthClick}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{firebaseUser ? firebaseUser.displayName?.split(' ')[0] || 'Account' : t.signInGoogle}</span>
              </button>
            </div>

            {/* Zone 3: 1 Primary Action (Immediate Emergency 112 Access) */}
            <div className="shrink-0">
              <NavLink
                to="/emergency"
                className="inline-flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span className="sm:hidden">112</span>
                <span className="hidden sm:inline">Emergency 112</span>
              </NavLink>
            </div>
          </div>

          {!isOnline && (
            <div className="bg-amber-50 dark:bg-amber-950/70 border-t border-amber-200 dark:border-amber-800 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>Offline mode: Cached public Jabalpur directory available. Live queue updates paused until connection returns.</span>
            </div>
          )}

          {authError && (
            <div className="bg-amber-50 dark:bg-amber-950/70 border-t border-amber-200 dark:border-amber-800 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between">
              <span>{authError}</span>
              <button type="button" onClick={() => setAuthError(null)} className="underline ml-4">
                Dismiss
              </button>
            </div>
          )}
        </header>

        {/* Optional Guided Competition Tour Drawer */}
        {tourOpen && (
          <section aria-label="Guided Competition Tour" className="bg-teal-50/80 dark:bg-teal-950/30 border-b border-teal-200 dark:border-teal-900 px-4 sm:px-6 py-4">
            <div className="max-w-7xl mx-auto space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-teal-950 dark:text-teal-100">
                    Competition Guided Walkthrough ({completedTourSteps.length}/14 steps completed)
                  </h2>
                  <p className="text-xs text-teal-800 dark:text-teal-300">
                    Isolated synthetic demonstration environment — changes persist and sync across tabs in this browser only.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetDemoState}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-100 hover:bg-white dark:hover:bg-teal-900"
                  >
                    Reset Demo Data
                  </button>
                  <button
                    type="button"
                    onClick={() => setTourOpen(false)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-800 text-white hover:bg-teal-900"
                  >
                    Close Tour
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                {TOUR_STEPS.map((step, idx) => {
                  const done = completedTourSteps.includes(idx + 1);
                  return (
                    <div
                      key={step}
                      className={`px-2.5 py-1.5 rounded-lg border ${
                        done
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {done ? '✓ ' : ''}{step}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Main View */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
          {children}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span>
              AarogyaFlow Competition Prototype · Jabalpur, MP · Source-verified public directory strictly separated from synthetic demonstration data.
            </span>
            <div className="flex items-center gap-4">
              <NavLink to="/governance" className="hover:text-slate-900 dark:hover:text-slate-200 underline">
                Data Provenance & Privacy
              </NavLink>
              <NavLink to="/emergency" className="text-red-700 dark:text-red-400 font-medium hover:underline">
                Emergency 112
              </NavLink>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Navigation (compact <= 56px to respect 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-around px-1 z-30"
      >
        {[
          { to: '/', label: 'Home', icon: Home },
          { to: '/discover', label: 'Find Care', icon: Stethoscope },
          { to: '/hospitals', label: 'Hospitals', icon: Building2 },
          { to: '/queue', label: 'Queue', icon: ClipboardList },
          { to: '/workspaces', label: 'Admin', icon: LayoutDashboard },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                  isActive ? 'text-teal-700 dark:text-teal-400' : 'text-slate-600 dark:text-slate-400'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
