import React, { useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  BillingRateItem,
  BillingRateMasterResponse,
  BoqRateSyncPreviewResponse,
} from '../../../types/bfhl';
import { formatInr, formatQty } from '../../../utils/formatters';
import { RateEditModal } from './RateEditModal';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  History,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

interface BillingRateMasterProps {
  rateMaster: BillingRateMasterResponse;
  onRefresh: () => void;
  onViewHistory: (activityId: string) => void;
}

export const BillingRateMaster: React.FC<BillingRateMasterProps> = ({
  rateMaster,
  onRefresh,
  onViewHistory,
}) => {
  const { apiFetch } = useAuth();
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'CONFIGURED' | 'UNCONFIGURED'>('ALL');
  const [editingItem, setEditingItem] = useState<BillingRateItem | null>(null);

  // BOQ Rate Sync Preview & Admin Override Confirmation State
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncApplying, setSyncApplying] = useState(false);
  const [syncPreview, setSyncPreview] = useState<BoqRateSyncPreviewResponse | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [populateMissing, setPopulateMissing] = useState(true);
  const [selectedOverrides, setSelectedOverrides] = useState<string[]>([]);
  const [overrideReason, setOverrideReason] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');

  const openSyncModal = async () => {
    setSyncOpen(true);
    setSyncLoading(true);
    setSyncError(null);
    setSelectedOverrides([]);
    setOverrideReason('');
    try {
      const res = await apiFetch('/api/admin/billing/rates/boq-sync-preview');
      const data = res.data as BoqRateSyncPreviewResponse;
      setSyncPreview(data);
      setEffectiveDate(data.defaultEffectiveDate || '2026-11-16');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to load BOQ rate comparison.');
    } finally {
      setSyncLoading(false);
    }
  };

  const handleApplySync = async () => {
    if (!syncPreview) return;
    if (selectedOverrides.length > 0 && overrideReason.trim().length < 3) {
      setSyncError(
        'Enter an explicit Admin confirmation reason (min 3 characters) to overwrite existing manually approved rates.'
      );
      return;
    }
    setSyncApplying(true);
    setSyncError(null);
    try {
      await apiFetch('/api/admin/billing/rates/boq-sync-apply', {
        method: 'POST',
        body: JSON.stringify({
          populateMissing,
          overwriteActivityIds: selectedOverrides,
          effectiveFromDate: effectiveDate,
          reason:
            overrideReason.trim() ||
            'Populated approved contractual BOQ rates into Billing Rate Master',
        }),
      });
      setSyncOpen(false);
      onRefresh();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to synchronize BOQ rates.');
    } finally {
      setSyncApplying(false);
    }
  };

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rateMaster.items.filter((it) => {
      if (filterMode === 'CONFIGURED' && !it.isRateConfigured) return false;
      if (filterMode === 'UNCONFIGURED' && it.isRateConfigured) return false;
      if (!q) return true;
      return (
        it.shortName.toLowerCase().includes(q) ||
        it.boqSNo.toLowerCase().includes(q) ||
        it.boqDescription.toLowerCase().includes(q)
      );
    });
  }, [rateMaster.items, search, filterMode]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-white/10">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-cyan-200">
            Total BOQ Items: <strong>{rateMaster.summary.totalActivities}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[#00E599]">
            Configured: <strong>{rateMaster.summary.configuredCount}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300">
            Not Configured: <strong>{rateMaster.summary.unconfiguredCount}</strong>
          </span>
          {(rateMaster.summary.manualOverrideCount ?? 0) > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-200">
              Rate Overrides vs BOQ: <strong>{rateMaster.summary.manualOverrideCount}</strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openSyncModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Compare / Sync BOQ Rates</span>
          </button>

          {(['ALL', 'CONFIGURED', 'UNCONFIGURED'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFilterMode(m)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold cursor-pointer ${
                filterMode === m
                  ? 'bg-[#00E599]/15 border-[#00E599]/40 text-[#00E599]'
                  : 'bg-[#040912] border-white/10 text-slate-400'
              }`}
            >
              {m === 'ALL' ? 'All 24 BOQ' : m === 'CONFIGURED' ? 'Configured' : 'Rate Not Configured'}
            </button>
          ))}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search BOQ S.No. or activity..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#040912] border border-white/15 text-xs text-white"
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#070E18] border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#040912] border-b border-white/10 text-[10px] font-mono uppercase text-slate-400">
                <th className="py-2.5 px-3">BOQ S.No.</th>
                <th className="py-2.5 px-3 min-w-[220px]">Activity Name &amp; BOQ Description</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Unit</th>
                <th className="py-2.5 px-3 text-right">BOQ Target</th>
                <th className="py-2.5 px-3 text-right">BOQ Master Rate (₹)</th>
                <th className="py-2.5 px-3 text-right">Billing Rate (₹)</th>
                <th className="py-2.5 px-3">Effective From</th>
                <th className="py-2.5 px-3">Rate Status</th>
                <th className="py-2.5 px-3">Previous Rate</th>
                <th className="py-2.5 px-3">Last Updated By</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {visibleItems.map((it) => {
                const hasBoqDiff =
                  it.isRateConfigured &&
                  it.boqRateDiffInr !== null &&
                  it.boqRateDiffInr !== undefined &&
                  it.boqRateDiffInr !== 0;

                return (
                  <tr key={it.activityId} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-3 font-mono text-cyan-200">{it.boqSNo}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-white">{it.shortName}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-1">
                        {it.boqDescription}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">{it.activityType}</td>
                    <td className="py-2.5 px-3 font-mono text-cyan-300">{it.unit}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-200">
                      {formatQty(it.boqTargetQty)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-300">
                      {it.boqContractRateInr ? formatInr(it.boqContractRateInr) : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right">
                      {it.activeRate ? (
                        <div>
                          <strong className="text-[#00E599]">
                            {formatInr(it.activeRate.rateInr)} / {it.unit}
                          </strong>
                          {hasBoqDiff && (
                            <span className="block text-[9px] text-sky-300">
                              Manual Override ({it.boqRateDiffInr! > 0 ? '+' : ''}
                              {formatInr(it.boqRateDiffInr!)})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-amber-300 font-semibold">Rate Not Configured</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                      {it.activeRate ? it.activeRate.effectiveFromDate : '-'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {it.isRateConfigured ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-[#00E599]">
                          ACTIVE (v{it.activeRate?.versionNumber})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono font-bold text-amber-300">
                          Rate Not Configured
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {it.previousRate
                        ? `${formatInr(it.previousRate.rateInr)} (${it.previousRate.effectiveFromDate})`
                        : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-slate-300 whitespace-nowrap">
                      {it.activeRate ? (
                        <div>
                          <div>{it.activeRate.updatedByName}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {new Date(it.activeRate.updatedAt).toLocaleDateString()}
                          </div>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingItem(it)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 border border-[#00E599]/40 text-[11px] font-bold text-[#00E599] cursor-pointer"
                      >
                        {it.isRateConfigured ? (
                          <Edit3 className="w-3 h-3" />
                        ) : (
                          <PlusCircle className="w-3 h-3" />
                        )}
                        <span>{it.isRateConfigured ? 'Change Rate' : 'Add Rate'}</span>
                      </button>
                      {it.versionsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onViewHistory(it.activityId)}
                          title="View Rate Change History"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 cursor-pointer"
                        >
                          <History className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* BOQ Rate Sync & Diff Review Modal */}
      {syncOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[#070E18] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#040912] border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-white">
                  BOQ Master Rate Verification &amp; Synchronization
                </h3>
                <p className="text-[11px] text-slate-400">
                  Populates unconfigured items from approved BOQ Master sheets while protecting existing manually approved rates unless explicitly checked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncOpen(false)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {syncError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{syncError}</span>
                </div>
              )}

              {syncLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
                  <Loader2 className="w-5 h-5 animate-spin text-[#00E599]" />
                  <span>Comparing 24 active BOQ items with workbook Master sheets...</span>
                </div>
              ) : syncPreview ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
                    <div className="p-3 rounded-xl bg-[#040912] border border-emerald-500/30">
                      <span className="text-[10px] text-slate-400 block">MATCHES BOQ</span>
                      <strong className="text-lg text-[#00E599]">
                        {syncPreview.summary.matchesBoqCount}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-cyan-500/30">
                      <span className="text-[10px] text-slate-400 block">UNCONFIGURED</span>
                      <strong className="text-lg text-cyan-300">
                        {syncPreview.summary.missingInRateMasterCount}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-amber-500/30">
                      <span className="text-[10px] text-slate-400 block">MANUAL OVERRIDES</span>
                      <strong className="text-lg text-amber-300">
                        {syncPreview.summary.manualOverrideCount}
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-[#040912] border border-rose-500/30">
                      <span className="text-[10px] text-slate-400 block">UNAVAILABLE IN SRC</span>
                      <strong className="text-lg text-rose-300">
                        {syncPreview.summary.unavailableInSourceCount}
                      </strong>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#040912] border border-white/10 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={populateMissing}
                          onChange={(e) => setPopulateMissing(e.target.checked)}
                          className="accent-[#00E599]"
                        />
                        <span>
                          Populate unconfigured BOQ items ({syncPreview.summary.missingInRateMasterCount})
                        </span>
                      </label>

                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">Effective From:</span>
                        <input
                          type="date"
                          value={effectiveDate}
                          onChange={(e) => setEffectiveDate(e.target.value)}
                          className="px-2.5 py-1 rounded bg-[#070E18] border border-white/15 font-mono text-white"
                        />
                      </div>
                    </div>

                    {selectedOverrides.length > 0 && (
                      <input
                        type="text"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Mandatory reason for overwriting manually approved rates (min 3 chars) *"
                        className="w-full px-3 py-2 rounded-lg bg-[#070E18] border border-amber-500/40 text-xs text-white"
                      />
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#040912]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#070E18] border-b border-white/10 font-mono text-[10px] uppercase text-slate-400">
                          <th className="py-2 px-3">Align Override</th>
                          <th className="py-2 px-3">BOQ S.No.</th>
                          <th className="py-2 px-3">Activity</th>
                          <th className="py-2 px-3">Unit</th>
                          <th className="py-2 px-3 text-right">Current Active Rate</th>
                          <th className="py-2 px-3 text-right">BOQ Master Rate</th>
                          <th className="py-2 px-3">Sync Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {syncPreview.items.map((item) => {
                          const isOverride = item.syncStatus === 'MANUAL_OVERRIDE_DIFF';
                          return (
                            <tr key={item.activityId} className="hover:bg-white/[0.02]">
                              <td className="py-2 px-3 text-center">
                                {isOverride ? (
                                  <input
                                    type="checkbox"
                                    checked={selectedOverrides.includes(item.activityId)}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setSelectedOverrides((prev) => [...prev, item.activityId]);
                                      } else {
                                        setSelectedOverrides((prev) =>
                                          prev.filter((id) => id !== item.activityId)
                                        );
                                      }
                                    }}
                                    className="accent-amber-400 cursor-pointer"
                                  />
                                ) : (
                                  <span className="text-slate-600">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono text-cyan-200">{item.boqSNo}</td>
                              <td className="py-2 px-3 font-semibold text-white">{item.shortName}</td>
                              <td className="py-2 px-3 font-mono text-slate-300">{item.unit}</td>
                              <td className="py-2 px-3 font-mono text-right text-slate-200">
                                {item.currentActiveRateInr !== null
                                  ? formatInr(item.currentActiveRateInr)
                                  : 'Not Configured'}
                              </td>
                              <td className="py-2 px-3 font-mono text-right text-[#00E599]">
                                {item.workbookRateInr !== null
                                  ? formatInr(item.workbookRateInr)
                                  : 'Unavailable'}
                              </td>
                              <td className="py-2 px-3 font-mono text-[10px]">
                                {item.syncStatus === 'MATCHES_BOQ' ? (
                                  <span className="text-[#00E599]">MATCHES BOQ</span>
                                ) : item.syncStatus === 'MISSING_IN_RATE_MASTER' ? (
                                  <span className="text-cyan-300">WILL POPULATE</span>
                                ) : item.syncStatus === 'MANUAL_OVERRIDE_DIFF' ? (
                                  <span className="text-amber-300">
                                    DIFFERS BY {formatInr(item.differenceInr || 0)}
                                  </span>
                                ) : (
                                  <span className="text-rose-300">UNAVAILABLE IN SOURCE</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </div>

            <div className="px-5 py-3.5 bg-[#040912] border-t border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplySync}
                disabled={
                  syncLoading ||
                  syncApplying ||
                  !syncPreview ||
                  ((!populateMissing || syncPreview.summary.missingInRateMasterCount === 0) &&
                    selectedOverrides.length === 0)
                }
                className="px-4 py-2 rounded-xl bg-[#00E599] hover:bg-[#00d18b] disabled:opacity-40 text-[#041410] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                {syncApplying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Synchronizing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Apply Confirmed BOQ Rate Sync</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <RateEditModal
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSaved={onRefresh}
      />
    </div>
  );
};
