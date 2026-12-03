import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
  Share,
  PlusSquare,
  X,
} from 'lucide-react';
import { TesterId } from '../types.ts';
import { usePushNotifications } from '../hooks/usePushNotifications.ts';

interface PushNotificationsButtonProps {
  uid: string;
  testerId: TesterId;
  selectedDay: number;
}

export const PushNotificationsButton: React.FC<PushNotificationsButtonProps> = ({
  uid,
  testerId,
  selectedDay,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const {
    isSupported,
    isVapidConfigured,
    needsIOSInstall,
    permission,
    isSubscribed,
    isBusy,
    error,
    statusMessage,
    clearMessages,
    subscribe,
    unsubscribe,
    sendTestNotification,
  } = usePushNotifications(uid, testerId);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleOpen = () => {
    clearMessages();
    setIsOpen(true);
  };

  const buttonTitle = isSubscribed
    ? 'Pushnotiser är aktiverade på den här enheten'
    : permission === 'denied'
    ? 'Pushnotiser är blockerade i webbläsaren'
    : 'Aktivera pushnotiser';

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title={buttonTitle}
        aria-label={buttonTitle}
        className={`relative flex items-center justify-center rounded-xl p-2 text-xs sm:text-sm font-medium border transition-all shadow-sm shrink-0 ${
          isSubscribed
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25 hover:border-amber-400/60'
            : 'bg-slate-900/90 text-slate-300 border-slate-700/80 hover:border-amber-500/50 hover:text-amber-300 hover:bg-slate-800'
        }`}
      >
        {isSubscribed ? (
          <BellRing className="w-4 h-4" />
        ) : permission === 'denied' ? (
          <BellOff className="w-4 h-4 text-slate-400" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        {isSubscribed && (
          <span
            className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-400"
            aria-hidden="true"
          />
        )}
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
            onClick={() => setIsOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="push-dialog-title"
          >
            <div
              className="relative w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl bg-[#14201c] p-6 border border-amber-950/60 shadow-2xl text-slate-200 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              aria-label="Stäng"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-4 pr-6">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl border shrink-0 ${
                  isSubscribed
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-slate-900 text-slate-300 border-slate-700/80'
                }`}
              >
                {isSubscribed ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
              </div>
              <div>
                <h2 id="push-dialog-title" className="text-lg font-bold text-white font-cinzel">
                  Pushnotiser
                </h2>
                <p className="text-xs text-slate-400">
                  {isSubscribed ? 'Aktiverat på den här enheten' : 'Avstängt på den här enheten'}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-300 mb-5 leading-relaxed">
              Få en spoilerfri notis första gången någon annan i gruppen sätter sitt betyg för en
              lucka – även när appen är stängd.
            </p>

            {needsIOSInstall ? (
              <div className="rounded-2xl bg-slate-900/80 border border-amber-500/30 p-4 mb-5">
                <p className="text-xs font-semibold text-amber-300 mb-3">
                  Kräver installerad app på iPhone / iPad
                </p>
                <ol className="space-y-2.5 text-xs text-slate-300">
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-300">
                      1
                    </span>
                    <span className="leading-relaxed">
                      Tryck på{' '}
                      <strong className="text-white inline-flex items-center gap-1">
                        Dela <Share className="w-3 h-3 text-amber-400 inline" />
                      </strong>{' '}
                      i Safari och välj{' '}
                      <strong className="text-white inline-flex items-center gap-1">
                        Lägg till på hemskärmen <PlusSquare className="w-3 h-3 text-amber-400 inline" />
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-300">
                      2
                    </span>
                    <span className="leading-relaxed">
                      Öppna sedan <strong className="text-white">Julölskalendern</strong> från
                      hemskärmen och slå på notiser här igen.
                    </span>
                  </li>
                </ol>
              </div>
            ) : !isSupported ? (
              <div className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-4 mb-5 text-xs text-slate-300 leading-relaxed">
                Den här webbläsaren stödjer inte pushnotiser. Prova i Chrome, Edge, Firefox eller
                Safari (installerad på hemskärmen i iOS 16.4+).
              </div>
            ) : !isVapidConfigured ? (
              <div className="rounded-2xl bg-slate-900/80 border border-amber-500/30 p-4 mb-5 text-xs text-slate-300 leading-relaxed">
                Pushnotiser behöver kopplas ihop med VAPID-nycklar i Vercels miljövariabler
                (<code className="text-amber-300">VITE_VAPID_PUBLIC_KEY</code>,{' '}
                <code className="text-amber-300">VAPID_PRIVATE_KEY</code>) innan de kan aktiveras.
              </div>
            ) : permission === 'denied' ? (
              <div className="rounded-2xl bg-red-950/40 border border-red-500/30 p-4 mb-5 text-xs text-red-200 leading-relaxed">
                Notiser är blockerade för den här sidan. Öppna webbläsarens eller mobilens
                notisinställningar för <strong className="text-white">Julölskalendern</strong> och
                tillåt notiser, ladda sedan om appen.
              </div>
            ) : null}

            {statusMessage && (
              <div className="flex items-start gap-2 rounded-2xl bg-emerald-950/50 border border-emerald-500/35 px-3.5 py-2.5 mb-4 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-2xl bg-red-950/50 border border-red-500/35 px-3.5 py-2.5 mb-4 text-xs text-red-200">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {!needsIOSInstall && isSupported && isVapidConfigured && permission !== 'denied' && (
                isSubscribed ? (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void sendTestNotification(selectedDay)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors shadow-md"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Skicka testnotis</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void unsubscribe()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-300 border border-slate-700/80 hover:bg-slate-800 hover:text-white disabled:opacity-60 transition-colors"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      <span>Stäng av på denna enhet</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void subscribe()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors shadow-md"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Bell className="w-3.5 h-3.5" />
                    )}
                    <span>Aktivera pushnotiser</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-full rounded-xl bg-slate-900/70 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
              >
                Stäng
              </button>
            </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
