import { useState } from 'react';
import { Database, RefreshCw, RotateCcw, ShieldAlert } from 'lucide-react';
import { db, ALL_TABLES } from '../../data/db';
import { useLive } from '../../hooks/useLive';
import { ModulePage } from '../../components/data/Register';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { KV } from '../../components/ui/Misc';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { useSession } from '../../store/session';
import { useToast } from '../../store/toast';
import { resetDemoData } from '../../services/repository';
import { BRANCHES, ROLE_BY_ID } from '../../data/reference';
import { fmtDate, fmtNumber } from '../../utils/format';

export function SettingsPage() {
  const { user, role, prefs, setPrefs, can } = useSession();
  const toast = useToast();
  const [confirm, setConfirm] = useState<null | 'reset' | 'fresh'>(null);
  const stats = useLive(async () => {
    const counts = await Promise.all(ALL_TABLES.map(async (t) => [t, await db.table(t).count()] as const));
    const seed = await db.meta.get('seedDate');
    return { counts, seedDate: seed?.value };
  }, []);
  const total = stats?.counts.reduce((a, [, n]) => a + n, 0) ?? 0;

  return (
    <ModulePage module="settings" description="Your profile and preferences, demonstration data controls and product information.">
      <div className="grid grid--2">
        <section className="card">
          <div className="card__head"><h2>Profile</h2></div>
          <div className="card__body">
            <KV items={[['Name', user?.name], ['Role', ROLE_BY_ID[role].name], ['Title', user?.title], ['Department', user?.department], ['Username', <span className="mono" key="u">{user?.username}</span>], ['Home branch', BRANCHES.find((b) => b.id === user?.branchId)?.name]]} />
          </div>
        </section>
        <section className="card">
          <div className="card__head"><h2>Preferences</h2><span className="subtle" style={{ fontSize: 12 }}>Stored in this browser</span></div>
          <div className="card__body" style={{ display: 'grid', gap: 14 }}>
            <label className="check"><input type="checkbox" checked={prefs.demoMode} onChange={(e) => setPrefs({ demoMode: e.target.checked })} /> Demo mode — show teaching aids (DEMO DATA labels always remain visible)</label>
            <label className="check"><input type="checkbox" checked={prefs.sidebarCollapsed} onChange={(e) => setPrefs({ sidebarCollapsed: e.target.checked })} /> Collapse sidebar on desktop</label>
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field__label">Default branch view</span>
              <select className="select" value={prefs.branchId} onChange={(e) => setPrefs({ branchId: e.target.value })}>
                <option value="ALL">All branches</option>
                {BRANCHES.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn--sm" style={{ justifySelf: 'start' }} onClick={() => { setPrefs({ recent: [] }); toast.success('Recent records cleared'); }}>Clear recently accessed records</button>
          </div>
        </section>
        <section className="card">
          <div className="card__head"><h2 style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Database size={16} /> Demonstration data</h2></div>
          <div className="card__body" style={{ display: 'grid', gap: 14 }}>
            <p className="muted">All data is fictional and stored only in this browser (IndexedDB). Dates are generated relative to the day the dataset was loaded.</p>
            <KV items={[['Dataset loaded', fmtDate(stats?.seedDate)], ['Total records', fmtNumber(total)], ['Couples / cycles / embryos', stats ? `${stats.counts.find(([t]) => t === 'couples')?.[1]} / ${stats.counts.find(([t]) => t === 'cycles')?.[1]} / ${stats.counts.find(([t]) => t === 'embryos')?.[1]}` : '…']]} />
            {can('demo.reset') && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn--danger" onClick={() => setConfirm('reset')}><RotateCcw aria-hidden /> Reset demo data</button>
                <button type="button" className="btn" onClick={() => setConfirm('fresh')}><RefreshCw aria-hidden /> Load fresh sample dataset</button>
              </div>
            )}
          </div>
        </section>
        <section className="card">
          <div className="card__head"><h2>About</h2></div>
          <div className="card__body" style={{ display: 'grid', gap: 14 }}>
            <BrandLogo height={34} />
            <p style={{ fontStyle: 'italic', color: 'var(--c-slate)' }}>“Every Journey. Every Embryo. Every Detail.”</p>
            <KV items={[['Product', 'Sofscript IVF Centre Management'], ['Build', 'Phase 1 · Batch 1 + IVF Academy + Demo data engine'], ['Publisher', 'Sofscript Systems & Services Ltd.'], ['Logo', 'Official Sofscript logo (supplied asset)']]} />
            <div className="callout callout--warning"><ShieldAlert aria-hidden /><span>Demonstration frontend. Not a clinically validated medical device or production EMR. Role switching and authentication are simulated in the browser. Integrations (HMIS, LIS, payments, messaging, national registry) are mock adapters — nothing is connected.</span></div>
          </div>
        </section>
      </div>
      {confirm && (
        <ConfirmDialog
          title={confirm === 'reset' ? 'Reset demo data?' : 'Load a fresh sample dataset?'}
          danger
          confirmLabel={confirm === 'reset' ? 'Reset data' : 'Load fresh dataset'}
          message={<>This permanently replaces <strong>every record in this browser</strong>, including anything you created, with {confirm === 'reset' ? 'the original' : 'a newly generated'} fictional dataset dated relative to today. This cannot be undone.</>}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await resetDemoData(confirm === 'fresh');
            setConfirm(null);
            toast.success(confirm === 'reset' ? 'Demo data reset' : 'Fresh dataset loaded', 'All modules now show the new dataset.');
          }}
        />
      )}
    </ModulePage>
  );
}
