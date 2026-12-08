import React from 'react';
import { WorkEntryStatus } from '../../types/bfhl';

export const StatusBadge: React.FC<{ status: WorkEntryStatus }> = ({ status }) => {
  const styles: Record<WorkEntryStatus, string> = {
    PLANNED: 'bg-blue-50 text-blue-700 border-blue-200',
    PARTIALLY_COMPLETED: 'bg-amber-50 text-amber-800 border-amber-200',
    COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PENDING: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const labels: Record<WorkEntryStatus, string> = {
    PLANNED: 'Planned',
    PARTIALLY_COMPLETED: 'Partial',
    COMPLETED: 'Completed',
    PENDING: 'Pending',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[status] || styles.PLANNED}`}
    >
      {labels[status] || status}
    </span>
  );
};

export const PhotoStatusBadge: React.FC<{
  overallStatus?: 'COMPLETE' | 'PARTIAL' | 'MISSING';
  beforeCount?: number;
  afterCount?: number;
  beforeUnavailable?: boolean;
  afterUnavailable?: boolean;
}> = ({ overallStatus = 'MISSING', beforeCount = 0, afterCount = 0, beforeUnavailable, afterUnavailable }) => {
  if (overallStatus === 'COMPLETE') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        Photos OK ({beforeCount}{beforeUnavailable ? 'R' : ''} / {afterCount}{afterUnavailable ? 'R' : ''})
      </span>
    );
  }
  if (overallStatus === 'PARTIAL') {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        Before/After Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
      No Photos
    </span>
  );
};
