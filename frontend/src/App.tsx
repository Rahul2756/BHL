import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/auth/LoginPage';
import { TeamLeadPortal } from './components/field/TeamLeadPortal';
import { AdminExecutiveDashboard } from './components/admin/AdminExecutiveDashboard';
import {
  BfhlActivity,
  BfhlProject,
  PendingConfirmationItem,
} from './types/bfhl';
import { getTodayIstDate } from './utils/formatters';
import { Loader2 } from 'lucide-react';

const PortalMain: React.FC = () => {
  const { user, isAuthenticated, isLoading, apiFetch } = useAuth();
  const [project, setProject] = useState<BfhlProject | null>(null);
  const [activities, setActivities] = useState<BfhlActivity[]>([]);
  const [pendingConfirmations, setPendingConfirmations] = useState<PendingConfirmationItem[]>([]);
  const [businessDate, setBusinessDate] = useState<string>(getTodayIstDate());

  const loadMasterData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [projRes, actRes, confRes] = await Promise.all([
        apiFetch('/api/project'),
        apiFetch('/api/activities'),
        apiFetch('/api/pending-confirmations'),
      ]);
      setProject(projRes?.data || null);
      if (projRes?.businessDate) setBusinessDate(projRes.businessDate);
      setActivities(Array.isArray(actRes?.data) ? actRes.data : []);
      setPendingConfirmations(Array.isArray(confRes?.data) ? confRes.data : []);
    } catch (err) {
      console.error('[BFHL Portal] Master data load failed:', err);
    }
  }, [isAuthenticated, apiFetch]);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#030712] flex items-center justify-center gap-2 text-sm text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
        <span>Loading BFHL Field Portal...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  if (user?.role === 'admin') {
    return (
      <AdminExecutiveDashboard
        project={project}
        activities={activities}
        businessDate={businessDate}
      />
    );
  }

  return (
    <TeamLeadPortal
      project={project}
      activities={activities}
      pendingConfirmations={pendingConfirmations}
      businessDate={businessDate}
    />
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
