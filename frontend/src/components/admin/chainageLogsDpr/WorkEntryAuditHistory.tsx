import React from 'react';
import { ChainageLogDetailResponse } from '../../../types/bfhl';
import { History, Trash2 } from 'lucide-react';

interface WorkEntryAuditHistoryProps {
  auditHistory: ChainageLogDetailResponse['auditHistory'];
  basicInfo: ChainageLogDetailResponse['basicInfo'];
}

export const WorkEntryAuditHistory: React.FC<WorkEntryAuditHistoryProps> = ({
  auditHistory,
  basicInfo,
}) => {
  return (
    <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
          <History className="w-4 h-4 text-cyan-300" />
          G. Edit &amp; Archive Audit History ({auditHistory.length})
        </h4>
        <span className="text-[10px] font-mono text-slate-400">
          Edit Count: {basicInfo.editCount}
        </span>
      </div>

      {basicInfo.isDeleted && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs space-y-1">
          <div className="font-bold text-rose-300 flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" />
            Record Archived (Soft-Deleted)
          </div>
          <div className="text-rose-200">
            Archive Reason: <strong>{basicInfo.deletionReason || 'Not Provided'}</strong>
          </div>
          <div className="text-[10px] font-mono text-rose-300/80">
            Archived by {basicInfo.deletedBy?.fullName || 'User'} at{' '}
            {basicInfo.deletedAt ? new Date(basicInfo.deletedAt).toLocaleString() : 'N/A'}
          </div>
        </div>
      )}

      {auditHistory.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#040912] border border-dashed border-white/10 text-center text-xs font-mono text-slate-400">
          No edit or archive audit entries recorded for this work item.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {auditHistory.map((log) => (
            <div
              key={log._id}
              className="p-3 rounded-xl bg-[#040912] border border-white/10 space-y-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="text-white">{log.editorName}</strong>
                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[9px] font-mono uppercase text-cyan-300">
                    {log.editorRole}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {new Date(log.editedAt).toLocaleString()}
                </span>
              </div>

              <div className="text-amber-300 font-semibold text-xs">
                Reason: <span className="text-slate-200 font-normal">{log.editReason}</span>
              </div>

              <div className="space-y-1 font-mono text-[10px]">
                {log.changedFields.map((field) => (
                  <div
                    key={field}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 flex flex-wrap items-center gap-2"
                  >
                    <span className="text-cyan-300 font-bold">{field}:</span>
                    <span className="text-rose-300 line-through">
                      {JSON.stringify(log.previousValues?.[field] ?? null)}
                    </span>
                    <span className="text-slate-500">→</span>
                    <span className="text-[#00E599]">
                      {JSON.stringify(log.newValues?.[field] ?? null)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
