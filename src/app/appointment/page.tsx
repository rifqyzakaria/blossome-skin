'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import { SlotPicker } from '@/components/appointment/SlotPicker';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type {
  AppointmentStatus,
  DoctorDetail,
  DoctorSchedule,
  PatientDetail,
  Treatment,
} from '@/lib/schemas';
import type { AppointmentEnriched } from '@/types/database';
import { useToast } from '@/components/ui/ToastProvider';

function AppointmentSkeleton() {
  return (
    <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-3 animate-pulse">
      <div className="h-5 w-44 bg-subtle rounded-lg" />
      <div className="h-44 bg-subtle/60 rounded-xl" />
    </div>
  );
}

const PatientBookingList = dynamic(
  () => import('@/components/appointment/PatientBookingList').then((m) => m.PatientBookingList),
  { ssr: false, loading: () => <AppointmentSkeleton /> },
);
const ScheduleManager = dynamic(
  () => import('@/components/appointment/ScheduleManager').then((m) => m.ScheduleManager),
  { ssr: false, loading: () => <AppointmentSkeleton /> },
);

type AppointmentTab = 'book' | 'list' | 'schedules';

function AppointmentWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session } = useClinicSession();
  const { pushToast } = useToast();
  const role = session.profile?.role;

  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<AppointmentTab>(role === 'doctor' ? 'list' : 'book');
  const [doctors, setDoctors] = useState<DoctorDetail[]>([]);
  const [patients, setPatients] = useState<PatientDetail[]>([]);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [appointments, setAppointments] = useState<AppointmentEnriched[]>([]);

  const loadedTabsRef = useRef<Set<AppointmentTab>>(new Set());

  useEffect(() => {
    if (role === 'doctor') {
      setTab('list');
      return;
    }
    if (
      paramTab === 'book' ||
      paramTab === 'list' ||
      (paramTab === 'schedules' && (role === 'admin' || role === 'superuser'))
    ) {
      setTab(paramTab);
    }
  }, [role, paramTab]);

  const selectTab = useCallback(
    (next: AppointmentTab) => {
      setTab(next);
      router.replace(`/appointment?tab=${next}`);
    },
    [router],
  );

  const loadTab = useCallback(
    async (targetTab: AppointmentTab, force = false) => {
      if (!session.profile) return;
      if (!force && loadedTabsRef.current.has(targetTab)) return;

      const repo = getClinicRepository();
      const userRole = session.profile.role;

      try {
        if (targetTab === 'book') {
          const [docs, trts, pats] = await Promise.all([
            repo.listDoctors(),
            repo.listTreatments(),
            userRole === 'admin' || userRole === 'superuser'
              ? repo.listPatients()
              : Promise.resolve([]),
          ]);
          setDoctors(docs);
          setTreatments(trts);
          if (userRole === 'admin' || userRole === 'superuser') {
            setPatients(pats);
          }
        } else if (targetTab === 'list') {
          setAppointments(await repo.listAppointmentsForRole(session));
        } else if (targetTab === 'schedules') {
          const [docs, scheds] = await Promise.all([
            repo.listDoctors(),
            repo.listDoctorSchedules(),
          ]);
          setDoctors(docs);
          setSchedules(scheds);
        }
        loadedTabsRef.current.add(targetTab);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Gagal memuat data appointment.',
          'error',
        );
      }
    },
    [session, pushToast],
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const refreshActiveTab = useCallback(async () => {
    loadedTabsRef.current.clear();
    await loadTab(tab, true);
  }, [tab, loadTab]);

  useRealtimeTable(['doctor_schedules', 'appointments'], () => {
    loadedTabsRef.current.clear();
    void loadTab(tab, true);
  });

  const handleStatusUpdate = async (id: string, status: AppointmentStatus) => {
    try {
      await getClinicRepository().updateAppointmentStatus(session, id, status);
      pushToast('Status appointment diperbarui.', 'success');
      await refreshActiveTab();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  };

  const subNav = useMemo<AppShellSubNavItem[]>(() => {
    const items: AppShellSubNavItem[] = [];
    if (role !== 'doctor') {
      items.push({
        key: 'book',
        label: 'Booking Slot Kosong',
        active: tab === 'book',
        onClick: () => selectTab('book'),
      });
    }
    items.push({
      key: 'list',
      label:
        role === 'doctor'
          ? 'Pasien Terbooking Saya'
          : role === 'patient'
            ? 'Booking Saya'
            : 'Riwayat Booking & Antrean',
      count: appointments.length > 0 ? appointments.length : undefined,
      active: tab === 'list',
      onClick: () => selectTab('list'),
    });
    if (role === 'admin' || role === 'superuser') {
      items.push({
        key: 'schedules',
        label: 'Kelola Jadwal Praktik',
        active: tab === 'schedules',
        onClick: () => selectTab('schedules'),
      });
    }
    return items;
  }, [role, tab, appointments.length, selectTab]);

  return (
    <AppShell
      title="Appointment"
      subtitle="Slot praktik kosong dan daftar kunjungan pasien"
      subNav={subNav}
      activeSubKey={tab}
    >
      {tab === 'book' && role !== 'doctor' && (
        <SlotPicker
          doctors={doctors}
          patients={patients}
          treatments={treatments}
          onBooked={refreshActiveTab}
        />
      )}

      {tab === 'list' && role && (
        <PatientBookingList
          role={role}
          appointments={appointments}
          onUpdateStatus={handleStatusUpdate}
        />
      )}

      {tab === 'schedules' && (role === 'admin' || role === 'superuser') && (
        <ScheduleManager
          doctors={doctors}
          schedules={schedules}
          onChanged={refreshActiveTab}
        />
      )}
    </AppShell>
  );
}

export default function AppointmentPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat modul appointment...
        </div>
      }
    >
      <AppointmentWorkspace />
    </Suspense>
  );
}
