/* My Pending Tasks — one work queue generated from live records. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Search } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { useLive } from '../../hooks/useLive';
import { useSession } from '../../store/session';
import { buildTasks, type Priority, type Task } from '../../services/tasks';
import { CoupleAvatar } from '../../components/ui/Graphics';
import { Skeleton } from '../../components/ui/Misc';
import { fmtDate } from '../../utils/format';
import { loadPrefs, savePrefs } from '../../services/repository';
import { db } from '../../data/db';

const PRIOS: Priority[] = ['Critical', 'High', 'Normal', 'Low'];

export function TasksPage() {
  const { role, user } = useSession();
  const tasks = useLive(() => buildTasks(), []);
  const names = useLive(async () => {
    const [c, p] = await Promise.all([db.couples.toArray(), db.patients.toArray()]);
    const pm = new Map(p.map((x) => [x.id, x]));
    return new Map(c.map((x) => [x.id, { f: pm.get(x.femaleId)?.firstName ?? '', m: pm.get(x.maleId)?.firstName ?? '' }]));
  }, []);
  const saved = loadPrefs().taskFilter ?? 'all';
  const [filter, setFilterRaw] = useState<string>(saved);
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const setFilter = (f: string) => (setFilterRaw(f), savePrefs({ taskFilter: f }));
  const forRole = useMemo(() => (tasks ?? []).filter((t) => t.roles.includes(role) && (!mine || t.assigneeId === user?.id)), [tasks, role, mine, user?.id]);
  const shown = forRole.filter((t) => (filter === 'all' || t.priority === filter || t.status === filter || t.kind === filter) && (!q || `${t.title} ${t.detail} ${t.coupleId} ${t.cycleId} ${t.kind}`.toLowerCase().includes(q.toLowerCase())));
  const count = (f: (t: Task) => boolean) => forRole.filter(f).length;
  const kinds = Array.from(new Set(forRole.map((t) => t.kind)));

  return (
    <>
      <PageHeader title="My Pending Tasks" learn="tasks" crumbs={[{ label: 'My tasks' }]} description="Everything waiting for your role, generated from live records. A task disappears by itself when the record is completed." />
      {!tasks ? <Skeleton h={300} /> : (
        <>
          <div className="task-sum" data-tour="task-summary">
            {[
              ['Critical', count((t) => t.priority === 'Critical'), 'Critical'],
              ['Overdue', count((t) => t.status === 'Overdue'), 'Overdue'],
              ['Due today', count((t) => t.status === 'Due today'), 'Due today'],
              ['All open', forRole.length, 'all'],
            ].map(([l, n, f]) => (
              <button key={l as string} type="button" className={`task-sum__item ${filter === f ? 'is-on' : ''} ${l === 'Critical' && (n as number) > 0 ? 'is-crit' : ''}`} onClick={() => setFilter(f as string)}>
                <span className="task-sum__n">{n}</span><span>{l}</span>
              </button>
            ))}
          </div>
          <div className="task-bar">
            <label className="search-input"><Search aria-hidden /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks, couples, cycles" aria-label="Search tasks" /></label>
            <select className="select select--sm" style={{ width: 'auto' }} value={PRIOS.includes(filter as Priority) || kinds.includes(filter) || filter === 'all' ? filter : 'all'} onChange={(e) => setFilter(e.target.value)} aria-label="Filter tasks">
              <option value="all">All types</option>
              <optgroup label="Priority">{PRIOS.map((p) => <option key={p}>{p}</option>)}</optgroup>
              <optgroup label="Type">{kinds.map((k) => <option key={k}>{k}</option>)}</optgroup>
            </select>
            <label className="check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Assigned to me only</label>
          </div>
          {shown.length === 0 ? (
            <div className="empty empty--celebrate"><span className="empty__art" aria-hidden><Check /></span><h3>{forRole.length ? 'Nothing matches this filter' : 'You’re all caught up'}</h3><p>{forRole.length ? 'Clear the filter to see every open task.' : 'New tasks appear automatically as records change.'}</p>{filter !== 'all' && <button type="button" className="btn btn--sm" onClick={() => setFilter('all')}>Clear filter</button>}</div>
          ) : (
            <ul className="task-list" data-tour="task-list">
              {shown.map((t) => {
                const n = t.coupleId ? names?.get(t.coupleId) : undefined;
                return (
                  <li key={t.id} className={`task prio-${t.priority.toLowerCase()}`}>
                    <span className={`prio prio--${t.priority.toLowerCase()}`}>{t.priority}</span>
                    {t.coupleId && n ? <CoupleAvatar id={t.coupleId} female={n.f} male={n.m} size={28} /> : <span className="task__noav" />}
                    <div className="task__main">
                      <strong>{t.title}</strong>
                      <span>{t.detail}{t.cycleId ? ` · ${t.cycleId}` : ''} · {t.kind}</span>
                    </div>
                    <div className="task__meta">
                      <span className={`task__due is-${t.status.toLowerCase().replace(/\s+/g, '-')}`}>{t.status === 'Overdue' ? `Overdue · ${fmtDate(t.due)}` : t.status === 'Due today' ? 'Due today' : fmtDate(t.due)}</span>
                      <span className="subtle">{t.department}</span>
                    </div>
                    <Link to={t.to} className="btn btn--sm">Open <ArrowRight aria-hidden /></Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
