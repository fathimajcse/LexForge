import { History, Loader2, CheckCircle2, XCircle, Clock } from 'lucide-react';
import type { AnalysisRow } from '@/lib/types';

interface Props {
  analyses: AnalysisRow[];
  activeId: string | null;
  onSelect: (id: string) => void;
}

const statusBadge: Record<string, { icon: React.ReactNode; label: string; cls: string }> = {
  pending: {
    icon: <Clock className="h-3.5 w-3.5" aria-hidden />,
    label: 'Not started',
    cls: 'bg-navy-100 text-navy-700',
  },
  processing: {
    icon: <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />,
    label: 'Processing',
    cls: 'bg-blue-100 text-blue-800',
  },
  complete: {
    icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />,
    label: 'Complete',
    cls: 'bg-green-100 text-green-800',
  },
  error: {
    icon: <XCircle className="h-3.5 w-3.5" aria-hidden />,
    label: 'Failed',
    cls: 'bg-red-100 text-red-700',
  },
};

export default function AnalysisHistory({ analyses, activeId, onSelect }: Props) {
  if (analyses.length === 0) return null;
  return (
    <section aria-labelledby="history-heading">
      <h2 id="history-heading" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-navy-600">
        <History className="h-4 w-4" aria-hidden />
        Analysis history
      </h2>
      <ul className="mt-2 space-y-2">
        {analyses.map((a) => {
          const badge = statusBadge[a.status] ?? statusBadge.pending;
          return (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => onSelect(a.id)}
                aria-current={activeId === a.id ? 'true' : undefined}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  activeId === a.id
                    ? 'border-navy-700 bg-navy-50 ring-1 ring-navy-700'
                    : 'border-navy-100 bg-white hover:border-navy-300'
                }`}
              >
                <p className="line-clamp-2 text-sm font-medium text-navy-900">
                  {a.feature_description}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-navy-600">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${badge.cls}`}
                  >
                    {badge.icon}
                    {badge.label}
                  </span>
                  <span>{a.jurisdictions.length} jurisdictions</span>
                  <span>{new Date(a.created_at).toLocaleString()}</span>
                </p>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
