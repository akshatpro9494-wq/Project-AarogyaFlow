import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
  QueueAuditEvent,
  QueueEntry,
  ReviewRecord,
  SpecialityCategory,
  UserRole,
} from '../types/aarogyaflow';
import { VERIFIED_DOCTORS, VERIFIED_HOSPITALS } from '../data/jabalpurDirectory';
import { createInitialDemoState } from '../data/demoDataset';
import { canTransitionAppointment, validateBookingSlotConflict } from '../core/appointmentMachine';
import { sortQueueDeterministically } from '../core/queueEngine';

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

const DEMO_STORAGE_KEY = 'aarogyaflow_demo_state_v2';
const DEMO_CHANNEL_NAME = 'aarogyaflow_demo_sync_v1';

function loadDemoState(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed && Array.isArray(parsed.doctors) && Array.isArray(parsed.queue)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage parse failure
  }
  const initial = createInitialDemoState();
  return {
    ...initial,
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

interface BookAppointmentInput {
  doctorId: string;
  slotLabel: string;
  familyMemberName?: string;
  notes?: string;
  vulnerabilityTags?: ('infant' | 'child' | 'elderly' | 'accessibility')[];
  idempotencyKey?: string;
}

interface AarogyaContextValue {
  // Public Source-Verified Jabalpur Directory (Read-Only)
  publicHospitals: HospitalRecord[];
  publicDoctors: DoctorRecord[];

  // Operational Demo State (strictly isolated from public directory)
  demoState: DemoState;
  demoRole: DemoRole;
  setDemoRole: (role: DemoRole) => void;
  resetDemoState: () => void;

  // Auth & Firebase status
  firebaseUser: FirebaseUser | null;
  userRole: UserRole;
  firestoreConnected: boolean | null;
  authLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateFirebaseUserRoleOnboarding: (
    role: 'patient' | 'doctor_applicant' | 'hospital_admin_applicant',
    details: { displayName: string; locality?: string; ageYears?: number; accessibilityNeeds?: string }
  ) => Promise<void>;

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
  transitionAppointment: (appointmentId: string, nextStatus: AppointmentStatus, actorName: string) => { ok: boolean; error?: string };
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
  submitDoctorVerification: (input: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
  reviewDoctorVerification: (
    verificationId: string,
    decision: 'under_review' | 'verified' | 'rejected' | 'suspended',
    notes: string
  ) => Promise<void>;
  updateHospitalCounters: (hospitalId: string, countersOpen: number) => void;
}

const AarogyaContext = createContext<AarogyaContextValue | null>(null);

export function AarogyaProvider({ children }: { children: React.ReactNode }) {
  const [demoState, setDemoState] = useState<DemoState>(() => loadDemoState());
  const [demoRole, setDemoRole] = useState<DemoRole>('patient');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('patient');
  const [firestoreConnected, setFirestoreConnected] = useState<boolean | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [firestoreFamily, setFirestoreFamily] = useState<FamilyMember[]>([]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('af_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [language, setLanguage] = useState<LanguageCode>(() =>
    localStorage.getItem('af_lang') === 'hi' ? 'hi' : 'en'
  );
  const [largeText, setLargeText] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [selectedLocality, setSelectedLocality] = useState<string>('All Jabalpur');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [completedTourSteps, setCompletedTourSteps] = useState<number[]>([]);
  const [processedKeys] = useState(() => new Set<string>());

  // Sync theme, largeText, reducedMotion to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('af_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('af_lang', language);
  }, [language]);

  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText);
  }, [largeText]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
  }, [reducedMotion]);

  // Network connectivity listener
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

  // Cross-tab real-time synchronization for Demo State via BroadcastChannel + storage events
  const commitDemoState = useCallback((updater: (prev: DemoState) => DemoState) => {
    setDemoState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
        const bc = new BroadcastChannel(DEMO_CHANNEL_NAME);
        bc.postMessage({ type: 'SYNC', payload: next });
        bc.close();
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(DEMO_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'SYNC' && ev.data.payload) {
          setDemoState(ev.data.payload);
        }
      };
    } catch {
      // BroadcastChannel unsupported fallback
    }
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === DEMO_STORAGE_KEY && ev.newValue) {
        try {
          setDemoState(JSON.parse(ev.newValue));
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
          const snap = await getDoc(doc(db, 'users', user.uid));
          if (snap.exists()) {
            const data = snap.data();
            if (data.role) setUserRole(data.role as UserRole);
          }
        } catch {
          // ignore read error on bootstrap
        }
      } else {
        setUserRole('patient');
        setFirestoreFamily([]);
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
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUser.uid}/family`)
    );
    return () => unsub();
  }, [firebaseUser]);

  const markTourStepDone = useCallback((step: number) => {
    setCompletedTourSteps((prev) => (prev.includes(step) ? prev : [...prev, step]));
  }, []);

  const resetDemoState = useCallback(() => {
    const fresh = createInitialDemoState();
    const fullFresh: DemoState = {
      ...fresh,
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
    commitDemoState(() => fullFresh);
    setCompletedTourSteps([]);
  }, [commitDemoState]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithGoogleAccount();
  }, []);

  const signOutUser = useCallback(async () => {
    await signOutAccount();
  }, []);

  const updateFirebaseUserRoleOnboarding = useCallback(
    async (
      role: 'patient' | 'doctor_applicant' | 'hospital_admin_applicant',
      details: { displayName: string; locality?: string; ageYears?: number; accessibilityNeeds?: string }
    ) => {
      if (!firebaseUser) return;
      const ref = doc(db, 'users', firebaseUser.uid);
      try {
        await setDoc(
          ref,
          {
            uid: firebaseUser.uid,
            email: firebaseUser.email || 'user@example.com',
            displayName: details.displayName.slice(0, 120),
            role,
            language,
            ...(details.locality ? { locality: details.locality.slice(0, 120) } : {}),
            ...(typeof details.ageYears === 'number' ? { ageYears: details.ageYears } : {}),
            ...(details.accessibilityNeeds ? { accessibilityNeeds: details.accessibilityNeeds.slice(0, 200) } : {}),
            updatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );
        setUserRole(role);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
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
            ageYears: member.ageYears,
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
            id: `fam_demo_${Date.now()}`,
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

  // Recompute doctor waiting counts cleanly whenever queue mutates
  const syncDoctorCounts = (doctors: DoctorRecord[], queue: QueueEntry[]): DoctorRecord[] =>
    doctors.map((d) => {
      const waiting = queue.filter(
        (q) => q.doctorId === d.id && (q.queueState === 'waiting' || q.queueState === 'called')
      ).length;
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

      const doctor = demoState.doctors.find((d) => d.id === input.doctorId);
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
      const noConflict = validateBookingSlotConflict(demoState.appointments, doctor.id, input.slotLabel);
      if (!noConflict) {
        return { ok: false, error: `Slot ${input.slotLabel} was just reserved. Please pick another window.` };
      }

      if (input.idempotencyKey) processedKeys.add(input.idempotencyKey);

      const nowIso = new Date().toISOString();
      const seqNum = 104 + demoState.appointments.length;
      const deptCode = doctor.specialisation.slice(0, 1).toUpperCase();
      const token = `AF-${deptCode}${seqNum}`;
      const aptId = `apt_demo_${Date.now()}`;
      const patientName = input.familyMemberName
        ? `${input.familyMemberName}`
        : 'Priya Sharma (Demo Patient)';

      const newAppointment: AppointmentRecord = {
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
        id: `msg_${Date.now()}`,
        conversationId: `conv_${aptId}`,
        senderRole: 'system',
        senderName: 'AarogyaFlow Queue Engine',
        text: `Appointment requested for ${input.slotLabel} with ${doctor.fullName}. Token ${token} assigned once confirmed.`,
        translatedText: `${doctor.fullName} के साथ ${input.slotLabel} के लिए अपॉइंटमेंट अनुरोध दर्ज किया गया। पुष्टि के बाद टोकन ${token} सक्रिय होगा।`,
        language: 'en',
        read: false,
        timestampIso: nowIso,
      };

      commitDemoState((prev) => ({
        ...prev,
        appointments: [newAppointment, ...prev.appointments],
        messages: [...prev.messages, welcomeMsg],
      }));

      markTourStepDone(3);
      return { ok: true, appointment: newAppointment };
    },
    [demoState.appointments, demoState.doctors, processedKeys, commitDemoState, markTourStepDone]
  );

  const transitionAppointment = useCallback(
    (appointmentId: string, nextStatus: AppointmentStatus, actorName: string) => {
      const target = demoState.appointments.find((a) => a.id === appointmentId);
      if (!target) return { ok: false, error: 'Appointment not found.' };
      if (!canTransitionAppointment(target.status, nextStatus)) {
        return { ok: false, error: `Invalid transition from ${target.status} to ${nextStatus}.` };
      }

      const nowIso = new Date().toISOString();
      commitDemoState((prev) => {
        const updatedApts = prev.appointments.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                status: nextStatus,
                updatedAtIso: nowIso,
                timeline: [...a.timeline, { state: nextStatus, timestampIso: nowIso, actor: actorName }],
              }
            : a
        );

        let updatedQueue = [...prev.queue];
        const existingQIdx = updatedQueue.findIndex((q) => q.appointmentId === appointmentId);

        if (nextStatus === 'confirmed' || nextStatus === 'checked_in' || nextStatus === 'waiting') {
          if (existingQIdx === -1) {
            updatedQueue.push({
              id: `q_${appointmentId}`,
              appointmentId,
              token: target.token,
              patientDisplayCode: target.token,
              patientNameForStaff: target.patientName,
              patientUid: target.patientUid,
              doctorId: target.doctorId,
              hospitalId: target.hospitalId,
              department: target.department,
              registrationTimeIso: target.createdAtIso,
              checkInTimeIso: nowIso,
              appointmentWindow: target.slotLabel,
              urgencyLevel: target.urgencyLevel,
              urgencyConfirmedByStaff: target.urgencyConfirmedByStaff || nextStatus === 'confirmed',
              vulnerabilityTags: target.vulnerabilityTags,
              isWalkIn: target.isWalkIn,
              queueState: 'waiting',
              estimatedDurationMin: 10,
            });
          } else {
            updatedQueue[existingQIdx] = {
              ...updatedQueue[existingQIdx],
              queueState: 'waiting',
              checkInTimeIso: updatedQueue[existingQIdx].checkInTimeIso || nowIso,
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
          id: `msg_sys_${Date.now()}`,
          conversationId: `conv_${appointmentId}`,
          senderRole: 'system',
          senderName: 'AarogyaFlow Queue Engine',
          text: `Status updated to "${nextStatus.replace('_', ' ')}" by ${actorName}.`,
          translatedText: `${actorName} द्वारा स्थिति "${nextStatus.replace('_', ' ')}" पर अपडेट की गई।`,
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

      if (nextStatus === 'confirmed') markTourStepDone(5);
      if (nextStatus === 'completed') markTourStepDone(8);
      return { ok: true };
    },
    [demoState.appointments, commitDemoState, markTourStepDone]
  );

  const callNextPatientForDoctor = useCallback(
    (doctorId: string) => {
      const docQueue = demoState.queue.filter((q) => q.doctorId === doctorId);
      const alreadyInConsult = docQueue.find((q) => q.queueState === 'in_consultation');
      if (alreadyInConsult) {
        return {
          ok: false,
          error: `Finish current consultation (${alreadyInConsult.token}) before calling the next patient.`,
        };
      }
      const ordered = sortQueueDeterministically(docQueue);
      const next = ordered.find((q) => q.queueState === 'waiting' || q.queueState === 'called');
      if (!next) {
        return { ok: false, error: 'No patients waiting in queue.' };
      }
      const doc = demoState.doctors.find((d) => d.id === doctorId);
      transitionAppointment(next.appointmentId, 'in_consultation', doc?.fullName || 'Doctor');
      return { ok: true, calledToken: next.token };
    },
    [demoState.queue, demoState.doctors, transitionAppointment]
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
      const doctor = demoState.doctors.find((d) => d.id === params.doctorId);
      if (!doctor) return { ok: false, error: 'Doctor not found.' };
      const nowIso = new Date().toISOString();
      const token = `AF-W${120 + demoState.appointments.length}`;
      const aptId = `apt_walkin_${Date.now()}`;

      const apt: AppointmentRecord = {
        id: aptId,
        token,
        patientUid: `walkin_${Date.now()}`,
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
        token,
        patientDisplayCode: token,
        patientNameForStaff: `${params.patientName} (Walk-in)`,
        patientUid: apt.patientUid,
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
        id: `aud_${Date.now()}`,
        timestampIso: nowIso,
        actorName: 'Hospital Admin Desk (Demo)',
        actorRole: 'hospital_admin',
        action: params.urgencyLevel === 'emergency_bypass' ? 'EMERGENCY_BYPASS' : 'WALK_IN_REGISTERED',
        targetToken: token,
        reason: params.reason || 'Assisted walk-in registration at hospital counter.',
      };

      commitDemoState((prev) => {
        const nextQueue = [...prev.queue, qEntry];
        return {
          ...prev,
          appointments: [apt, ...prev.appointments],
          queue: nextQueue,
          doctors: syncDoctorCounts(prev.doctors, nextQueue),
          auditLogs: [audit, ...prev.auditLogs],
        };
      });

      return { ok: true, token };
    },
    [demoState.doctors, demoState.appointments.length, commitDemoState]
  );

  const confirmStaffQueuePriority = useCallback(
    (queueEntryId: string, urgency: ClinicalUrgencyLevel, reason: string, actorName: string) => {
      if (!reason.trim()) {
        return { ok: false, error: 'A documented clinical or operational reason is mandatory for priority changes.' };
      }
      const entry = demoState.queue.find((q) => q.id === queueEntryId);
      if (!entry) return { ok: false, error: 'Queue entry not found.' };

      const nowIso = new Date().toISOString();
      const audit: QueueAuditEvent = {
        id: `aud_${Date.now()}`,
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
                queueState: urgency === 'emergency_bypass' ? ('emergency_bypass' as const) : q.queueState,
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
    [demoState.queue, commitDemoState, markTourStepDone]
  );

  const sendChatMessage = useCallback(
    (conversationId: string, text: string, senderRole: 'patient' | 'doctor', translatedText?: string) => {
      const clean = text.trim().slice(0, 1000);
      if (!clean) return;
      const msg: ChatMessage = {
        id: `msg_${Date.now()}`,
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
      const apt = demoState.appointments.find((a) => a.id === params.appointmentId);
      if (!apt) return { ok: false, error: 'Appointment not found.' };
      if (apt.status !== 'completed') {
        return { ok: false, error: 'Reviews are strictly restricted to completed appointments.' };
      }
      const existingRev = demoState.reviews.find((r) => r.appointmentId === params.appointmentId);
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
    [demoState.appointments, demoState.reviews, commitDemoState, markTourStepDone]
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

  const submitDoctorVerification = useCallback(
    async (input: {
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
    }) => {
      if (input.certificateSizeBytes <= 0 || input.certificateSizeBytes > 5 * 1024 * 1024) {
        return { ok: false, error: 'Certificate file must be between 1 byte and 5 MB.' };
      }
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png'];
      if (!allowedTypes.includes(input.certificateMimeType)) {
        return { ok: false, error: 'Only PDF, JPEG, or PNG medical registration certificates are permitted.' };
      }

      const nowIso = new Date().toISOString();
      const newSub: DoctorVerificationSubmission = {
        id: `ver_${Date.now()}`,
        uid: firebaseUser?.uid || `demo_doc_app_${Date.now()}`,
        ...input,
        status: 'submitted', // Never auto-verified on upload!
        submittedAtIso: nowIso,
        updatedAtIso: nowIso,
        isDemo: !firebaseUser,
      };

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'doctorVerifications', newSub.id), {
            uid: firebaseUser.uid,
            fullName: input.fullName.slice(0, 120),
            qualifications: input.qualifications.slice(0, 160),
            registrationNumber: input.registrationNumber.slice(0, 64),
            issuingCouncil: input.issuingCouncil.slice(0, 120),
            specialisation: input.specialisation,
            hospitalAffiliation: input.hospitalAffiliation.slice(0, 160),
            experienceYears: input.experienceYears,
            consultationSchedule: input.consultationSchedule.slice(0, 240),
            certificateFileName: input.certificateFileName.slice(0, 160),
            certificateMimeType: input.certificateMimeType,
            certificateSizeBytes: input.certificateSizeBytes,
            status: 'submitted',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `doctorVerifications/${newSub.id}`);
        }
      }

      commitDemoState((prev) => ({
        ...prev,
        verifications: [newSub, ...prev.verifications],
      }));
      return { ok: true };
    },
    [firebaseUser, commitDemoState]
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
            id: `aud_ver_${Date.now()}`,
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
      firestoreConnected,
      authLoading,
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
      submitDoctorVerification,
      reviewDoctorVerification,
      updateHospitalCounters,
    }),
    [
      demoState,
      demoRole,
      resetDemoState,
      firebaseUser,
      userRole,
      firestoreConnected,
      authLoading,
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
      submitDoctorVerification,
      reviewDoctorVerification,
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
