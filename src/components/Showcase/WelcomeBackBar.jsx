// frontend/src/components/Showcase/WelcomeBackBar.jsx
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, X, ArrowRight, MessageCircle } from 'lucide-react';
import { API_BASE_URL } from '../../services/apiService';
import {
  getOrCreatePublicSessionId,
  peekPublicVisitorId,
  isBrowserExcludedFromPublicTelemetry,
} from '../../utils/publicTelemetry';

const WELCOME_DISMISSED_UNTIL_KEY = 'grow_welcome_bar_dismissed_until_v1';
const WELCOME_COOLDOWN_MS = 72 * 60 * 60 * 1000;

export default function WelcomeBackBar({ lang = 'en', onOpenChat = null }) {
  const [visible, setVisible] = useState(false);
  const [hasPartialTrial, setHasPartialTrial] = useState(false);
  const isAr = lang === 'ar';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isBrowserExcludedFromPublicTelemetry()) return;

    const visitorId = peekPublicVisitorId();
    if (!visitorId) return;

    try {
      const dismissedUntil = Number(window.localStorage.getItem(WELCOME_DISMISSED_UNTIL_KEY) || 0);
      if (dismissedUntil > Date.now()) return;
    } catch {
      // ignore
    }

    let cancelled = false;
    const sessionId = getOrCreatePublicSessionId();
    fetch(
      `${API_BASE_URL}/public-demo/visitor-status?visitor_id=${encodeURIComponent(
        visitorId
      )}&session_id=${encodeURIComponent(sessionId)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.is_returning_high_intent) {
          setHasPartialTrial(Boolean(data.has_partial_trial));
          setVisible(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(
        WELCOME_DISMISSED_UNTIL_KEY,
        String(Date.now() + WELCOME_COOLDOWN_MS)
      );
    } catch {
      // ignore
    }
  };

  if (!visible) return null;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed bottom-20 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-30 max-w-2xl bg-gradient-to-r from-[#121b30] via-[#1e2a4a] to-[#172554] text-white rounded-2xl border border-blue-400/30 shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-[220px]">
        <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-300/30 flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4 text-amber-300" />
        </div>
        <div className="text-xs leading-snug">
          <p className="font-extrabold text-white">
            {isAr
              ? 'أهلاً بعودتك 👋 هل تود استكمال تقييم منصة Grow؟'
              : hasPartialTrial
              ? 'Welcome back 👋 Your Free Trial setup is waiting!'
              : 'Welcome back 👋 Ready to pick up where you left off?'}
          </p>
          <p className="text-[11px] text-blue-200/90 mt-0.5">
            {isAr
              ? 'احصل على خصم الإطلاق المفضل + إعداد مخصص مجاني + مزايا الولاء والإحالة للشخص المسؤول.'
              : 'Includes our Preferred Launch Discount, Done-For-You Setup & Champion Loyalty Perk.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {typeof onOpenChat === 'function' && (
          <button
            type="button"
            onClick={() => {
              handleDismiss();
              onOpenChat();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11.5px] font-bold transition-colors cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{isAr ? 'اطلب مكالمة' : 'Chat / Callback'}</span>
          </button>
        )}
        <Link
          to="/free-trial-register"
          onClick={handleDismiss}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11.5px] font-extrabold transition-colors"
        >
          <span>{isAr ? 'ابدأ التجربة' : hasPartialTrial ? 'Finish Trial' : 'Start Free Trial'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={isAr ? 'إغلاق' : 'Dismiss'}
          className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
