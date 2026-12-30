import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { BillingOverviewResponse, BillingRateMasterResponse } from '../../../types/bfhl';
import { BillingOverview } from './BillingOverview';
import { BillingRateMaster } from './BillingRateMaster';
import { BillingRegister } from './BillingRegister';
import { BillingReports } from './BillingReports';
import { RateHistoryTable } from './RateHistoryTable';
import { BillingStatementView } from './BillingStatementView';
import { SubmittedBillsRegister } from './SubmittedBillsRegister';
import {
  AlertCircle,
  BarChart3,
  FileCheck2,
  History,
  IndianRupee,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Plus,
  Send,
  Settings,
} from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
  teamLeadId?: string;
}

interface BillingModuleViewProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
}

type BillingSubTab =
  | 'OVERVIEW'
  | 'RATE_MASTER'
  | 'REGISTER'
  | 'REPORTS'
  | 'RATE_HISTORY'
  | 'SUBMITTED_BILLS';

export const BillingModuleView: React.FC<BillingModuleViewProps> = ({
  appliedFilters,
  refreshNonce,
}) => {
  const { apiFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<BillingSubTab>('OVERVIEW');
  const [overview, setOverview] = useState<BillingOverviewResponse | null>(null);
  const [rateMaster, setRateMaster] = useState<BillingRateMasterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localRefreshNonce, setLocalRefreshNonce] = useState(0);

  // Drill-down states
  const [rateHistoryActivityFilter, setRateHistoryActivityFilter] = useState<string>('ALL');
  const [statementModal, setStatementModal] = useState<{
    mode: 'VIEW' | 'CREATE';
    statementId: string | null;
    selectedWorkEntryIds?: string[];
  } | null>(null);

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, rmRes] = await Promise.all([
        apiFetch('/api/admin/billing/overview'),
        apiFetch('/api/admin/billing/rates'),
      ]);
      setOverview(ovRes.data as BillingOverviewResponse);
      setRateMaster(rmRes.data as BillingRateMasterResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load BFHL Billing Module.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData, refreshNonce, localRefreshNonce]);

  const handleTriggerRefresh = () => {
    setLocalRefreshNonce((n) => n + 1);
  };

  const combinedRefreshNonce = refreshNonce + localRefreshNonce;

  return (
    <div className="space-y-5">
      {/* Module Header matching Executive Summary & Reports styling */}
      <section className="rounded-2xl bg-[#070E18] border border-emerald-500/25 p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-widest text-[#00E599]">
              <span>/// 07/07</span>
              <span>•</span>
              <span>Admin Contract Billing &amp; Valuation Module</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
              <IndianRupee className="w-6 h-6 text-[#00E599]" />
              <span>BFHL Billing, Rate Master &amp; Valuation Statements</span>
            </h2>
            <p className="text-xs text-slate-400">
              Automatic billing calculated exclusively from verified Evening Actual quantities (
              <span className="font-mono text-slate-300">actualAchievedQty × applicableRate</span>
              ) with immutable date-effective rate snapshots
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatementModal({ mode: 'CREATE', statementId: null })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00E599] hover:bg-[#00c986] text-[#050B14] text-xs font-extrabold cursor-pointer shadow-lg shadow-emerald-500/15"
            >
              <Plus className="w-4 h-4" />
              <span>New Billing Statement</span>
            </button>
            {overview && overview.recentStatements.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStatementModal({
                    mode: 'VIEW',
                    statementId: overview.recentStatements[0]._id,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white cursor-pointer"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-cyan-300" />
                <span>Latest Statement</span>
              </button>
            )}
          </div>
        </div>

        {/* 5 Section Navigation Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('OVERVIEW')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'OVERVIEW'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/[0.03] hover:bg-white/10 border border-white/10 text-slate-300'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Billing Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('RATE_MASTER')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'RATE_MASTER'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/[0.03] hover:bg-white/10 border border-white/10 text-slate-300'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>
              Rate Master
              {rateMaster ? ` (${rateMaster.summary.configuredCount}/${rateMaster.summary.totalActivities})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('REGISTER')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'REGISTER'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/[0.03] hover:bg-white/10 border border-white/10 text-slate-300'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Billing Register</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('REPORTS')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'REPORTS'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/[0.03] hover:bg-white/10 border border-white/10 text-slate-300'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Billing Reports</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRateHistoryActivityFilter('ALL');
              setActiveTab('RATE_HISTORY');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition-colors cursor-pointer ${
              activeTab === 'RATE_HISTORY'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/[0.03] hover:bg-white/10 border border-white/10 text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Rate Change History</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('SUBMITTED_BILLS')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'SUBMITTED_BILLS'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'bg-white/[0.03] hover:bg-white/10 border border-white/10 text-slate-300'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Submitted Bills ({overview?.kpis.submittedBillsCount ?? 0})</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !overview ? (
        <div className="py-16 flex items-center justify-center text-slate-400 gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
          <span>Loading BFHL Billing data...</span>
        </div>
      ) : (
        <>
          {activeTab === 'OVERVIEW' && overview && (
            <BillingOverview
              overview={overview}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenStatement={(stmtId) =>
                setStatementModal({ mode: 'VIEW', statementId: stmtId })
              }
            />
          )}

          {activeTab === 'RATE_MASTER' && rateMaster && (
            <BillingRateMaster
              rateMaster={rateMaster}
              onRefresh={handleTriggerRefresh}
              onViewHistory={(actId) => {
                setRateHistoryActivityFilter(actId);
                setActiveTab('RATE_HISTORY');
              }}
            />
          )}

          {activeTab === 'REGISTER' && (
            <BillingRegister
              appliedFilters={appliedFilters}
              refreshNonce={combinedRefreshNonce}
              overviewData={overview}
              rateMasterItems={rateMaster?.items || []}
              recentStatements={overview?.recentStatements || []}
              onOpenCreateStatement={(selectedWorkEntryIds) =>
                setStatementModal({ mode: 'CREATE', statementId: null, selectedWorkEntryIds })
              }
              onOpenStatement={(stmtId) =>
                setStatementModal({ mode: 'VIEW', statementId: stmtId })
              }
              onRefreshModule={handleTriggerRefresh}
            />
          )}

          {activeTab === 'REPORTS' && (
            <BillingReports
              appliedFilters={appliedFilters}
              refreshNonce={combinedRefreshNonce}
            />
          )}

          {activeTab === 'RATE_HISTORY' && (
            <RateHistoryTable
              initialActivityId={rateHistoryActivityFilter}
              refreshNonce={combinedRefreshNonce}
            />
          )}

          {activeTab === 'SUBMITTED_BILLS' && (
            <SubmittedBillsRegister
              refreshNonce={combinedRefreshNonce}
              onOpenStatement={(stmtId) =>
                setStatementModal({ mode: 'VIEW', statementId: stmtId })
              }
              onRefreshModule={handleTriggerRefresh}
            />
          )}
        </>
      )}

      {statementModal && (
        <BillingStatementView
          mode={statementModal.mode}
          statementId={statementModal.statementId}
          initialSelectedWorkEntryIds={statementModal.selectedWorkEntryIds}
          defaultStartDate={appliedFilters.startDate}
          defaultEndDate={appliedFilters.endDate}
          onClose={() => setStatementModal(null)}
          onChanged={handleTriggerRefresh}
          onOpenStatement={(stmtId) =>
            setStatementModal({ mode: 'VIEW', statementId: stmtId })
          }
        />
      )}
    </div>
  );
};
