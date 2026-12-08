import React, { useState } from 'react';
import {
  BfhlProject,
  DashboardSummary,
  DailyWorkEntry,
  PendingConfirmationItem,
} from '../../types/bfhl';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge, PhotoStatusBadge } from '../common/StatusBadge';
import { formatChainagePlus, formatQty } from '../../utils/formatters';
import {
  Sunrise,
  Sunset,
  ArrowRight,
  Calendar,
  MapPin,
  ClipboardCheck,
  Clock,
  FileText,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  HardHat,
  CheckCircle2,
} from 'lucide-react';

interface DashboardViewProps {
  project: BfhlProject | null;
  summary: DashboardSummary | null;
  pendingConfirmations: PendingConfirmationItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onStartMorningPlan: () => void;
  onStartEveningActual: (entry?: DailyWorkEntry) => void;
  onViewHistory: () => void;
  onSelectEntry: (entry: DailyWorkEntry) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  project,
  summary,
  pendingConfirmations,
  isLoading,
  onRefresh,
  onStartMorningPlan,
  onStartEveningActual,
  onViewHistory,
  onSelectEntry,
}) => {
  const { user } = useAuth();
  const [showConfirmations, setShowConfirmations] = useState(false);

  const morningStatusLabel =
    summary?.morningStatus === 'SUBMITTED'
      ? `Submitted (${summary.counts.todayPlanned} today)`
      : 'Not Submitted Today';

  const eveningStatusLabel =
    summary?.eveningStatus === 'COMPLETED'
      ? 'All Completed'
      : summary?.eveningStatus === 'IN_PROGRESS'
      ? `In Progress (${summary.counts.todayCompleted} done)`
      : summary?.eveningStatus === 'PENDING'
      ? `Pending (${summary.counts.todayAwaitingActual} awaiting)`
      : 'Awaiting Morning Plan';

  return (
    <div className="space-y-6">
      {/* Project & Team Lead Identity Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              <span>{project?.state || 'West Bengal'} • Corridor {project?.corridor.totalLengthKm || 100.6} km</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              {project?.section || 'Baharampore–Farakka Section – NH-12'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 font-mono">
              KM {(project?.corridor.startChainageKm ?? 191.7).toFixed(3)} to KM{' '}
              {(project?.corridor.endChainageKm ?? 292.3).toFixed(3)}
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <HardHat className="w-4 h-4 text-emerald-600" />
              <span>{user?.fullName}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600 font-mono">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>Business Date: {summary?.businessDate || '—'}</span>
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                title="Refresh Dashboard"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-emerald-600' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Two Prominent Action Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={onStartMorningPlan}
          className="group text-left p-5 sm:p-6 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white shadow-md transition-all cursor-pointer flex items-center justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold">
              <Sunrise className="w-3.5 h-3.5" />
              <span>Step 1 • Morning</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold">Morning Planned Work</h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Select activity, chainage, side, lane & measurements, then capture Before photos.
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
            <ArrowRight className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onStartEveningActual()}
          className="group text-left p-5 sm:p-6 rounded-2xl bg-emerald-700 hover:bg-emerald-600 text-white shadow-md transition-all cursor-pointer flex items-center justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-white text-xs font-bold">
              <Sunset className="w-3.5 h-3.5" />
              <span>Step 2 • Evening</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold">Evening Actual Work</h2>
            <p className="text-xs sm:text-sm text-emerald-100">
              Record actual chainage, completed vs pending quantity, checklist & After photos.
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-white text-emerald-800 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
            <ArrowRight className="w-5 h-5" />
          </div>
        </button>
      </section>

      {/* Status Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Morning Planned</span>
            <Sunrise className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900">{morningStatusLabel}</div>
          <div className="text-xs text-slate-500">
            {summary?.morningStatus === 'SUBMITTED' ? 'Plan active for today' : 'Start Morning Plan above'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Evening Actual</span>
            <Sunset className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900">{eveningStatusLabel}</div>
          <div className="text-xs text-slate-500">
            {summary?.counts.todayCompleted ?? 0} completed today
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Submissions</span>
            <ClipboardCheck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono">
            {summary?.counts.totalSubmissions ?? 0}
          </div>
          <div className="text-xs text-slate-500">All recorded field entries</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Pending Entries</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-amber-700 font-mono">
            {summary?.counts.pendingEntries ?? 0}
          </div>
          <div className="text-xs text-slate-500">Awaiting evening completion</div>
        </div>
      </section>

      {/* Pending Entries Requiring Evening Actual Action */}
      {summary && summary.pendingEntries.length > 0 && (
        <section className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-700" />
              <h3 className="text-sm font-bold text-amber-950">
                Pending Planned Work ({summary.pendingEntries.length})
              </h3>
            </div>
            <span className="text-xs text-amber-800">Select an item to enter Evening Actuals</span>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.pendingEntries.slice(0, 5).map((entry) => (
              <div
                key={entry._id}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{entry.activityShortName}</span>
                    <StatusBadge status={entry.status} />
                    <span className="text-xs font-mono text-slate-500">{entry.workDate}</span>
                  </div>
                  <div className="text-xs text-slate-600 font-mono">
                    {entry.side} • {entry.lane} • Ch. {formatChainagePlus(entry.plannedFromChainageM)} →{' '}
                    {formatChainagePlus(entry.plannedToChainageM)} ({entry.plannedLengthM} m) • Planned:{' '}
                    <strong>
                      {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
                    </strong>
                    {entry.pendingQty > 0 && entry.status === 'PARTIALLY_COMPLETED' && (
                      <span className="text-amber-700">
                        {' '}
                        • Pending: {formatQty(entry.pendingQty, entry.unit)} {entry.unit}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStartEveningActual(entry)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Enter Actual Work</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Work Submissions */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900">Recent Work Submissions</h3>
          </div>
          <button
            type="button"
            onClick={onViewHistory}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
          >
            View All History →
          </button>
        </div>

        {!summary || summary.recentSubmissions.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No submissions recorded yet</p>
            <p className="text-xs text-slate-500">
              Start with &ldquo;Morning Planned Work&rdquo; to submit your first daily highway maintenance entry.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {summary.recentSubmissions.map((entry) => (
              <button
                key={entry._id}
                type="button"
                onClick={() => onSelectEntry(entry)}
                className="w-full text-left p-4 hover:bg-slate-50 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{entry.activityShortName}</span>
                    <StatusBadge status={entry.status} />
                    <PhotoStatusBadge
                      overallStatus={entry.photoSummary?.overallStatus}
                      beforeCount={entry.photoSummary?.beforeCount}
                      afterCount={entry.photoSummary?.afterCount}
                      beforeUnavailable={entry.photoSummary?.beforeUnavailable}
                      afterUnavailable={entry.photoSummary?.afterUnavailable}
                    />
                  </div>
                  <div className="text-xs text-slate-600 font-mono">
                    {entry.workDate} • {entry.side} ({entry.lane}) • Ch.{' '}
                    {formatChainagePlus(entry.fromChainageM)} → {formatChainagePlus(entry.toChainageM)}
                  </div>
                </div>

                <div className="text-right font-mono text-xs shrink-0">
                  <div className="text-slate-500">
                    Plan: <strong className="text-slate-900">{formatQty(entry.plannedQty, entry.unit)}</strong>{' '}
                    {entry.unit}
                  </div>
                  <div className="text-emerald-700">
                    Actual:{' '}
                    <strong>{formatQty(entry.actualAchievedQty ?? 0, entry.unit)}</strong> {entry.unit}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Pending BFHL Confirmations Notice (Transparent & Collapsible) */}
      {pendingConfirmations.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowConfirmations((p) => !p)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                BFHL Project Configuration &amp; Pending Confirmations ({pendingConfirmations.length} items)
              </span>
            </div>
            {showConfirmations ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>
          {showConfirmations && (
            <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-3">
              {pendingConfirmations.map((item) => (
                <div key={item.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-xs font-bold text-slate-900">{item.title}</div>
                  <p className="text-xs text-slate-600">{item.description}</p>
                  <p className="text-[11px] text-slate-500">
                    <strong>Current behavior:</strong> {item.currentBehavior}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
