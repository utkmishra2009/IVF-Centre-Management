import type { ReactNode } from 'react';
import { HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Lock, MapPinOff } from 'lucide-react';
import { useSession } from '../store/session';
import { AppShell } from '../layouts/AppShell';
import { LoginPage } from '../modules/auth/LoginPage';
import { DashboardPage } from '../modules/dashboard/DashboardPage';
import { PatientsPage } from '../modules/patients/PatientsPage';
import { CoupleWorkspace } from '../modules/patients/CoupleWorkspace';
import { TasksPage } from '../modules/tasks/TasksPage';
import { AppointmentsPage } from '../modules/appointments/AppointmentsPage';
import { BookAppointmentPage } from '../modules/appointments/BookAppointmentPage';
import { ClinicalPage } from '../modules/clinical/ClinicalPage';
import { CyclesPage } from '../modules/treatment-cycles/CyclesPage';
import { MonitoringPage } from '../modules/follicular-monitoring/MonitoringPage';
import { ProceduresPage } from '../modules/procedures/ProceduresPage';
import { EmbryologyPage } from '../modules/embryology/EmbryologyPage';
import { OpuGradingPage } from '../modules/embryology/OpuGradingPage';
import { WorkbenchPage } from '../modules/embryology/WorkbenchPage';
import { AndrologyPage } from '../modules/andrology/AndrologyPage';
import { CryostoragePage } from '../modules/cryostorage/CryostoragePage';
import { CompliancePage } from '../modules/compliance/CompliancePage';
import { BillingPage } from '../modules/billing/BillingPage';
import { EstimateWizard } from '../modules/billing/EstimateWizard';
import { EstimateDetail } from '../modules/billing/EstimateDetail';
import { ReportsPage } from '../modules/reports/ReportsPage';
import { AcademyPage } from '../modules/academy/AcademyPage';
import { FinalAssessmentPage, LessonPage } from '../modules/academy/LessonPage';
import { DemoCentrePage } from '../modules/demo-mode/DemoCentrePage';
import { AdministrationPage } from '../modules/administration/AdministrationPage';
import { SettingsPage } from '../modules/settings/SettingsPage';
import { EmrPage } from '../modules/emr/EmrPage';
import { PrintPage } from '../modules/print/PrintPage';
import { EmptyState } from '../components/ui/Misc';
import { NAV_BY_KEY } from '../config/navigation';
import { ROLE_ACCESS, type ModuleKey } from '../config/permissions';
import { ROLE_BY_ID } from '../data/reference';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}

/** Blocks a module the current role may not open — the menu hides it, this guards direct URLs. */
function Guard({ module, children }: { module: ModuleKey; children: ReactNode }) {
  const { access, role } = useSession();
  if (!access(module))
    return (
      <EmptyState icon={Lock} title={`${NAV_BY_KEY[module].label} is not available to ${ROLE_BY_ID[role].name}`} action={<Link className="btn btn--primary" to={NAV_BY_KEY[ROLE_ACCESS[role].home].path}>Go to my workspace</Link>}>
        Your role does not include this module. Switch the demo role from the top bar to explore it.
      </EmptyState>
    );
  return <>{children}</>;
}

function Home() {
  const { role } = useSession();
  return <Navigate to={NAV_BY_KEY[ROLE_ACCESS[role].home].path} replace />;
}

const PAGES: [ModuleKey, ReactNode][] = [
  ['dashboard', <DashboardPage />],
  ['patients', <PatientsPage />],
  ['appointments', <AppointmentsPage />],
  ['clinical', <ClinicalPage />],
  ['cycles', <CyclesPage />],
  ['monitoring', <MonitoringPage />],
  ['procedures', <ProceduresPage />],
  ['embryology', <EmbryologyPage />],
  ['andrology', <AndrologyPage />],
  ['cryostorage', <CryostoragePage />],
  ['compliance', <CompliancePage />],
  ['billing', <BillingPage />],
  ['reports', <ReportsPage />],
  ['academy', <AcademyPage />],
  ['demo', <DemoCentrePage />],
  ['administration', <AdministrationPage />],
  ['settings', <SettingsPage />],
];

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* Simulated Sofscript EMR — its own chrome, outside the IVF shell */}
      <Route path="/emr/:screen" element={<RequireAuth><EmrPage /></RequireAuth>} />
      {/* A4 print preview — outside the shell so only the document prints */}
      <Route path="/print/:kind/:id" element={<RequireAuth><PrintPage /></RequireAuth>} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route index element={<Home />} />
        <Route path="patients/:coupleId" element={<Guard module="patients"><CoupleWorkspace /></Guard>} />
        <Route path="appointments/book" element={<Guard module="appointments"><BookAppointmentPage /></Guard>} />
        <Route path="billing/estimates/new" element={<Guard module="billing"><EstimateWizard /></Guard>} />
        <Route path="billing/estimates/:id" element={<Guard module="billing"><EstimateDetail /></Guard>} />
        <Route path="embryology/opu/:cycleId" element={<Guard module="embryology"><OpuGradingPage /></Guard>} />
        <Route path="embryology/workbench/:cycleId" element={<Guard module="embryology"><WorkbenchPage /></Guard>} />
        <Route path="tasks" element={<Guard module="tasks"><TasksPage /></Guard>} />
        <Route path="academy/lesson/:id" element={<Guard module="academy"><LessonPage /></Guard>} />
        <Route path="academy/final" element={<Guard module="academy"><FinalAssessmentPage /></Guard>} />
        {PAGES.map(([key, el]) => (
          <Route key={key} path={NAV_BY_KEY[key].path.slice(1)} element={<Guard module={key}>{el}</Guard>} />
        ))}
        <Route path="*" element={<EmptyState icon={MapPinOff} title="Page not found" action={<Link className="btn btn--primary" to="/">Back to my workspace</Link>}>The address does not match any screen in this application.</EmptyState>} />
      </Route>
    </Routes>
  );
}

/**
 * HashRouter keeps every route inside index.html (#/patients …), so the
 * static build works on Zoho Catalyst Slate or any static host without
 * server-side rewrite rules.
 */
export function Router({ children }: { children: ReactNode }) {
  return <HashRouter>{children}</HashRouter>;
}
