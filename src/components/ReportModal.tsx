import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Flag, Loader2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ReportTargetType } from '../shared/types';
import { EASE_SMOOTH, MagneticButton } from './MotionPrimitives';

interface ReportModalProps {
  targetType: ReportTargetType;
  targetId: string;
  label: string;
  onClose: () => void;
  onSubmitted: () => void;
}

const QUICK_REASONS = [
  'Spam or misleading content',
  'Harassment or hate speech',
  'Impersonation or fake account',
  'Inappropriate or unsafe media',
];

export const ReportModal: React.FC<ReportModalProps> = ({
  targetType,
  targetId,
  label,
  onClose,
  onSubmitted,
}) => {
  const [reason, setReason] = useState(QUICK_REASONS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reason.trim().length < 4) {
      setError('Please describe the reason.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reason: reason.trim(),
        }),
      });
      onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: EASE_SMOOTH }}
        className="w-full max-w-md rounded-3xl glass-elevated p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag size={17} strokeWidth={1.85} className="text-amber-500 dark:text-amber-400" />
            <h2 id="report-modal-title" className="font-editorial text-2xl text-zinc-950 dark:text-white leading-none">
              Report {label}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close report modal"
            onClick={onClose}
            className="p-1 text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            <X size={18} strokeWidth={1.85} />
          </button>
        </div>

        {error && (
          <p className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            {QUICK_REASONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setReason(opt)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs transition-colors ${
                  reason === opt
                    ? 'bg-[#D6F51B]/20 dark:bg-[#D6F51B]/15 border-[#8FA600]/70 dark:border-[#D6F51B]/60 text-zinc-950 dark:text-white font-medium'
                    : 'bg-zinc-100 dark:bg-[#121216] border-black/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:border-[#8FA600]/45 dark:hover:border-[#D6F51B]/45'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="report-details" className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">
              Details
            </label>
            <textarea
              id="report-details"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B] resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              Cancel
            </button>
            <MagneticButton
              type="submit"
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
            >
              {submitting && <Loader2 size={13} className="animate-spin" />}
              Submit Report
            </MagneticButton>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};
