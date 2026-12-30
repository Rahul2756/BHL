import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  BfhlActivity,
  BfhlProject,
  DailyWorkEntry,
  PendingConfirmationItem,
  RfiRecord,
  WorkEntryAuditLog,
  WorkPhoto,
} from '../../types/bfhl';
import { formatChainagePlus, formatQty } from '../../utils/formatters';
import { DailyWorkEntryModal } from './DailyWorkEntryModal';
import { DeleteConfirmationModal } from './DeleteConfirmationModal';
import { PhotoLightboxModal } from './PhotoLightboxModal';
import { PhotoGpsMetadataBadge } from './PhotoGpsMetadataBadge';
import { RfiUploadModal } from './RfiUploadModal';
import { RfiDocumentViewerModal } from './RfiDocumentViewerModal';
import { RfiEditModal } from './RfiEditModal';
import { RfiManagementPanel } from './RfiManagementPanel';
import { COMPARISON_STATUS_META } from '../../utils/rfiComparison';
import { AuthenticatedImage } from '../common/AuthenticatedImage';
import {
  HardHat,
  PlusCircle,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Calendar,
  Layers,
  MapPin,
  Clock,
  Camera,
  Route,
  Edit3,
  Trash2,
  Maximize2,
  ArrowRight,
  Search,
  History,
  Info,
  Upload,
  FileText,
  Eye,
} from 'lucide-react';

interface TeamLeadPortalProps {
  project: BfhlProject | null;
  activities: BfhlActivity[];
  pendingConfirmations: PendingConfirmationItem[];
  businessDate: string;
}

export const TeamLeadPortal: React.FC<TeamLeadPortalProps> = ({
  project,
  activities,
  pendingConfirmations,
  businessDate,
}) => {
  const { user, logout, apiFetch } = useAuth();

  const [entries, setEntries] = useState<DailyWorkEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [sideFilter, setSideFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [activityTypeFilter, setActivityTypeFilter] = useState<string>('ALL');
  const [searchFilter, setSearchFilter] = useState<string>('');

  // Modal state
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [entryToEdit, setEntryToEdit] = useState<DailyWorkEntry | null>(null);
  const [prefillRfi, setPrefillRfi] = useState<RfiRecord | null>(null);
  const [modalInitialStep, setModalInitialStep] = useState<1 | 2 | undefined>(undefined);
  const [entryToDelete, setEntryToDelete] = useState<DailyWorkEntry | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // RFI Integration & Register State
  const [activeTab, setActiveTab] = useState<'SUBMISSIONS' | 'RFIS'>('SUBMISSIONS');
  const [rfis, setRfis] = useState<RfiRecord[]>([]);
  const [isLoadingRfis, setIsLoadingRfis] = useState(false);
  const [isRfiUploadOpen, setIsRfiUploadOpen] = useState(false);
  const [rfiTargetEntry, setRfiTargetEntry] = useState<DailyWorkEntry | null>(null);
  const [viewerRfi, setViewerRfi] = useState<RfiRecord | null>(null);
  const [editingRfi, setEditingRfi] = useState<RfiRecord | null>(null);

  // Expanded drawer details
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [entryPhotosMap, setEntryPhotosMap] = useState<
    Record<string, { photos: WorkPhoto[]; verification: any }>
  >({});
  const [entryAuditMap, setEntryAuditMap] = useState<Record<string, WorkEntryAuditLog[]>>({});
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  // Lightbox preview
  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    entryId: string;
    photos: WorkPhoto[];
    initialIndex: number;
  }>({
    isOpen: false,
    entryId: '',
    photos: [],
    initialIndex: 0,
  });

  const [showConfirmations, setShowConfirmations] = useState(false);

  const fetchMyEntries = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams({ limit: '50' });
    if (sideFilter !== 'ALL') params.set('side', sideFilter);
    if (dateFilter) params.set('workDate', dateFilter);
    if (activityTypeFilter !== 'ALL') params.set('activityType', activityTypeFilter);
    if (searchFilter.trim()) params.set('search', searchFilter.trim());

    try {
      const res = await apiFetch(`/api/work-entries?${params.toString()}`);
      const fetched = Array.isArray(res.data) ? res.data : [];
      setEntries(fetched);
    } catch (err: any) {
      setError(err?.message || 'Failed to load your daily work entries.');
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch, sideFilter, dateFilter, activityTypeFilter, searchFilter]);

  useEffect(() => {
    fetchMyEntries();
  }, [fetchMyEntries]);

  const fetchMyRfis = useCallback(async () => {
    setIsLoadingRfis(true);
    try {
      const res = await apiFetch('/api/rfis?limit=100');
      const fetched = Array.isArray(res.rfis) ? res.rfis : [];
      setRfis(fetched);
    } catch {
      // Keep submissions flow independent
    } finally {
      setIsLoadingRfis(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchMyRfis();
  }, [fetchMyRfis]);

  const loadExpandedDetails = useCallback(
    async (entryId: string, force = false) => {
      if (!force && entryPhotosMap[entryId]) return;
      setIsLoadingDetails(true);
      try {
        const [photoRes, auditRes] = await Promise.all([
          apiFetch(`/api/work-entries/${entryId}/photos`).catch(() => null),
          apiFetch(`/api/work-entries/${entryId}/audit-logs`).catch(() => null),
        ]);
        if (photoRes?.data) {
          setEntryPhotosMap((prev) => ({
            ...prev,
            [entryId]: {
              photos: photoRes.data.photos || [],
              verification: photoRes.data.verificationStatus,
            },
          }));
        }
        if (Array.isArray(auditRes?.data)) {
          setEntryAuditMap((prev) => ({
            ...prev,
            [entryId]: auditRes.data,
          }));
        }
      } finally {
        setIsLoadingDetails(false);
      }
    },
    [apiFetch, entryPhotosMap]
  );

  const toggleRowExpand = async (entryId: string) => {
    if (expandedEntryId === entryId) {
      setExpandedEntryId(null);
      return;
    }
    setExpandedEntryId(entryId);
    await loadExpandedDetails(entryId);
  };

  const handleOpenNewEntry = () => {
    setEntryToEdit(null);
    setPrefillRfi(null);
    setModalInitialStep(1);
    setIsEntryModalOpen(true);
  };

  const handleContinueFromRfi = (rfi: RfiRecord) => {
    setEntryToEdit(null);
    setPrefillRfi(rfi);
    setModalInitialStep(1);
    setIsEntryModalOpen(true);
  };

  const handleOpenEdit = (entry: DailyWorkEntry, step?: 1 | 2) => {
    setEntryToEdit(entry);
    setPrefillRfi(null);
    setModalInitialStep(step);
    setIsEntryModalOpen(true);
  };

  const handleOpenDelete = (entry: DailyWorkEntry) => {
    setEntryToDelete(entry);
    setIsDeleteModalOpen(true);
  };

  const resolveLinkedRfiRecord = async (rfiId: string): Promise<RfiRecord | null> => {
    const cached = rfis.find((r) => r._id === rfiId);
    if (cached) return cached;
    try {
      const res = await apiFetch(`/api/rfis/${rfiId}`);
      return res?.data || null;
    } catch {
      return null;
    }
  };

  const handleOpenUploadRfiForEntry = (entry: DailyWorkEntry) => {
    setRfiTargetEntry(entry);
    setIsRfiUploadOpen(true);
  };

  const handleViewLinkedRfi = async (rfiId: string) => {
    const rec = await resolveLinkedRfiRecord(rfiId);
    if (rec) setViewerRfi(rec);
  };

  const handleEditLinkedRfi = async (rfiId: string) => {
    const rec = await resolveLinkedRfiRecord(rfiId);
    if (rec) setEditingRfi(rec);
  };

  return (
    <div className="min-h-screen bg-[#030712] text-white font-sans flex flex-col">
      {/* Dedicated Dark Header matching Screenshot 1 */}
      <header className="w-full bg-[#050B16] border-b border-white/10 px-4 sm:px-8 py-4 sticky top-0 z-40 backdrop-blur-md shadow-xl">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="h-11 px-3 py-1 bg-[#0D1829] rounded-xl shadow-md border border-[#00E599]/30 flex items-center justify-center shrink-0">
              <span className="font-black text-sm tracking-wider text-[#00E599]">BFHL</span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#00E599]/15 border border-[#00E599]/30 text-[#00E599] text-[10px] font-bold uppercase tracking-wider">
                  <Route className="w-3 h-3" />
                  <span>Field Operations Portal</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
                  <Calendar className="w-3 h-3 text-[#00E599]" />
                  {businessDate}
                </span>
              </div>
              <h1 className="text-sm sm:text-base font-extrabold text-white leading-tight truncate">
                {project?.section || 'Baharampore–Farakka Section – NH-12'} (KM{' '}
                {formatChainagePlus(project?.corridor.startChainageM ?? 191700)} to KM{' '}
                {formatChainagePlus(project?.corridor.endChainageM ?? 292300)})
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center">
                <HardHat className="w-4 h-4 text-[#00E599]" />
              </div>
              <div className="flex flex-col text-left">
                <span className="font-bold text-white leading-none">
                  {user?.fullName || user?.username}
                </span>
                <span className="text-[10px] text-[#00E599] uppercase tracking-wider mt-0.5 font-bold">
                  Field Team Lead
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-xs font-bold transition-colors cursor-pointer"
              title="Sign Out of Portal"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-5">
        {/* Top Control Card matching Screenshot 1 */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#08101E] border border-white/10 shadow-lg">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <HardHat className="w-5 h-5 text-[#00E599]" />
              <span>Daily Progress Submissions</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Record daily work quantities and Before/After verification photos on your assigned BFHL NH-12 corridor section.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                fetchMyEntries();
                fetchMyRfis();
              }}
              disabled={isLoading || isLoadingRfis}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-colors cursor-pointer shrink-0"
              title="Refresh submissions & RFI list"
            >
              <RefreshCw
                className={`w-4 h-4 ${isLoading || isLoadingRfis ? 'animate-spin text-[#00E599]' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={handleOpenNewEntry}
              className="flex-1 sm:flex-none whitespace-nowrap min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] text-black font-extrabold text-xs uppercase tracking-wider transition-all shadow-lg shadow-[#00E599]/25 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>New Daily Work Entry</span>
            </button>
          </div>
        </div>

        {/* Workspace Tab Bar: Daily Progress Submissions | RFI Register */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[#08101E] border border-white/10 w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('SUBMISSIONS')}
            className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'SUBMISSIONS'
                ? 'bg-[#00E599] text-black shadow'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <HardHat className="w-4 h-4 shrink-0" />
            <span>Daily Progress Submissions ({entries.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('RFIS')}
            className={`flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'RFIS'
                ? 'bg-[#00E599] text-black shadow'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>RFI Register ({rfis.length})</span>
          </button>
        </div>

        {activeTab === 'RFIS' ? (
          <RfiManagementPanel
            rfis={rfis}
            isLoading={isLoadingRfis}
            activities={activities}
            onOpenUpload={() => {
              setRfiTargetEntry(null);
              setIsRfiUploadOpen(true);
            }}
            onViewDocument={(rfi) => setViewerRfi(rfi)}
            onEditRfi={(rfi) => setEditingRfi(rfi)}
            onContinueToWorkEntry={handleContinueFromRfi}
          />
        ) : (
          <>

        {/* Filter Bar matching Screenshot 1 */}
        <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300">
          <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px]">
            Filters:
          </span>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Side:</span>
            <select
              aria-label="Filter by Side"
              value={sideFilter}
              onChange={(e) => setSideFilter(e.target.value)}
              className="bg-[#0A1220] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00E599]"
            >
              <option value="ALL">All Sides</option>
              {(project?.confirmedSides || ['LHS', 'RHS']).map((s) => (
                <option key={s} value={s}>
                  {s === 'LHS' ? 'LHS (Left Hand Side)' : s === 'RHS' ? 'RHS (Right Hand Side)' : s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Work Date:</span>
            <input
              aria-label="Filter by Work Date"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-[#0A1220] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00E599]"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Type:</span>
            <select
              aria-label="Filter by Activity Type"
              value={activityTypeFilter}
              onChange={(e) => setActivityTypeFilter(e.target.value)}
              className="bg-[#0A1220] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00E599]"
            >
              <option value="ALL">All Types</option>
              <option value="Main">Main</option>
              <option value="Miscellaneous">Miscellaneous</option>
            </select>
          </div>

          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search activity or BOQ..."
              className="w-full bg-[#0A1220] border border-white/15 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00E599]"
            />
          </div>

          <div className="ml-auto text-slate-400 text-[11px] font-mono">
            Showing <strong>{entries.length}</strong> submitted {entries.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {/* Submissions Table (Desktop) & Responsive Cards (Mobile) */}
        <div className="rounded-2xl border border-white/10 bg-[#060D1A] overflow-hidden shadow-2xl">
          {isLoading ? (
            <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-[#00E599]" />
              <span className="text-xs font-mono">Loading your submitted BFHL work entries...</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="p-12 text-center text-slate-400 space-y-3">
              <HardHat className="w-10 h-10 mx-auto text-slate-600" />
              <p className="text-sm font-semibold text-slate-300">
                No daily work entries submitted yet
              </p>
              <p className="text-xs text-slate-500">
                Click &ldquo;+ New Daily Work Entry&rdquo; above to submit today&rsquo;s highway progress.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#0B1424] text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-3">Date &amp; RFI / WBS Reference</th>
                      <th className="py-3 px-3">Activity</th>
                      <th className="py-3 px-3">Carriageway</th>
                      <th className="py-3 px-3">Chainage Range</th>
                      <th className="py-3 px-3">Achieved Qty</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-200">
                    {entries.map((entry) => {
                      const isExpanded = expandedEntryId === entry._id;
                      const isPhotoVerified = entry.photoSummary?.overallStatus === 'COMPLETE';
                      const photosData = entryPhotosMap[entry._id];
                      const audits = entryAuditMap[entry._id] || [];

                      return (
                        <React.Fragment key={entry._id}>
                          <tr className="hover:bg-white/[0.02] transition-colors">
                            <td className="py-3 px-3 font-mono font-bold text-white whitespace-nowrap">
                              <span className="flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                {entry.workDate}
                              </span>
                              <div className="mt-1 pl-5 flex flex-wrap items-center gap-1">
                                {entry.rfiId && (entry.rfiSummary || entry.rfiNumber) ? (
                                  <button
                                    type="button"
                                    onClick={() => handleViewLinkedRfi(entry.rfiId!)}
                                    title="Open linked RFI / WBS Reference details"
                                    className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-mono font-bold text-[10px] cursor-pointer transition-colors inline-flex items-center gap-1"
                                  >
                                    <FileText className="w-2.5 h-2.5 shrink-0" />
                                    <span>
                                      RFI / WBS: {entry.rfiSummary?.rfiWbsReference || entry.rfiSummary?.rfiNumber || entry.rfiNumber}
                                    </span>
                                  </button>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 font-normal text-[10px]">
                                    RFI Pending
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 font-semibold text-white">
                              <span className="flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-[#00E599] shrink-0" />
                                <span>{entry.activityShortName}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono block pl-5">
                                {entry.activityType} • BOQ {entry.boqSNo}
                              </span>
                              <div className="pl-5 mt-1 flex flex-wrap items-center gap-1">
                                {entry.rfiSummary?.status && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono font-semibold text-[9px]">
                                    {entry.rfiSummary.status.replace(/_/g, ' ')}
                                  </span>
                                )}
                                {entry.rfiSummary?.comparisonStatus &&
                                  entry.rfiSummary.comparisonStatus !== 'NOT_APPLICABLE' && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded border font-bold text-[9px] ${
                                        COMPARISON_STATUS_META[entry.rfiSummary.comparisonStatus]
                                          .badgeClass
                                      }`}
                                    >
                                      {COMPARISON_STATUS_META[entry.rfiSummary.comparisonStatus].label}
                                    </span>
                                  )}
                              </div>
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] font-mono font-bold">
                                {entry.side} &bull; {entry.lane}
                              </span>
                            </td>

                            <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                                KM {formatChainagePlus(entry.fromChainageM)} →{' '}
                                {formatChainagePlus(entry.toChainageM)}
                                <span className="text-[10px] text-slate-500 ml-1">
                                  ({entry.lengthM}m)
                                </span>
                              </span>
                            </td>

                            <td className="py-3 px-3 font-mono font-bold text-white whitespace-nowrap">
                              {entry.status === 'PLANNED' || entry.entryStage === 'BEFORE' ? (
                                <div>
                                  <span className="text-blue-300 font-sans text-xs font-semibold">
                                    {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
                                  </span>
                                  <span className="text-[10px] text-blue-400 block font-normal font-sans">
                                    Planned (Pending Actual)
                                  </span>
                                </div>
                              ) : entry.status === 'PARTIALLY_COMPLETED' ? (
                                <div>
                                  <span className="text-amber-300 font-sans text-xs font-semibold">
                                    {formatQty(entry.actualAchievedQty ?? 0, entry.unit)} /{' '}
                                    {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
                                  </span>
                                  <span className="text-[10px] text-amber-400 block font-normal font-sans">
                                    Pending: {formatQty(entry.pendingQty, entry.unit)} {entry.unit} (
                                    {entry.achievementPercent ?? 0}%)
                                  </span>
                                </div>
                              ) : (
                                <div>
                                  <span className="text-emerald-300 font-sans text-xs font-semibold">
                                    {formatQty(entry.actualAchievedQty ?? 0, entry.unit)} {entry.unit}
                                  </span>
                                  <span className="text-[10px] text-emerald-400 block font-normal font-sans">
                                    100% Completed
                                  </span>
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              {entry.status === 'PLANNED' || entry.entryStage === 'BEFORE' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/35 text-blue-300 font-bold text-[10px]">
                                  <Clock className="w-3 h-3 text-blue-400" />
                                  <span>PLANNED</span>
                                </span>
                              ) : entry.status === 'PARTIALLY_COMPLETED' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-[10px]">
                                  <AlertTriangle className="w-3 h-3 text-amber-400" />
                                  <span>PARTIAL ({entry.achievementPercent ?? 0}%)</span>
                                </span>
                              ) : isPhotoVerified ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[10px]">
                                  <CheckCircle2 className="w-3 h-3 text-[#00E599]" />
                                  <span>COMPLETED</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold text-[10px]">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  <span>COMPLETED</span>
                                </span>
                              )}
                              {(entry.photoSummary?.gpsOutOfRangeTestingCount ?? 0) > 0 && (
                                <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 font-mono font-bold text-[9px] block w-fit">
                                  OUTSIDE WORK LOCATION (UNVERIFIED)
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3 text-right">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleRowExpand(entry._id)}
                                  className="px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <span>Photos &amp; Details</span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3 text-[#00E599]" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3 text-slate-400" />
                                  )}
                                </button>

                                {entry.status === 'PLANNED' ||
                                entry.entryStage === 'BEFORE' ||
                                entry.status === 'PARTIALLY_COMPLETED' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(entry, 2)}
                                    className="px-2 py-1.5 rounded-lg bg-gradient-to-r from-[#00E599]/20 to-[#00B377]/20 hover:from-[#00E599]/30 hover:to-[#00B377]/30 text-[#00E599] border border-[#00E599]/40 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <ArrowRight className="w-3 h-3" />
                                    <span>Evening Actual →</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(entry, 2)}
                                    className="px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>Edit Entry</span>
                                  </button>
                                )}

                                {entry.rfiId ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleViewLinkedRfi(entry.rfiId!)}
                                      className="px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                      title="View Linked RFI Document"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>View RFI</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEditLinkedRfi(entry.rfiId!)}
                                      className="px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                      title="Edit Linked RFI Details"
                                    >
                                      <FileText className="w-3 h-3" />
                                      <span>Edit RFI</span>
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenUploadRfiForEntry(entry)}
                                    className="px-2 py-1.5 rounded-lg bg-[#0B162B] hover:bg-[#122444] text-[#00E599] border border-[#00E599]/40 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                    title="Upload RFI for this submission"
                                  >
                                    <Upload className="w-3 h-3" />
                                    <span>Upload RFI</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenDelete(entry)}
                                  className="px-2 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                                  title="Archive Entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Inline Expanded Drawer matching Screenshot 2 */}
                          {isExpanded && (
                            <tr className="bg-[#050A14] border-b border-white/10">
                              <td colSpan={7} className="p-5 sm:p-6 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-white/5 border border-white/5 text-xs text-slate-300">
                                  <div className="space-y-1">
                                    <span className="text-[10px] uppercase text-blue-400 font-bold block">
                                      📋 Morning Planned Execution:
                                    </span>
                                    <span className="font-mono text-white block">
                                      Ch. {formatChainagePlus(entry.plannedFromChainageM)} →{' '}
                                      {formatChainagePlus(entry.plannedToChainageM)} (
                                      {entry.plannedLengthM}m)
                                    </span>
                                    <span className="text-[11px] text-slate-400 block font-mono">
                                      {entry.plannedWidthM ? `Width: ${entry.plannedWidthM}m | ` : ''}
                                      {entry.plannedDepthM
                                        ? `Depth: ${entry.plannedDepthM}m | `
                                        : ''}
                                      Plan:{' '}
                                      <strong className="text-white">
                                        {formatQty(entry.plannedQty, entry.unit)} {entry.unit}
                                      </strong>
                                    </span>
                                    {entry.plannedRemarks && (
                                      <span className="italic text-[11px] text-slate-400 block">
                                        Plan Note: {entry.plannedRemarks}
                                      </span>
                                    )}
                                  </div>

                                  <div className="space-y-1">
                                    <span className="text-[10px] uppercase text-[#00E599] font-bold block">
                                      ⚡ Evening Actual Execution:
                                    </span>
                                    <span className="font-mono text-white block">
                                      {entry.actualFromChainageM
                                        ? `Ch. ${formatChainagePlus(
                                            entry.actualFromChainageM
                                          )} → ${formatChainagePlus(entry.actualToChainageM)} (${
                                            entry.actualLengthM
                                          }m)`
                                        : 'Not yet recorded (Pending evening survey)'}
                                    </span>
                                    <span className="text-[11px] text-slate-400 block font-mono">
                                      Achieved:{' '}
                                      <strong className="text-[#00E599]">
                                        {formatQty(entry.actualAchievedQty ?? 0, entry.unit)}{' '}
                                        {entry.unit}
                                      </strong>
                                    </span>
                                    {entry.actualRemarks && (
                                      <span className="italic text-[11px] text-slate-400 block">
                                        Field Note: {entry.actualRemarks}
                                      </span>
                                    )}
                                  </div>

                                  <div className="space-y-1">
                                    <span className="text-[10px] uppercase text-amber-400 font-bold block">
                                      📊 Planned vs Actual Balance:
                                    </span>
                                    <div className="flex items-center justify-between text-xs font-mono">
                                      <span className="text-slate-400">Pending Qty:</span>
                                      <span className="font-bold text-amber-300">
                                        {formatQty(entry.pendingQty, entry.unit)} {entry.unit}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs font-mono">
                                      <span className="text-slate-400">Achievement:</span>
                                      <span className="font-bold text-emerald-400">
                                        {entry.achievementPercent ?? 0}%
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs font-mono">
                                      <span className="text-slate-400">Status:</span>
                                      <span className="font-bold text-white">{entry.status}</span>
                                    </div>
                                  </div>
                                </div>

                                {audits.length > 0 && (
                                  <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5 text-xs">
                                    <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                                      <History className="w-3.5 h-3.5" />
                                      <span>Audit History ({audits.length})</span>
                                    </div>
                                    {audits.slice(0, 3).map((a) => (
                                      <div key={a._id} className="text-[11px] text-slate-300 font-mono">
                                        {new Date(a.editedAt).toLocaleString()} • {a.editorName}:{' '}
                                        <span className="text-amber-300">{a.editReason}</span> (
                                        {a.changedFields.join(', ')})
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Site Verification Photos & Official Reasons */}
                                <div>
                                  <h4 className="text-xs font-bold text-white flex items-center gap-1.5 mb-3">
                                    <Camera className="w-3.5 h-3.5 text-[#00E599]" />
                                    <span>Site Verification Photos &amp; Official Reasons</span>
                                  </h4>

                                  {isLoadingDetails ? (
                                    <div className="p-6 text-center text-slate-400 flex items-center justify-center gap-2 text-xs">
                                      <RefreshCw className="w-4 h-4 animate-spin text-[#00E599]" />
                                      <span>Loading photo records...</span>
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                      {(['BEFORE', 'AFTER'] as const).map((stageKey) => {
                                        const stageList =
                                          photosData?.photos.filter((p) => p.photoType === stageKey) ||
                                          [];
                                        const uploaded = stageList.filter(
                                          (p) => p.uploadStatus === 'UPLOADED'
                                        );
                                        return (
                                          <div
                                            key={stageKey}
                                            className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-2"
                                          >
                                            <div className="flex items-center justify-between text-xs">
                                              <span
                                                className={`font-bold ${
                                                  stageKey === 'BEFORE'
                                                    ? 'text-emerald-400'
                                                    : 'text-cyan-400'
                                                }`}
                                              >
                                                {stageKey} WORK
                                              </span>
                                              <span className="text-[11px] text-slate-400">
                                                {stageList.length} records
                                              </span>
                                            </div>

                                            <div className="flex flex-wrap gap-3 pt-1">
                                              {stageList.map((photo) =>
                                                photo.uploadStatus === 'NOT_AVAILABLE' ? (
                                                  <div
                                                    key={photo._id}
                                                    className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs w-full"
                                                  >
                                                    <div className="font-bold">
                                                      Photo Marked Unavailable:
                                                    </div>
                                                    <div className="italic text-[11px]">
                                                      {photo.unavailableReason}
                                                    </div>
                                                  </div>
                                                ) : (
                                                  <div key={photo._id} className="flex flex-col w-60">
                                                    <div
                                                      onClick={() => {
                                                        const idx = uploaded.findIndex(
                                                          (p) => p._id === photo._id
                                                        );
                                                        setLightboxState({
                                                          isOpen: true,
                                                          entryId: entry._id,
                                                          photos: uploaded,
                                                          initialIndex: idx >= 0 ? idx : 0,
                                                        });
                                                      }}
                                                      className="w-full h-32 rounded-lg overflow-hidden border border-white/15 hover:border-[#00E599]/60 bg-black relative group cursor-pointer shadow-md"
                                                    >
                                                      <AuthenticatedImage
                                                        src={photo.url || ''}
                                                        alt={photo.originalFileName || stageKey}
                                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                      />
                                                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1 text-white text-[10px] font-semibold">
                                                        <Maximize2 className="w-3.5 h-3.5 text-[#00E599]" />
                                                        <span>View</span>
                                                      </div>
                                                    </div>
                                                    <PhotoGpsMetadataBadge
                                                      gpsLocation={photo.gpsLocation}
                                                      gpsVerification={photo.gpsVerification}
                                                      compact
                                                      alignRight
                                                    />
                                                  </div>
                                                )
                                              )}
                                              {stageList.length === 0 && (
                                                <span className="text-xs text-slate-500 italic">
                                                  No {stageKey.toLowerCase()} photos uploaded
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Responsive Cards */}
              <div className="lg:hidden divide-y divide-white/10">
                {entries.map((entry) => {
                  const isExpanded = expandedEntryId === entry._id;
                  const photosData = entryPhotosMap[entry._id];
                  return (
                    <div key={entry._id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-mono text-slate-400">{entry.workDate}</div>
                          <div className="text-sm font-bold text-white">{entry.activityShortName}</div>
                          <div className="text-[11px] font-mono text-cyan-300">
                            {entry.side} • {entry.lane} • KM {formatChainagePlus(entry.fromChainageM)} →{' '}
                            {formatChainagePlus(entry.toChainageM)}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {entry.rfiId && (entry.rfiSummary || entry.rfiNumber) ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleViewLinkedRfi(entry.rfiId!)}
                                  className="px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-mono font-bold text-[9px] cursor-pointer"
                                >
                                  RFI / WBS: {entry.rfiSummary?.rfiWbsReference || entry.rfiSummary?.rfiNumber || entry.rfiNumber}
                                </button>
                                {entry.rfiSummary?.comparisonStatus &&
                                  entry.rfiSummary.comparisonStatus !== 'NOT_APPLICABLE' && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded border font-bold text-[9px] ${
                                        COMPARISON_STATUS_META[entry.rfiSummary.comparisonStatus]
                                          .badgeClass
                                      }`}
                                    >
                                      {COMPARISON_STATUS_META[entry.rfiSummary.comparisonStatus].label}
                                    </span>
                                  )}
                              </>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 text-[9px]">
                                RFI Pending
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            entry.status === 'COMPLETED'
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                              : entry.status === 'PARTIALLY_COMPLETED'
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                              : 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                          }`}
                        >
                          {entry.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono bg-white/5 p-2.5 rounded-xl">
                        <span>
                          Plan: <strong>{formatQty(entry.plannedQty, entry.unit)}</strong> {entry.unit}
                        </span>
                        <span className="text-[#00E599]">
                          Actual: <strong>{formatQty(entry.actualAchievedQty ?? 0, entry.unit)}</strong>{' '}
                          {entry.unit}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => toggleRowExpand(entry._id)}
                          className="flex-1 min-h-[44px] whitespace-nowrap py-2 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
                        >
                          {isExpanded ? 'Hide Details' : 'Photos & Details'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(entry, 2)}
                          className="flex-1 min-h-[44px] whitespace-nowrap py-2 px-3 rounded-xl bg-[#00E599] text-black text-xs font-bold cursor-pointer"
                        >
                          {entry.status === 'COMPLETED' ? 'Edit Entry' : 'Evening Actual →'}
                        </button>
                        {entry.rfiId ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleViewLinkedRfi(entry.rfiId!)}
                              className="min-h-[44px] whitespace-nowrap py-2 px-3 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View RFI</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditLinkedRfi(entry.rfiId!)}
                              className="min-h-[44px] whitespace-nowrap py-2 px-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Edit RFI</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenUploadRfiForEntry(entry)}
                            className="min-h-[44px] whitespace-nowrap py-2 px-3 rounded-xl bg-[#0B162B] border border-[#00E599]/40 text-[#00E599] text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload RFI</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenDelete(entry)}
                          aria-label="Archive Work Entry"
                          className="min-h-[44px] min-w-[44px] py-2 px-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {isExpanded && photosData && (
                        <div className="pt-2 space-y-2 text-xs">
                          <div className="text-slate-400 font-mono">
                            Pending: {formatQty(entry.pendingQty, entry.unit)} {entry.unit} (
                            {entry.achievementPercent ?? 0}%)
                          </div>
                          {photosData.photos.map((p) =>
                            p.uploadStatus === 'NOT_AVAILABLE' ? (
                              <div key={p._id} className="p-2 rounded bg-amber-500/10 text-amber-300">
                                {p.photoType} Unavailable: {p.unavailableReason}
                              </div>
                            ) : (
                              <div key={p._id} className="space-y-1">
                                <AuthenticatedImage
                                  src={p.url || ''}
                                  alt={p.photoType}
                                  className="w-full h-36 object-cover rounded-lg"
                                />
                                <PhotoGpsMetadataBadge
                                  gpsLocation={p.gpsLocation}
                                  gpsVerification={p.gpsVerification}
                                  compact
                                />
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
          </>
        )}

        {/* Collapsible BFHL Pending Confirmations Info Bar */}
        {pendingConfirmations.length > 0 && (
          <div className="rounded-xl bg-[#08101E] border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowConfirmations((p) => !p)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
            >
              <span className="flex items-center gap-2 font-semibold">
                <Info className="w-4 h-4 text-amber-400" />
                BFHL Project Configuration &amp; Pending Confirmations ({pendingConfirmations.length})
              </span>
              {showConfirmations ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showConfirmations && (
              <div className="p-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {pendingConfirmations.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1">
                    <div className="font-bold text-amber-300">{c.title}</div>
                    <div className="text-slate-300">{c.description}</div>
                    <div className="text-[11px] text-slate-400">{c.currentBehavior}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <PhotoLightboxModal
        isOpen={lightboxState.isOpen}
        onClose={() => setLightboxState((prev) => ({ ...prev, isOpen: false }))}
        entryId={lightboxState.entryId}
        photos={lightboxState.photos}
        initialIndex={lightboxState.initialIndex}
      />

      <DeleteConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setEntryToDelete(null);
        }}
        entry={entryToDelete}
        onDeleted={fetchMyEntries}
      />

      <DailyWorkEntryModal
        isOpen={isEntryModalOpen}
        onClose={() => {
          setIsEntryModalOpen(false);
          setEntryToEdit(null);
          setPrefillRfi(null);
          setModalInitialStep(undefined);
        }}
        project={project}
        activities={activities}
        entryToEdit={entryToEdit}
        prefillFromRfi={prefillRfi}
        initialStep={modalInitialStep}
        onEntryCreatedOrUpdated={() => {
          fetchMyEntries();
          fetchMyRfis();
          if (expandedEntryId) {
            loadExpandedDetails(expandedEntryId, true);
          }
        }}
      />

      <RfiUploadModal
        isOpen={isRfiUploadOpen}
        onClose={() => {
          setIsRfiUploadOpen(false);
          setRfiTargetEntry(null);
        }}
        project={project}
        activities={activities}
        targetWorkEntry={rfiTargetEntry}
        existingRfis={rfis}
        onRfiSubmitted={() => {
          fetchMyEntries();
          fetchMyRfis();
        }}
      />

      <RfiDocumentViewerModal
        isOpen={Boolean(viewerRfi)}
        rfi={viewerRfi}
        onClose={() => setViewerRfi(null)}
      />

      <RfiEditModal
        isOpen={Boolean(editingRfi)}
        rfi={editingRfi}
        project={project}
        activities={activities}
        onClose={() => setEditingRfi(null)}
        onUpdated={() => {
          fetchMyEntries();
          fetchMyRfis();
        }}
        onContinueToWorkEntry={handleContinueFromRfi}
      />
    </div>
  );
};
