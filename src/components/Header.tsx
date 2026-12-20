import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, LayoutGroup } from 'motion/react';
import {
  Calendar,
  Award,
  Beer,
  Sparkles,
  LogOut,
  X,
} from 'lucide-react';
import { TesterId } from '../types.ts';
import { TESTERS } from '../data/initialBeers.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { PushNotificationsSection } from './PushNotificationsSection.tsx';
import { usePushNotifications } from '../hooks/usePushNotifications.ts';

type NavView = 'calendar' | 'day' | 'leaderboard' | 'profile';

interface HeaderProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  onTriggerSnow: () => void;
  isSnowing: boolean;
  activeTesterId: TesterId;
  activeUserUid: string;
  selectedDay: number;
  onSignOut: () => void;
}

const NAV_ITEMS: {
  id: NavView;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'day', label: 'Dagens lucka', mobileLabel: 'Lucka', icon: Beer },
  { id: 'calendar', label: 'Kalender', mobileLabel: 'Kalender', icon: Calendar },
  { id: 'leaderboard', label: 'Topplista', mobileLabel: 'Topplista', icon: Award },
  { id: 'profile', label: 'Min smakprofil', mobileLabel: 'Smakprofil', icon: Sparkles },
];

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  onTriggerSnow,
  isSnowing,
  activeTesterId,
  activeUserUid,
  selectedDay,
  onSignOut,
}) => {
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false);
  const activeTester = TESTERS.find((t) => t.id === activeTesterId) || TESTERS[0];
  const push = usePushNotifications(activeUserUid, activeTesterId);

  useEffect(() => {
    if (!isProfileDialogOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsProfileDialogOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProfileDialogOpen]);

  const handleOpenProfile = () => {
    push.clearMessages();
    setIsProfileDialogOpen(true);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-amber-950/30 bg-[#0c1412]/90 backdrop-blur-md">
        <div className="mx-auto flex md:grid md:grid-cols-[1fr_auto_1fr] max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Zone 1: Single text element wordmark (click triggers 10s snowfall + navigates to day) */}
          <div className="flex items-center justify-start">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                onTriggerSnow();
                onNavigate('day');
              }}
              className="group flex items-center gap-2.5 text-left text-base sm:text-lg md:text-xl font-bold tracking-tight text-amber-100 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 font-cinzel cursor-pointer"
            >
              <motion.span
                animate={
                  isSnowing
                    ? { rotate: [0, -12, 12, -6, 0], scale: [1, 1.15, 1] }
                    : { rotate: 0, scale: 1 }
                }
                transition={{ duration: 0.55 }}
                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-all ${
                  isSnowing
                    ? 'bg-sky-400/20 text-amber-300 border-sky-300/50 shadow-[0_0_12px_rgba(125,211,252,0.45)]'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/30 group-hover:bg-amber-500/30'
                }`}
              >
                🎄
              </motion.span>
              <span>Julölskalendern</span>
            </motion.button>
          </div>

          {/* Zone 2: 4 centered navigation links with spring-sliding active glow */}
          <LayoutGroup id="desktop-nav">
            <nav className="hidden md:flex items-center justify-center gap-1.5 lg:gap-2 text-sm font-medium text-slate-300">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const isActive = currentView === id;
                return (
                  <motion.button
                    key={id}
                    type="button"
                    onClick={() => onNavigate(id)}
                    whileTap={{ scale: 0.94 }}
                    className={`relative flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive ? 'text-amber-300 font-semibold' : 'text-slate-300 hover:text-amber-200'
                    }`}
                  >
                    {isActive && (
                      <>
                        <motion.span
                          layoutId="desktop-nav-active-bg"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-amber-500/12 border border-amber-400/25 shadow-[inset_0_1px_0_rgba(251,191,36,0.18)]"
                        />
                        <motion.span
                          layoutId="desktop-nav-active-bar"
                          transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                          className="absolute -bottom-[13px] left-3 right-3 h-[2.5px] rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.85)]"
                        />
                      </>
                    )}
                    <motion.span
                      className="relative z-10 flex items-center"
                      animate={
                        isActive
                          ? { scale: [1, 1.22, 1.05], rotate: [0, -10, 6, 0] }
                          : { scale: 1, rotate: 0 }
                      }
                      transition={{ duration: 0.36, ease: 'easeOut' }}
                    >
                      <Icon className="w-4 h-4" />
                    </motion.span>
                    <span className="relative z-10">{label}</span>
                  </motion.button>
                );
              })}
            </nav>
          </LayoutGroup>

          {/* Zone 3: Install PWA Button + Profile Button (opens profile, notification settings & sign-out) */}
          <div className="flex items-center justify-end gap-2">
            <PWAInstallButton compact />
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleOpenProfile}
              title={`Inloggad som ${activeTester.name}. Klicka för profil, notiser och utloggning.`}
              className="flex items-center gap-2 rounded-xl bg-slate-900/90 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-200 border border-slate-700/80 hover:border-amber-500/50 hover:bg-slate-800 transition-all shadow-sm whitespace-nowrap shrink-0"
            >
              <span
                className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-slate-950"
                style={{ backgroundColor: activeTester.avatarColor }}
              >
                {activeTester.shortName}
              </span>
              <span className="hidden lg:inline text-slate-400">Provar:</span>
              <span className="font-semibold text-white">{activeTester.name}</span>
            </motion.button>
          </div>
        </div>

        {/* Mobile Sub-Navigation Bar with spring-sliding indicator */}
        <LayoutGroup id="mobile-nav">
          <nav className="grid grid-cols-4 gap-1 md:hidden border-t border-slate-900 bg-[#0c1412]/95 px-2 py-1.5 text-[11px]">
            {NAV_ITEMS.map(({ id, mobileLabel, icon: Icon }) => {
              const isActive = currentView === id;
              return (
                <motion.button
                  key={id}
                  type="button"
                  onClick={() => onNavigate(id)}
                  whileTap={{ scale: 0.92 }}
                  className={`relative flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-center transition-colors ${
                    isActive ? 'text-amber-300 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {isActive && (
                    <>
                      <motion.span
                        layoutId="mobile-nav-active-bg"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-amber-500/12 border border-amber-400/25"
                      />
                      <motion.span
                        layoutId="mobile-nav-active-bar"
                        transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                        className="absolute -top-[7px] left-4 right-4 h-[2px] rounded-full bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.9)]"
                      />
                    </>
                  )}
                  <motion.span
                    className="relative z-10 flex items-center"
                    animate={
                      isActive
                        ? { scale: [1, 1.24, 1.06], rotate: [0, -10, 6, 0] }
                        : { scale: 1, rotate: 0 }
                    }
                    transition={{ duration: 0.36, ease: 'easeOut' }}
                  >
                    <Icon className="w-4 h-4" />
                  </motion.span>
                  <span className="relative z-10">{mobileLabel}</span>
                </motion.button>
              );
            })}
          </nav>
        </LayoutGroup>
      </header>

      {/* Unified Profile, Push Notifications & Sign-Out Modal */}
      {isProfileDialogOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
            onClick={() => setIsProfileDialogOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-dialog-title"
          >
            <div
              className="relative w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl bg-[#14201c] p-6 border border-amber-950/60 shadow-2xl text-slate-200 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setIsProfileDialogOpen(false)}
                className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                aria-label="Stäng"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-5 pr-8">
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold text-slate-950 shrink-0 shadow-sm"
                  style={{ backgroundColor: activeTester.avatarColor }}
                >
                  {activeTester.shortName}
                </span>
                <div>
                  <h2 id="profile-dialog-title" className="text-lg font-bold text-white font-cinzel">
                    {activeTester.name}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Inloggad profil &amp; inställningar
                  </p>
                </div>
              </div>

              <PushNotificationsSection push={push} selectedDay={selectedDay} />

              <div className="border-t border-slate-800/80 my-5" />

              <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                För att sätta betyg med en annan profil behöver du logga ut och logga in på nytt.
              </p>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsProfileDialogOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-slate-300 border border-slate-700/80 hover:bg-slate-800 hover:text-white transition-colors"
                >
                  Stäng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileDialogOpen(false);
                    onSignOut();
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-500 transition-colors shadow-md"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logga ut</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
