import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/auth/LoginPage';
import { AppShell, PortalView } from './components/layout/AppShell';
import { DashboardView } from './components/dashboard/DashboardView';
import { MorningPlanWizard } from './components/field/MorningPlanWizard';
import { EveningActualWizard } from './components/field/EveningActualWizard';
import { SubmissionHistoryView } from './components/history/SubmissionHistoryView';
import { SubmissionDetailModal } from './components/history/SubmissionDetailModal';
import {
  BfhlActivity,
  BfhlProject,
  DailyWorkEntry,
  DashboardSummary,
  PendingConfirmationItem,
} from './types/bfhl';
import { getTodayIstDate } from './utils/formatters';
import { Loader2 } from 'lucide-react';

const PortalMain: React.FC = () => {
  const { isAuthenticated, isLoading, apiFetch } = useAuth();
  const [view, setView] = useState<PortalView>('dashboard');

  const [project, setProject] = useState<BfhlProject | null>(null);
  const [activities, setActivities] = useState<BfhlActivity[]>([]);
  const [pendingConfirmations, setPendingConfirmations] = useState<PendingConfirmationItem[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [eveningTargetEntry, setEveningTargetEntry] = useState<DailyWorkEntry | null>(null);
  const [detailEntry, setDetailEntry] = useState<DailyWorkEntry | null>(null);
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState(0);

  const loadPortalData = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingData(true);
    try {
      const [projRes, actRes, confRes, sumRes] = await Promise.all([
        apiFetch('/api/project'),
        apiFetch('/api/activities'),
        apiFetch('/api/pending-confirmations'),
        apiFetch('/api/work-entries/dashboard-summary'),
      ]);
      setProject(projRes?.data || null);
      setActivities(Array.isArray(actRes?.data) ? actRes.data : []);
      setPendingConfirmations(Array.isArray(confRes?.data) ? confRes.data : []);
      setSummary(sumRes?.data || null);
    } catch (err) {
      console.error('[BFHL Portal] Data load failed:', err);
    } finally {
      setLoadingData(false);
    }
  }, [isAuthenticated, apiFetch]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
        <span>Loading BFHL Field Portal...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const businessDate = summary?.businessDate || getTodayIstDate();

  const handleRefreshAll = () => {
    loadPortalData();
    setHistoryRefreshSignal((n) => n + 1);
  };

  return (
    <AppShell
      activeView={view}
      onNavigate={(v) => {
        if (v !== 'evening') setEveningTargetEntry(null);
        setView(v);
      }}
      businessDate={businessDate}
      projectSection={project?.section}
    >
      {view === 'dashboard' && (
        <DashboardView
          project={project}
          summary={summary}
          pendingConfirmations={pendingConfirmations}
          isLoading={loadingData}
          onRefresh={handleRefreshAll}
          onStartMorningPlan={() => setView('morning')}
          onStartEveningActual={(entry) => {
            setEveningTargetEntry(entry || null);
            setView('evening');
          }}
          onViewHistory={() => setView('history')}
          onSelectEntry={(entry) => setDetailEntry(entry)}
        />
      )}

      {view === 'morning' && (
        <MorningPlanWizard
          project={project}
          activities={activities}
          defaultDate={businessDate}
          onDone={() => {
            handleRefreshAll();
            setView('dashboard');
          }}
          onGoToEvening={() => {
            handleRefreshAll();
            setEveningTargetEntry(null);
            setView('evening');
          }}
        />
      )}

      {view === 'evening' && (
        <EveningActualWizard
          project={project}
          activities={activities}
          initialEntry={eveningTargetEntry}
          onDone={() => {
            handleRefreshAll();
            setEveningTargetEntry(null);
            setView('dashboard');
          }}
        />
      )}

      {view === 'history' && (
        <SubmissionHistoryView
          activities={activities}
          refreshSignal={historyRefreshSignal}
          onSelectEntry={(entry) => setDetailEntry(entry)}
        />
      )}

      <SubmissionDetailModal
        entry={detailEntry}
        project={project}
        activities={activities}
        onClose={() => setDetailEntry(null)}
        onUpdated={() => {
          handleRefreshAll();
          if (detailEntry) {
            apiFetch(`/api/work-entries/${detailEntry._id}`)
              .then((r) => setDetailEntry(r.data))
              .catch(() => setDetailEntry(null));
          }
        }}
        onProceedEvening={(entry) => {
          setEveningTargetEntry(entry);
          setView('evening');
        }}
      />
    </AppShell>
  );
};

export function App() {
  return (
    <AuthProvider>
      <PortalMain />
    </AuthProvider>
  );
}

export default App;
