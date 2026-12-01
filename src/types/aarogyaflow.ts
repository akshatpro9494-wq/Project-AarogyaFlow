export type DataCategory = 'source-verified' | 'live' | 'demonstration' | 'unavailable';

export type FieldVerificationStatus =
  | 'verified'
  | 'partially_verified'
  | 'unverified'
  | 'unavailable';

export interface FieldVerificationMap {
  name: FieldVerificationStatus;
  affiliationOrAddress: FieldVerificationStatus;
  qualificationsOrServices: FieldVerificationStatus;
  contact: FieldVerificationStatus;
  profileOrWebsite: FieldVerificationStatus;
}

export type UserRole =
  | 'patient'
  | 'doctor'
  | 'hospital_admin'
  | 'platform_admin'
  | 'doctor_applicant'
  | 'hospital_admin_applicant';

export type LanguageCode = 'en' | 'hi';

export type DoctorOperationalState =
  | 'available_now'
  | 'accepting_appointments'
  | 'in_consultation'
  | 'on_break'
  | 'fully_booked'
  | 'off_duty'
  | 'temporarily_unavailable'
  | 'availability_unconfirmed';

export type DoctorParticipationTier =
  | 'publicly_listed'
  | 'credential_verified'
  | 'hospital_affiliated'
  | 'accepting_appointments';

export type VerificationStatus =
  | 'incomplete'
  | 'submitted'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'suspended';

export type AppointmentStatus =
  | 'requested'
  | 'confirmed'
  | 'rescheduled'
  | 'checked_in'
  | 'waiting'
  | 'called'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type ClinicalUrgencyLevel =
  | 'routine'
  | 'priority_vulnerable'
  | 'staff_urgent'
  | 'emergency_bypass';

export type SpecialityCategory =
  | 'General Medicine'
  | 'Cardiology'
  | 'Neurology'
  | 'Neurosurgery'
  | 'Orthopaedics'
  | 'Paediatrics'
  | 'Neonatology'
  | 'Dermatology'
  | 'ENT'
  | 'Ophthalmology'
  | 'Dentistry'
  | 'Gastroenterology'
  | 'Nephrology'
  | 'Urology'
  | 'Pulmonology'
  | 'Oncology'
  | 'General Surgery'
  | 'Obstetrics & Gynaecology'
  | 'Psychiatry'
  | 'Physiotherapy'
  | 'Diagnostics'
  | 'Emergency Care';

export interface SourceRecord {
  id: string;
  entityType: 'hospital' | 'doctor';
  entityName: string;
  sourceName: string;
  sourceUrl: string;
  lastVerifiedDate: string;
  notes: string;
}

export interface HospitalRecord {
  id: string;
  name: string;
  classification: 'government' | 'private' | 'trust';
  address: string;
  locality: string;
  phone: string | null;
  emergencyPhone: string | null;
  website: string | null;
  departments: SpecialityCategory[];
  facilities: string[];
  emergencyServicesPublished: boolean;
  emergencyDetails: string | null;
  operatingHours: string | null;
  coordinates: { lat: number; lng: number } | null;
  wheelchairAccessible: boolean | null;
  dataCategory: DataCategory;
  participatingOnPlatform: boolean;
  sourceUrl: string;
  lastVerifiedDate: string;
  recordVerificationStatus?: FieldVerificationStatus;
  fieldVerification?: FieldVerificationMap;
  verificationNotes?: string;
  // Operational fields only present for 'live' or 'demonstration' hospitals
  activeDoctorsCount?: number | null;
  registrationCountersOpen?: number | null;
  emergencyReceivingConfirmed?: boolean | null;
  lastOperationalUpdateIso?: string | null;
}

export interface DoctorRecord {
  id: string;
  fullName: string;
  qualifications: string | null;
  specialisation: SpecialityCategory;
  experienceYears: number | null;
  hospitalId: string;
  hospitalName: string;
  hospitalClassification: 'government' | 'private' | 'trust';
  locality: string;
  consultationFeeInr: number | null;
  consultationInfo: string | null;
  profileUrl: string | null;
  sourceUrl: string;
  lastVerifiedDate: string;
  dataCategory: DataCategory;
  participationTier: DoctorParticipationTier;
  verificationStatus: VerificationStatus;
  operationalState: DoctorOperationalState;
  recordVerificationStatus?: FieldVerificationStatus;
  fieldVerification?: FieldVerificationMap;
  verificationNotes?: string;
  // Operational fields (null for non-participating public listings)
  ratingAverage: number | null;
  ratingCount: number;
  externalRating?: { provider: string; score: number; count: number } | null;
  patientsWaitingCount: number | null;
  avgConsultationMinutes: number | null;
  lastUpdatedIso: string | null;
  availableSlots?: string[];
  pediatricFriendly?: boolean;
  wheelchairAccessible?: boolean;
}

export interface FamilyMember {
  id: string;
  ownerUid: string;
  fullName: string;
  relationship: 'child' | 'parent' | 'spouse' | 'elderly_dependant' | 'other';
  ageYears: number;
  guardianConsent: boolean;
  accessibilityNeeds?: string;
}

export interface QueueEntry {
  id: string;
  appointmentId: string;
  token: string;
  patientDisplayCode: string; // Anonymous on public screens
  patientNameForStaff: string;
  patientUid: string;
  doctorId: string;
  hospitalId: string;
  department: SpecialityCategory;
  registrationTimeIso: string;
  checkInTimeIso: string | null;
  appointmentWindow: string;
  urgencyLevel: ClinicalUrgencyLevel;
  urgencyConfirmedByStaff: boolean;
  vulnerabilityTags: ('infant' | 'child' | 'elderly' | 'accessibility')[];
  isWalkIn: boolean;
  queueState: 'waiting' | 'called' | 'in_consultation' | 'completed' | 'emergency_bypass';
  estimatedDurationMin: number;
  overrideReason?: string;
}

export interface QueueAuditEvent {
  id: string;
  timestampIso: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetToken: string;
  reason: string;
}

export interface AppointmentRecord {
  id: string;
  token: string;
  patientUid: string;
  patientName: string;
  familyMemberName?: string;
  doctorId: string;
  doctorName: string;
  hospitalId: string;
  hospitalName: string;
  department: SpecialityCategory;
  slotLabel: string;
  status: AppointmentStatus;
  urgencyLevel: ClinicalUrgencyLevel;
  urgencyConfirmedByStaff: boolean;
  isWalkIn: boolean;
  vulnerabilityTags: ('infant' | 'child' | 'elderly' | 'accessibility')[];
  notes?: string;
  timeline: { state: AppointmentStatus; timestampIso: string; actor: string }[];
  createdAtIso: string;
  updatedAtIso: string;
  dataCategory: 'live' | 'demonstration';
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderRole: 'patient' | 'doctor' | 'system';
  senderName: string;
  text: string;
  language: LanguageCode;
  translatedText?: string;
  read: boolean;
  timestampIso: string;
}

export interface ReviewRecord {
  id: string;
  appointmentId: string;
  patientUid: string;
  patientAlias: string;
  doctorId: string;
  hospitalId: string;
  communication: number;
  professionalism: number;
  punctuality: number;
  experience: number;
  overall: number;
  comment: string;
  reported: boolean;
  createdAtIso: string;
  dataCategory: 'live' | 'demonstration';
}

export type OnboardingRequestedRole =
  | 'patient'
  | 'doctor_applicant'
  | 'hospital_admin_applicant';

export interface DoctorVerificationSubmission {
  id: string;
  uid: string;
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
  hasLocalAttachment?: boolean;
  status: VerificationStatus;
  reviewerNotes?: string;
  submittedAtIso: string;
  updatedAtIso: string;
  isDemo: boolean;
}
