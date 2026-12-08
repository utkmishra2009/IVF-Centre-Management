import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable, type Column } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { setAppointmentStatus } from '../../services/workflows';
import { IdChip } from '../../components/ui/IdChip';
import { SPECIALIST_IDS } from '../../data/reference';
import { addDays, fmtDate, fmtTime, todayIST } from '../../utils/format';
import type { Appointment } from '../../types/entities';

const TYPES = ['Initial Consultation', 'Follow-up', 'Fertility Assessment', 'Ultrasound', 'Follicular Monitoring', 'Blood Investigation', 'OPU', 'Embryo Transfer', 'IUI', 'Other Procedure'];
const STATUSES = ['Scheduled', 'Arrived', 'In Consultation', 'Completed', 'Cancelled', 'No Show'];

export function AppointmentsPage() {
  const [params] = useSearchParams();
  const L = useLookups();
  const { can } = useSession();
  const toast = useToast();
  const canAct = can('appointment.arrive');
  const today = todayIST();
  const act = async (a: Appointment, status: Appointment['status']) => {
    try {
      await setAppointmentStatus(a.id, status);
      toast.success(`Marked ${status.toLowerCase()}`, `${L.patientName(a.patientId)} · ${a.type}`);
    } catch (e) {
      toast.error('Not updated', e instanceof Error ? e.message : String(e));
    }
  };
  const all = useLive(() => db.appointments.toArray(), []);
  const view = params.get('view') ?? (params.get('q') ? 'all' : 'today');
  const rows = useMemo(() => {
    const r = (all ?? []).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    if (view === 'today') return r.filter((a) => a.date === today);
    if (view === 'upcoming') return r.filter((a) => a.date > today);
    if (view === 'overdue') return r.filter((a) => a.date < today && a.status === 'Scheduled');
    return r.reverse();
  }, [all, view, today]);

  const columns: Column<Appointment>[] = [
    { key: 'when', header: 'Date & time', label: 'Date & time', render: (a) => <span className="mono">{fmtDate(a.date)} · {fmtTime(a.time)}</span>, sortValue: (a) => a.date + a.time },
    { key: 'couple', header: 'Patient / couple', label: 'Patient / couple', render: (a) => (<div><div className="cell-title">{L.patientName(a.patientId)}</div><div className="cell-sub mono">{a.coupleId}</div></div>), sortValue: (a) => L.patientName(a.patientId) },
    { key: 'type', header: 'Type', label: 'Type', render: (a) => a.type, sortValue: (a) => a.type },
    { key: 'doctor', header: 'Doctor', label: 'Doctor', render: (a) => L.userName(a.doctorId), sortValue: (a) => L.userName(a.doctorId) },
    { key: 'resource', header: 'Resource', label: 'Resource', render: (a) => <span className="muted">{a.resource}</span>, csv: (a) => a.resource, hideOnMobile: true },
    { key: 'cycle', header: 'Cycle', label: 'Cycle', render: (a) => (a.cycleId ? <IdChip id={a.cycleId} to={`/cycles?cycle=${a.cycleId}`} /> : <span className="subtle">—</span>), csv: (a) => a.cycleId ?? '' },
    { key: 'status', header: 'Status', label: 'Status', render: (a) => (a.status === 'Scheduled' && a.date < today ? <Badge tone="danger" dot>Overdue</Badge> : <StatusBadge status={a.status} />), sortValue: (a) => a.status },
    ...(canAct
      ? [
          {
            key: 'act',
            header: '',
            label: '',
            render: (a: Appointment) =>
              a.date === today && a.status === 'Scheduled' ? (
                <span className="row-actions">
                  <button type="button" className="btn btn--sm btn--primary" data-tour="btn-arrive" onClick={(e) => (e.stopPropagation(), act(a, 'Arrived'))}>
                    Arrived
                  </button>
                  <button type="button" className="btn btn--sm btn--ghost" onClick={(e) => (e.stopPropagation(), act(a, 'No Show'))}>
                    No show
                  </button>
                </span>
              ) : a.date === today && (a.status === 'Arrived' || a.status === 'In Consultation') ? (
                <button type="button" className="btn btn--sm" onClick={(e) => (e.stopPropagation(), act(a, 'Completed'))}>
                  Complete
                </button>
              ) : null,
          } satisfies Column<Appointment>,
        ]
      : []),
  ];

  const todays = (all ?? []).filter((a) => a.date === today);
  return (
    <ModulePage
      module="appointments"
      description="Consultations, scans, tests and procedures — each linked to the patient and, where relevant, the cycle."
      upcoming="Calendar views, booking, rescheduling and resource assignment"
      summary={<SummaryStrip items={[
        { label: 'Today', value: todays.length },
        { label: 'Arrived / in consultation', value: todays.filter((a) => a.status === 'Arrived' || a.status === 'In Consultation').length, tone: 'var(--c-accent-700)' },
        { label: 'Completed today', value: todays.filter((a) => a.status === 'Completed').length },
        { label: 'Upcoming', value: (all ?? []).filter((a) => a.date > today && a.status === 'Scheduled').length },
        { label: 'Overdue / missed', value: (all ?? []).filter((a) => (a.date < today && a.status === 'Scheduled') || (a.status === 'No Show' && a.date >= addDays(today, -7))).length, tone: 'var(--c-danger-700)' },
      ]} />}
      tabs={[
        { key: 'list', label: 'Appointments', content: (
          <>
            <div className="segmented" style={{ marginBottom: 12 }} role="group" aria-label="Period">
              {[['today', 'Today'], ['upcoming', 'Upcoming'], ['overdue', 'Overdue'], ['all', 'All']].map(([k, l]) => (
                <Link key={k} to={`/appointments?view=${k}`} role="button" aria-pressed={view === k} className="seg-link">{l}</Link>
              ))}
            </div>
            <DataTable rows={L.ready ? rows : undefined} columns={columns} rowKey={(a) => a.id}
              searchText={(a) => `${a.id} ${a.coupleId} ${L.patientName(a.patientId)} ${a.type} ${a.cycleId ?? ''}`}
              searchPlaceholder="Search patient, Couple ID, Cycle ID, appointment ID"
              initialSearch={params.get('q') ?? ''}
              filters={[
                { key: 'type', label: 'Type', options: TYPES.map((t) => ({ value: t, label: t })), test: (a, v) => a.type === v },
                { key: 'status', label: 'Status', options: STATUSES.map((t) => ({ value: t, label: t })), test: (a, v) => a.status === v },
                { key: 'doctor', label: 'Doctor', options: SPECIALIST_IDS.map((id) => ({ value: id, label: L.userName(id) })), test: (a, v) => a.doctorId === v },
              ]}
              exportName={`appointments-${view}`} emptyTitle="No appointments in this view" />
          </>
        ) },
      ]}
    />
  );
}
