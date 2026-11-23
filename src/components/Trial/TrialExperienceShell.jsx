// src/components/Trial/TrialExperienceShell.jsx
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Sparkles,
  Wand2,
  Loader2,
  Lock,
  ExternalLink,
  FastForward,
  Award,
  Copy,
  RefreshCw,
  MessageSquarePlus,
  ThumbsUp,
  HelpCircle,
  Lightbulb,
  Clock,
  Shield,
  CheckCircle2,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { getRouteSalesContext } from './trialSalesCatalog';

const CORP_ADMIN_SETUP_PATH_PATTERNS = [
  '/corporate-admin/module-configs',
  '/corporate-admin/issuance/form-config',
  '/corporate-admin/users',
  '/corporate-admin/lg-categories',
  '/corporate-admin/issuance/facilities',
  '/corporate-admin/issuance/bank-accounts',
  '/corporate-admin/inbox',
  '/corporate-admin/migration-hub',
  '/corporate-admin/issuance/migration-hub',
];

export default function TrialExperienceShell({
  isTrial,
  sandboxStatus,
  activeRole = 'end_user',
  showGuidedHome = false,
  isSwitchingRole = false,
  isFastForwarding = false,
  isFastForwardingCustody = false,
  isRefreshingSim = false,
  downloadingSampleId = null,
  autoLoadingActionId = null,
  isSubmittingFeedback = false,
  behindScenesReceipt = null,
  onDismissBehindScenesReceipt = null,
  onAskAiWithPrompt = null,
  onNavigateTarget,
  onGoToTrialHome,
  onDownloadSample,
  onAutoLoadSample,
  onFastForwardRfq,
  onFastForwardCustody,
  onRefreshStatus,
  onSubmitFeedback,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isUnderTheHoodOpen, setIsUnderTheHoodOpen] = useState(false);
  const [rememberedReceipt, setRememberedReceipt] = useState(null);
  const [showFeedbackBar, setShowFeedbackBar] = useState(false);
  const [feedbackReaction, setFeedbackReaction] = useState('confusing');
  const [feedbackComment, setFeedbackComment] = useState('');
  const [dismissedCustodyInstId, setDismissedCustodyInstId] = useState(() => {
    try {
      return Number(sessionStorage.getItem('grow_trial_dismissed_custody_ff_id') || 0);
    } catch {
      return 0;
    }
  });

  // Reset manual drawers on route change, and clear remembered receipt if leaving its module scope
  useEffect(() => {
    setShowFeedbackBar(false);
    const pLow = (location.pathname || '').toLowerCase();
    setRememberedReceipt((prev) => {
      if (!prev) return null;
      const inScope = (prev.scopePaths || []).some((sp) => pLow.includes(sp));
      return inScope ? prev : null;
    });
    if (!behindScenesReceipt) {
      setIsUnderTheHoodOpen(false);
    }
  }, [location.pathname, behindScenesReceipt]);

  // Whenever a fresh "Do It For Me" / Fast-Forward receipt arrives, remember it & auto-open the unified Under the Hood card
  useEffect(() => {
    if (behindScenesReceipt) {
      setRememberedReceipt(behindScenesReceipt);
      setIsUnderTheHoodOpen(true);
    }
  }, [behindScenesReceipt]);

  if (!isTrial || !sandboxStatus || showGuidedHome) {
    return null;
  }

  const salesContext = getRouteSalesContext(location.pathname, activeRole);
  const pathLower = (location.pathname || '').toLowerCase();
  const rfqSim = sandboxStatus.active_rfq_simulator || null;
  const custodySim = sandboxStatus.active_custody_simulator || null;
  const isQuotationScreen = pathLower.includes('/quotation');
  const isCustodyScreen =
    pathLower.includes('/action-center') ||
    pathLower.includes('/lg-records') ||
    pathLower.includes('/expiring-lgs');
  const showRfqSimulator = Boolean(
    rfqSim &&
      (isQuotationScreen || ['PENDING_APPROVAL', 'OPEN', 'EVALUATING'].includes(rfqSim.status))
  );
  const latestFreshCustodyInst = custodySim?.latest_fresh_instruction || null;
  const showCustodySimulator = Boolean(
    latestFreshCustodyInst?.id &&
      latestFreshCustodyInst.id !== dismissedCustodyInstId &&
      isCustodyScreen &&
      onFastForwardCustody
  );
  const isCorpAdminSetupPreview = Boolean(
    activeRole === 'corporate_admin' &&
      CORP_ADMIN_SETUP_PATH_PATTERNS.some((p) => pathLower.startsWith(p))
  );
  const resultsRoutePrefix = activeRole === 'corporate_admin' ? '/corporate-admin' : '/end-user';

  const activeReceipt = behindScenesReceipt || rememberedReceipt;

  const handleToggleUnderTheHood = () => {
    if (isUnderTheHoodOpen) {
      setIsUnderTheHoodOpen(false);
      if (behindScenesReceipt && onDismissBehindScenesReceipt) {
        onDismissBehindScenesReceipt();
      }
    } else {
      setIsUnderTheHoodOpen(true);
    }
  };

  const handleCloseUnderTheHood = () => {
    setIsUnderTheHoodOpen(false);
    if (behindScenesReceipt && onDismissBehindScenesReceipt) {
      onDismissBehindScenesReceipt();
    }
  };

  const handleCopyText = (txt, label) => {
    if (!txt) return;
    navigator.clipboard?.writeText(txt);
    toast.success(`${label} copied!`, { autoClose: 1400 });
  };

  const handleSendInlineFeedback = async (e) => {
    e.preventDefault();
    if (!onSubmitFeedback) return;
    const map = {
      easy: { sentiment: 'POSITIVE', feedbackType: 'GENERAL_FEEDBACK' },
      confusing: { sentiment: 'NEGATIVE', feedbackType: 'USABILITY_PAIN_POINT' },
      idea: { sentiment: 'NEUTRAL', feedbackType: 'FEATURE_REQUEST' },
    };
    const picked = map[feedbackReaction] || map.easy;
    const ok = await onSubmitFeedback({
      sentiment: picked.sentiment,
      feedbackType: picked.feedbackType,
      message: feedbackComment,
    });
    if (ok) {
      setFeedbackComment('');
      setShowFeedbackBar(false);
    }
  };

  const isAutoLoadingThisStep = Boolean(
    salesContext.autoLoadAction && autoLoadingActionId === salesContext.autoLoadAction.id
  );

  const hasLoadedReceiptForThisStep = Boolean(
    activeReceipt &&
      salesContext.autoLoadAction &&
      activeReceipt.id === salesContext.autoLoadAction.id
  );

  // Transition instruction dynamically once "Do It For Me" or an RFQ launch has already happened
  const effectiveInstruction = (() => {
    if (hasLoadedReceiptForThisStep && activeReceipt?.postActionPrompt) {
      return activeReceipt.postActionPrompt;
    }
    if (behindScenesReceipt?.postActionPrompt) {
      return behindScenesReceipt.postActionPrompt;
    }
    if (showRfqSimulator && rfqSim && isQuotationScreen) {
      if (rfqSim.status === 'OPEN' || rfqSim.status === 'PENDING') {
        return 'Your test RFQ is live! Try the Bank Trader Screen below or click "Finish Timer Now" to unseal & rank bank quotes.';
      }
      if (rfqSim.status === 'EVALUATING' || rfqSim.status === 'COMPLETED') {
        return 'Timer ended & quotes unsealed! Compare ranked bank rates and generate your audit-ready Deal Confirmation.';
      }
    }
    return salesContext.quickAction;
  })();

  // Unified Under the Hood content (uses scenario receipt when triggered on its matching step, otherwise route's Under the Hood context)
  const useReceiptDetails = Boolean(
    behindScenesReceipt || hasLoadedReceiptForThisStep
  );
  const unifiedTitle = useReceiptDetails && activeReceipt
    ? activeReceipt.title
    : `Under the Hood · ${salesContext.stepBadge || 'Controls & Engine'}`;
  const unifiedBadge = useReceiptDetails && activeReceipt
    ? 'Automated Controls Verified'
    : 'Built-In Governance & AI';
  const unifiedChips =
    useReceiptDetails && activeReceipt?.chips?.length
      ? activeReceipt.chips
      : salesContext.underTheHoodChips || [];
  const unifiedAiPrompt =
    (useReceiptDetails && activeReceipt?.aiPrompt) || salesContext.aiDeepDivePrompt || '';
  const unifiedAiLabel =
    (useReceiptDetails && activeReceipt?.aiLabel) || 'Ask AI Deep Dive →';

  return (
    <div className="mb-4 space-y-2.5">
      {/* 1. UNIFIED SINGLE TRIAL BAR */}
      <div className="rounded-2xl border border-slate-700/70 bg-gradient-to-r from-[#0b1324] via-[#152347] to-[#0b1324] shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-2.5 text-white space-y-2">
          {/* Row 1: Navigation + Step Badge + Trust Signal (Left) | Under the Hood + Feedback (Right) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onGoToTrialHome}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-colors cursor-pointer"
                title="Go back to Trial Home"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-emerald-300" />
                <span>Trial Home</span>
              </button>

              {salesContext.stepBadge && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-extrabold text-emerald-300">
                  {salesContext.stepBadge}
                </span>
              )}

              <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-300 font-medium ml-1">
                <span>🔒 Encrypted Sandbox · Safe to test</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleUnderTheHood}
                aria-expanded={isUnderTheHoodOpen}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  isUnderTheHoodOpen
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                    : 'bg-white/[0.08] hover:bg-white/15 text-amber-300 border-white/15'
                }`}
                title="See the hidden rules, controls, and sandbox limits behind this screen"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Under the Hood</span>
              </button>

              {onSubmitFeedback && (
                <button
                  type="button"
                  onClick={() => setShowFeedbackBar((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    showFeedbackBar
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-white/[0.08] hover:bg-white/15 text-slate-200 border-white/15'
                  }`}
                  title="Share quick feedback or ask for help on this screen"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>Feedback</span>
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Contextual Guidance (Left) | Step Actions & Samples (Right) */}
          <div className="pt-1.5 border-t border-white/10 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <p className="text-xs sm:text-[13px] font-medium text-slate-100 leading-snug flex-1 min-w-0">
              {effectiveInstruction}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {salesContext.autoLoadAction && onAutoLoadSample && (
                <button
                  type="button"
                  disabled={Boolean(autoLoadingActionId) || isSwitchingRole}
                  onClick={() => onAutoLoadSample(salesContext.autoLoadAction.id)}
                  title={salesContext.autoLoadAction.title}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs transition-all cursor-pointer disabled:opacity-60 ${
                    hasLoadedReceiptForThisStep && !isAutoLoadingThisStep
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-400/35 font-semibold'
                      : 'bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 hover:to-teal-200 text-slate-950 font-extrabold shadow-sm'
                  }`}
                >
                  {isAutoLoadingThisStep ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : hasLoadedReceiptForThisStep ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isAutoLoadingThisStep
                      ? salesContext.autoLoadAction.loadingLabel
                      : hasLoadedReceiptForThisStep
                      ? 'Sample Loaded'
                      : salesContext.autoLoadAction.label}
                  </span>
                </button>
              )}

              {(salesContext.samples || []).map((file) => (
                <button
                  key={file.id}
                  type="button"
                  disabled={downloadingSampleId === file.id}
                  onClick={() => onDownloadSample(file)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                  <span>{downloadingSampleId === file.id ? 'Creating PDF…' : file.label}</span>
                </button>
              ))}

              {salesContext.secondaryNext && (
                <button
                  type="button"
                  disabled={isSwitchingRole}
                  onClick={() =>
                    onNavigateTarget(
                      salesContext.secondaryNext.path,
                      salesContext.secondaryNext.requiredRole || null
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors cursor-pointer"
                >
                  <span>{salesContext.secondaryNext.label}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              {salesContext.nextAction && (
                <button
                  type="button"
                  disabled={isSwitchingRole}
                  onClick={() =>
                    onNavigateTarget(
                      salesContext.nextAction.path,
                      salesContext.nextAction.requiredRole || null
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-500 hover:bg-blue-400 text-white shadow-xs transition-colors cursor-pointer"
                >
                  <span>{salesContext.nextAction.label}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* INLINE QUICK FEEDBACK BAR (Report confusion or praise on this exact screen) */}
        {showFeedbackBar && onSubmitFeedback && (
          <form
            onSubmit={handleSendInlineFeedback}
            className="px-4 sm:px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-slate-700 mr-1">Feedback on this page:</span>
              {[
                { id: 'easy', label: 'Easy & Clear', icon: ThumbsUp },
                { id: 'confusing', label: 'Something Confusing', icon: HelpCircle },
                { id: 'idea', label: 'Question / Idea', icon: Lightbulb },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = feedbackReaction === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFeedbackReaction(opt.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-1 lg:max-w-md">
              <input
                type="text"
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Optional short note (we reply fast if you need help)..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={isSubmittingFeedback}
                className="px-3 py-1.5 rounded-lg font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer disabled:opacity-60"
              >
                {isSubmittingFeedback ? 'Sending…' : 'Send'}
              </button>
              <button
                type="button"
                onClick={() => setShowFeedbackBar(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {/* CORPORATE ADMIN SETUP PREVIEW MODE BANNER (Read-only protection on system setup pages) */}
        {isCorpAdminSetupPreview && (
          <div className="px-4 sm:px-5 py-2 bg-amber-50 text-amber-950 border-t border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <Shield className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
              <span className="leading-snug">
                <strong>Preview Mode (Free Trial):</strong> Explore every setting, approval rule,
                and facility structure below. Saving config changes is locked during the trial so
                sample scenarios stay ready.
              </span>
            </div>

            {pathLower.startsWith('/corporate-admin/users') && (
              <button
                type="button"
                onClick={onGoToTrialHome}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg font-bold bg-amber-900 hover:bg-amber-800 text-white shrink-0 transition-colors cursor-pointer"
              >
                <span>Invite Colleague on Trial Home →</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. UNIFIED "UNDER THE HOOD" SPOTLIGHT CARD (Auto-opens after "Do It For Me" OR toggles manually via "Under the Hood") */}
      {isUnderTheHoodOpen && (
        <div className="rounded-2xl border-2 border-emerald-400/85 bg-gradient-to-br from-emerald-50/95 via-white to-teal-50/75 p-3.5 sm:p-4 shadow-md">
          <div className="flex flex-wrap items-start sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
              <span className="p-1.5 rounded-xl bg-emerald-600 text-white shadow-2xs shrink-0 mt-0.5 sm:mt-0">
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-[15px] font-extrabold text-slate-900 tracking-tight">
                    {unifiedTitle}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      useReceiptDetails && activeReceipt
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        : 'bg-amber-100/80 text-amber-900 border-amber-200'
                    }`}
                  >
                    {unifiedBadge}
                  </span>
                </div>
                {salesContext.growEdge && (
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {salesContext.growEdge}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onAskAiWithPrompt && unifiedAiPrompt && (
                <button
                  type="button"
                  onClick={() => onAskAiWithPrompt(unifiedAiPrompt)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>{unifiedAiLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCloseUnderTheHood}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                title="Hide Under the Hood"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {unifiedChips.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 mt-3">
              {unifiedChips.map((chipText, cIdx) => (
                <div
                  key={cIdx}
                  className="p-2.5 sm:p-3 rounded-xl bg-white border border-emerald-200/90 shadow-2xs text-xs sm:text-[13px] font-semibold text-slate-800 leading-snug flex items-center"
                >
                  <span>{chipText}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-2.5 pt-2 border-t border-emerald-200/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
              <Lock className="w-3 h-3 text-emerald-600" />
              <span>Isolated Per-Company AES-256 Vault · Zero live bank emails sent during trial</span>
            </span>
            <span>
              Sandbox Usage:{' '}
              <strong className="text-slate-700">
                {sandboxStatus.usage?.lg_records || 0}/{sandboxStatus.caps?.max_lg_records || 8}
              </strong>{' '}
              LGs ·{' '}
              <strong className="text-slate-700">
                {sandboxStatus.usage?.statements || 0}/{sandboxStatus.caps?.max_statements || 5}
              </strong>{' '}
              Statements ·{' '}
              <strong className="text-slate-700">
                {sandboxStatus.usage?.rfqs || 0}/{sandboxStatus.caps?.max_rfqs || 5}
              </strong>{' '}
              RFQs
            </span>
          </div>
        </div>
      )}

      {/* 3. LIVE FX & T-BILL QUOTE SIMULATOR CALLOUT (Distinct high-contrast indigo card) */}
      {showRfqSimulator && rfqSim && (
        <div className="rounded-2xl border-2 border-indigo-400/80 bg-gradient-to-r from-indigo-50 via-white to-blue-50/80 px-4 sm:px-5 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs sm:text-[13px] text-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-indigo-600 text-white shadow-2xs">
              <Lock className="w-3.5 h-3.5" />
              Test Rate Request · {rfqSim.ref_no}
            </span>

            {rfqSim.status === 'PENDING_APPROVAL' && (
              <span className="font-semibold text-amber-800">
                Waiting for approval before sending to banks.
              </span>
            )}

            {(rfqSim.status === 'OPEN' || rfqSim.status === 'PENDING') && (
              <span>
                <strong className="text-emerald-700 font-extrabold">
                  {rfqSim.quoted_banks}/{rfqSim.total_banks} Banks Sent Quotes
                </strong>{' '}
                (Sealed until timer ends) — try the Bank Trader Screen or Finish Timer Now!
              </span>
            )}

            {(rfqSim.status === 'EVALUATING' || rfqSim.status === 'COMPLETED') && (
              <span className="font-semibold text-emerald-800">
                Timer ended — compare bank rates &amp; approve Deal Confirmation.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rfqSim.status === 'PENDING_APPROVAL' && activeRole !== 'corporate_admin' && (
              <button
                type="button"
                onClick={() => onNavigateTarget('/corporate-admin/quotations', 'corporate_admin')}
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors cursor-pointer shadow-2xs"
              >
                Approve Request →
              </button>
            )}

            {(rfqSim.status === 'OPEN' || rfqSim.status === 'PENDING') &&
              rfqSim.dealer_playground && (
                <>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-xs font-medium text-slate-700">
                    Code:{' '}
                    <strong className="font-mono font-extrabold text-indigo-700">
                      {rfqSim.dealer_playground.demo_otp}
                    </strong>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(rfqSim.dealer_playground.demo_otp, 'Login Code')
                      }
                      className="text-slate-400 hover:text-indigo-700 ml-1 cursor-pointer"
                      title="Copy Login Code"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </span>

                  <a
                    href={
                      rfqSim.dealer_playground.magic_url || rfqSim.dealer_playground.otp_gate_url
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-2xs"
                  >
                    <span>Open Bank Trader Screen</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    type="button"
                    onClick={onFastForwardRfq}
                    disabled={isFastForwarding}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-60 cursor-pointer shadow-2xs"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    <span>{isFastForwarding ? 'Opening Quotes…' : 'Finish Timer Now'}</span>
                  </button>
                </>
              )}

            {(rfqSim.status === 'EVALUATING' || rfqSim.status === 'COMPLETED') && (
              <button
                type="button"
                onClick={() =>
                  navigate(`${resultsRoutePrefix}/quotations/results/${rfqSim.rfq_id}`)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer shadow-2xs"
              >
                <Award className="w-3.5 h-3.5" />
                <span>See Winning Rates &amp; Confirmation →</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={isRefreshingSim}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingSim ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      )}

      {/* 4. LIVE CUSTODY BANK-REPLY DELAY SIMULATOR CALLOUT (Strictly single-instruction + dismissible) */}
      {showCustodySimulator && latestFreshCustodyInst && (
        <div className="rounded-2xl border-2 border-teal-400/80 bg-gradient-to-r from-teal-50 via-white to-emerald-50/80 px-4 sm:px-5 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-[13px] text-slate-800">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-teal-700 text-white shrink-0">
              <Clock className="w-3.5 h-3.5" />
              Bank Reply SLA · {latestFreshCustodyInst.lg_number || 'Delivered Letter'}
            </span>
            <span className="leading-snug">
              <strong className="text-teal-900 font-extrabold">
                Delivered #{latestFreshCustodyInst.serial_number}!
              </strong>{' '}
              Live accounts wait <strong>{custodySim.threshold_days || 7} days</strong> before
              flagging an unanswered letter in Action Center. Fast-forward{' '}
              <strong>this instruction only</strong> to test Bank Reminder &amp; Reply now:
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onFastForwardCustody(latestFreshCustodyInst.id)}
              disabled={isFastForwardingCustody}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-teal-700 hover:bg-teal-800 text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isFastForwardingCustody ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FastForward className="w-3.5 h-3.5" />
              )}
              <span>
                {isFastForwardingCustody
                  ? 'Advancing Clock…'
                  : `Simulate +${Math.max((custodySim.threshold_days || 7) + 1, 7)} Days →`}
              </span>
            </button>

            {latestFreshCustodyInst.lg_id &&
              !pathLower.includes(`/lg-records/${latestFreshCustodyInst.lg_id}`) && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigateTarget(
                      `${resultsRoutePrefix}/lg-records/${latestFreshCustodyInst.lg_id}`
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-teal-50 text-teal-900 border border-teal-300 transition-colors cursor-pointer"
                >
                  <span>Or Record Early Reply on LG →</span>
                </button>
              )}

            <button
              type="button"
              onClick={() => {
                setDismissedCustodyInstId(latestFreshCustodyInst.id);
                try {
                  sessionStorage.setItem(
                    'grow_trial_dismissed_custody_ff_id',
                    String(latestFreshCustodyInst.id)
                  );
                } catch {}
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 5. CORPORATE ADMIN SETUP PREVIEW MODE BANNER (Read-only protection on system setup pages) */}
      {isCorpAdminSetupPreview && (
        <div className="rounded-2xl border-2 border-amber-300/90 bg-amber-50/90 px-4 sm:px-5 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-[13px] text-amber-950">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <Shield className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span className="leading-snug">
              <strong>Preview Mode (Free Trial):</strong> Feel free to explore every setting,
              approval rule, and facility structure below. Saving configuration changes is locked
              during the trial so your sample scenarios keep running smoothly — full customization
              is unlocked on live accounts.
            </span>
          </div>

          {pathLower.startsWith('/corporate-admin/users') && (
            <button
              type="button"
              onClick={onGoToTrialHome}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-900 hover:bg-amber-800 text-white shrink-0 transition-colors cursor-pointer"
            >
              <span>Invite Colleague on Trial Home →</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
