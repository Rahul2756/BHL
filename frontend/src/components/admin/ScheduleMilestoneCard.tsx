import React from 'react';
import { ProjectScheduleSummary } from '../../types/bfhl';
import { Calendar, Clock, Flag, Hourglass, Target } from 'lucide-react';

interface ScheduleMilestoneCardProps {
  schedule?: ProjectScheduleSummary | null;
}

export const ScheduleMilestoneCard: React.FC<ScheduleMilestoneCardProps> = ({ schedule }) => {
  const configured = Boolean(schedule?.isConfigured);

  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-[#060D17] border border-emerald-500/15 shadow-lg space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5 text-[#00E599]" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">Schedule Milestone Variance</h3>
            <p className="text-[11px] text-slate-400">Targets vs Actual Timeline</p>
          </div>
        </div>
        {!configured && (
          <span className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold uppercase">
            Schedule Dates Not Configured in Project Master
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-center">
        {/* Project Start */}
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <Flag className="w-4 h-4 text-[#00E599]" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Project Start</div>
            <div className="text-[10px] text-slate-400 mb-1.5">Planned work commencement</div>
            <span
              className={`inline-block px-3 py-1 rounded-full text-[11px] font-mono font-bold border ${
                schedule?.startDate
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-[#00E599]'
                  : 'bg-white/5 border-white/15 text-slate-400'
              }`}
            >
              {schedule?.startDate || 'Not Configured'}
            </span>
          </div>
        </div>

        {/* Target Completion */}
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <Target className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Target Completion</div>
            <div className="text-[10px] text-slate-400 mb-1.5">Contractual completion date</div>
            <span
              className={`inline-block px-3 py-1 rounded-full text-[11px] font-mono font-bold border ${
                schedule?.targetCompletionDate
                  ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                  : 'bg-white/5 border-white/15 text-slate-400'
              }`}
            >
              {schedule?.targetCompletionDate || 'Not Configured'}
            </span>
          </div>
        </div>

        {/* Days Elapsed */}
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <Clock className="w-4 h-4 text-[#00E599]" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Days Elapsed</div>
            <div className="text-[10px] text-slate-400 mb-1.5">Active construction window</div>
            <span
              className={`inline-block px-3 py-1 rounded-full text-[11px] font-mono font-bold border ${
                configured && typeof schedule?.daysElapsed === 'number'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-[#00E599]'
                  : 'bg-white/5 border-white/15 text-slate-400'
              }`}
            >
              {configured && typeof schedule?.daysElapsed === 'number'
                ? `${schedule.daysElapsed} days`
                : 'Not Configured'}
            </span>
          </div>
        </div>

        {/* Days Remaining */}
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <Hourglass className="w-4 h-4 text-emerald-300" />
          </div>
          <div>
            <div className="text-xs font-bold text-white">Days Remaining</div>
            <div className="text-[10px] text-slate-400 mb-1.5">To milestone finish</div>
            <span
              className={`inline-block px-3 py-1 rounded-full text-[11px] font-mono font-bold border ${
                configured && typeof schedule?.daysRemaining === 'number'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-white/5 border-white/15 text-slate-400'
              }`}
            >
              {configured && typeof schedule?.daysRemaining === 'number'
                ? `${schedule.daysRemaining} days`
                : 'Not Configured'}
            </span>
          </div>
        </div>

        {/* Elapsed Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`text-sm font-black font-mono ${
                configured ? 'text-[#00E599]' : 'text-slate-400'
              }`}
            >
              {configured && typeof schedule?.elapsedPercent === 'number'
                ? `${schedule.elapsedPercent.toFixed(1)}% Elapsed`
                : 'Not Configured'}
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            {configured &&
            typeof schedule?.daysElapsed === 'number' &&
            typeof schedule?.totalDays === 'number'
              ? `${schedule.daysElapsed} / ${schedule.totalDays} Days`
              : 'Configure start & target dates on BFHL project'}
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                configured ? 'bg-[#00E599]' : 'bg-slate-700/40'
              }`}
              style={{
                width:
                  configured && typeof schedule?.elapsedPercent === 'number'
                    ? `${Math.min(100, Math.max(0, schedule.elapsedPercent))}%`
                    : '0%',
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
