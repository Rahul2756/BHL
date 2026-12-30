import React from 'react';
import { ChainageLogDetailResponse } from '../../../types/bfhl';
import { AuthenticatedImage } from '../../common/AuthenticatedImage';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock } from 'lucide-react';

interface WorkEntryChecklistDetailsProps {
  checklistDetails: ChainageLogDetailResponse['checklistDetails'];
}

export const WorkEntryChecklistDetails: React.FC<WorkEntryChecklistDetailsProps> = ({
  checklistDetails,
}) => {
  const sub = checklistDetails.submittedChecklist;

  return (
    <div className="p-4 rounded-2xl bg-[#070E18] border border-white/10 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-cyan-300" />
          <h4 className="text-xs font-black uppercase tracking-wider text-white">
            F. Quality Inspection Checklist
          </h4>
          {checklistDetails.templateKey && (
            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
              {checklistDetails.templateKey}
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-bold ${
            checklistDetails.status === 'VERIFIED'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
              : checklistDetails.status === 'PENDING'
              ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
              : 'bg-white/5 border-white/10 text-slate-400'
          }`}
        >
          {checklistDetails.status === 'VERIFIED' && <CheckCircle2 className="w-3 h-3" />}
          {checklistDetails.status === 'PENDING' && <Clock className="w-3 h-3" />}
          {checklistDetails.status === 'NOT_REQUIRED'
            ? 'Not Required for Activity'
            : checklistDetails.status}
        </span>
      </div>

      {checklistDetails.requiresQARecheck && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            {checklistDetails.qaRecheckNotice ||
              'Work entry updated after checklist submission — QA Recheck Required.'}
          </span>
        </div>
      )}

      {!sub ? (
        <div className="p-4 rounded-xl bg-[#040912] border border-dashed border-white/10 text-center text-xs font-mono text-slate-400">
          {checklistDetails.required
            ? `Checklist (${checklistDetails.templateKey}) has not been submitted yet.`
            : 'No quality inspection checklist is configured or submitted for this activity.'}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300 p-2.5 rounded-xl bg-[#040912] border border-white/10">
            <span>
              Type: <strong className="text-white">{sub.checklistType}</strong> • Status:{' '}
              <strong className={sub.isCompleted ? 'text-[#00E599]' : 'text-amber-300'}>
                {sub.isCompleted ? 'COMPLETED' : 'INCOMPLETE'}
              </strong>
            </span>
            <span>
              Submitted by <strong className="text-white">{sub.submittedByName}</strong> on{' '}
              {new Date(sub.submittedAt).toLocaleString()}
            </span>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {sub.items.map((item) => {
              const badgeCls =
                item.status === 'YES'
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-[#00E599]'
                  : item.status === 'NO'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : 'bg-amber-500/15 border-amber-500/35 text-amber-300';

              return (
                <div
                  key={item.itemCode}
                  className="p-3 rounded-xl bg-[#040912] border border-white/10 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono text-cyan-300 uppercase">
                        {item.section} • #{item.itemCode}
                        {item.clauseReference ? ` (${item.clauseReference})` : ''}
                      </span>
                      <div className="text-white font-medium mt-0.5">{item.questionText}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${badgeCls}`}
                    >
                      {item.status}
                    </span>
                  </div>
                  {item.remarks && (
                    <div className="text-[11px] text-slate-400 font-mono">
                      Remarks: <span className="text-slate-200">{item.remarks}</span>
                    </div>
                  )}
                  {item.photos && item.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {item.photos.map((ph, idx) => (
                        <div
                          key={ph._id || idx}
                          className="w-20 h-14 rounded-lg overflow-hidden border border-white/15 bg-slate-900"
                        >
                          <AuthenticatedImage
                            src={ph.url}
                            alt={`Checklist item ${item.itemCode} photo`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
