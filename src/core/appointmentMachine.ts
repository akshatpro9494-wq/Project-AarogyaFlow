import { AppointmentStatus } from '../types/aarogyaflow';

export const ALLOWED_APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  requested: ['confirmed', 'rescheduled', 'cancelled'],
  confirmed: ['rescheduled', 'checked_in', 'waiting', 'cancelled', 'no_show'],
  rescheduled: ['confirmed', 'rescheduled', 'checked_in', 'waiting', 'cancelled', 'no_show'],
  checked_in: ['waiting', 'called', 'in_consultation', 'cancelled', 'no_show'],
  waiting: ['called', 'in_consultation', 'cancelled', 'no_show'],
  called: ['in_consultation', 'waiting', 'no_show', 'cancelled'],
  in_consultation: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export function canTransitionAppointment(
  from: AppointmentStatus,
  to: AppointmentStatus
): boolean {
  return ALLOWED_APPOINTMENT_TRANSITIONS[from].includes(to);
}

export function isTerminalAppointmentStatus(status: AppointmentStatus): boolean {
  return status === 'completed' || status === 'cancelled' || status === 'no_show';
}

export function validateBookingSlotConflict(
  existingAppointments: { id?: string; doctorId: string; slotLabel: string; status: AppointmentStatus }[],
  doctorId: string,
  slotLabel: string,
  excludeAppointmentId?: string
): boolean {
  return !existingAppointments.some(
    (a) =>
      (!excludeAppointmentId || a.id !== excludeAppointmentId) &&
      a.doctorId === doctorId &&
      a.slotLabel === slotLabel &&
      !isTerminalAppointmentStatus(a.status)
  );
}
