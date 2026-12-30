import React, { useState } from 'react';
import { ActivityTypeCategory } from '../../../types/bfhl';
import { ChainageLogsTable } from './ChainageLogsTable';
import { BfhlDprView } from './BfhlDprView';
import { WhatsAppSummaryPanel } from './WhatsAppSummaryPanel';
import { WorkEntryDetailModal } from './WorkEntryDetailModal';
import { ClipboardList, FileSpreadsheet, MessageSquareText } from 'lucide-react';

interface GlobalFilterProps {
  startDate?: string;
  endDate?: string;
  activityType?: string;
  activityId?: string;
  side?: string;
  teamLeadId?: string;
}

interface ChainageLogsDprViewProps {
  appliedFilters: GlobalFilterProps;
  refreshNonce: number;
}

export const ChainageLogsDprView: React.FC<ChainageLogsDprViewProps> = ({
  appliedFilters,
  refreshNonce,
}) => {
  const [subTab, setSubTab] = useState<'REGISTER' | 'DPR' | 'WHATSAPP'>('REGISTER');
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      {/* Module 04 Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#070E18] border border-cyan-500/25 bfhl-no-print">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-300">
              /// 04/04
            </span>
            <h2 className="text-base sm:text-lg font-black text-white">
              MODULE 04 • Chainage Logs Register &amp; Daily Progress Report (DPR)
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Searchable chainage register, full photo/GPS/QC/audit detail drawer, Single-Day &amp; Overall DPR, and Excel/CSV/Print exports.
          </p>
        </div>

        {/* Sub-section Switcher */}
        <div className="flex flex-wrap sm:inline-flex items-center p-1 rounded-xl bg-[#040912] border border-white/10 gap-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('REGISTER')}
            className={`flex-1 sm:flex-none justify-center min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              subTab === 'REGISTER'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            <span>Chainage Logs Register</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('DPR')}
            className={`flex-1 sm:flex-none justify-center min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              subTab === 'DPR'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>Daily &amp; Overall DPR</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('WHATSAPP')}
            className={`flex-1 sm:flex-none justify-center min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              subTab === 'WHATSAPP'
                ? 'bg-[#00E599]/15 border border-[#00E599]/40 text-[#00E599]'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
            <span>WhatsApp Summary</span>
          </button>
        </div>
      </div>

      {/* Sub-section Body */}
      {subTab === 'REGISTER' ? (
        <ChainageLogsTable
          appliedFilters={appliedFilters}
          refreshNonce={refreshNonce}
          onSelectEntry={(id) => setSelectedEntryId(id)}
        />
      ) : subTab === 'DPR' ? (
        <BfhlDprView
          appliedFilters={appliedFilters}
          refreshNonce={refreshNonce}
          onSelectEntry={(id) => setSelectedEntryId(id)}
        />
      ) : (
        <WhatsAppSummaryPanel refreshNonce={refreshNonce} />
      )}

      {/* Full 7-Section Work Entry Detail Modal */}
      <WorkEntryDetailModal
        entryId={selectedEntryId}
        onClose={() => setSelectedEntryId(null)}
      />
    </div>
  );
};
