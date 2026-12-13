import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-2 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2' : 'px-4 py-2'
        }`}
      >
        <Download size={14} strokeWidth={1.85} />
        Install DAB UP App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 px-4 py-2 text-xs font-semibold text-zinc-900 dark:text-white whitespace-nowrap shrink-0 transition-colors"
        >
          <Smartphone size={14} strokeWidth={1.85} />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-3xl glass-elevated p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-2xl text-zinc-950 dark:text-white">Install on iPhone / iPad</h3>
                <button type="button" onClick={() => setShowIOSGuide(false)} className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white">
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
              <p className="text-xs text-zinc-600 dark:text-[#A1A1AA] leading-relaxed">
                1. Tap the <strong className="text-zinc-950 dark:text-white">Share</strong> icon in Safari.<br />
                2. Scroll down and tap <strong className="text-zinc-950 dark:text-white">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
