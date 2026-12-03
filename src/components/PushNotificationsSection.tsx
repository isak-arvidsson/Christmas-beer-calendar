import React from 'react';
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
} from 'lucide-react';
import { UsePushNotificationsResult } from '../hooks/usePushNotifications.ts';

interface PushNotificationsSectionProps {
  push: UsePushNotificationsResult;
  selectedDay: number;
}

export const PushNotificationsSection: React.FC<PushNotificationsSectionProps> = ({
  push,
  selectedDay,
}) => {
  const {
    isSupported,
    isVapidConfigured,
    needsIOSInstall,
    permission,
    isSubscribed,
    isBusy,
    error,
    statusMessage,
    subscribe,
    unsubscribe,
    sendTestNotification,
  } = push;

  return (
    <div className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-4">
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-xl border shrink-0 ${
              isSubscribed
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-900 text-slate-300 border-slate-700/80'
            }`}
          >
            {isSubscribed ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Pushnotiser</h3>
            <p
              className={`text-[11px] font-medium ${
                isSubscribed ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {isSubscribed ? 'Aktiverat på denna enhet' : 'Avstängt på denna enhet'}
            </p>
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-300 mb-4 leading-relaxed">
        Få en spoilerfri notis första gången någon annan i gruppen sätter sitt betyg för en lucka –
        även när appen är stängd.
      </p>

      {needsIOSInstall ? (
        <div className="rounded-xl bg-slate-950/60 border border-amber-500/30 p-3.5">
          <p className="text-xs font-semibold text-amber-300 mb-2.5">
            Kräver installerad app på iPhone / iPad
          </p>
          <ol className="space-y-2 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-bold text-amber-300 mt-0.5">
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
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-bold text-amber-300 mt-0.5">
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
        <div className="rounded-xl bg-slate-950/60 border border-slate-700/80 p-3 text-xs text-slate-300 leading-relaxed">
          Den här webbläsaren stödjer inte pushnotiser. Prova i Chrome, Edge, Firefox eller Safari
          (installerad på hemskärmen i iOS 16.4+).
        </div>
      ) : !isVapidConfigured ? (
        <div className="rounded-xl bg-slate-950/60 border border-amber-500/30 p-3 text-xs text-slate-300 leading-relaxed">
          Pushnotiser behöver kopplas ihop med VAPID-nycklar i Vercels miljövariabler innan de kan
          aktiveras.
        </div>
      ) : permission === 'denied' ? (
        <div className="rounded-xl bg-red-950/40 border border-red-500/30 p-3 text-xs text-red-200 leading-relaxed">
          Notiser är blockerade för den här sidan. Öppna webbläsarens eller mobilens
          notisinställningar för <strong className="text-white">Julölskalendern</strong> och tillåt
          notiser, ladda sedan om appen.
        </div>
      ) : null}

      {statusMessage && (
        <div className="flex items-start gap-2 rounded-xl bg-emerald-950/50 border border-emerald-500/35 px-3 py-2 mt-3 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-950/50 border border-red-500/35 px-3 py-2 mt-3 text-xs text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!needsIOSInstall && isSupported && isVapidConfigured && permission !== 'denied' && (
        <div className="flex flex-col gap-2 mt-3.5">
          {isSubscribed ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void sendTestNotification(selectedDay)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors shadow-sm"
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
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950/80 px-3.5 py-2 text-xs font-semibold text-slate-300 border border-slate-700/80 hover:bg-slate-800 hover:text-white disabled:opacity-60 transition-colors"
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
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors shadow-sm"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              <span>Aktivera pushnotiser</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
