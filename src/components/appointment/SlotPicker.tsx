'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Clock, UserCheck } from 'lucide-react';
import type {
  AvailableSlot,
  DoctorDetail,
  PatientDetail,
  Treatment,
} from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatIDR } from '@/lib/utils/currency';
import { getTodayWIB } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Field, SelectInput, TextareaInput, TextInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';

interface SlotPickerProps {
  doctors: DoctorDetail[];
  patients: PatientDetail[];
  treatments: Treatment[];
  onBooked: () => Promise<void>;
}

export function SlotPicker({
  doctors,
  patients,
  treatments,
  onBooked,
}: SlotPickerProps) {
  const { session } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const isPatient = role === 'patient';

  const [doctorId, setDoctorId] = useState<string>(doctors[0]?.id ?? '');
  const [date, setDate] = useState<string>(getTodayWIB());
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [patientId, setPatientId] = useState<string>(
    isPatient ? session.patientDetail?.id ?? '' : patients[0]?.id ?? '',
  );
  const [treatmentId, setTreatmentId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!doctorId && doctors[0]) {
      setDoctorId(doctors[0].id);
    }
  }, [doctors, doctorId]);

  useEffect(() => {
    if (isPatient && session.patientDetail) {
      setPatientId(session.patientDetail.id);
    } else if (!patientId && patients[0]) {
      setPatientId(patients[0].id);
    }
  }, [isPatient, session.patientDetail, patients, patientId]);

  const fetchSlots = useCallback(async () => {
    if (!doctorId || !date) {
      setSlots([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const repo = getClinicRepository();
      const avail = await repo.getAvailableDoctorSlots(doctorId, date);
      setSlots(avail);
      setSelectedSlot(null);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal memuat slot dokter.',
        'error',
      );
    } finally {
      setLoadingSlots(false);
    }
  }, [doctorId, date, pushToast]);

  useEffect(() => {
    void fetchSlots();
  }, [fetchSlots]);

  const selectedDoctor = doctors.find((d) => d.id === doctorId);
  const selectedPatient = isPatient
    ? session.patientDetail
    : patients.find((p) => p.id === patientId);
  const selectedTreatment = treatments.find((t) => t.id === treatmentId);

  const handleConfirmBooking = async () => {
    if (!selectedSlot || !patientId) return;
    setSubmitting(true);
    try {
      const repo = getClinicRepository();
      const created = await repo.createBookingAtomic(session, {
        schedule_id: selectedSlot.schedule_id,
        doctor_id: selectedSlot.doctor_id,
        patient_id: patientId,
        treatment_id: treatmentId ? treatmentId : null,
        appointment_date: selectedSlot.practice_date,
        start_time: selectedSlot.start_time,
        end_time: selectedSlot.end_time,
        notes: notes.trim() || null,
      });
      pushToast(
        `Booking berhasil dikonfirmasi (${created.booking_code}).`,
        'success',
      );
      setConfirmOpen(false);
      setNotes('');
      await fetchSlots();
      await onBooked();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal melakukan booking.',
        'error',
      );
      await fetchSlots();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Doctor, Date & Empty Slots Only */}
      <div className="lg:col-span-7 bg-surface border border-hairline rounded-2xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-ink-primary">
              Pilih Slot Kosong Dokter
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Hanya menampilkan slot praktik yang masih tersedia (privasi pasien lain terjaga).
            </p>
          </div>
          <Badge tone="accent">Atomic Slot Lock</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Dokter Spesialis / Estetika" htmlFor="slot-doctor" required>
            <SelectInput
              id="slot-doctor"
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
            >
              {doctors
                .filter((d) => d.is_active)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
            </SelectInput>
          </Field>

          <Field label="Tanggal Kunjungan (WIB)" htmlFor="slot-date" required>
            <TextInput
              id="slot-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        </div>

        {selectedDoctor && (
          <div className="rounded-xl bg-subtle/60 border border-hairline px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-ink-primary">
              {selectedDoctor.specialization}
            </span>
            <span className="text-ink-muted">
              Kompetensi: {selectedDoctor.competencies.join(', ') || '-'}
            </span>
          </div>
        )}

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-ink-secondary">
            Slot Tersedia ({slots.length})
          </p>
          {loadingSlots ? (
            <p className="text-xs text-ink-muted py-6">Memeriksa slot kosong...</p>
          ) : slots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline p-6 text-center text-xs text-ink-muted">
              Tidak ada slot kosong pada tanggal dan dokter yang dipilih. Coba tanggal lain.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {slots.map((slot) => {
                const isSelected =
                  selectedSlot?.schedule_id === slot.schedule_id &&
                  selectedSlot?.start_time === slot.start_time;
                return (
                  <button
                    key={`${slot.schedule_id}-${slot.start_time}`}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={cn(
                      'px-3 py-2.5 rounded-xl border text-left luxury-transition',
                      isSelected
                        ? 'bg-accent text-accent-ink border-accent'
                        : 'bg-canvas border-hairline hover:border-accent/60 text-ink-primary',
                    )}
                  >
                    <p className="text-sm font-semibold tabular-nums inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {slot.start_time}
                    </p>
                    <p
                      className={cn(
                        'text-[11px] tabular-nums mt-0.5',
                        isSelected ? 'text-accent-ink/85' : 'text-ink-muted',
                      )}
                    >
                      s/d {slot.end_time} WIB
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Booking Details & Pinned Confirmation Footer */}
      <div className="lg:col-span-5 bg-surface border border-hairline rounded-2xl flex flex-col overflow-hidden lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-92px)]">
        <div className="shrink-0 px-6 py-4 border-b border-hairline flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-accent" />
          <h3 className="font-display text-xl font-semibold">Detail Booking</h3>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto luxury-scroll px-6 py-4 space-y-4">
          {isPatient ? (
            <div className="rounded-xl bg-subtle/60 border border-hairline p-3.5 text-xs space-y-1">
              <p className="text-ink-muted">Pasien</p>
              <p className="font-semibold text-ink-primary">
                {session.patientDetail?.full_name ?? session.profile?.full_name}
              </p>
              <p className="text-ink-secondary">
                No. RM: {session.patientDetail?.mr_number ?? '-'}
              </p>
            </div>
          ) : (
            <Field label="Pilih Pasien" htmlFor="booking-patient" required>
              <SelectInput
                id="booking-patient"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.mr_number} — {p.full_name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          )}

          <Field label="Rencana Treatment (Opsional)" htmlFor="booking-treatment">
            <SelectInput
              id="booking-treatment"
              value={treatmentId}
              onChange={(e) => setTreatmentId(e.target.value)}
            >
              <option value="">Konsultasi Dokter / Ditentukan Saat Kunjungan</option>
              {treatments
                .filter((t) => t.is_active)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.category}
                    {t.sub_category ? ` - ${t.sub_category}` : ''}] {t.name} (
                    {formatIDR(t.base_price)})
                  </option>
                ))}
            </SelectInput>
          </Field>

          <Field label="Catatan Keluhan / Preferensi" htmlFor="booking-notes">
            <TextareaInput
              id="booking-notes"
              placeholder="Contoh: Fokus hidrasi kulit, hindari bahan tertentu..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>

        <div className="shrink-0 px-6 py-4 border-t border-hairline bg-surface">
          <Button
            size="lg"
            className="w-full"
            disabled={!selectedSlot || !patientId}
            onClick={() => setConfirmOpen(true)}
          >
            <CalendarCheck className="h-4 w-4" />
            <span>Konfirmasi Booking Slot</span>
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Konfirmasi Booking Appointment"
        description="Slot jadwal akan dikunci secara atomik untuk menghindari bentrok dengan pasien lain."
        summary={[
          { label: 'Dokter', value: selectedDoctor?.full_name ?? '-' },
          {
            label: 'Pasien',
            value: selectedPatient
              ? `${selectedPatient.full_name} (${selectedPatient.mr_number})`
              : '-',
          },
          {
            label: 'Tanggal & Jam',
            value: selectedSlot
              ? `${selectedSlot.practice_date} • ${selectedSlot.start_time}–${selectedSlot.end_time} WIB`
              : '-',
          },
          {
            label: 'Treatment',
            value: selectedTreatment?.name ?? 'Konsultasi Dokter',
          },
        ]}
        confirmLabel="Kunci & Simpan Booking"
        loading={submitting}
        onConfirm={handleConfirmBooking}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
