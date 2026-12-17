'use client';

import React, { useState } from 'react';
import { FileSearch } from 'lucide-react';
import type { AuditLogEntry } from '@/lib/schemas';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

export function AuditLogViewer({ logs }: { logs: AuditLogEntry[] }) {
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <FileSearch className="h-4 w-4 text-accent" />
        <div>
          <h2 className="font-display text-xl font-semibold">
            Immutable Audit Trail (ISO/IEC 27001)
          </h2>
          <p className="text-xs text-ink-muted">
            Log otomatis pada tabel transactions, appointments, dan doctor_schedules
          </p>
        </div>
      </div>

      <DataTable
        data={logs}
        keyExtractor={(l) => l.id}
        searchPlaceholder="Cari tabel atau aksi (INSERT/UPDATE/DELETE)..."
        searchMatcher={(l, q) =>
          l.table_name.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.record_id.toLowerCase().includes(q)
        }
        columns={[
          {
            key: 'time',
            header: 'Waktu (WIB)',
            render: (l) => (
              <span className="text-xs tabular-nums">
                {formatDateTimeWIB(l.performed_at)}
              </span>
            ),
          },
          {
            key: 'table',
            header: 'Tabel',
            render: (l) => (
              <span className="font-mono text-xs font-semibold">{l.table_name}</span>
            ),
          },
          {
            key: 'action',
            header: 'Aksi',
            render: (l) => (
              <Badge
                tone={
                  l.action === 'INSERT'
                    ? 'success'
                    : l.action === 'UPDATE'
                      ? 'accent'
                      : 'danger'
                }
              >
                {l.action}
              </Badge>
            ),
          },
          {
            key: 'record',
            header: 'Record ID',
            render: (l) => (
              <span className="font-mono text-[11px] text-ink-muted">
                {l.record_id.slice(0, 13)}...
              </span>
            ),
          },
          {
            key: 'detail',
            header: 'Snapshot',
            align: 'right',
            render: (l) => (
              <Button size="sm" variant="secondary" onClick={() => setSelected(l)}>
                Lihat Diff
              </Button>
            ),
          },
        ]}
      />

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Snapshot Audit Log"
        subtitle={
          selected
            ? `${selected.table_name} • ${selected.action} • ${formatDateTimeWIB(selected.performed_at)}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {selected && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-ink-secondary">Old Values</p>
              <pre className="p-3 rounded-xl bg-subtle/70 border border-hairline overflow-x-auto text-[11px]">
                {JSON.stringify(selected.old_values, null, 2)}
              </pre>
            </div>
            <div className="space-y-1.5">
              <p className="font-semibold text-ink-secondary">New Values</p>
              <pre className="p-3 rounded-xl bg-subtle/70 border border-hairline overflow-x-auto text-[11px]">
                {JSON.stringify(selected.new_values, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
