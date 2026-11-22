import React, { useState, useEffect } from 'react';
import { useLocation, Outlet } from 'react-router-dom';
import { Sparkles, Loader2 } from 'lucide-react';
import AIQueryAssistantModal from './AIQueryAssistantModal';

// Layout Imports

import SidebarLayout from './Layout/SidebarLayout';
import CorporateAdminLayout from './Layout/CorporateAdminLayout';
import EndUserLayout from './Layout/EndUserLayout';
import ViewerLayout from './Layout/ViewerLayout';

// Service Imports
import { fetchActiveSystemNotifications } from '../services/notificationService';
import apiClient from '../services/apiClient';
import GlobalDealAcceptanceModal from './Quotations/GlobalDealAcceptanceModal';
import TrialExperienceShell from './Trial/TrialExperienceShell';
import TrialGuidedHome from './Trial/TrialGuidedHome';
import { TrialGuidedSidebar, TrialFullModeSidebarHeader } from './Trial/TrialGuidedSidebar';
import useTrialExperience, { isCachedTrialSession } from './Trial/useTrialExperience';
import { computeSidebarStatusFromRfqs } from '../utils/quotationTiming';
import {
  SETTLE_DWELL_MS,
  normalizeToHub,
  getActiveOrientation,
  recordSettledHub,
  trackAuthenticatedRoute,
} from '../utils/smartNavigation';

function ProtectedLayout({ onLogout, userId, userEmail, userName, userRole, userPermissions, customerName, customerId, isTrial = false, subscriptionStatus, subscriptionEndDate, hasCustodyModule, hasIssuanceModule, hasQuotationModule, hasReconciliationModule }) {
  const location = useLocation();
  const [activeMenuItem, setActiveMenuItem] = useState(null);
  const [headerTitle, setHeaderTitle] = useState('');
  const [systemNotifications, setSystemNotifications] = useState([]);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState('');
  const [pendingDeal, setPendingDeal] = useState(null);
  const [quotationSidebarStatus, setQuotationSidebarStatus] = useState({
    live_count: 0,
    pending_approval_count: 0,
    needs_revision_count: 0,
    scheduled_count: 0,
  });


  // --- 1. LOGIC TO DETERMINE ACTIVE MENU ITEM & TITLE ---
  const getActiveState = (currentPath, role) => {
    let activeItem = null;
    let title = '';

    if (!currentPath || !role) {
      return { activeItem, title };
    }

    if (role === 'system_owner') {
      if (currentPath.startsWith('/system-owner/dashboard')) { activeItem = 'dashboard'; title = 'Treasury Dashboard'; }
      else if (currentPath.startsWith('/system-owner/customers')) { activeItem = 'customer-management'; title = 'Customer Management'; }
      else if (currentPath.startsWith('/system-owner/subscription-plans')) { activeItem = 'subscription-plans'; title = 'Subscription Plans'; }
      else if (currentPath.startsWith('/system-owner/global-configurations')) { activeItem = 'Global Configurations'; }
      else if (currentPath.startsWith('/system-owner/reports')) { activeItem = 'reports'; title = 'System Reports'; }
      else if (currentPath.startsWith('/system-owner/feedback')) { activeItem = 'feedback'; title = 'User Feedback & Feature Requests'; }
    else if (currentPath.startsWith('/system-owner/audit-logs')) { activeItem = 'audit-logs'; title = 'Audit Logs'; }
      else if (currentPath.startsWith('/system-owner/notifications')) { activeItem = 'notifications'; title = 'Notifications'; }
      else if (currentPath.startsWith('/system-owner/profile')) { activeItem = 'profile'; title = 'My Profile'; }
    }
    else if (role === 'corporate_admin') {
      if (currentPath.startsWith('/corporate-admin/dashboard')) { activeItem = 'corporate-admin-dashboard'; title = 'Dashboard'; }
      else if (currentPath.startsWith('/corporate-admin/approval-requests') || currentPath.startsWith('/corporate-admin/approval-inbox')) { activeItem = 'approval-center-page'; title = 'Approval Center'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/requests')) { activeItem = 'issuance-requests'; title = 'Requests Inbox'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/facilities')) { activeItem = 'issuance-facilities'; title = 'Bank Facilities'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/bank-accounts')) { activeItem = 'issuance-bank-accounts'; title = 'Bank Accounts'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/issued-lgs')) { activeItem = 'issuance-issued-lgs'; title = 'Issued LGs'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/owner-management')) { activeItem = 'issuance-owner-management'; title = 'Owner Management'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/reconciliation')) { activeItem = 'issuance-reconciliation'; title = 'Position Reconciliation'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/migration-hub')) { activeItem = 'issuance-migration-hub'; title = 'Issuance Migration'; }
      else if (currentPath.startsWith('/corporate-admin/lg-records')) { activeItem = 'lg-records'; title = 'All LG Records'; }
      else if (currentPath.startsWith('/corporate-admin/action-center')) { activeItem = 'action-center'; title = 'Action Center'; }
      else if (currentPath.startsWith('/corporate-admin/activity')) { activeItem = 'activity-controls'; title = 'Activity & Controls'; }
      else if (currentPath.startsWith('/corporate-admin/reconciliation/cash-intelligence')) { activeItem = 'reconciliation-cash-intelligence'; title = 'Cash Flow & Liquidity Forecast'; }
      else if (currentPath.startsWith('/corporate-admin/reconciliation/rules')) { activeItem = 'reconciliation-rules'; title = 'Rules Engine'; }
      else if (currentPath.startsWith('/corporate-admin/reconciliation/export')) { activeItem = 'reconciliation-export'; title = 'Accounting Export'; }
      else if (currentPath.startsWith('/corporate-admin/reconciliation/workspace')) { activeItem = 'reconciliation-workspace'; title = 'Ledger Inspector'; }
      else if (currentPath.startsWith('/corporate-admin/reconciliation')) { activeItem = 'reconciliation-dashboard'; title = 'Reconciliation Control'; }
      else if (currentPath.startsWith('/corporate-admin/quotations')) { activeItem = 'quotation-control'; title = 'Quotation Control'; }
      else if (currentPath.startsWith('/corporate-admin/users')) { activeItem = 'user-management'; title = 'User Management'; }
      else if (currentPath.startsWith('/corporate-admin/module-configs')) { activeItem = 'module-configs'; title = 'Settings'; }
      else if (currentPath.startsWith('/corporate-admin/inbox/schedule')) { activeItem = 'inbox-schedule'; title = 'Position Schedules'; }
      else if (currentPath.startsWith('/corporate-admin/inbox')) { activeItem = 'smart-inbox'; title = 'Smart Inbox'; }
      else if (currentPath.startsWith('/corporate-admin/issuance/form-config')) { activeItem = 'issuance-form-config'; title = 'Issuance Form Config'; }
      else if (currentPath.startsWith('/corporate-admin/lg-categories')) { activeItem = 'lg-categories'; title = 'LG Categories'; }
      else if (currentPath.startsWith('/corporate-admin/audit-logs')) { activeItem = 'audit-logs'; title = 'Audit Logs'; }
      else if (currentPath.startsWith('/corporate-admin/reports')) { activeItem = 'reports'; title = 'Reports'; }
      else if (currentPath.startsWith('/corporate-admin/migration-hub')) { activeItem = 'migration-hub'; title = 'Migration Hub'; }
    }
    else if (role === 'end_user') {
      if (currentPath.startsWith('/end-user/dashboard')) { activeItem = 'end-user-dashboard'; title = 'Dashboard'; }
      else if (currentPath.startsWith('/end-user/action-center')) { activeItem = 'end-user-action-center'; title = 'Action Center'; }
      else if (currentPath.startsWith('/end-user/inbox')) { activeItem = 'smart-inbox'; title = 'Smart Inbox'; }
      else if (currentPath.startsWith('/end-user/lg-records/new')) { activeItem = 'end-user-record-new-lg'; title = 'Record New LG'; }
      else if (currentPath.startsWith('/end-user/lg-records')) { activeItem = 'end-user-manage-lg-records'; title = 'Manage LG Records'; }
      else if (currentPath.startsWith('/end-user/pending-approvals')) { activeItem = 'end-user-pending-approvals'; title = 'Withdraw Request'; }
      else if (currentPath.startsWith('/end-user/internal-owners') || currentPath.startsWith('/end-user/internal-data')) { activeItem = 'end-user-internal-owners'; title = 'Manage Internal Data'; }
      else if (currentPath.startsWith('/end-user/quotations/active') || currentPath.startsWith('/end-user/quotations/new')) { activeItem = 'end-user-quotations-active'; title = 'New & Active Quotations'; }
      else if (currentPath.startsWith('/end-user/quotations/history') || currentPath.startsWith('/end-user/quotations/dashboard') || currentPath.startsWith('/end-user/quotations')) { activeItem = 'end-user-quotations-history'; title = 'Quotation History'; }
      else if (currentPath.startsWith('/end-user/issuance/requests')) { activeItem = 'issuance-requests'; title = 'Issuance Requests'; }
      else if (currentPath.startsWith('/end-user/issuance/issued-lgs')) { activeItem = 'issuance-issued-lgs'; title = 'Issued LGs'; }
      else if (currentPath.startsWith('/end-user/issuance/reconciliation')) { activeItem = 'issuance-reconciliation'; title = 'Pos. Reconciliation'; }
      else if (currentPath.startsWith('/end-user/reconciliation/cash-intelligence')) { activeItem = 'end-user-recon-cash'; title = 'Cash Flow & Liquidity Forecast'; }
      else if (currentPath.startsWith('/end-user/reconciliation/workspace')) { activeItem = 'end-user-recon-workspace'; title = 'Master Workspace'; }
      else if (currentPath.startsWith('/end-user/reconciliation/export')) { activeItem = 'end-user-recon-export'; title = 'Accounting Export'; }
      else if (currentPath.startsWith('/end-user/reconciliation')) { activeItem = 'end-user-recon-ingest'; title = 'Statement Ingestion'; }
      else if (currentPath.startsWith('/end-user/reports')) { activeItem = 'end-user-reports'; title = 'Reports'; }
    }
    else if (role === 'checker') {
      if (currentPath.startsWith('/checker/approval-requests')) { activeItem = 'approval-center-page'; title = 'Approval Center'; }
      else if (currentPath.startsWith('/checker/activity')) { activeItem = 'activity-controls'; title = 'Activity & Controls'; }
      else if (currentPath.startsWith('/checker/issuance/issued-lgs')) { activeItem = 'issuance-issued-lgs'; title = 'Issued LGs'; }
    }
    else if (role === 'viewer') {
      if (currentPath.startsWith('/viewer/dashboard')) { activeItem = 'dashboard'; title = 'Dashboard'; }
      else if (currentPath.startsWith('/viewer/lg-records')) { activeItem = 'lg-records'; title = 'LG Records'; }
      else if (currentPath.startsWith('/viewer/reports')) { activeItem = 'reports'; title = 'Reports'; }
      else if (currentPath.startsWith('/viewer/notifications')) { activeItem = 'notifications'; title = 'Notifications'; }
      else if (currentPath.startsWith('/viewer/profile')) { activeItem = 'profile'; title = 'My Profile'; }
    }

    return { activeItem, title };
  };

  useEffect(() => {
    const { activeItem, title } = getActiveState(location.pathname, userRole);
    setActiveMenuItem(activeItem);
    setHeaderTitle(title);
    if (typeof document !== 'undefined' && title) {
      document.title = `${title} — Grow Treasury`;
    }
  }, [location.pathname, userRole]);

  // --- 1b. POST-LOGIN HABIT SETTLE OBSERVER (Runs once per login, then turns off) ---
  useEffect(() => {
    let effectiveUserId = userId;
    if (!effectiveUserId) {
      try {
        effectiveUserId = localStorage.getItem('user_id');
      } catch {}
    }

    const fullPath = `${location.pathname || ''}${location.search || ''}${location.hash || ''}`;
    trackAuthenticatedRoute(fullPath, effectiveUserId);

    if (!getActiveOrientation(effectiveUserId)) return undefined;

    const hub = normalizeToHub(location.pathname, userRole, {
      hasCustodyModule,
      hasIssuanceModule,
      hasQuotationModule,
      hasReconciliationModule,
    });
    if (!hub) return undefined;

    let remainingMs = SETTLE_DWELL_MS;
    let activeStart = (typeof document === 'undefined' || !document.hidden) ? Date.now() : null;
    let timerId = null;

    const scheduleSettle = () => {
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(() => {
        if (getActiveOrientation(effectiveUserId)) {
          recordSettledHub(effectiveUserId, hub.path);
        }
      }, remainingMs);
    };

    if (activeStart !== null) {
      scheduleSettle();
    }

    const handleVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        if (timerId) {
          clearTimeout(timerId);
          timerId = null;
        }
        if (activeStart !== null) {
          remainingMs = Math.max(1000, remainingMs - (Date.now() - activeStart));
          activeStart = null;
        }
      } else if (activeStart === null && getActiveOrientation(effectiveUserId)) {
        activeStart = Date.now();
        scheduleSettle();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      if (timerId) clearTimeout(timerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [
    location.pathname,
    location.search,
    location.hash,
    userId,
    userRole,
    hasCustodyModule,
    hasIssuanceModule,
    hasQuotationModule,
    hasReconciliationModule,
  ]);

  // --- 2. NOTIFICATIONS LOGIC ---
  useEffect(() => {
    // Optimization: End Users AND Corporate Admins fetch their own notifications in their layouts.
    if (userRole === 'end_user' || userRole === 'corporate_admin') return;

    const loadNotifications = async () => {
      try {
        const data = await fetchActiveSystemNotifications();
        setSystemNotifications(data);
      } catch (error) {
        console.error("Failed to load system notifications in layout", error);
      }
    };
    loadNotifications();
  }, [userRole]);

  const [isAiMinimized, setIsAiMinimized] = useState(() => {
    try {
      return localStorage.getItem('ai_assistant_minimized') === 'true';
    } catch {
      return false;
    }
  });

  const toggleAiMinimized = (e) => {
    e.stopPropagation();
    setIsAiMinimized((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ai_assistant_minimized', String(next));
      } catch {}
      return next;
    });
  };

  // --- Global Deal Acceptance Alert Poller ---
  useEffect(() => {
    // Super Admin / Platform Owner never accepts corporate deals, only tenant roles do
    const eligibleRoles = ['corporate_admin', 'end_user', 'checker', 'approver'];
    if (!hasQuotationModule || !eligibleRoles.includes(userRole)) {
      setPendingDeal(null);
      return;
    }

    const alertEndpoint = (userRole === 'end_user')
      ? '/end-user/quotations/active-acceptance-alert'
      : '/corporate-admin/quotations/active-acceptance-alert';

    let isMounted = true;
    let timerId = null;
    let precisionTimerId = null;
    let channel = null;

    // BroadcastChannel: Synchronizes deal alerts across multiple tabs locally in < 1ms
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        channel = new BroadcastChannel('grow_quotation_alert_channel');
        channel.onmessage = (event) => {
          if (!isMounted) return;
          const data = event.data;
          if (data && data.type === 'DEAL_ALERT_UPDATE') {
            if (data.deal) {
              setPendingDeal(data.deal);
            } else {
              setPendingDeal(null);
            }
            if (data.sidebarStatus) {
              setQuotationSidebarStatus(data.sidebarStatus);
            }
          } else if (data && data.type === 'TRIGGER_IMMEDIATE_CHECK') {
            pollActiveDeal();
          }
        };
      } catch (bcErr) {
        console.warn('BroadcastChannel initialization failed, falling back to local polling:', bcErr);
      }
    }

    const broadcastDealState = (deal, sidebarStatus) => {
      if (channel) {
        try {
          channel.postMessage({ type: 'DEAL_ALERT_UPDATE', deal, sidebarStatus });
        } catch (e) {}
      }
    };

    const schedulePrecisionTransition = (sidebarStatus) => {
      if (precisionTimerId) {
        clearTimeout(precisionTimerId);
        precisionTimerId = null;
      }
      if (!sidebarStatus) return;
      const nowMs = Date.now();
      let nextTransitionMs = null;

      if (sidebarStatus.earliest_window_start) {
        const startMs = new Date(sidebarStatus.earliest_window_start).getTime() - nowMs;
        if (startMs > 0 && startMs < 3600000) {
          nextTransitionMs = startMs + 250;
        }
      }
      if (sidebarStatus.earliest_window_end) {
        const endMs = new Date(sidebarStatus.earliest_window_end).getTime() - nowMs;
        if (endMs > 0 && endMs < 3600000) {
          nextTransitionMs = nextTransitionMs !== null ? Math.min(nextTransitionMs, endMs + 250) : (endMs + 250);
        }
      }
      if (nextTransitionMs !== null) {
        precisionTimerId = setTimeout(() => {
          if (isMounted) pollActiveDeal();
        }, nextTransitionMs);
      }
    };

    const pollActiveDeal = async () => {
      if (!isMounted) return;
      if (timerId) clearTimeout(timerId);

      // If tab is in background, pause polling entirely to avoid lock contention
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }

      try {
        const res = await apiClient.get(alertEndpoint);
        if (!isMounted) return;

        let nextSidebarStatus = res.data?.sidebar_status;
        if (!nextSidebarStatus) {
          try {
            if (userRole === 'corporate_admin') {
              const [pendingRes, cancelRes, historyRes] = await Promise.all([
                apiClient.get('/corporate-admin/quotations/pending-approvals').catch(() => ({ data: [] })),
                apiClient.get('/corporate-admin/quotations/cancellation-requests').catch(() => ({ data: [] })),
                apiClient.get('/end-user/quotations/').catch(() => ({ data: [] })),
              ]);
              nextSidebarStatus = computeSidebarStatusFromRfqs(
                historyRes.data || [],
                pendingRes.data || [],
                cancelRes.data || []
              );
            } else {
              const historyRes = await apiClient.get('/end-user/quotations/').catch(() => ({ data: [] }));
              nextSidebarStatus = computeSidebarStatusFromRfqs(historyRes.data || []);
            }
          } catch {
            nextSidebarStatus = {
              live_count: 0,
              pending_approval_count: 0,
              needs_revision_count: 0,
              scheduled_count: 0,
            };
          }
        }
        if (!isMounted) return;

        setQuotationSidebarStatus(nextSidebarStatus);
        schedulePrecisionTransition(nextSidebarStatus);

        if (res.data?.has_pending_deal && res.data?.deal) {
          const deal = res.data.deal;
          setPendingDeal(deal);
          broadcastDealState(deal, nextSidebarStatus);
          // Crucial Acceptance Window: 500ms sync so countdown and decision state have 0 latency
          timerId = setTimeout(pollActiveDeal, 500);
        } else {
          setPendingDeal(null);
          broadcastDealState(null, nextSidebarStatus);

          // Adaptive Cadence based on quotation context & active/pending state
          const pathname = location.pathname || '';
          const isQuotationRoute = pathname.includes('/quotation');
          const isResultsView = pathname.includes('/quotations/results');
          const hasActiveOrPendingRfqs = Boolean(
            nextSidebarStatus.live_count > 0 ||
            nextSidebarStatus.pending_approval_count > 0 ||
            nextSidebarStatus.needs_revision_count > 0 ||
            nextSidebarStatus.scheduled_count > 0
          );

          if (isResultsView || nextSidebarStatus.live_count > 0) {
            // Live tender view or active live RFQ: poll at 5 seconds
            timerId = setTimeout(pollActiveDeal, 5000);
          } else if (isQuotationRoute || hasActiveOrPendingRfqs) {
            // Quotation pages or pending approval active: 10s polling
            timerId = setTimeout(pollActiveDeal, 10000);
          } else {
            // Non-quotation corporate pages with no active RFQs: 15s background check
            timerId = setTimeout(pollActiveDeal, 15000);
          }
        }
      } catch (err) {
        if (!isMounted) return;
        if (err.response && (err.response.status === 403 || err.response.status === 401)) {
          return;
        }
        timerId = setTimeout(pollActiveDeal, 15000);
      }
    };

    // Initial check on mount
    pollActiveDeal();

    // Instant zero-delay trigger on window closure or explicit deal events
    const handleImmediateCheck = () => {
      if (timerId) clearTimeout(timerId);
      pollActiveDeal();
      if (channel) {
        try {
          channel.postMessage({ type: 'TRIGGER_IMMEDIATE_CHECK' });
        } catch (e) {}
      }
    };

    const handleSidebarStatusUpdated = (event) => {
      if (!isMounted || !event?.detail) return;
      setQuotationSidebarStatus(event.detail);
      schedulePrecisionTransition(event.detail);
      if (channel) {
        try {
          channel.postMessage({ type: 'DEAL_ALERT_UPDATE', deal: null, sidebarStatus: event.detail });
        } catch (e) {}
      }
    };

    // Instant wake-up when user switches focus to this tab
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        handleImmediateCheck();
      }
    };

    window.addEventListener('check-deal-acceptance', handleImmediateCheck);
    window.addEventListener('quotation-window-closed', handleImmediateCheck);
    window.addEventListener('quotation-deal-resolved', handleImmediateCheck);
    window.addEventListener('quotation-sidebar-status-updated', handleSidebarStatusUpdated);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      if (timerId) clearTimeout(timerId);
      if (precisionTimerId) clearTimeout(precisionTimerId);
      if (channel) {
        try {
          channel.close();
        } catch (e) {}
      }
      window.removeEventListener('check-deal-acceptance', handleImmediateCheck);
      window.removeEventListener('quotation-window-closed', handleImmediateCheck);
      window.removeEventListener('quotation-deal-resolved', handleImmediateCheck);
      window.removeEventListener('quotation-sidebar-status-updated', handleSidebarStatusUpdated);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasQuotationModule, userRole, location.pathname]);

  // Helper to wrap layout with AI Assistant trigger & modal
  const renderWithAiAssistant = (layoutComponent) => (
    <>
      {layoutComponent}

      {/* Floating AI Assistant Trigger Button (Minimizable & Non-obstructive) */}
      <div className="fixed bottom-4 right-4 z-40 flex items-center pointer-events-auto">
        {isAiMinimized ? (
          <div className="relative group">
            <button
              onClick={() => setIsAiModalOpen(true)}
              className="w-10 h-10 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-105 flex items-center justify-center border border-white/30"
              title="Open AI Assistant (Click '+' to expand button)"
              aria-label="Open AI Assistant"
            >
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            </button>
            <button
              onClick={toggleAiMinimized}
              className="absolute -top-1 -left-1 w-4 h-4 bg-slate-800 hover:bg-slate-950 text-white rounded-full text-[10px] font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow"
              title="Expand AI Assistant label"
              aria-label="Expand AI button"
            >
              +
            </button>
          </div>
        ) : (
          <div className="flex items-center bg-gradient-to-r from-indigo-600 to-purple-600 rounded-full shadow-2xl border border-white/20 p-0.5 group">
            <button
              onClick={() => setIsAiModalOpen(true)}
              className="flex items-center space-x-2 pl-3.5 pr-2.5 py-1.5 text-white transition-all duration-200 cursor-pointer"
              title="Grow AI Treasury & Platform Assistant (AR / EN)"
            >
              <Sparkles className="w-4 h-4 text-amber-300 animate-pulse group-hover:rotate-12 transition-transform" />
              <span className="font-bold text-xs sm:text-sm tracking-wide">AI Assistant</span>
            </button>
            <button
              onClick={toggleAiMinimized}
              className="w-6 h-6 mr-1 rounded-full text-white/70 hover:text-white hover:bg-white/20 flex items-center justify-center text-xs font-bold transition-colors"
              title="Minimize AI button to icon"
              aria-label="Minimize button"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      <AIQueryAssistantModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        userRole={userRole}
        isTrial={Boolean(isTrial || isCachedTrialSession(customerId))}
        initialPrompt={aiInitialPrompt}
        onConsumeInitialPrompt={() => setAiInitialPrompt('')}
      />

      {pendingDeal && (
        <GlobalDealAcceptanceModal
          deal={pendingDeal}
          userRole={userRole}
          onClose={() => setPendingDeal(null)}
          onResolve={() => setPendingDeal(null)}
        />
      )}
    </>
  );

  const trialExp = useTrialExperience({
    userRole,
    customerId,
    isTrialToken: isTrial,
    pathname: location.pathname,
    search: location.search,
  });

  const moduleFlags = {
    hasCustodyModule,
    hasIssuanceModule,
    hasQuotationModule,
    hasReconciliationModule,
  };

  const handleGoToTrialHome = () => {
    if (trialExp.uiMode !== 'guided') {
      trialExp.setUiMode('guided');
    }
    const homeDest =
      trialExp.activeRole === 'corporate_admin'
        ? '/corporate-admin/dashboard'
        : '/end-user/dashboard';
    trialExp.navigateTrialTarget(homeDest, null);
  };

  // --- 3. RENDERING ---
  const trialShellBanner = trialExp.isTrial ? (
    <TrialExperienceShell
      isTrial={trialExp.isTrial}
      sandboxStatus={trialExp.sandboxStatus}
      activeRole={trialExp.activeRole}
      showGuidedHome={trialExp.showGuidedHome}
      isSwitchingRole={trialExp.isSwitchingRole}
      isFastForwarding={trialExp.isFastForwarding}
      isFastForwardingCustody={trialExp.isFastForwardingCustody}
      isRefreshingSim={trialExp.isRefreshingSim}
      downloadingSampleId={trialExp.downloadingSampleId}
      autoLoadingActionId={trialExp.autoLoadingActionId}
      isSubmittingFeedback={trialExp.isSubmittingFeedback}
      behindScenesReceipt={trialExp.behindScenesReceipt}
      onDismissBehindScenesReceipt={trialExp.dismissBehindScenesReceipt}
      onAskAiWithPrompt={(promptText) => {
        setAiInitialPrompt(promptText || '');
        setIsAiModalOpen(true);
      }}
      onNavigateTarget={trialExp.navigateTrialTarget}
      onGoToTrialHome={handleGoToTrialHome}
      onDownloadSample={trialExp.downloadSampleFile}
      onAutoLoadSample={trialExp.autoLoadSampleScenario}
      onFastForwardRfq={trialExp.fastForwardRfq}
      onFastForwardCustody={trialExp.fastForwardCustodyDelay}
      onRefreshStatus={trialExp.refreshTrialStatus}
      onSubmitFeedback={trialExp.submitTrialFeedback}
    />
  ) : null;

  const trialSidebarOverride =
    trialExp.isTrial && trialExp.uiMode === 'guided'
      ? (isCollapsed, isDrawer) => (
          <TrialGuidedSidebar
            isCollapsed={isCollapsed}
            isDrawer={isDrawer}
            pathname={location.pathname}
            search={location.search}
            activeRole={trialExp.activeRole}
            sandboxStatus={trialExp.sandboxStatus}
            moduleFlags={moduleFlags}
            isSwitchingRole={trialExp.isSwitchingRole}
            onNavigateTarget={trialExp.navigateTrialTarget}
            onUnlockFullMenu={() => trialExp.setUiMode('full')}
          />
        )
      : null;

  const trialSidebarHeaderSlot =
    trialExp.isTrial && trialExp.uiMode === 'full'
      ? (isCollapsed, isDrawer) => (
          <TrialFullModeSidebarHeader
            isCollapsed={isCollapsed}
            isDrawer={isDrawer}
            activeRole={trialExp.activeRole}
            personas={trialExp.sandboxStatus?.personas || []}
            isSwitchingRole={trialExp.isSwitchingRole}
            onSwitchToGuided={handleGoToTrialHome}
            onSwitchPersona={trialExp.switchPersona}
          />
        )
      : null;

  const trialMainOverride =
    trialExp.isTrial && trialExp.showGuidedHome ? (
      <TrialGuidedHome
        sandboxStatus={trialExp.sandboxStatus}
        activeRole={trialExp.activeRole}
        moduleFlags={moduleFlags}
        isSwitchingRole={trialExp.isSwitchingRole}
        downloadingSampleId={trialExp.downloadingSampleId}
        isDownloadingSummary={trialExp.isDownloadingSummary}
        isPurgingData={trialExp.isPurgingData}
        isInvitingColleague={trialExp.isInvitingColleague}
        isSubmittingFeedback={trialExp.isSubmittingFeedback}
        onNavigateTarget={trialExp.navigateTrialTarget}
        onDownloadSample={trialExp.downloadSampleFile}
        onDownloadValueSummary={trialExp.downloadValueSummaryPdf}
        onPurgeUploadedData={trialExp.purgeUploadedTestData}
        onInviteColleague={trialExp.inviteColleague}
        onSubmitFeedback={trialExp.submitTrialFeedback}
        onOpenAiAssistant={() => setIsAiModalOpen(true)}
        onUnlockFullMenu={() => trialExp.setUiMode('full')}
      />
    ) : null;

  const hideRoleSubtitleInGuided = Boolean(trialExp.isTrial && trialExp.uiMode === 'guided');

  if (userRole === 'system_owner') {
    return renderWithAiAssistant(
      <SidebarLayout
        onLogout={onLogout}
        userEmail={userEmail}
        userName={userName}
        activeMenuItem={activeMenuItem}
        headerTitle={headerTitle}
        systemNotifications={systemNotifications}
      >
        <Outlet />
      </SidebarLayout>
    );
  } else if (userRole === 'corporate_admin' || userRole === 'checker') {
    return renderWithAiAssistant(
      <CorporateAdminLayout
        onLogout={onLogout}
        userEmail={userEmail}
        userName={userName}
        activeMenuItem={activeMenuItem}
        customerName={customerName}
        customerId={customerId}
        headerTitle={headerTitle}
        // CorporateAdminLayout fetches its own notifications now
        subscriptionStatus={subscriptionStatus}
        subscriptionEndDate={subscriptionEndDate}
        hasCustodyModule={hasCustodyModule}
        hasIssuanceModule={hasIssuanceModule}
        hasQuotationModule={hasQuotationModule}
        hasReconciliationModule={hasReconciliationModule}
        isChecker={userRole === 'checker'}
        quotationSidebarStatus={quotationSidebarStatus}
        topBanner={trialShellBanner}
        sidebarOverride={trialSidebarOverride}
        sidebarHeaderSlot={trialSidebarHeaderSlot}
        mainContentOverride={trialMainOverride}
        hideRoleSubtitle={hideRoleSubtitleInGuided}
      >
        <Outlet />
      </CorporateAdminLayout>
    );
  } else if (userRole === 'end_user') {
    return renderWithAiAssistant(
      <EndUserLayout
        onLogout={onLogout}
        userEmail={userEmail}
        userName={userName}
        activeMenuItem={activeMenuItem}
        customerName={customerName}
        customerId={customerId}
        headerTitle={headerTitle}
        subscriptionStatus={subscriptionStatus}
        subscriptionEndDate={subscriptionEndDate}
        userPermissions={userPermissions}
        hasCustodyModule={hasCustodyModule}
        hasIssuanceModule={hasIssuanceModule}
        hasQuotationModule={hasQuotationModule}
        hasReconciliationModule={hasReconciliationModule}
        quotationSidebarStatus={quotationSidebarStatus}
        topBanner={trialShellBanner}
        sidebarOverride={trialSidebarOverride}
        sidebarHeaderSlot={trialSidebarHeaderSlot}
        mainContentOverride={trialMainOverride}
        hideRoleSubtitle={hideRoleSubtitleInGuided}
      >
        <Outlet />
      </EndUserLayout>
    );
  } else if (userRole === 'viewer') {
    return renderWithAiAssistant(
      <ViewerLayout
        onLogout={onLogout}
        userEmail={userEmail}
        userName={userName}
        activeMenuItem={activeMenuItem}
        customerName={customerName}
        headerTitle={headerTitle}
        systemNotifications={systemNotifications}
      >
        <Outlet />
      </ViewerLayout>
    );
  } else {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        <p className="text-sm font-medium text-slate-500">Loading workspace...</p>
      </div>
    );
  }
}


export default ProtectedLayout;