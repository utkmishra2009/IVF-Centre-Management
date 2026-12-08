import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, CornerDownLeft, Microscope, Route, Search, Snowflake, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AppIcon } from '../config/moduleIcons';
import { db } from '../data/db';
import { useLive } from '../hooks/useLive';
import { useUi } from '../store/ui';
import { useSession } from '../store/session';
import { NAV_ITEMS } from '../config/navigation';
import { loadPrefs, pushRecent } from '../services/repository';
import type { ModuleKey } from '../config/permissions';

interface Result {
  id: string;
  section: string;
  title: string;
  sub: string;
  to: string;
  icon: LucideIcon;
  module: ModuleKey;
  recent?: { type: 'couple' | 'cycle'; id: string; label: string };
}

/** Ctrl/⌘+K command palette — couple, patient, UHID, phone, cycle, embryo and cryo IDs, plus modules. */
export function GlobalSearch() {
  const { setSearchOpen } = useUi();
  const { access } = useSession();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const close = () => setSearchOpen(false);

  const data = useLive(async () => {
    const [couples, patients, cycles, embryos, cryo, appts] = await Promise.all([
      db.couples.toArray(),
      db.patients.toArray(),
      db.cycles.toArray(),
      db.embryos.toArray(),
      db.cryoItems.toArray(),
      db.appointments.toArray(),
    ]);
    return { couples, patients, cycles, embryos, cryo, appts };
  }, []);

  useEffect(() => inputRef.current?.focus(), []);

  const results = useMemo<Result[]>(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    const P = new Map(data.patients.map((p) => [p.id, p]));
    const coupleName = (cid: string) => {
      const c = data.couples.find((x) => x.id === cid);
      if (!c) return cid;
      const f = P.get(c.femaleId);
      const m = P.get(c.maleId);
      return `${f?.firstName} & ${m?.firstName} ${f?.lastName}`;
    };
    const out: Result[] = [];
    if (!needle) {
      for (const r of loadPrefs().recent)
        out.push({
          id: `recent-${r.id}`,
          section: 'Recently accessed',
          title: r.label,
          sub: r.id,
          to: r.type === 'couple' ? `/patients?couple=${r.id}` : `/cycles?cycle=${r.id}`,
          icon: Clock,
          module: r.type === 'couple' ? 'patients' : 'cycles',
        });
      for (const n of NAV_ITEMS) out.push({ id: `nav-${n.key}`, section: 'Go to module', title: n.label, sub: n.path, to: n.path, icon: n.icon, module: n.key });
      return out.filter((r) => access(r.module));
    }
    for (const c of data.couples) {
      const f = P.get(c.femaleId)!;
      const m = P.get(c.maleId)!;
      const hay = [c.id, f.id, m.id, f.uhid, m.uhid, f.firstName, f.lastName, m.firstName, f.phone, m.phone].join(' ').toLowerCase();
      if (hay.includes(needle)) {
        const label = coupleName(c.id);
        out.push({
          id: c.id,
          section: 'Couples & patients',
          title: label,
          sub: `${c.id} · ${f.id} / ${m.id} · ${c.status}`,
          to: `/patients/${c.id}`,
          icon: Users,
          module: 'patients',
          recent: { type: 'couple', id: c.id, label },
        });
      }
    }
    for (const c of data.cycles) {
      if (`${c.id} ${c.type} ${c.coupleId}`.toLowerCase().includes(needle)) {
        const label = `${c.type} cycle · ${coupleName(c.coupleId)}`;
        out.push({ id: c.id, section: 'Treatment cycles', title: c.id, sub: `${label} · ${c.status}`, to: `/cycles?cycle=${c.id}`, icon: Route, module: 'cycles', recent: { type: 'cycle', id: c.id, label: `${c.id} – ${label}` } });
      }
    }
    for (const a of data.appts)
      if (a.id.toLowerCase().includes(needle)) out.push({ id: a.id, section: 'Appointments', title: a.id, sub: `${a.type} · ${coupleName(a.coupleId)} · ${a.date} ${a.time} · ${a.status}`, to: `/appointments?q=${a.id}`, icon: Route, module: 'appointments' });
    for (const e of data.embryos)
      if (e.id.toLowerCase().includes(needle) || e.oocyteId.toLowerCase().includes(needle))
        out.push({ id: e.id, section: 'Embryos', title: e.id, sub: `${coupleName(e.coupleId)} · ${e.status}`, to: `/embryology?q=${e.id}`, icon: Microscope, module: 'embryology' });
    for (const c of data.cryo)
      if (`${c.id} ${c.materialIds.join(' ')}`.toLowerCase().includes(needle))
        out.push({ id: c.id, section: 'Cryostorage', title: c.id, sub: `${c.materialType} · ${coupleName(c.coupleId)} · ${c.location.tankId}/C${c.location.canister}/G${c.location.goblet}/P${c.location.position}`, to: `/cryostorage?q=${c.id}`, icon: Snowflake, module: 'cryostorage' });
    for (const n of NAV_ITEMS) if (n.label.toLowerCase().includes(needle)) out.push({ id: `nav-${n.key}`, section: 'Go to module', title: n.label, sub: n.path, to: n.path, icon: n.icon, module: n.key });
    return out.filter((r) => access(r.module)).slice(0, 40);
  }, [data, q, access]);

  useEffect(() => setSel(0), [q]);

  const go = (r: Result) => {
    if (r.recent) pushRecent(r.recent);
    close();
    navigate(r.to);
  };

  let lastSection = '';
  return createPortal(
    <div className="palette-wrap">
      <div className="scrim" onClick={close} aria-hidden />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Global search">
        <div className="palette__input">
          <Search aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, phone, Couple ID, UHID, Cycle ID, Embryo ID, Cryo ID…"
            aria-label="Search"
            aria-controls="palette-results"
            onKeyDown={(e) => {
              if (e.key === 'Escape') close();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, results.length - 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              }
              if (e.key === 'Enter' && results[sel]) go(results[sel]);
            }}
          />
          <kbd className="kbd">Esc</kbd>
        </div>
        <div className="palette__list" id="palette-results" role="listbox">
          {data && results.length === 0 && <div className="empty">No matches for “{q}”. Try a Couple ID such as CPL-26-0001.</div>}
          {results.map((r, i) => {
            const header = r.section !== lastSection ? r.section : null;
            lastSection = r.section;
            return (
              <div key={`${r.section}-${r.id}`}>
                {header && <div className="palette__section">{header}</div>}
                <button type="button" role="option" aria-selected={i === sel} className="palette__item" onMouseEnter={() => setSel(i)} onClick={() => go(r)}>
                  {r.section === 'Recent' ? <span className="palette__recent"><r.icon aria-hidden /></span> : <AppIcon module={r.module} size="sm" />}
                  <span className="palette__item-main">
                    <div className="palette__item-title">{r.title}</div>
                    <div className="palette__item-sub">{r.sub}</div>
                  </span>
                  {i === sel && <ArrowRight aria-hidden />}
                </button>
              </div>
            );
          })}
        </div>
        <div className="palette__foot">
          <span>
            <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> navigate
          </span>
          <span>
            <CornerDownLeft size={11} style={{ display: 'inline' }} /> open
          </span>
          <span>Results respect your role’s permissions</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
