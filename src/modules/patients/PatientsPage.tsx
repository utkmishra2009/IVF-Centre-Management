import { calcInvoice } from '../../services/billing/calc';
import { useMemo } from 'react';
import { CoupleAvatar } from '../../components/ui/Graphics';
import { UserPlus } from 'lucide-react';
import { RegisterCoupleDrawer } from './RegisterCouple';
import { useSession } from '../../store/session';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { useLookups } from '../../hooks/useLookups';
import { DataTable, type Column } from '../../components/data/DataTable';
import { ModulePage, SummaryStrip } from '../../components/data/Register';
import { StatusBadge } from '../../components/ui/Badge';
import { IdChip } from '../../components/ui/IdChip';
import { Drawer } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { Term } from '../../components/ui/Term';
import { SPECIALIST_IDS } from '../../data/reference';
import { addDays, ageOn, fmtDate, fmtINR, todayIST } from '../../utils/format';
import { pushRecent } from '../../services/repository';
import type { Couple, Patient } from '../../types/entities';

const STATUSES = ['New', 'Under Assessment', 'In Treatment', 'Follow-up', 'Completed', 'Inactive'];

function PartnerCard({ p, title }: { p?: Patient; title: string }) {
  if (!p) return null;
  return (
    <section className="card">
      <div className="card__head">
        <h2>{title}</h2>
        <IdChip id={p.id} />
      </div>
      <div className="card__body">
        <KV
          items={[
            ['Name', `${p.firstName} ${p.lastName}`],
            ['Age / DOB', `${ageOn(p.dob)} y · ${fmtDate(p.dob)}`],
            [<Term k="UHID" key="u" />, <span className="mono" key="uv">{p.uhid}</span>],
            ['Blood group', p.bloodGroup],
            ['Contact', `${p.phone} · ${p.email}`],
            ['Medical history', p.medicalHistory],
            ['Surgical history', p.surgicalHistory],
            ['Allergies', p.allergyHistory],
            ...(p.sex === 'F'
              ? ([
                  ['Menstrual history', p.menstrualHistory],
                  ['Obstetric history', p.obstetricHistory],
                  ['Previous treatment', p.previousFertilityTreatment],
                ] as [string, string | undefined][])
              : ([
                  ['Reproductive history', p.reproductiveHistory],
                  ['Previous semen analysis', p.previousSemenAnalysis],
                ] as [string, string | undefined][])),
          ]}
        />
      </div>
    </section>
  );
}

function CoupleDrawer({ couple, onClose }: { couple: Couple; onClose: () => void }) {
  const L = useLookups();
  const rel = useLive(async () => {
    const [cycles, invoices, payments, consents, appts] = await Promise.all([
      db.cycles.where('coupleId').equals(couple.id).toArray(),
      db.invoices.where('coupleId').equals(couple.id).toArray(),
      db.payments.where('coupleId').equals(couple.id).toArray(),
      db.consents.where('coupleId').equals(couple.id).toArray(),
      db.appointments.where('coupleId').equals(couple.id).toArray(),
    ]);
    return { cycles, invoices, payments, consents, appts };
  }, [couple.id]);
  const billed = rel?.invoices.reduce((a, i) => a + calcInvoice(i).grand, 0) ?? 0;
  const paid = rel?.payments.reduce((a, p) => a + p.amount, 0) ?? 0;
  return (
    <Drawer wide title={L.coupleName(couple.id)} subtitle={<span className="mono">{couple.id} · registered {fmtDate(couple.registeredOn)}</span>} onClose={onClose} footer={<Link to={`/patients/${couple.id}`} className="btn btn--primary" data-tour="btn-open-workspace">Open Couple 360° workspace →</Link>}>
      <div className="stack">
        <SummaryStrip
          items={[
            { label: 'Status', value: <StatusBadge status={couple.status} /> },
            { label: 'Cycles', value: rel?.cycles.length ?? '…' },
            { label: 'Billed', value: fmtINR(billed) },
            { label: 'Outstanding', value: fmtINR(Math.max(0, billed - paid)), tone: billed - paid > 0 ? 'var(--c-warning-700)' : undefined },
          ]}
        />
        <section className="card">
          <div className="card__head">
            <h2>Couple overview</h2>
          </div>
          <div className="card__body">
            <KV
              items={[
                [<Term k="CoupleID" key="c" />, <IdChip id={couple.id} key="cid" />],
                ['Primary consultant', L.userName(couple.consultantId)],
                ['Infertility', `${couple.infertilityType} · ${couple.infertilityYears} years`],
                ['Working diagnosis', couple.workingDiagnosis],
                ['Current plan', couple.currentPlan || '—'],
                ['Marriage date', fmtDate(couple.marriageDate)],
                ['Relationship details', couple.relationshipNote],
                ['Previous IVF cycles', couple.previousIvfCycles],
                ['Referral', couple.referralSource],
              ]}
            />
          </div>
        </section>
        <div className="grid grid--2">
          <PartnerCard p={L.patients.get(couple.femaleId)} title="Female partner" />
          <PartnerCard p={L.patients.get(couple.maleId)} title="Male partner" />
        </div>
        <section className="card">
          <div className="card__head">
            <h2>IVF cycles</h2>
          </div>
          <div className="card__body--flush">
            {rel?.cycles.length ? (
              <table className="table">
                <tbody>
                  {rel.cycles
                    .sort((a, b) => b.startDate.localeCompare(a.startDate))
                    .map((c) => (
                      <tr key={c.id}>
                        <td data-label="Cycle">
                          <IdChip id={c.id} to={`/cycles?cycle=${c.id}`} />
                        </td>
                        <td data-label="Type">{c.type}</td>
                        <td data-label="Start">{fmtDate(c.startDate)}</td>
                        <td data-label="Status">
                          <StatusBadge status={c.status} />
                        </td>
                        <td data-label="Scenario" className="subtle">
                          {c.scenario ?? ''}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : (
              <p className="subtle" style={{ padding: 16 }}>
                No treatment cycles yet.
              </p>
            )}
          </div>
        </section>
        <section className="card">
          <div className="card__head">
            <h2>Consents</h2>
            <Link to={`/compliance?couple=${couple.id}`} className="btn btn--ghost btn--sm">
              Open in Consent & Compliance
            </Link>
          </div>
          <div className="card__body" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {rel?.consents.map((c) => (
              <span key={c.id} className="badge badge--outline">
                <span className="mono">{c.consentTypeId}</span> <StatusBadge status={c.status} />
              </span>
            ))}
          </div>
        </section>
      </div>
    </Drawer>
  );
}

export function PatientsPage() {
  const [params, setParams] = useSearchParams();
  const L = useLookups();
  const { can } = useSession();
  const registering = params.get('register');
  const couples = useLive(() => db.couples.toArray(), []);
  const cycles = useLive(() => db.cycles.toArray(), []);
  const open = params.get('couple');
  const openCouple = couples?.find((c) => c.id === open);
  const newSince = addDays(todayIST(), -90);

  const cycleCount = useMemo(() => {
    const m = new Map<string, number>();
    cycles?.forEach((c) => m.set(c.coupleId, (m.get(c.coupleId) ?? 0) + 1));
    return m;
  }, [cycles]);

  const rows = useMemo(() => {
    let r = couples ?? [];
    if (params.get('view') === 'new') r = r.filter((c) => c.registeredOn >= newSince);
    return r;
  }, [couples, params, newSince]);

  const columns: Column<Couple>[] = [
    { key: 'id', header: 'Couple ID', label: 'Couple ID', render: (c) => <IdChip id={c.id} />, sortValue: (c) => c.id },
    {
      key: 'female',
      header: 'Female partner',
      label: 'Female partner',
      render: (c) => (
        <div className="cell-with-av">
          <CoupleAvatar id={c.id} female={L.patients.get(c.femaleId)?.firstName} male={L.patients.get(c.maleId)?.firstName} />
          <div>
            <div className="cell-title">{L.patientName(c.femaleId)}</div>
            <div className="cell-sub mono">
              {c.femaleId} · {L.patientAge(c.femaleId)} y
            </div>
          </div>
        </div>
      ),
      sortValue: (c) => L.patientName(c.femaleId),
    },
    {
      key: 'male',
      header: 'Male partner',
      label: 'Male partner',
      render: (c) => (
        <div>
          <div className="cell-title">{L.patientName(c.maleId)}</div>
          <div className="cell-sub mono">
            {c.maleId} · {L.patientAge(c.maleId)} y
          </div>
        </div>
      ),
      sortValue: (c) => L.patientName(c.maleId),
    },
    { key: 'consultant', header: 'Consultant', label: 'Consultant', render: (c) => L.userName(c.consultantId), sortValue: (c) => L.userName(c.consultantId) },
    { key: 'dx', header: 'Working diagnosis', label: 'Working diagnosis', render: (c) => <span className="muted">{c.workingDiagnosis}</span>, csv: (c) => c.workingDiagnosis, hideOnMobile: true },
    { key: 'cycles', header: 'Cycles', label: 'Cycles', render: (c) => cycleCount.get(c.id) ?? 0, sortValue: (c) => cycleCount.get(c.id) ?? 0, align: 'right' },
    { key: 'reg', header: 'Registered', label: 'Registered', render: (c) => fmtDate(c.registeredOn), sortValue: (c) => c.registeredOn },
    { key: 'status', header: 'Status', label: 'Status', render: (c) => <StatusBadge status={c.status} />, sortValue: (c) => c.status },
  ];

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('couple', id);
    else next.delete('couple');
    setParams(next, { replace: true });
  };

  return (
    <ModulePage
      module="patients"
      description="Partners are found in the hospital HMIS by UHID, name or mobile and linked under one IVF Couple ID. Demographics stay owned by the HMIS — new patients are registered there, never duplicated here."
      actions={
        can('patient.register') && (
          <button
            type="button"
            className="btn btn--primary"
            data-tour="btn-register-couple"
            onClick={() => {
              const n = new URLSearchParams(params);
              n.set('register', '1');
              setParams(n, { replace: true });
            }}
          >
            <UserPlus aria-hidden /> Register couple
          </button>
        )
      }
      summary={
        couples && (
          <SummaryStrip
            items={[
              { label: 'Couples', value: couples.length },
              { label: 'Patients', value: L.patients.size },
              { label: 'In treatment', value: couples.filter((c) => c.status === 'In Treatment').length },
              { label: 'Registered in 90 days', value: couples.filter((c) => c.registeredOn >= newSince).length },
            ]}
          />
        )
      }
      tabs={[
        {
          key: 'couples',
          label: 'Couples',
          content: (
            <DataTable
              rows={L.ready ? rows : undefined}
              columns={columns}
              rowKey={(c) => c.id}
              searchText={(c) => `${c.id} ${L.coupleName(c.id)} ${c.femaleId} ${c.maleId} ${L.patients.get(c.femaleId)?.phone} ${L.patients.get(c.femaleId)?.uhid} ${L.patients.get(c.maleId)?.uhid}`}
              searchPlaceholder="Search name, Couple ID, Patient ID, UHID, phone"
              initialSearch={params.get('q') ?? ''}
              initialFilters={{ status: params.get('status') ?? '' }}
              filters={[
                { key: 'status', label: 'Status', options: STATUSES.map((s) => ({ value: s, label: s })), test: (c, v) => c.status === v },
                { key: 'consultant', label: 'Consultant', options: SPECIALIST_IDS.map((id) => ({ value: id, label: L.userName(id) })), test: (c, v) => c.consultantId === v },
              ]}
              onRowClick={(c) => {
                pushRecent({ type: 'couple', id: c.id, label: L.coupleName(c.id) });
                setOpen(c.id);
              }}
              exportName="couple-register"
            />
          ),
        },
      ]}
    >
      {openCouple && <CoupleDrawer couple={openCouple} onClose={() => setOpen(null)} />}
      {registering && can('patient.register') && (
        <RegisterCoupleDrawer
          duplicateDemo={registering === 'duplicate'}
          onClose={() => {
            const n = new URLSearchParams(params);
            n.delete('register');
            setParams(n, { replace: true });
          }}
          onDone={(id) => setParams(new URLSearchParams({ couple: id }), { replace: true })}
        />
      )}
    </ModulePage>
  );
}
