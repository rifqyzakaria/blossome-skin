'use client';

import React, { useState } from 'react';
import { CalendarPlus, Lock, Pencil, Trash2, Unlock, X } from 'lucide-react';
import {
  DoctorScheduleInputSchema,
  type DoctorDetail,
  type DoctorSchedule,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { getTodayWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Field, SelectInput, TextInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';

interface ScheduleManagerProps {
  doctors: DoctorDetail[];
  schedules: DoctorSchedule[];
  onChanged: () => Promise<void>;
}

export function ScheduleManager({
  doctors,
  schedules,
  onChanged,
}: ScheduleManagerProps) {
  const { pushToast } = useToast();

  const [editing, setEditing] = useState<DoctorSchedule | null>(null);
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? '');
  const [practiceDate, setPracticeDate] = useState(getTodayWIB());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('15:00');
  const [slotDuration, setSlotDuration] = useState(30);

  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<DoctorSchedule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DoctorSchedule | null>(null);
  const [busy, setBusy] = useState(false);

  const docMap = new Map(doctors.map((d) => [d.id, d.full_name]));

  const resetForm = () => {
    setEditing(null);
    setDoctorId(doctors[0]?.id ?? '');
    setPracticeDate(getTodayWIB());
    setStartTime('09:00');
    setEndTime('15:00');
    setSlotDuration(30);
  };

  const startEdit = (sched: DoctorSchedule) => {
    setEditing(sched);
    setDoctorId(sched.doctor_id);
    setPracticeDate(sched.practice_date);
    setStartTime(sched.start_time.slice(0, 5));
    setEndTime(sched.end_time.slice(0, 5));
    setSlotDuration(sched.slot_duration_min);
  };

  const handleSave = async () => {
    const parsed = DoctorScheduleInputSchema.safeParse({
      doctor_id: doctorId,
      practice_date: practiceDate,
      start_time: startTime,
      end_time: endTime,
      slot_duration_min: Number(slotDuration),
      status: editing?.status ?? 'available',
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Jadwal praktik tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveDoctorSchedule(parsed.data, editing?.id);
      pushToast(
        editing
          ? 'Jadwal praktik dokter diperbarui.'
          : 'Jadwal praktik dokter berhasil ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      resetForm();
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan jadwal.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async () => {
    if (!confirmToggle) return;
    setBusy(true);
    try {
      const nextStatus =
        confirmToggle.status === 'available' ? 'closed' : 'available';
      await getClinicRepository().toggleScheduleStatus(confirmToggle.id, nextStatus);
      pushToast('Status jadwal praktik diperbarui.', 'success');
      setConfirmToggle(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal mengubah status jadwal.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteDoctorSchedule(deleteTarget.id);
      pushToast('Jadwal praktik dihapus.', 'success');
      if (editing?.id === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus jadwal praktik.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 bg-surface border border-hairline rounded-2xl flex flex-col overflow-hidden lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-92px)]">
        <div className="shrink-0 px-6 py-4 border-b border-hairline flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-semibold">
            {editing ? 'Edit Jadwal Praktik' : 'Tambah Jadwal Praktik'}
          </h2>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              aria-label="Batalkan edit jadwal"
              className="p-1 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-subtle"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto luxury-scroll px-6 py-4 space-y-4">
          <Field label="Dokter" htmlFor="sched-doc" required>
            <SelectInput
              id="sched-doc"
              value={doctorId}
              onChange={(e) => setDoctorId(e.target.value)}
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Tanggal Praktik" htmlFor="sched-date" required>
            <TextInput
              id="sched-date"
              type="date"
              value={practiceDate}
              onChange={(e) => setPracticeDate(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jam Mulai" htmlFor="sched-start" required>
              <TextInput
                id="sched-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </Field>
            <Field label="Jam Selesai" htmlFor="sched-end" required>
              <TextInput
                id="sched-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Durasi Per Slot (Menit)" htmlFor="sched-dur" required>
            <SelectInput
              id="sched-dur"
              value={slotDuration}
              onChange={(e) => setSlotDuration(Number(e.target.value))}
            >
              <option value={15}>15 Menit</option>
              <option value={20}>20 Menit</option>
              <option value={30}>30 Menit</option>
              <option value={45}>45 Menit</option>
              <option value={60}>60 Menit</option>
            </SelectInput>
          </Field>
        </div>
        <div className="shrink-0 px-6 py-4 border-t border-hairline bg-surface flex gap-2">
          {editing && (
            <Button variant="secondary" onClick={resetForm}>
              Batal
            </Button>
          )}
          <Button className="flex-1" onClick={() => setConfirmSave(true)}>
            <CalendarPlus className="h-4 w-4" />
            <span>{editing ? 'Simpan Perubahan' : 'Simpan Jadwal Praktik'}</span>
          </Button>
        </div>
      </div>

      <div className="lg:col-span-8 bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">
            Daftar Jadwal Praktik Dokter
          </h2>
          <Badge tone="neutral">{schedules.length} jadwal</Badge>
        </div>
        <div className="divide-y divide-hairline">
          {schedules.map((s) => (
            <div
              key={s.id}
              className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-sm"
            >
              <div>
                <p className="font-semibold text-ink-primary">
                  {docMap.get(s.doctor_id) ?? 'Dokter'}
                </p>
                <p className="text-xs text-ink-secondary tabular-nums mt-0.5">
                  {s.practice_date} • {s.start_time.slice(0, 5)} –{' '}
                  {s.end_time.slice(0, 5)} WIB ({s.slot_duration_min} mnt/slot)
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge tone={s.status === 'available' ? 'success' : 'danger'}>
                  {s.status === 'available' ? 'Buka' : 'Ditutup'}
                </Badge>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmToggle(s)}
                >
                  {s.status === 'available' ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Tutup</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Buka</span>
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Edit jadwal"
                  onClick={() => startEdit(s)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Hapus jadwal"
                  onClick={() => setDeleteTarget(s)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Perbarui Jadwal Praktik?' : 'Simpan Jadwal Praktik Dokter'}
        description="Slot kosong dari jadwal ini akan langsung tersinkronisasi bagi Admin dan Pasien."
        summary={[
          { label: 'Dokter', value: docMap.get(doctorId) ?? '-' },
          { label: 'Tanggal', value: practiceDate },
          { label: 'Jam Praktik', value: `${startTime} – ${endTime} WIB` },
          { label: 'Durasi Slot', value: `${slotDuration} Menit` },
        ]}
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={
          confirmToggle?.status === 'available'
            ? 'Tutup Jadwal Praktik?'
            : 'Buka Kembali Jadwal Praktik?'
        }
        description="Perubahan status jadwal langsung memengaruhi ketersediaan slot booking baru."
        variant={confirmToggle?.status === 'available' ? 'danger' : 'default'}
        loading={busy}
        onConfirm={handleToggle}
        onCancel={() => setConfirmToggle(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Jadwal Praktik?"
        description="Jadwal praktik akan dihapus permanen jika belum memiliki appointment aktif."
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
