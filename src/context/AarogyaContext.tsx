import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogleAccount,
  signOutAccount,
  testFirestoreConnection,
} from '../firebase';
import {
  AppointmentRecord,
  AppointmentStatus,
  ChatMessage,
  ClinicalUrgencyLevel,
  DoctorOperationalState,
  DoctorRecord,
  DoctorVerificationSubmission,
  FamilyMember,
  HospitalRecord,
  LanguageCode,
  OnboardingRequestedRole,
  QueueAuditEvent,
  QueueEntry,
  ReviewRecord,
  SpecialityCategory,
  UserRole,
} from '../types/aarogyaflow';
import { VERIFIED_DOCTORS, VERIFIED_HOSPITALS } from '../data/jabalpurDirectory';
import { createInitialDemoState } from '../data/demoDataset';
import { canTransitionAppointment, validateBookingSlotConflict } from '../core/appointmentMachine';
import { isActiveQueueState, sortQueueDeterministically } from '../core/queueEngine';
import {
  clearDemoCertificates,
  readFileAsDataUrl,
  saveDemoCertificate,
  validateSyntheticCertificateFile,
} from '../utils/demoCertStorage';

export type DemoRole = 'patient' | 'doctor' | 'hospital_admin' | 'platform_admin';

interface DemoState {
  hospitals: HospitalRecord[];
  doctors: DoctorRecord[];
  queue: QueueEntry[];
  appointments: AppointmentRecord[];
  messages: ChatMessage[];
  reviews: ReviewRecord[];
  verifications: DoctorVerificationSubmission[];
  auditLogs: QueueAuditEvent[];
  familyMembers: FamilyMember[];
}

function readPreference(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writePreference(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* Preferences remain in memory. */ }
}

const DEMO_STORAGE_KEY = 'aarogyaflow_demo_state_v2';
const DEMO_CHANNEL_NAME = 'aarogyaflow_demo_sync_v1';

function createUniqueId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function nextTokenNumber(appointments: AppointmentRecord[], floor: number = 104): number {
  let maxNum = floor - 1;
  for (const a of appointments) {
    const match = /(\d+)$/.exec(a.token);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return maxNum + 1;
}

function buildFreshDemoState(): DemoState {
  const initial = createInitialDemoState();
  return {
    ...initial,
    verifications: initial.verifications.map((v) => ({
      ...v,
      hasLocalAttachment: v.id === 'ver_demo_pending_1',
    })),
    familyMembers: [
      {
        id: 'fam_demo_1',
        ownerUid: 'demo_patient_1',
        fullName: 'Aarohi Sharma (Child, Demo)',
        relationship: 'child',
        ageYears: 6,
        guardianConsent: true,
        accessibilityNeeds: 'Pediatric waiting area preferred',
      },
      {
        id: 'fam_demo_2',
        ownerUid: 'demo_patient_1',
        fullName: 'Mohanlal Sharma (Elderly, Demo)',
        relationship: 'elderly_dependant',
        ageYears: 74,
        guardianConsent: true,
        accessibilityNeeds: 'Wheelchair assistance',
      },
    ],
  };
}

function loadDemoState(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed && Array.isArray(parsed.doctors) && Array.isArray(parsed.queue)) {
        // Ensure previously polluted sessions never retain real user UIDs in demo verifications
        const sanitizedVerifications = (parsed.verifications || []).filter((v) => v.isDemo !== false);
        return {
          ...parsed,
          verifications: sanitizedVerifications.map((v) => ({
            ...v,
            hasLocalAttachment: v.hasLocalAttachment ?? v.id === 'ver_demo_pending_1',
          })),
        };
      }
    }
  } catch {
    // ignore storage parse failure
  }
  return buildFreshDemoState();
}

interface BookAppointmentInput {
  doctorId: string;
  slotLabel: string;
  familyMemberName?: string;
  notes?: string;
  vulnerabilityTags?: ('infant' | 'child' | 'elderly' | 'accessibility')[];
  idempotencyKey?: string;
}

export interface DoctorVerificationFormInput {
  fullName: string;
  qualifications: string;
  registrationNumber: string;
  issuingCouncil: string;
  specialisation: SpecialityCategory;
  hospitalAffiliation: string;
  experienceYears: number;
  consultationSchedule: string;
  certificateFileName: string;
  certificateMimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  certificateSizeBytes: number;
}

interface AarogyaContextValue {
  // Public Source-Verified Jabalpur Directory (Read-Only)
  publicHospitals: HospitalRecord[];
  publicDoctors: DoctorRecord[];

  // Operational Demo State (strictly isolated from public directory & live Firebase submissions)
  demoState: DemoState;
  demoRole: DemoRole;
  setDemoRole: (role: DemoRole) => void;
  resetDemoState: () => void;

  // Auth & Firebase status
  firebaseUser: FirebaseUser | null;
  userRole: UserRole;
  requestedRole: OnboardingRequestedRole;
  isFirestoreAdmin: boolean;
  firestoreConnected: boolean | null;
  authLoading: boolean;
  liveVerifications: DoctorVerificationSubmission[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateFirebaseUserRoleOnboarding: (
    requestedRole: OnboardingRequestedRole,
    details: { displayName: string; locality?: string; ageYears?: number; accessibilityNeeds?: string }
  ) => Promise<{ ok: boolean; error?: string }>;

  // Family Profiles
  familyMembers: FamilyMember[];
  addFamilyMember: (member: Omit<FamilyMember, 'id' | 'ownerUid'>) => Promise<void>;
  removeFamilyMember: (memberId: string) => Promise<void>;

  // Preferences & Accessibility
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  largeText: boolean;
  toggleLargeText: () => void;
  reducedMotion: boolean;
  toggleReducedMotion: () => void;
  isOnline: boolean;
  selectedLocality: string;
  setSelectedLocality: (loc: string) => void;
  userCoords: { lat: number; lng: number } | null;
  requestUserLocation: () => Promise<string>;

  // Guided Tour state
  tourOpen: boolean;
  setTourOpen: (open: boolean) => void;
  completedTourSteps: number[];
  markTourStepDone: (step: number) => void;

  // Transactional Operational Mutations
  bookAppointment: (input: BookAppointmentInput) => { ok: boolean; error?: string; appointment?: AppointmentRecord };
  transitionAppointment: (
    appointmentId: string,
    nextStatus: AppointmentStatus,
    actorName: string,
    nextSlotLabel?: string
  ) => { ok: boolean; error?: string };
  callNextPatientForDoctor: (doctorId: string) => { ok: boolean; calledToken?: string; error?: string };
  toggleDoctorState: (doctorId: string, newState: DoctorOperationalState) => void;
  registerWalkIn: (params: {
    patientName: string;
    doctorId: string;
    urgencyLevel: ClinicalUrgencyLevel;
    vulnerabilityTags: ('infant' | 'child' | 'elderly' | 'accessibility')[];
    reason?: string;
  }) => { ok: boolean; token?: string; error?: string };
  confirmStaffQueuePriority: (queueEntryId: string, urgency: ClinicalUrgencyLevel, reason: string, actorName: string) => { ok: boolean; error?: string };
  sendChatMessage: (conversationId: string, text: string, senderRole: 'patient' | 'doctor', translatedText?: string) => void;
  submitReview: (params: {
    appointmentId: string;
    communication: number;
    professionalism: number;
    punctuality: number;
    experience: number;
    overall: number;
    comment: string;
  }) => { ok: boolean; error?: string };
  reportReview: (reviewId: string) => void;
  moderateReview: (reviewId: string, action: 'dismiss' | 'remove') => void;
  submitDemoDoctorVerification: (
    input: DoctorVerificationFormInput,
    file?: File | null
  ) => Promise<{ ok: boolean; error?: string }>;
  submitLiveDoctorVerification: (
    input: DoctorVerificationFormInput
  ) => Promise<{ ok: boolean; error?: string }>;
  reviewDoctorVerification: (
    verificationId: string,
    decision: 'under_review' | 'verified' | 'rejected' | 'suspended',
    notes: string
  ) => Promise<void>;
  reviewLiveDoctorVerification: (
    verificationId: string,
    decision: 'under_review' | 'verified' | 'rejected' | 'suspended',
    notes: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateHospitalCounters: (hospitalId: string, countersOpen: number) => void;
}

const AarogyaContext = createContext<AarogyaContextValue | null>(null);

export function AarogyaProvider({ children }: { children: React.ReactNode }) {
  const [demoState, setDemoState] = useState<DemoState>(() => loadDemoState());
  const demoStateRef = useRef<DemoState>(demoState);

  const [demoRole, setDemoRole] = useState<DemoRole>('patient');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('patient');
  const [requestedRole, setRequestedRole] = useState<OnboardingRequestedRole>('patient');
  const [isFirestoreAdmin, setIsFirestoreAdmin] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [firestoreFamily, setFirestoreFamily] = useState<FamilyMember[]>([]);
  const [liveVerifications, setLiveVerifications] = useState<DoctorVerificationSubmission[]>([]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = readPreference('af_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [language, setLanguage] = useState<LanguageCode>(() =>
    readPreference('af_lang') === 'hi' ? 'hi' : 'en'
  );
  const [largeText, setLargeText] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [selectedLocality, setSelectedLocality] = useState<string>('All Jabalpur');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [completedTourSteps, setCompletedTourSteps] = useState<number[]>([]);
  const [processedKeys] = useState(() => new Set<string>());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    writePreference('af_theme', theme);
  }, [theme]);

  useEffect(() => {
    writePreference('af_lang', language);
  }, [language]);

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
  }, [largeText]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Same-browser cross-tab demonstration synchronization via BroadcastChannel + storage events
  const commitDemoState = useCallback((updater: (prev: DemoState) => DemoState) => {
    const next = updater(demoStateRef.current);
    demoStateRef.current = next;
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(DEMO_CHANNEL_NAME);
        bc.postMessage({ type: 'SYNC', payload: next });
        bc.close();
      }
    } catch {
      // ignore storage/channel limits
    }
    setDemoState(next);
  }, []);

  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(DEMO_CHANNEL_NAME);
        bc.onmessage = (ev) => {
          if (ev.data?.type === 'SYNC' && ev.data.payload) {
            demoStateRef.current = ev.data.payload;
            setDemoState(ev.data.payload);
          }
        };
      }
    } catch {
      // BroadcastChannel unsupported fallback
    }
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === DEMO_STORAGE_KEY && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue) as DemoState;
          demoStateRef.current = parsed;
          setDemoState(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      bc?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Firebase Connection & Auth State
  useEffect(() => {
    testFirestoreConnection().then(setFirestoreConnected);
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const [userSnap, adminSnap] = await Promise.all([
            getDoc(doc(db, 'users', user.uid)),
            getDoc(doc(db, 'admins', user.uid)).catch(() => null),
          ]);
          if (userSnap.exists()) {
            const data = userSnap.data();
            if (data.role) setUserRole(data.role as UserRole);
            if (data.requestedRole) setRequestedRole(data.requestedRole as OnboardingRequestedRole);
            else setRequestedRole('patient');
          } else {
            setUserRole('patient');
            setRequestedRole('patient');
          }
          setIsFirestoreAdmin(Boolean(adminSnap && adminSnap.exists()));
        } catch {
          setUserRole('patient');
          setRequestedRole('patient');
          setIsFirestoreAdmin(false);
        }
      } else {
        setUserRole('patient');
        setRequestedRole('patient');
        setIsFirestoreAdmin(false);
        setFirestoreFamily([]);
        setLiveVerifications([]);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // Real-time Firestore family listener when authenticated
  useEffect(() => {
    if (!firebaseUser) return;
    const famCol = collection(db, 'users', firebaseUser.uid, 'family');
    const q = query(famCol, where('ownerUid', '==', firebaseUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: FamilyMember[] = snap.docs.map((d) => {
          const v = d.data();
          return {
            id: d.id,
            ownerUid: v.ownerUid,
            fullName: v.fullName,
            relationship: v.relationship,
            ageYears: v.ageYears,
            guardianConsent: v.guardianConsent,
            accessibilityNeeds: v.accessibilityNeeds,
          };
        });
        setFirestoreFamily(items);
      },
      (err) => { setFirestoreFamily([]); console.warn('Family listener unavailable:', err.code); }
    );
    return () => unsub();
  }, [firebaseUser]);

  // Real-time Firestore live verification listener (strictly isolated from demoState)
  useEffect(() => {
    if (!firebaseUser) return;
    const verCol = collection(db, 'doctorVerifications');
    const q = isFirestoreAdmin ? verCol : query(verCol, where('uid', '==', firebaseUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: DoctorVerificationSubmission[] = snap.docs.map((d) => {
          const v = d.data();
          const createdTs = v.createdAt?.toDate ? v.createdAt.toDate().toISOString() : new Date().toISOString();
          const updatedTs = v.updatedAt?.toDate ? v.updatedAt.toDate().toISOString() : createdTs;
          return {
            id: d.id,
            uid: String(v.uid || ''),
            fullName: String(v.fullName || ''),
            qualifications: String(v.qualifications || ''),
            registrationNumber: String(v.registrationNumber || ''),
            issuingCouncil: String(v.issuingCouncil || ''),
            specialisation: (v.specialisation || 'General Medicine') as SpecialityCategory,
            hospitalAffiliation: String(v.hospitalAffiliation || ''),
            experienceYears: Number(v.experienceYears || 0),
            consultationSchedule: String(v.consultationSchedule || ''),
            certificateFileName: String(v.certificateFileName || ''),
            certificateMimeType: (v.certificateMimeType || 'application/pdf') as 'application/pdf' | 'image/jpeg' | 'image/png',
            certificateSizeBytes: Number(v.certificateSizeBytes || 0),
            hasLocalAttachment: false,
            status: v.status || 'submitted',
            reviewerNotes: typeof v.reviewerNotes === 'string' ? v.reviewerNotes : undefined,
            submittedAtIso: createdTs,
            updatedAtIso: updatedTs,
            isDemo: false,
          };
        });
        setLiveVerifications(items);
      },
      (err) => {
        console.error('Live doctorVerifications listener error:', err instanceof Error ? err.message : String(err));
      }
    );
    return () => unsub();
  }, [firebaseUser, isFirestoreAdmin]);

  const markTourStepDone = useCallback((step: number) => {
    setCompletedTourSteps((prev) => (prev.includes(step) ? prev : [...prev, step]));
  }, []);

  const resetDemoState = useCallback(() => {
    const fullFresh = buildFreshDemoState();
    commitDemoState(() => fullFresh);
    setCompletedTourSteps([]);
    void clearDemoCertificates();
  }, [commitDemoState]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithGoogleAccount();
  }, []);

  const signOutUser = useCallback(async () => {
    await signOutAccount();
  }, []);

  const updateFirebaseUserRoleOnboarding = useCallback(
    async (
      nextRequestedRole: OnboardingRequestedRole,
      details: { displayName: string; locality?: string; ageYears?: number; accessibilityNeeds?: string }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!firebaseUser) {
        return { ok: false, error: 'You must be signed in with Google to save onboarding profile.' };
      }
      const cleanName = details.displayName.trim().slice(0, 120) || 'AarogyaFlow User';
      const ref = doc(db, 'users', firebaseUser.uid);

      try {
        const snap = await getDoc(ref);
        const optionalFields: Record<string, unknown> = {};
        if (details.locality && details.locality.trim()) {
          optionalFields.locality = details.locality.trim().slice(0, 120);
        }
        if (typeof details.ageYears === 'number' && Number.isFinite(details.ageYears)) {
          optionalFields.ageYears = Math.max(0, Math.min(125, Math.round(details.ageYears)));
        }
        if (details.accessibilityNeeds && details.accessibilityNeeds.trim()) {
          optionalFields.accessibilityNeeds = details.accessibilityNeeds.trim().slice(0, 200);
        }

        if (snap.exists()) {
          // Never mutate role, email, or createdAt from client onboarding
          await updateDoc(ref, {
            displayName: cleanName,
            requestedRole: nextRequestedRole,
            language,
            ...optionalFields,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            uid: firebaseUser.uid,
            email: firebaseUser.email || 'user@example.com',
            displayName: cleanName,
            role: 'patient',
            requestedRole: nextRequestedRole,
            language,
            ...optionalFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setRequestedRole(nextRequestedRole);
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save onboarding profile.';
        console.error('Onboarding save failed:', msg);
        return { ok: false, error: msg };
      }
    },
    [firebaseUser, language]
  );

  const familyMembers = firebaseUser ? firestoreFamily : demoState.familyMembers;

  const addFamilyMember = useCallback(
    async (member: Omit<FamilyMember, 'id' | 'ownerUid'>) => {
      if (firebaseUser) {
        const famCol = collection(db, 'users', firebaseUser.uid, 'family');
        try {
          await addDoc(famCol, {
            ownerUid: firebaseUser.uid,
            fullName: member.fullName.slice(0, 120),
            relationship: member.relationship,
            ageYears: Math.max(0, Math.min(125, Math.round(member.ageYears))),
            guardianConsent: member.guardianConsent,
            ...(member.accessibilityNeeds ? { accessibilityNeeds: member.accessibilityNeeds.slice(0, 200) } : {}),
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/family`);
        }
        return;
      }
      commitDemoState((prev) => ({
        ...prev,
        familyMembers: [
          ...prev.familyMembers,
          {
            ...member,
            id: createUniqueId('fam_demo'),
            ownerUid: 'demo_patient_1',
          },
        ],
      }));
    },
    [firebaseUser, commitDemoState]
  );

  const removeFamilyMember = useCallback(
    async (memberId: string) => {
      if (firebaseUser) {
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'family', memberId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/family/${memberId}`);
        }
        return;
      }
      commitDemoState((prev) => ({
        ...prev,
        familyMembers: prev.familyMembers.filter((m) => m.id !== memberId),
      }));
    },
    [firebaseUser, commitDemoState]
  );

  const requestUserLocation = useCallback(async () => {
    if (!navigator.geolocation) {
      return 'Geolocation not supported by this browser. Please select a Jabalpur locality manually.';
    }
    return new Promise<string>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          resolve('Location permission granted. Distances calculated from your device coordinates.');
        },
        () => {
          resolve('Location permission declined. Using manual Jabalpur locality selection.');
        },
        { timeout: 6000 }
      );
    });
  }, []);

  const syncDoctorCounts = (doctors: DoctorRecord[], queue: QueueEntry[]): DoctorRecord[] =>
    doctors.map((d) => {
      const waiting = queue.filter((q) => q.doctorId === d.id && isActiveQueueState(q.queueState)).length;
      return {
        ...d,
        patientsWaitingCount: waiting,
        lastUpdatedIso: new Date().toISOString(),
      };
    });

  const bookAppointment = useCallback(
    (input: BookAppointmentInput) => {
      if (input.idempotencyKey && processedKeys.has(input.idempotencyKey)) {
        return { ok: false, error: 'Duplicate booking submission prevented.' };
      }

      const current = demoStateRef.current;
      const doctor = current.doctors.find((d) => d.id === input.doctorId);
      if (!doctor) {
        return { ok: false, error: 'Selected clinician is not participating in online booking.' };
      }
      if (doctor.verificationStatus !== 'verified' || doctor.participationTier === 'publicly_listed') {
        return { ok: false, error: 'Only credential-verified participating doctors can accept bookings.' };
      }
      if (
        doctor.operationalState === 'off_duty' ||
        doctor.operationalState === 'temporarily_unavailable' ||
        doctor.operationalState === 'fully_booked'
      ) {
        return { ok: false, error: `Doctor is currently ${doctor.operationalState.replace('_', ' ')}.` };
      }

      if (!validateBookingSlotConflict(current.appointments, doctor.id, input.slotLabel)) {
        return { ok: false, error: `Slot ${input.slotLabel} was just reserved. Please pick another window.` };
      }

      if (input.idempotencyKey) processedKeys.add(input.idempotencyKey);

      const nowIso = new Date().toISOString();
      const aptId = createUniqueId('apt_demo');
      const patientName = input.familyMemberName
        ? `${input.familyMemberName}`
        : 'Priya Sharma (Demo Patient)';

      let createdAppointment: AppointmentRecord | undefined;

      commitDemoState((prev) => {
        if (!validateBookingSlotConflict(prev.appointments, doctor.id, input.slotLabel)) {
          return prev;
        }
        const seqNum = nextTokenNumber(prev.appointments, 104);
        const deptCode = doctor.specialisation.slice(0, 1).toUpperCase();
        const token = `AF-${deptCode}${seqNum}`;
        createdAppointment = {
          id: aptId,
          token,
          patientUid: 'demo_patient_1',
          patientName,
          familyMemberName: input.familyMemberName,
          doctorId: doctor.id,
          doctorName: doctor.fullName,
          hospitalId: doctor.hospitalId,
          hospitalName: doctor.hospitalName,
          department: doctor.specialisation,
          slotLabel: input.slotLabel,
          status: 'requested',
          urgencyLevel: (input.vulnerabilityTags?.length ?? 0) > 0 ? 'priority_vulnerable' : 'routine',
          urgencyConfirmedByStaff: false,
          isWalkIn: false,
          vulnerabilityTags: input.vulnerabilityTags || [],
          notes: input.notes,
          timeline: [{ state: 'requested', timestampIso: nowIso, actor: patientName }],
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          dataCategory: 'demonstration',
        };
        const welcomeMsg: ChatMessage = {
          id: createUniqueId('msg'),
          conversationId: `conv_${aptId}`,
          senderRole: 'system',
          senderName: 'AarogyaFlow Queue Engine',
          text: `Appointment requested for ${input.slotLabel} with ${doctor.fullName}. Token ${token} assigned once confirmed.`,
          translatedText: `${doctor.fullName} के साथ ${input.slotLabel} के लिए अपॉइंटमेंट अनुरोध दर्ज किया गया। पुष्टि के बाद टोकन ${token} सक्रिय होगा।`,
          language: 'en',
          read: false,
          timestampIso: nowIso,
        };
        return {
          ...prev,
          appointments: [createdAppointment, ...prev.appointments],
          messages: [...prev.messages, welcomeMsg],
        };
      });

      if (!createdAppointment) {
        return { ok: false, error: `Slot ${input.slotLabel} was just reserved. Please pick another window.` };
      }

      markTourStepDone(3);
      return { ok: true, appointment: createdAppointment };
    },
    [processedKeys, commitDemoState, markTourStepDone]
  );

  const transitionAppointment = useCallback(
    (
      appointmentId: string,
      nextStatus: AppointmentStatus,
      actorName: string,
      nextSlotLabel?: string
    ) => {
      const current = demoStateRef.current;
      const target = current.appointments.find((a) => a.id === appointmentId);
      if (!target) return { ok: false, error: 'Appointment not found.' };
      if (!canTransitionAppointment(target.status, nextStatus)) {
        return { ok: false, error: `Invalid transition from ${target.status} to ${nextStatus}.` };
      }

      if (nextStatus === 'rescheduled' && nextSlotLabel) {
        const noConflict = validateBookingSlotConflict(
          current.appointments,
          target.doctorId,
          nextSlotLabel,
          appointmentId
        );
        if (!noConflict) {
          return {
            ok: false,
            error: `Window ${nextSlotLabel} is already reserved for another appointment with this clinician.`,
          };
        }
      }

      const nowIso = new Date().toISOString();
      let conflictAborted = false;

      commitDemoState((prev) => {
        const prevTarget = prev.appointments.find((a) => a.id === appointmentId);
        if (!prevTarget || !canTransitionAppointment(prevTarget.status, nextStatus)) {
          conflictAborted = true;
          return prev;
        }
        if (
          nextStatus === 'rescheduled' &&
          nextSlotLabel &&
          !validateBookingSlotConflict(prev.appointments, prevTarget.doctorId, nextSlotLabel, appointmentId)
        ) {
          conflictAborted = true;
          return prev;
        }

        const effectiveSlot =
          nextStatus === 'rescheduled' && nextSlotLabel ? nextSlotLabel : prevTarget.slotLabel;

        const updatedApts = prev.appointments.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                slotLabel: effectiveSlot,
                status: nextStatus,
                updatedAtIso: nowIso,
                timeline: [...a.timeline, { state: nextStatus, timestampIso: nowIso, actor: actorName }],
              }
            : a
        );

        let updatedQueue = [...prev.queue];
        const existingQIdx = updatedQueue.findIndex((q) => q.appointmentId === appointmentId);

        if (nextStatus === 'rescheduled' && existingQIdx !== -1 && nextSlotLabel) {
          updatedQueue[existingQIdx] = {
            ...updatedQueue[existingQIdx],
            appointmentWindow: nextSlotLabel,
          };
        } else if (nextStatus === 'confirmed' || nextStatus === 'checked_in' || nextStatus === 'waiting') {
          if (existingQIdx === -1) {
            updatedQueue.push({
              id: `q_${appointmentId}`,
              appointmentId,
              token: prevTarget.token,
              patientDisplayCode: prevTarget.token,
              patientNameForStaff: prevTarget.patientName,
              patientUid: prevTarget.patientUid,
              doctorId: prevTarget.doctorId,
              hospitalId: prevTarget.hospitalId,
              department: prevTarget.department,
              registrationTimeIso: prevTarget.createdAtIso,
              checkInTimeIso: nowIso,
              appointmentWindow: effectiveSlot,
              urgencyLevel: prevTarget.urgencyLevel,
              urgencyConfirmedByStaff: prevTarget.urgencyConfirmedByStaff || nextStatus === 'confirmed',
              vulnerabilityTags: prevTarget.vulnerabilityTags,
              isWalkIn: prevTarget.isWalkIn,
              queueState: prevTarget.urgencyLevel === 'emergency_bypass' ? 'emergency_bypass' : 'waiting',
              estimatedDurationMin: 10,
            });
          } else {
            updatedQueue[existingQIdx] = {
              ...updatedQueue[existingQIdx],
              queueState:
                updatedQueue[existingQIdx].urgencyLevel === 'emergency_bypass'
                  ? 'emergency_bypass'
                  : 'waiting',
              checkInTimeIso: updatedQueue[existingQIdx].checkInTimeIso || nowIso,
              appointmentWindow: effectiveSlot,
            };
          }
        } else if (nextStatus === 'called' && existingQIdx !== -1) {
          updatedQueue[existingQIdx] = { ...updatedQueue[existingQIdx], queueState: 'called' };
        } else if (nextStatus === 'in_consultation' && existingQIdx !== -1) {
          updatedQueue[existingQIdx] = { ...updatedQueue[existingQIdx], queueState: 'in_consultation' };
        } else if (nextStatus === 'completed' || nextStatus === 'cancelled' || nextStatus === 'no_show') {
          updatedQueue = updatedQueue.filter((q) => q.appointmentId !== appointmentId);
        }

        const sysMsg: ChatMessage = {
          id: createUniqueId('msg_sys'),
          conversationId: `conv_${appointmentId}`,
          senderRole: 'system',
          senderName: 'AarogyaFlow Queue Engine',
          text:
            nextStatus === 'rescheduled' && nextSlotLabel
              ? `Appointment rescheduled to ${nextSlotLabel} by ${actorName}.`
              : `Status updated to "${nextStatus.replace('_', ' ')}" by ${actorName}.`,
          translatedText:
            nextStatus === 'rescheduled' && nextSlotLabel
              ? `${actorName} द्वारा अपॉइंटमेंट समय बदलकर ${nextSlotLabel} किया गया।`
              : `${actorName} द्वारा स्थिति "${nextStatus.replace('_', ' ')}" पर अपडेट की गई।`,
          language: 'en',
          read: false,
          timestampIso: nowIso,
        };

        return {
          ...prev,
          appointments: updatedApts,
          queue: updatedQueue,
          doctors: syncDoctorCounts(prev.doctors, updatedQueue),
          messages: [...prev.messages, sysMsg],
        };
      });

      if (conflictAborted) {
        return { ok: false, error: 'Could not transition appointment due to slot or state conflict.' };
      }

      if (nextStatus === 'confirmed') markTourStepDone(5);
      if (nextStatus === 'completed') markTourStepDone(8);
      return { ok: true };
    },
    [commitDemoState, markTourStepDone]
  );

  const callNextPatientForDoctor = useCallback(
    (doctorId: string) => {
      const current = demoStateRef.current;
      const docQueue = current.queue.filter((q) => q.doctorId === doctorId);
      const alreadyInConsult = docQueue.find((q) => q.queueState === 'in_consultation');
      if (alreadyInConsult) {
        return {
          ok: false,
          error: `Finish current consultation (${alreadyInConsult.token}) before calling the next patient.`,
        };
      }
      const ordered = sortQueueDeterministically(docQueue);
      const next = ordered.find((q) => isActiveQueueState(q.queueState));
      if (!next) {
        return { ok: false, error: 'No patients waiting in queue.' };
      }
      const doc = current.doctors.find((d) => d.id === doctorId);
      transitionAppointment(next.appointmentId, 'in_consultation', doc?.fullName || 'Doctor');
      return { ok: true, calledToken: next.token };
    },
    [transitionAppointment]
  );

  const toggleDoctorState = useCallback(
    (doctorId: string, newState: DoctorOperationalState) => {
      commitDemoState((prev) => ({
        ...prev,
        doctors: prev.doctors.map((d) =>
          d.id === doctorId
            ? { ...d, operationalState: newState, lastUpdatedIso: new Date().toISOString() }
            : d
        ),
      }));
    },
    [commitDemoState]
  );

  const registerWalkIn = useCallback(
    (params: {
      patientName: string;
      doctorId: string;
      urgencyLevel: ClinicalUrgencyLevel;
      vulnerabilityTags: ('infant' | 'child' | 'elderly' | 'accessibility')[];
      reason?: string;
    }) => {
      const current = demoStateRef.current;
      const doctor = current.doctors.find((d) => d.id === params.doctorId);
      if (!doctor) return { ok: false, error: 'Doctor not found.' };
      const nowIso = new Date().toISOString();
      const aptId = createUniqueId('apt_walkin');
      const walkInUid = createUniqueId('walkin');
      let issuedToken = '';

      commitDemoState((prev) => {
        const seqNum = nextTokenNumber(prev.appointments, 120);
        issuedToken = `AF-W${seqNum}`;
        const apt: AppointmentRecord = {
          id: aptId,
          token: issuedToken,
          patientUid: walkInUid,
          patientName: `${params.patientName} (Walk-in)`,
          doctorId: doctor.id,
          doctorName: doctor.fullName,
          hospitalId: doctor.hospitalId,
          hospitalName: doctor.hospitalName,
          department: doctor.specialisation,
          slotLabel: 'Walk-in Counter',
          status: 'waiting',
          urgencyLevel: params.urgencyLevel,
          urgencyConfirmedByStaff: true,
          isWalkIn: true,
          vulnerabilityTags: params.vulnerabilityTags,
          timeline: [{ state: 'waiting', timestampIso: nowIso, actor: 'Hospital Registration Desk' }],
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          dataCategory: 'demonstration',
        };

        const qEntry: QueueEntry = {
          id: `q_${aptId}`,
          appointmentId: aptId,
          token: issuedToken,
          patientDisplayCode: issuedToken,
          patientNameForStaff: `${params.patientName} (Walk-in)`,
          patientUid: walkInUid,
          doctorId: doctor.id,
          hospitalId: doctor.hospitalId,
          department: doctor.specialisation,
          registrationTimeIso: nowIso,
          checkInTimeIso: nowIso,
          appointmentWindow: 'Walk-in',
          urgencyLevel: params.urgencyLevel,
          urgencyConfirmedByStaff: true,
          vulnerabilityTags: params.vulnerabilityTags,
          isWalkIn: true,
          queueState: params.urgencyLevel === 'emergency_bypass' ? 'emergency_bypass' : 'waiting',
          estimatedDurationMin: doctor.avgConsultationMinutes || 10,
          overrideReason: params.reason,
        };

        const audit: QueueAuditEvent = {
          id: createUniqueId('aud'),
          timestampIso: nowIso,
          actorName: 'Hospital Admin Desk (Demo)',
          actorRole: 'hospital_admin',
          action: params.urgencyLevel === 'emergency_bypass' ? 'EMERGENCY_BYPASS' : 'WALK_IN_REGISTERED',
          targetToken: issuedToken,
          reason: params.reason || 'Assisted walk-in registration at hospital counter.',
        };

        const nextQueue = [...prev.queue, qEntry];
        return {
          ...prev,
          appointments: [apt, ...prev.appointments],
          queue: nextQueue,
          doctors: syncDoctorCounts(prev.doctors, nextQueue),
          auditLogs: [audit, ...prev.auditLogs],
        };
      });

      return { ok: true, token: issuedToken };
    },
    [commitDemoState]
  );

  const confirmStaffQueuePriority = useCallback(
    (queueEntryId: string, urgency: ClinicalUrgencyLevel, reason: string, actorName: string) => {
      if (!reason.trim()) {
        return { ok: false, error: 'A documented clinical or operational reason is mandatory for priority changes.' };
      }
      const entry = demoStateRef.current.queue.find((q) => q.id === queueEntryId);
      if (!entry) return { ok: false, error: 'Queue entry not found.' };

      const nowIso = new Date().toISOString();
      const audit: QueueAuditEvent = {
        id: createUniqueId('aud'),
        timestampIso: nowIso,
        actorName,
        actorRole: 'hospital_admin',
        action: `PRIORITY_${urgency.toUpperCase()}`,
        targetToken: entry.token,
        reason: reason.trim(),
      };

      commitDemoState((prev) => {
        const nextQueue = prev.queue.map((q) =>
          q.id === queueEntryId
            ? {
                ...q,
                urgencyLevel: urgency,
                urgencyConfirmedByStaff: true,
                overrideReason: reason.trim(),
                queueState:
                  urgency === 'emergency_bypass'
                    ? ('emergency_bypass' as const)
                    : q.queueState === 'emergency_bypass'
                      ? ('waiting' as const)
                      : q.queueState,
              }
            : q
        );
        return {
          ...prev,
          queue: nextQueue,
          appointments: prev.appointments.map((a) =>
            a.id === entry.appointmentId
              ? { ...a, urgencyLevel: urgency, urgencyConfirmedByStaff: true, updatedAtIso: nowIso }
              : a
          ),
          doctors: syncDoctorCounts(prev.doctors, nextQueue),
          auditLogs: [audit, ...prev.auditLogs],
        };
      });

      markTourStepDone(10);
      return { ok: true };
    },
    [commitDemoState, markTourStepDone]
  );

  const sendChatMessage = useCallback(
    (conversationId: string, text: string, senderRole: 'patient' | 'doctor', translatedText?: string) => {
      const clean = text.trim().slice(0, 1000);
      if (!clean) return;
      const msg: ChatMessage = {
        id: createUniqueId('msg'),
        conversationId,
        senderRole,
        senderName: senderRole === 'patient' ? 'Priya Sharma (Demo Patient)' : 'Participating Doctor (Demo)',
        text: clean,
        translatedText,
        language,
        read: false,
        timestampIso: new Date().toISOString(),
      };
      commitDemoState((prev) => ({
        ...prev,
        messages: [...prev.messages, msg],
      }));
      markTourStepDone(7);
    },
    [language, commitDemoState, markTourStepDone]
  );

  const submitReview = useCallback(
    (params: {
      appointmentId: string;
      communication: number;
      professionalism: number;
      punctuality: number;
      experience: number;
      overall: number;
      comment: string;
    }) => {
      const current = demoStateRef.current;
      const apt = current.appointments.find((a) => a.id === params.appointmentId);
      if (!apt) return { ok: false, error: 'Appointment not found.' };
      if (apt.status !== 'completed') {
        return { ok: false, error: 'Reviews are strictly restricted to completed appointments.' };
      }
      const existingRev = current.reviews.find((r) => r.appointmentId === params.appointmentId);
      if (existingRev) {
        return { ok: false, error: 'One review per completed appointment is allowed.' };
      }

      const rev: ReviewRecord = {
        id: `rev_${params.appointmentId}`,
        appointmentId: apt.id,
        patientUid: apt.patientUid,
        patientAlias: 'Verified Demo Patient',
        doctorId: apt.doctorId,
        hospitalId: apt.hospitalId,
        communication: params.communication,
        professionalism: params.professionalism,
        punctuality: params.punctuality,
        experience: params.experience,
        overall: params.overall,
        comment: params.comment.trim().slice(0, 600),
        reported: false,
        createdAtIso: new Date().toISOString(),
        dataCategory: 'demonstration',
      };

      commitDemoState((prev) => {
        if (prev.reviews.some((r) => r.appointmentId === params.appointmentId)) {
          return prev;
        }
        const nextReviews = [rev, ...prev.reviews];
        const docReviews = nextReviews.filter((r) => r.doctorId === apt.doctorId && !r.reported);
        const avg = docReviews.length
          ? Number((docReviews.reduce((s, r) => s + r.overall, 0) / docReviews.length).toFixed(2))
          : null;
        return {
          ...prev,
          reviews: nextReviews,
          doctors: prev.doctors.map((d) =>
            d.id === apt.doctorId ? { ...d, ratingAverage: avg, ratingCount: docReviews.length } : d
          ),
        };
      });

      markTourStepDone(13);
      return { ok: true };
    },
    [commitDemoState, markTourStepDone]
  );

  const reportReview = useCallback(
    (reviewId: string) => {
      commitDemoState((prev) => ({
        ...prev,
        reviews: prev.reviews.map((r) => (r.id === reviewId ? { ...r, reported: true } : r)),
      }));
    },
    [commitDemoState]
  );

  const moderateReview = useCallback(
    (reviewId: string, action: 'dismiss' | 'remove') => {
      commitDemoState((prev) => ({
        ...prev,
        reviews:
          action === 'remove'
            ? prev.reviews.filter((r) => r.id !== reviewId)
            : prev.reviews.map((r) => (r.id === reviewId ? { ...r, reported: false } : r)),
      }));
    },
    [commitDemoState]
  );

  const submitDemoDoctorVerification = useCallback(
    async (input: DoctorVerificationFormInput, file?: File | null) => {
      if (file) {
        const validation = validateSyntheticCertificateFile(file);
        if (!validation.ok) return { ok: false, error: validation.error };
      } else if (input.certificateSizeBytes <= 0 || input.certificateSizeBytes > 5 * 1024 * 1024) {
        return { ok: false, error: 'Synthetic certificate file must be between 1 byte and 5 MB.' };
      }

      const id = createUniqueId('ver_demo');
      const nowIso = new Date().toISOString();
      let hasLocalAttachment = false;

      if (file) {
        try {
          const dataUrl = await readFileAsDataUrl(file);
          await saveDemoCertificate({
            id,
            fileName: file.name,
            mimeType: input.certificateMimeType,
            sizeBytes: file.size,
            dataUrl,
            savedAtIso: nowIso,
          });
          hasLocalAttachment = true;
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Unable to read synthetic certificate locally.',
          };
        }
      }

      const newSub: DoctorVerificationSubmission = {
        id,
        uid: createUniqueId('demo_doc_app'),
        ...input,
        fullName: input.fullName.trim().slice(0, 120),
        qualifications: input.qualifications.trim().slice(0, 160),
        registrationNumber: input.registrationNumber.trim().slice(0, 64),
        issuingCouncil: input.issuingCouncil.trim().slice(0, 120),
        hospitalAffiliation: input.hospitalAffiliation.trim().slice(0, 160),
        experienceYears: Math.max(0, Math.min(75, Math.round(input.experienceYears))),
        consultationSchedule: input.consultationSchedule.trim().slice(0, 240),
        certificateFileName: input.certificateFileName.slice(0, 160),
        hasLocalAttachment,
        status: 'submitted', // Never auto-verified on upload
        submittedAtIso: nowIso,
        updatedAtIso: nowIso,
        isDemo: true,
      };

      commitDemoState((prev) => ({
        ...prev,
        verifications: [newSub, ...prev.verifications],
      }));
      return { ok: true };
    },
    [commitDemoState]
  );

  const submitLiveDoctorVerification = useCallback(
    async (input: DoctorVerificationFormInput): Promise<{ ok: boolean; error?: string }> => {
      if (!firebaseUser) {
        return { ok: false, error: 'Sign in with Google to submit live credential metadata to Firestore.' };
      }
      if (input.certificateSizeBytes <= 0 || input.certificateSizeBytes > 5 * 1024 * 1024) {
        return { ok: false, error: 'Certificate file metadata must be between 1 byte and 5 MB.' };
      }
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
      if (!allowedTypes.includes(input.certificateMimeType)) {
        return { ok: false, error: 'Only PDF, JPEG, or PNG documents are permitted.' };
      }

      const id = createUniqueId('ver_live');
      try {
        await setDoc(doc(db, 'doctorVerifications', id), {
          uid: firebaseUser.uid,
          fullName: input.fullName.trim().slice(0, 120),
          qualifications: input.qualifications.trim().slice(0, 160),
          registrationNumber: input.registrationNumber.trim().slice(0, 64),
          issuingCouncil: input.issuingCouncil.trim().slice(0, 120),
          specialisation: input.specialisation.slice(0, 80),
          hospitalAffiliation: input.hospitalAffiliation.trim().slice(0, 160),
          experienceYears: Math.max(0, Math.min(75, Math.round(input.experienceYears))),
          consultationSchedule: input.consultationSchedule.trim().slice(0, 240),
          certificateFileName: input.certificateFileName.slice(0, 160),
          certificateMimeType: input.certificateMimeType,
          certificateSizeBytes: Math.round(input.certificateSizeBytes),
          status: 'submitted',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to submit live verification metadata.';
        console.error('Live doctorVerification write failed:', msg);
        return { ok: false, error: msg };
      }
    },
    [firebaseUser]
  );

  const reviewDoctorVerification = useCallback(
    async (
      verificationId: string,
      decision: 'under_review' | 'verified' | 'rejected' | 'suspended',
      notes: string
    ) => {
      const nowIso = new Date().toISOString();
      commitDemoState((prev) => ({
        ...prev,
        verifications: prev.verifications.map((v) =>
          v.id === verificationId
            ? { ...v, status: decision, reviewerNotes: notes, updatedAtIso: nowIso }
            : v
        ),
        auditLogs: [
          {
            id: createUniqueId('aud_ver'),
            timestampIso: nowIso,
            actorName: 'Platform Admin (Demo)',
            actorRole: 'platform_admin',
            action: `DOCTOR_VERIFICATION_${decision.toUpperCase()}`,
            targetToken: verificationId,
            reason: notes || `Status changed to ${decision}.`,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [commitDemoState]
  );

  const reviewLiveDoctorVerification = useCallback(
    async (
      verificationId: string,
      decision: 'under_review' | 'verified' | 'rejected' | 'suspended',
      notes: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!firebaseUser || !isFirestoreAdmin) {
        return { ok: false, error: 'Live credential review requires an authorized Firestore /admins/{uid} record.' };
      }
      try {
        await updateDoc(doc(db, 'doctorVerifications', verificationId), {
          status: decision,
          reviewerNotes: (notes || `Status changed to ${decision}.`).slice(0, 400),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'auditLogs', createUniqueId('aud_live')), {
          actorUid: firebaseUser.uid,
          action: `LIVE_VERIFICATION_${decision.toUpperCase()}`,
          targetType: 'doctorVerification',
          targetId: verificationId,
          reason: (notes || `Status changed to ${decision}.`).slice(0, 400),
          createdAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to update live verification record.',
        };
      }
    },
    [firebaseUser, isFirestoreAdmin]
  );

  const updateHospitalCounters = useCallback(
    (hospitalId: string, countersOpen: number) => {
      commitDemoState((prev) => ({
        ...prev,
        hospitals: prev.hospitals.map((h) =>
          h.id === hospitalId
            ? {
                ...h,
                registrationCountersOpen: Math.max(1, Math.min(10, countersOpen)),
                lastOperationalUpdateIso: new Date().toISOString(),
              }
            : h
        ),
      }));
    },
    [commitDemoState]
  );

  const value = useMemo<AarogyaContextValue>(
    () => ({
      publicHospitals: VERIFIED_HOSPITALS,
      publicDoctors: VERIFIED_DOCTORS,
      demoState,
      demoRole,
      setDemoRole,
      resetDemoState,
      firebaseUser,
      userRole,
      requestedRole,
      isFirestoreAdmin,
      firestoreConnected,
      authLoading,
      liveVerifications,
      signInWithGoogle,
      signOutUser,
      updateFirebaseUserRoleOnboarding,
      familyMembers,
      addFamilyMember,
      removeFamilyMember,
      theme,
      toggleTheme: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
      language,
      setLanguage,
      largeText,
      toggleLargeText: () => setLargeText((v) => !v),
      reducedMotion,
      toggleReducedMotion: () => setReducedMotion((v) => !v),
      isOnline,
      selectedLocality,
      setSelectedLocality,
      userCoords,
      requestUserLocation,
      tourOpen,
      setTourOpen,
      completedTourSteps,
      markTourStepDone,
      bookAppointment,
      transitionAppointment,
      callNextPatientForDoctor,
      toggleDoctorState,
      registerWalkIn,
      confirmStaffQueuePriority,
      sendChatMessage,
      submitReview,
      reportReview,
      moderateReview,
      submitDemoDoctorVerification,
      submitLiveDoctorVerification,
      reviewDoctorVerification,
      reviewLiveDoctorVerification,
      updateHospitalCounters,
    }),
    [
      demoState,
      demoRole,
      resetDemoState,
      firebaseUser,
      userRole,
      requestedRole,
      isFirestoreAdmin,
      firestoreConnected,
      authLoading,
      liveVerifications,
      signInWithGoogle,
      signOutUser,
      updateFirebaseUserRoleOnboarding,
      familyMembers,
      addFamilyMember,
      removeFamilyMember,
      theme,
      language,
      largeText,
      reducedMotion,
      isOnline,
      selectedLocality,
      userCoords,
      requestUserLocation,
      tourOpen,
      completedTourSteps,
      markTourStepDone,
      bookAppointment,
      transitionAppointment,
      callNextPatientForDoctor,
      toggleDoctorState,
      registerWalkIn,
      confirmStaffQueuePriority,
      sendChatMessage,
      submitReview,
      reportReview,
      moderateReview,
      submitDemoDoctorVerification,
      submitLiveDoctorVerification,
      reviewDoctorVerification,
      reviewLiveDoctorVerification,
      updateHospitalCounters,
    ]
  );

  return <AarogyaContext.Provider value={value}>{children}</AarogyaContext.Provider>;
}

export function useAarogya() {
  const ctx = useContext(AarogyaContext);
  if (!ctx) throw new Error('useAarogya must be used inside AarogyaProvider');
  return ctx;
}
