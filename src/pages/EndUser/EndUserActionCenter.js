// frontend/src/pages/EndUser/EndUserActionCenter.js
import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest, API_BASE_URL, getAuthToken } from '../../services/apiService';
import { openPendingTab } from '../../utils/navUtils';
import { 
    Loader2, AlertCircle, Clock, FileText, Repeat, CalendarPlus, 
    Truck, Building, Mail, Printer, CheckCircle2, ArrowRight, ChevronDown, ChevronUp,
    ClipboardCheck, Wrench, History
} from 'lucide-react';
import { toast } from 'react-toastify';
import moment from 'moment';
import { useNavigate } from 'react-router-dom';

import ExtendLGModal from '../../components/Modals/ExtendLGModal';
import RecordDeliveryModal from '../../components/Modals/RecordDeliveryModal';
import RecordBankReplyModal from '../../components/Modals/RecordBankReplyModal';
import BulkRemindersModal from '../../components/Modals/BulkRemindersModal';
import RunAutoRenewalModal from '../../components/Modals/RunAutoRenewalModal';
import BulkPrintModal from '../../components/Modals/BulkPrintModal';
import { hasAnyCachedTrialSession } from '../../components/Trial/useTrialExperience';

// --- UI COMPONENTS ---
const GracePeriodTooltip = ({ children, isGracePeriod }) => {
    if (!isGracePeriod) return children;
    return (
        <div className="relative group inline-flex flex-col items-center">
            {children}
            <div className="absolute bottom-full mb-2 hidden group-hover:flex flex-col items-center z-50 w-64">
                <div className="bg-gray-900 text-white text-xs rounded shadow-lg p-3 text-center leading-relaxed">
                    Subscription Grace Period Active. <br/> This action is temporarily restricted.
                </div>
                <div className="w-3 h-3 -mt-2 rotate-45 bg-gray-900"></div>
            </div>
        </div>
    );
};

const EmptyState = ({ icon: Icon, title, description }) => (
    <div className="flex flex-col items-center justify-center py-8 px-4 text-center border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/50">
        <div className="bg-white p-3 rounded-full shadow-sm mb-3">
            <Icon className="h-6 w-6 text-gray-400" />
        </div>
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        <p className="text-sm text-gray-500 max-w-sm mt-1">{description}</p>
    </div>
);

const StatCard = ({ title, count, icon: Icon, colorClass, bgClass, onClick }) => (
    <div 
        onClick={onClick}
        className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200/90 flex items-center justify-between transition-all duration-200 hover:shadow-md hover:border-slate-300 cursor-pointer group select-none"
    >
        <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 group-hover:text-slate-700 transition-colors">{title}</p>
            <h3 className="text-2xl font-bold text-slate-900 tabular-nums">{count}</h3>
        </div>
        <div className={`p-2.5 rounded-xl ${bgClass} transition-colors duration-200`}>
            <Icon className={`h-5 w-5 ${colorClass}`} />
        </div>
    </div>
);

const StatusBadge = ({ children, type }) => {
    let classes = "bg-gray-100 text-gray-800"; 
    if (type === 'critical') classes = "bg-red-100 text-red-700 border border-red-200";
    if (type === 'warning') classes = "bg-orange-100 text-orange-800 border border-orange-200";
    if (type === 'success') classes = "bg-green-100 text-green-700 border border-green-200";
    if (type === 'neutral') classes = "bg-gray-100 text-gray-600 border border-gray-200";

    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${classes}`}>
            {children}
        </span>
    );
};

// --- MAIN COMPONENT ---

function EndUserActionCenter({ isGracePeriod, isCorporateAdminView = false }) {
    const navigate = useNavigate();
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState('');

    // Subscription module flags (decoded from JWT)
    const [hasIssuanceModule, setHasIssuanceModule] = useState(false);
    const [hasCustodyModule, setHasCustodyModule] = useState(true); // default true for backward compat
    
    const [lgRenewalList, setLgRenewalList] = useState([]);
    const [instructionsUndelivered, setInstructionsUndelivered] = useState([]);
    const [instructionsNoReply, setInstructionsNoReply] = useState([]);
    const [approvedPendingPrints, setApprovedPendingPrints] = useState([]);

	// Accordion States
    const [isPrintingOpen, setIsPrintingOpen] = useState(true);
    const [isRenewalsOpen, setIsRenewalsOpen] = useState(true);
    const [isDeliveryOpen, setIsDeliveryOpen] = useState(true);
    const [isRepliesOpen, setIsRepliesOpen] = useState(true);

    // Issuance Module Data (module-gated — only populated if subscribed)
    const [issuanceApprovedRequests, setIssuanceApprovedRequests] = useState([]);
    const [issuanceApprovedMaintenance, setIssuanceApprovedMaintenance] = useState([]);
    const [issuanceApproachingExpiry, setIssuanceApproachingExpiry] = useState([]);
    const [isApprovedRequestsOpen, setIsApprovedRequestsOpen] = useState(true);
    const [isApprovedMaintenanceOpen, setIsApprovedMaintenanceOpen] = useState(true);
    const [isIssuanceApproachingExpiryOpen, setIsIssuanceApproachingExpiryOpen] = useState(true);

    // Modal States
    const [showExtendModal, setShowExtendModal] = useState(false);
    const [selectedLgRecordForExtend, setSelectedLgRecordForExtend] = useState(null);
    const [showRecordDeliveryModal, setShowRecordDeliveryModal] = useState(false);
    const [selectedInstructionForDelivery, setSelectedInstructionForDelivery] = useState(null);
    const [showRecordBankReplyModal, setShowRecordBankReplyModal] = useState(false);
    const [selectedInstructionForReply, setSelectedInstructionForReply] = useState(null);
    const [showBulkRemindersModal, setShowBulkRemindersModal] = useState(false);
    const [showRunAutoRenewalModal, setShowRunAutoRenewalModal] = useState(false);
    const [autoRenewalModalTab, setAutoRenewalModalTab] = useState('candidates');
    const [showBulkPrintModal, setShowBulkPrintModal] = useState(false);
    const [bulkPrintModalTab, setBulkPrintModalTab] = useState('pending');
    const [sendingReminderId, setSendingReminderId] = useState(null);

    const scrollToSection = (id) => {
        const element = document.getElementById(id);
        if (element) {
            // Scroll within the closest scrollable ancestor (the <main> element)
            // instead of using scrollIntoView which can shift the entire viewport
            // and displace the sidebar on some browsers (Edge).
            const scrollParent = element.closest('main') || element.closest('[class*="overflow-y"]');
            if (scrollParent) {
                const offset = element.offsetTop - scrollParent.offsetTop - 24; // 24px top padding
                scrollParent.scrollTo({ top: offset, behavior: 'smooth' });
            } else {
                element.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    };

    const formatActionTypeLabel = useCallback((actionType) => {
        if (!actionType) return '';
        return actionType.replace(/_/g, ' ').split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(' ');
    }, []);

    const formatAmount = (amount, currencyCode) => {
        if (amount === null || currencyCode === null || currencyCode === undefined || isNaN(parseFloat(amount))) return 'N/A';
        try {
            return `${currencyCode} ${parseFloat(amount).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
        } catch (e) {
            return `${currencyCode} ${parseFloat(amount).toFixed(2)}`;
        }
    };

    const formatDate = (dateString) => dateString ? moment(dateString).format('DD-MMM-YYYY') : 'N/A';

    const getUrgencyStatus = (days, type) => {
        if (type === 'expiry') {
            if (days <= 0) return 'critical';
            if (days <= 30) return 'warning';
            return 'success';
        }
        if (type === 'undelivered') {
            if (days > 7) return 'critical';
            if (days > 3) return 'warning';
            return 'neutral';
        }
        return 'neutral';
    };

    // --- API Interactions ---

    const handleViewLetter = useCallback(async (instructionId, lgNumber = 'N/A') => {
        if (!instructionId) return toast.error('Instruction ID is missing.');
        const authToken = getAuthToken();
        let letterUrl = `${API_BASE_URL}/end-user/lg-records/instructions/${instructionId}/view-letter`;
        if (authToken) letterUrl += `?token=${authToken}&print=true`;

        // Open synchronously within the click gesture so browsers don't block it as a popup
        const popup = window.open(letterUrl, '_blank');
        if (!popup) {
            toast.error('Popup was blocked by your browser. Please allow popups for this site.');
            return;
        }
        toast.success(`Opening letter for LG ${lgNumber}...`);

        if (!isCorporateAdminView) {
            try {
                await apiRequest(`/end-user/lg-records/instructions/${instructionId}/mark-as-accessed-for-print`, 'POST');
            } catch (error) {
                console.error('Failed to mark instruction as accessed for print:', error);
            }
        }
    }, [isCorporateAdminView]);

    const handleViewReminderLetter = useCallback(async (inst) => {
        if (!inst) return toast.error('Instruction is missing.');
        const lgNumber = inst.lg_record?.lg_number || 'N/A';
        const authToken = getAuthToken();
        // NEVER fall back to inst.id on /view-letter (that would open the original extension/amendment letter!)
        const letterUrl = inst.reminder_instruction_id
            ? `${API_BASE_URL}/end-user/lg-records/instructions/${inst.reminder_instruction_id}/view-letter${authToken ? `?token=${authToken}&print=true` : '?print=true'}`
            : `${API_BASE_URL}/end-user/lg-records/instructions/${inst.id}/view-reminder-letter${authToken ? `?token=${authToken}&print=true` : '?print=true'}`;

        const popup = window.open(letterUrl, '_blank');
        if (!popup) {
            toast.error('Popup was blocked by your browser. Please allow popups for this site.');
            return;
        }
        toast.success(`Opening reminder letter for LG ${lgNumber}...`);

        if (!isCorporateAdminView && inst.reminder_instruction_id) {
            try {
                await apiRequest(`/end-user/lg-records/instructions/${inst.reminder_instruction_id}/mark-as-accessed-for-print`, 'POST');
            } catch (error) {
                console.error('Failed to mark reminder as accessed for print:', error);
            }
        }
    }, [isCorporateAdminView]);

    const fetchAllActionCenterData = useCallback(async (isBackground = false) => {
        if (!isBackground) setIsLoading(true);
        setError('');
        try {
            // FIX: Explicitly define URLs because naming conventions differ between endpoints
            const urls = {
                renewal: isCorporateAdminView 
                    ? '/corporate-admin/action-center/lg-for-renewal' 
                    : '/end-user/action-center/lg-for-renewal',
                
                undelivered: isCorporateAdminView 
                    ? '/corporate-admin/action-center/instructions/undelivered' 
                    : '/end-user/action-center/instructions-undelivered', // Note: dash vs slash
                
                awaitingReply: isCorporateAdminView 
                    ? '/corporate-admin/action-center/instructions/awaiting-reply' 
                    : '/end-user/action-center/instructions-awaiting-reply', // Note: dash vs slash
                
                pendingPrint: isCorporateAdminView 
                    ? '/corporate-admin/action-center/requests/pending-print' 
                    : '/end-user/action-center/approved-requests-pending-print' // Note: completely different name
            };

            // Fetch custody data + issuance unified data in parallel (silent catch for issuance — module may not be subscribed)
            const [renewal, undelivered, noReply, pendingPrints, discrepancyPendingPrints, maintPendingPrints,
                   issUnifiedDelivery, issUnifiedBankReply,
                   issApprovedReqs, issApprovedMaint, issExpiry] = await Promise.all([
                apiRequest(urls.renewal, 'GET'),
                apiRequest(urls.undelivered, 'GET'),
                apiRequest(urls.awaitingReply, 'GET'),
                apiRequest(urls.pendingPrint, 'GET'),
                isCorporateAdminView ? Promise.resolve([]) : apiRequest('/end-user/action-center/discrepancy-letters-pending-print', 'GET').catch(() => []),
                apiRequest('/issuance/maintenance/pending-print', 'GET').catch(() => []),
                // Unified issuance action center
                apiRequest('/issuance/action-center/unified-pending-delivery', 'GET').catch(() => []),
                apiRequest('/issuance/action-center/unified-pending-bank-reply', 'GET').catch(() => []),
                apiRequest('/issuance/action-center/approved-requests', 'GET').catch(() => []),
                apiRequest('/issuance/action-center/approved-maintenance', 'GET').catch(() => []),
                apiRequest('/issuance/action-center/approaching-expiry?days_threshold=30', 'GET').catch(() => []),
            ]);
            
            const getCustodyRecipientBankName = (lg) => {
                if (!lg) return 'N/A';
                const bankName = lg.issuing_bank?.name;
                if (bankName && bankName.trim().toUpperCase() !== 'FOREIGN BANK') return bankName;
                if (lg.communication_bank?.name) return lg.communication_bank.name;
                return lg.foreign_bank_name || bankName || 'N/A';
            };

            // Merge custody + discrepancy letters + issuance maintenance pending prints into one list
            const normalizedDiscrepancy = (discrepancyPendingPrints || []).map(inst => ({
                ...inst,
                _source: 'custody_discrepancy',
                _bulk_item_id: inst.id,
                _display_lg_number: inst.lg_record?.lg_number || 'N/A',
                _display_serial: inst.serial_number || '',
                _display_action_type: 'BANK_DISCREPANCY_NOTICE',
                _display_date: inst.details?.bank_terms_admin_approval?.rejected_at || inst.updated_at,
                _display_bank_name: getCustodyRecipientBankName(inst.lg_record),
                _display_entity_name: inst.lg_record?.beneficiary_corporate?.entity_name || 'N/A',
                _display_amount: inst.lg_record?.lg_amount ?? null,
                _display_currency: inst.lg_record?.lg_currency?.iso_code || '',
                _instruction_id: inst.id,
            }));
            const normalizedMaint = (maintPendingPrints || []).map(m => ({
                ...m,
                _source: 'issuance_maintenance',
                _bulk_item_id: m.id,
                _display_lg_number: m.bank_lg_number || m.lg_ref_number || 'N/A',
                _display_serial: m.letter_serial_number || '',
                _display_action_type: m.action_type,
                _display_date: m.executed_at || m.created_at,
                _display_bank_name: m.bank_name || 'N/A',
                _display_entity_name: m.entity_name || 'N/A',
                _display_amount: m.amount ?? null,
                _display_currency: m.currency_code || '',
            }));
            const normalizedCustody = (pendingPrints || []).map(p => ({
                ...p,
                _source: 'custody',
                _bulk_item_id: p.related_instruction?.id || null,
                _display_lg_number: p.lg_record?.lg_number || 'N/A',
                _display_serial: p.related_instruction?.serial_number || '',
                _display_action_type: p.action_type,
                _display_date: p.updated_at,
                _display_bank_name: getCustodyRecipientBankName(p.lg_record),
                _display_entity_name: p.lg_record?.beneficiary_corporate?.entity_name || 'N/A',
                _display_amount: p.lg_record?.lg_amount ?? null,
                _display_currency: p.lg_record?.lg_currency?.iso_code || '',
            }));

            // Merge issuance pending-delivery into custody undelivered
            const normalizedIssDelivery = (issUnifiedDelivery || []).map(d => ({
                ...d,
                _source: d.source === 'maintenance' ? 'issuance_maintenance' : 'issuance_lg',
                _issuance: true,
            }));

            // Merge issuance pending-bank-reply into custody awaiting-reply
            const normalizedIssBankReply = (issUnifiedBankReply || []).map(r => ({
                ...r,
                _source: r.source === 'maintenance' ? 'issuance_maintenance' : 'issuance_lg',
                _issuance: true,
            }));
            
            setLgRenewalList(renewal);
            setInstructionsUndelivered([...(undelivered || []).map(u => ({ ...u, _issuance: false })), ...normalizedIssDelivery]);
            setInstructionsNoReply([...(noReply || []).map(r => ({ ...r, _issuance: false })), ...normalizedIssBankReply]);
            setApprovedPendingPrints([...normalizedDiscrepancy, ...normalizedCustody, ...normalizedMaint]);

            // Module-gated issuance sections
            setIssuanceApprovedRequests(issApprovedReqs || []);
            setIssuanceApprovedMaintenance(issApprovedMaint || []);
            setIssuanceApproachingExpiry(issExpiry || []); 
        } catch (err) {
            console.error(err);
            setError(`Failed to load tasks: ${err.message}`);
        } finally {
            if (!isBackground) setIsLoading(false);
        }
    }, [isCorporateAdminView]);

    const handleActionSuccess = useCallback((updatedRecord = null, latestInstructionId = null) => {
        setShowExtendModal(false); setSelectedLgRecordForExtend(null);
        setShowRecordDeliveryModal(false); setSelectedInstructionForDelivery(null);
        setShowRecordBankReplyModal(false); setSelectedInstructionForReply(null);
        setShowBulkRemindersModal(false); setShowRunAutoRenewalModal(false);
        
        fetchAllActionCenterData(true); 

        if (latestInstructionId) {
            const lgNumber = selectedLgRecordForExtend?.lg_number || 'N/A';
            setTimeout(() => handleViewLetter(latestInstructionId, lgNumber), 100);
        }
    }, [fetchAllActionCenterData, selectedLgRecordForExtend, handleViewLetter]);

    useEffect(() => {
        // Decode module flags from JWT
        try {
            const token = localStorage.getItem('jwt_token');
            if (token) {
                const payload = JSON.parse(atob(token.split('.')[1]));
                setHasIssuanceModule(!!payload.has_issuance_module);
                // has_custody_module defaults true in token (see SecurityPy), treat undefined as true
                setHasCustodyModule(payload.has_custody_module !== false);
            }
        } catch (e) { /* ignore */ }
        fetchAllActionCenterData();

        if (!hasAnyCachedTrialSession()) return undefined;
        const handleTrialFastForward = () => {
            setIsRepliesOpen(true);
            fetchAllActionCenterData(true);
            setTimeout(() => scrollToSection('section-replies'), 220);
        };
        window.addEventListener('grow-trial-custody-fast-forwarded', handleTrialFastForward);
        return () => window.removeEventListener('grow-trial-custody-fast-forwarded', handleTrialFastForward);
    }, [fetchAllActionCenterData]);

    const handleViewDetails = (lgRecordId) => {
        const path = isCorporateAdminView 
            ? `/corporate-admin/lg-records/${lgRecordId}` 
            : `/end-user/lg-records/${lgRecordId}`;
        navigate(path);
    };

    const handlePrintApprovedLetter = async (instructionId, lgNumber) => {
        if (isGracePeriod) return toast.warn("Subscription Grace Period: Action disabled.");
        await handleViewLetter(instructionId, lgNumber);
        fetchAllActionCenterData(true);
    };

    const handlePrintDiscrepancyLetter = (instructionId, lgNumber = 'N/A') => {
        if (isGracePeriod) return toast.warn("Subscription Grace Period: Action disabled.");
        if (!instructionId) return toast.error("Instruction ID is missing.");
        const authToken = getAuthToken();
        let letterUrl = `${API_BASE_URL}/end-user/lg-records/instructions/${instructionId}/view-discrepancy-letter`;
        if (authToken) letterUrl += `?token=${authToken}&print=true`;
        window.open(letterUrl, '_blank');
        toast.info(`Opening Bank Discrepancy Notice for LG ${lgNumber}...`);
        setTimeout(() => fetchAllActionCenterData(true), 1200);
    };

    const handlePrintMaintenanceLetter = async (actionId) => {
        if (isGracePeriod) return toast.warn("Subscription Grace Period: Action disabled.");
        const tab = openPendingTab('Loading Maintenance Letter...');
        try {
            const blob = await apiRequest(`/issuance/maintenance/${actionId}/document/letter`, 'GET', null, 'application/json', 'blob');
            tab.setBlob(blob);
            // Mark as printed
            await apiRequest(`/issuance/maintenance/${actionId}/mark-printed`, 'POST').catch(() => {});
            toast.success('Letter opened for printing.');
            fetchAllActionCenterData(true);
        } catch (err) {
            tab.close();
            console.error(err);
            toast.error(`Failed to open letter: ${err.message}`);
        }
    };

    const handleSendReminder = async (instructionId, serialNumber) => {
        if (isGracePeriod) return toast.warn("Subscription Grace Period: Action disabled.");
        if (sendingReminderId === instructionId) return;
        const authToken = getAuthToken();
        if (!authToken) return toast.error("Authentication required.");

        const tab = openPendingTab('Generating Bank Reminder Letter...');
        setSendingReminderId(instructionId);
        try {
            const response = await apiRequest(`/end-user/lg-records/instructions/${instructionId}/send-reminder-to-bank`, 'POST', null, 'application/json', 'text');
            if (response) {
                setInstructionsNoReply((prev) =>
                    prev.map((item) =>
                        !item._issuance && item.id === instructionId
                            ? { ...item, has_reminder_sent: true, reminder_sent_at: new Date().toISOString() }
                            : item
                    )
                );
                if (tab.setHtml(response)) {
                    toast.info(`Reminder generated for #${serialNumber}.`);
                } else {
                    toast.warn("Reminder sent, but the print tab was blocked by your browser. Click Reprint to view it.");
                }
                setTimeout(() => fetchAllActionCenterData(true), 1000);
            } else {
                tab.close();
                toast.error("Server returned no content.");
            }
        } catch (error) {
            tab.close();
            console.error(error);
            toast.error(`Failed to send reminder: ${error.message}`);
            if (String(error?.message || '').toLowerCase().includes('already been sent')) {
                fetchAllActionCenterData(true);
            }
        } finally {
            setSendingReminderId(null);
        }
    };

    // --- RENDER ---

    return (
        <div className="w-full min-w-0">
            
            {/* Header Section */}
            <div className="mb-4">
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                    Action Center {isCorporateAdminView && <span className="text-sm font-normal text-slate-500 ml-2">(Read Only)</span>}
                </h1>
                <p className="mt-0.5 text-sm text-slate-500">Overview of pending tasks, renewals, and bank communications.</p>
            </div>

            {error && (
                <div className="mb-4 bg-rose-50 border border-rose-200 p-3.5 rounded-xl flex items-start">
                    <AlertCircle className="h-5 w-5 text-rose-500 mr-3 mt-0.5 shrink-0" />
                    <div>
                        <h3 className="text-sm font-semibold text-rose-800">Error loading data</h3>
                        <p className="text-sm text-rose-700 mt-0.5">{error}</p>
                    </div>
                </div>
            )}

            {isLoading ? (
                <div className="flex flex-col justify-center items-center py-14">
                    <Loader2 className="animate-spin h-9 w-9 text-indigo-600 mb-3" />
                    <p className="text-sm text-slate-500 font-medium">Synchronizing with records...</p>
                </div>
            ) : (
                <>
                    {/* Stats Dashboard — module-aware */}
                    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-5 ${
                        (hasIssuanceModule && hasCustodyModule) ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
                    }`}>
                        <StatCard 
                            title="Pending Prints" 
                            count={approvedPendingPrints.length} 
                            icon={Printer} 
                            bgClass="bg-purple-100" 
                            colorClass="text-purple-600"
                            onClick={() => scrollToSection('section-printing')}
                        />
                        {/* Pending Issuances — issuance module only, shown BEFORE Due Renewals */}
                        {hasIssuanceModule && (
                            <StatCard 
                                title="Pending Issuances" 
                                count={issuanceApprovedRequests.length} 
                                icon={ClipboardCheck} 
                                bgClass="bg-green-100" 
                                colorClass="text-green-600"
                                onClick={() => scrollToSection('section-iss-approved-req')}
                            />
                        )}
                        {/* Due Renewals — custody module only */}
                        {hasCustodyModule && (
                            <StatCard 
                                title="Due Renewals" 
                                count={lgRenewalList.length} 
                                icon={Clock} 
                                bgClass="bg-orange-100" 
                                colorClass="text-orange-600"
                                onClick={() => scrollToSection('section-renewals')}
                            />
                        )}
                        <StatCard 
                            title="Awaiting Delivery" 
                            count={instructionsUndelivered.length} 
                            icon={Truck} 
                            bgClass="bg-blue-100" 
                            colorClass="text-blue-600" 
                            onClick={() => scrollToSection('section-delivery')}
                        />
                        <StatCard 
                            title="Bank Replies" 
                            count={instructionsNoReply.length} 
                            icon={Building} 
                            bgClass="bg-teal-100" 
                            colorClass="text-teal-600" 
                            onClick={() => scrollToSection('section-replies')}
                        />
                    </div>

                    <div className="space-y-4">
         {/* 1. Printing Section */}
<div id="section-printing" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
    {/* Header: Consistent Flex Layout */}
    <div 
        className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
        onClick={() => setIsPrintingOpen(!isPrintingOpen)}
    >
        <div className="flex items-center space-x-3 flex-1 flex-wrap gap-2">
            <div className="p-2 bg-purple-100 rounded-xl">
                <Printer className="h-4 w-4 text-purple-600" />
            </div>
            <h2 className="text-base font-bold text-slate-900 flex-1">Approved Requests Pending Print</h2>
            {!isCorporateAdminView && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        setBulkPrintModalTab('history');
                        setShowBulkPrintModal(true);
                    }}
                    className="inline-flex items-center justify-center px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 shadow-2xs transition-all active:scale-95"
                    title="View previous bulk print batches and re-print letters"
                >
                    <History className="h-4 w-4 mr-1.5" /> Previous Prints / Re-print
                </button>
            )}
        </div>

        {/* Bulk Print Action */}
        {!isCorporateAdminView && approvedPendingPrints.length > 0 && (
            <div className="flex-shrink-0">
                <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            setBulkPrintModalTab('pending');
                            setShowBulkPrintModal(true);
                        }}
                        disabled={isGracePeriod}
                        className={`inline-flex items-center justify-center px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                        <Printer className="h-4 w-4 mr-1.5" /> Bulk Print
                    </button>
                </GracePeriodTooltip>
            </div>
        )}

        {/* Chevron always last */}
        {isPrintingOpen ? <ChevronUp className="h-5 w-5 text-slate-400 flex-shrink-0" /> : <ChevronDown className="h-5 w-5 text-slate-400 flex-shrink-0" />}
    </div>
    
    {/* Content: Conditional rendering based on isPrintingOpen */}
    {isPrintingOpen && (
        approvedPendingPrints.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="All Caught Up" description="No approved requests are waiting to be printed." />
        ) : (
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">LG Number</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Type & Maker</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Approval Date</th>
                            {!isCorporateAdminView && <th className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Action</th>}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-100">
                        {approvedPendingPrints.map((req) => {
                            const isMaint = req._source === 'issuance_maintenance';
                            const isDiscrepancy = req._source === 'custody_discrepancy';
                            return (
                            <tr key={`${req._source || 'custody'}-${req.id}`} className={`${isDiscrepancy ? 'bg-rose-50/40 hover:bg-rose-50/80' : 'hover:bg-slate-50/80'} transition-colors`}>
                                <td className="px-4 py-2.5 whitespace-nowrap">
                                    <span className="text-sm font-bold text-indigo-600">
                                        {req._display_lg_number}
                                    </span>
                                    <div className="text-xs text-slate-500 mt-0.5">
                                        {isMaint ? `Instruction: ${req._display_serial}` : `Ref: ${req._display_serial}`}
                                    </div>
                                    {isMaint && <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 bg-violet-100 text-violet-700 rounded font-medium">Issuance</span>}
                                    {isDiscrepancy && <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 bg-rose-100 text-rose-700 border border-rose-200 rounded font-semibold">Terms Rejected by Admin</span>}
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap">
                                    <div className="text-sm font-medium text-slate-900">
                                        {isDiscrepancy ? 'Discrepancy Notice' : formatActionTypeLabel(req._display_action_type)}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                        {isMaint ? '' : (req.maker_user?.email || '')}
                                    </div>
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap text-xs sm:text-sm text-slate-500 tabular-nums">{formatDate(req._display_date)}</td>
                                {!isCorporateAdminView && (
                                    <td className="px-4 py-2.5 whitespace-nowrap text-right text-sm">
                                        <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                            {isDiscrepancy ? (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handlePrintDiscrepancyLetter(req._instruction_id || req.id, req._display_lg_number);
                                                    }}
                                                    disabled={isGracePeriod}
                                                    className={`inline-flex items-center px-3 py-1.5 border border-rose-300 text-xs font-semibold rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                >
                                                    <Printer className="h-3.5 w-3.5 mr-1.5" /> Print Letter
                                                </button>
                                            ) : (
                                                <button 
                                                    onClick={(e) => { 
                                                        e.stopPropagation();
                                                        if (isMaint) {
                                                            handlePrintMaintenanceLetter(req.id);
                                                        } else {
                                                            req.related_instruction?.id && req.lg_record?.lg_number ? handlePrintApprovedLetter(req.related_instruction.id, req.lg_record.lg_number) : toast.error("Data missing.");
                                                        }
                                                    }}
                                                    disabled={isGracePeriod}
                                                    className={`inline-flex items-center px-3 py-1.5 border border-purple-200 text-xs font-semibold rounded-lg text-purple-700 bg-purple-50 hover:bg-purple-100 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                >
                                                    <Printer className="h-3.5 w-3.5 mr-1.5" /> Print Letter
                                                </button>
                                            )}
                                        </GracePeriodTooltip>
                                    </td>
                                )}
                            </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        )
    )}
</div>

{/* 2. Renewals Section — custody module only */}
{hasCustodyModule && <div id="section-renewals" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
    {/* Header: Consistent Flex Layout */}
    <div 
        className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
        onClick={() => setIsRenewalsOpen(!isRenewalsOpen)}
    >
        <div className="flex items-center space-x-3 flex-1 flex-wrap gap-2">
            <div className="p-2 bg-orange-100 rounded-xl">
                <Clock className="h-4 w-4 text-orange-600" />
            </div>
            <h2 className="text-base font-bold text-slate-900 flex-1">Approaching Expiry / Renewal</h2>
            {!isCorporateAdminView && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        setAutoRenewalModalTab('history');
                        setShowRunAutoRenewalModal(true);
                    }}
                    className="inline-flex items-center justify-center px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 shadow-2xs transition-all active:scale-95"
                    title="View previous auto-renewal runs and re-print extension letters"
                >
                    <History className="h-4 w-4 mr-1.5" /> Previous Runs / Re-print
                </button>
            )}
        </div>

        {!isCorporateAdminView && (
            <div className="flex-shrink-0">
                <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            setAutoRenewalModalTab('candidates');
                            setShowRunAutoRenewalModal(true);
                        }}
                        disabled={isGracePeriod}
                        className={`inline-flex items-center justify-center px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl text-white bg-orange-600 hover:bg-orange-700 shadow-2xs transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                        <Repeat className="h-4 w-4 mr-1.5" /> Auto Renewal
                    </button>
                </GracePeriodTooltip>
            </div>
        )}

        {/* Chevron always last */}
        {isRenewalsOpen ? <ChevronUp className="h-5 w-5 text-slate-400 flex-shrink-0" /> : <ChevronDown className="h-5 w-5 text-slate-400 flex-shrink-0" />}
    </div>

    {/* Content: Conditional based on isRenewalsOpen */}
    {isRenewalsOpen && (
        lgRenewalList.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No Immediate Risks" description="There are no LGs approaching expiry or requiring renewal." />
        ) : (
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">LG Details</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Expiry</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status</th>
                            {!isCorporateAdminView && <th className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Action</th>}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-100">
                        {lgRenewalList.map((lg) => {
                            const daysLeft = moment(lg.expiry_date).diff(moment(), 'days');
                            const urgencyStatus = getUrgencyStatus(daysLeft, 'expiry');
                            return (
                                <tr key={lg.id} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                        <button 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleViewDetails(lg.id);
                                            }}
                                            className="text-sm font-bold text-indigo-600 hover:text-indigo-900 hover:underline block"
                                        >
                                            {lg.lg_number}
                                        </button>
                                        <span className="text-xs text-slate-500">{lg.issuer_name || 'N/A'}</span>
                                        <div className="text-xs font-medium text-slate-700 mt-0.5 tabular-nums">
                                            {formatAmount(lg.lg_amount, lg.lg_currency?.iso_code)}
                                        </div>
                                    </td>
                                    <td className="px-4 py-2.5 whitespace-nowrap text-xs sm:text-sm text-slate-600 tabular-nums">{formatDate(lg.expiry_date)}</td>
                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                        <StatusBadge type={urgencyStatus}>{daysLeft} Days Left</StatusBadge>
                                    </td>
                                    {!isCorporateAdminView && (
                                        <td className="px-4 py-2.5 whitespace-nowrap text-right text-sm">
                                            <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                                <button 
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (!isGracePeriod) { 
                                                            setSelectedLgRecordForExtend(lg); 
                                                            setShowExtendModal(true); 
                                                        } else { 
                                                            toast.warn("Action disabled during grace period."); 
                                                        }
                                                    }}
                                                    disabled={isGracePeriod}
                                                    className={`inline-flex items-center px-3 py-1.5 border border-indigo-200 text-xs font-semibold rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                >
                                                    <CalendarPlus className="h-3.5 w-3.5 mr-1.5" /> Renew
                                                </button>
                                            </GracePeriodTooltip>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        )
    )}
</div>}

{/* 3. Delivery Confirmation Section */}
<div id="section-delivery" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
    {/* Header: Clickable to toggle */}
    <div 
        className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
        onClick={() => setIsDeliveryOpen(!isDeliveryOpen)}
    >
        <div className="p-2 bg-blue-100 rounded-xl">
            <Truck className="h-4 w-4 text-blue-600" />
        </div>
        <h2 className="text-base font-bold text-slate-900 flex-1">Awaiting Delivery Confirmation</h2>
        {/* Chevron always last */}
        {isDeliveryOpen ? <ChevronUp className="h-5 w-5 text-slate-400 flex-shrink-0" /> : <ChevronDown className="h-5 w-5 text-slate-400 flex-shrink-0" />}
    </div>

    {/* Content: Conditional based on isDeliveryOpen */}
    {isDeliveryOpen && (
        instructionsUndelivered.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Deliveries Up to Date" description="All dispatched instructions have been marked as delivered." />
        ) : (
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Instruction</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Dates</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Delay</th>
                            {!isCorporateAdminView && <th className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Action</th>}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-100">
                        {instructionsUndelivered.map((inst, idx) => {
                            const isIss = inst._issuance;
                            const lgNum = isIss ? (inst.lg_number || '—') : (inst.lg_record?.lg_number || '—');
                            const lgId = isIss ? null : inst.lg_record?.id;
                            const issLgId = isIss ? (inst._source === 'issuance_maintenance' ? inst.issued_lg_id : inst.id) : null;
                            const actionLabel = isIss ? formatActionTypeLabel(inst.action_type) : formatActionTypeLabel(inst.instruction_type);
                            const serialNum = isIss ? (inst.serial_number || '') : inst.serial_number;
                            const issuedDate = isIss ? inst.created_at : inst.instruction_date;
                            const daysStuck = Math.round(moment().diff(moment(issuedDate), 'days', true));
                            const urgencyStatus = getUrgencyStatus(daysStuck, 'undelivered');
                            return (
                                <tr key={`${isIss ? 'iss' : 'cust'}-${inst.id}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                        <div className="flex items-center">
                                            <FileText className="h-4 w-4 text-slate-400 mr-2" />
                                            {lgId ? (
                                                <button onClick={(e) => { e.stopPropagation(); handleViewDetails(lgId); }} className="text-sm font-bold text-indigo-600 hover:underline">{lgNum}</button>
                                            ) : issLgId ? (
                                                <button onClick={(e) => { e.stopPropagation(); navigate(isCorporateAdminView ? '/corporate-admin/issuance/issued-lgs' : '/end-user/issuance/issued-lgs', { state: { openLgId: issLgId } }); }} className="text-sm font-bold text-indigo-600 hover:underline">{lgNum}</button>
                                            ) : (
                                                <span className="text-sm font-bold text-slate-900">{lgNum}</span>
                                            )}
                                        </div>
                                        <div className="text-xs text-slate-500 mt-1 ml-6 flex items-center gap-2">
                                            <span>{actionLabel} {serialNum && `#${serialNum}`}</span>
                                            {!isIss && inst.id && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleViewLetter(inst.id, lgNum);
                                                    }}
                                                    className="inline-flex items-center px-2 py-0.5 border border-indigo-200 text-[11px] font-medium rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                                                    title="View / Re-print Instruction Letter"
                                                >
                                                    <Printer className="h-3 w-3 mr-1" /> Print Letter
                                                </button>
                                            )}
                                        </div>
                                        {isIss && <span className={`inline-block mt-1 ml-6 text-[10px] px-1.5 py-0.5 rounded font-medium ${inst._source === 'issuance_maintenance' ? 'bg-violet-100 text-violet-700' : 'bg-indigo-100 text-indigo-700'}`}>{inst._source === 'issuance_maintenance' ? 'Maintenance' : 'Issuance'}</span>}
                                    </td>
                                    <td className="px-4 py-2.5 whitespace-nowrap text-xs sm:text-sm text-slate-600 tabular-nums">Created: {formatDate(issuedDate)}</td>
                                    <td className="px-4 py-2.5 whitespace-nowrap">
                                        <StatusBadge type={urgencyStatus}>{daysStuck} Days Pending</StatusBadge>
                                    </td>
                                    {!isCorporateAdminView && (
                                        <td className="px-4 py-2.5 whitespace-nowrap text-right text-sm">
                                            <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                                    <button 
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (!isGracePeriod) { 
                                                                setSelectedInstructionForDelivery(inst); 
                                                                setShowRecordDeliveryModal(true); 
                                                            } else { 
                                                                toast.warn("Action disabled during grace period."); 
                                                            }
                                                        }}
                                                        disabled={isGracePeriod}
                                                        className={`inline-flex items-center px-3 py-1.5 border border-blue-200 text-xs font-semibold rounded-lg text-blue-700 bg-blue-50 hover:bg-blue-100 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                    >
                                                        <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" /> Confirm Delivery
                                                    </button>
                                                </GracePeriodTooltip>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        )
    )}
</div>
{/* 4. Awaiting Reply Section */}
<div id="section-replies" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
    {/* Header: Clickable to toggle */}
    <div 
        className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
        onClick={() => setIsRepliesOpen(!isRepliesOpen)}
    >
        <div className="flex items-center space-x-3 flex-1">
            <div className="p-2 bg-teal-100 rounded-xl">
                <Building className="h-4 w-4 text-teal-600" />
            </div>
            <h2 className="text-base font-bold text-slate-900 flex-1">Awaiting Bank Reply</h2>
        </div>

        {!isCorporateAdminView && (
            <div className="flex-shrink-0">
                <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            setShowBulkRemindersModal(true);
                        }}
                        disabled={isGracePeriod}
                        className={`inline-flex items-center justify-center px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-xl text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                        <Mail className="h-4 w-4 mr-1.5" /> Bulk Reminders
                    </button>
                </GracePeriodTooltip>
            </div>
        )}

        {/* Chevron always last */}
        {isRepliesOpen ? <ChevronUp className="h-5 w-5 text-slate-400 flex-shrink-0" /> : <ChevronDown className="h-5 w-5 text-slate-400 flex-shrink-0" />}
    </div>

    {/* Content: Conditional based on isRepliesOpen */}
    {isRepliesOpen && (
        instructionsNoReply.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No Pending Replies" description="The bank has responded to all your instructions." />
        ) : (
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">LG Number</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Instruction</th>
                            <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Timeline</th>
                            {!isCorporateAdminView && <th className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Actions</th>}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-100">
                        {instructionsNoReply.map((inst, idx) => {
                            const isIss = inst._issuance;
                            const lgNum = isIss ? (inst.lg_number || 'N/A') : (inst.lg_record?.lg_number || 'N/A');
                            const lgId = isIss ? null : inst.lg_record?.id;
                            const issLgId = isIss ? (inst._source === 'issuance_maintenance' ? inst.issued_lg_id : inst.id) : null;
                            const actionLabel = isIss ? formatActionTypeLabel(inst.action_type) : formatActionTypeLabel(inst.instruction_type);
                            const serialNum = isIss ? (inst.serial_number || '') : inst.serial_number;
                            const delivDate = inst.delivery_date;
                            const isTermsRejected = !isIss && inst.details?.bank_terms_admin_approval?.status === 'REJECTED_BY_ADMIN';
                            return (
                            <tr key={`${isIss ? 'iss' : 'cust'}-${inst.id}-${idx}`} className={`${isTermsRejected ? 'bg-rose-50/30 hover:bg-rose-50/60' : 'hover:bg-slate-50/80'} transition-colors`}>
                                <td className="px-4 py-2.5 whitespace-nowrap">
                                    {lgId ? (
                                        <button onClick={(e) => { e.stopPropagation(); handleViewDetails(lgId); }} className="text-sm font-bold text-indigo-600 hover:underline">{lgNum}</button>
                                    ) : issLgId ? (
                                        <button onClick={(e) => { e.stopPropagation(); navigate(isCorporateAdminView ? '/corporate-admin/issuance/issued-lgs' : '/end-user/issuance/issued-lgs', { state: { openLgId: issLgId } }); }} className="text-sm font-bold text-indigo-600 hover:underline">{lgNum}</button>
                                    ) : (
                                        <span className="text-sm font-bold text-slate-900">{lgNum}</span>
                                    )}
                                    {isIss && <span className={`inline-block ml-2 text-[10px] px-1.5 py-0.5 rounded font-medium ${inst._source === 'issuance_maintenance' ? 'bg-violet-100 text-violet-700' : 'bg-indigo-100 text-indigo-700'}`}>{inst._source === 'issuance_maintenance' ? 'Maint.' : 'Issuance'}</span>}
                                    {isTermsRejected && <span className="inline-block ml-2 text-[10px] px-1.5 py-0.5 rounded font-semibold bg-rose-100 text-rose-700 border border-rose-200">Terms Rejected</span>}
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap">
                                    <div className="text-sm text-slate-900">{actionLabel}</div>
                                    {serialNum && <div className="text-xs text-slate-500">#{serialNum}</div>}
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap">
                                    <div className="text-xs text-slate-500 flex flex-col space-y-1">
                                        {delivDate && (
                                            <span className="text-emerald-600 flex items-center">
                                                <CheckCircle2 className="w-3 h-3 mr-1"/> Delivered: {formatDate(delivDate)}
                                            </span>
                                        )}
                                        {!isIss && inst.has_reminder_sent && (
                                            <span className="inline-flex items-center w-fit px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200/80">
                                                <CheckCircle2 className="w-3 h-3 mr-1 text-amber-600" />
                                                Reminder sent{inst.reminder_sent_at ? ` ${moment(inst.reminder_sent_at).format('D MMM')}` : ''}
                                            </span>
                                        )}
                                        {isTermsRejected && (
                                            <span className="text-rose-700 font-semibold flex items-center">
                                                <AlertCircle className="w-3 h-3 mr-1"/> Terms Rejected
                                            </span>
                                        )}
                                        {isIss && inst.days_waiting != null && (
                                            <StatusBadge type={inst.days_waiting > 7 ? 'critical' : inst.days_waiting > 3 ? 'warning' : 'neutral'}>{inst.days_waiting} Days Waiting</StatusBadge>
                                        )}
                                        {!delivDate && !isTermsRejected && !(!isIss && inst.has_reminder_sent) && !(isIss && inst.days_waiting != null) && (
                                            <span className="text-slate-300">—</span>
                                        )}
                                    </div>
                                </td>
                                {!isCorporateAdminView && (
                                    <td className="px-4 py-2.5 whitespace-nowrap text-right text-sm font-medium">
                                        <div className="flex items-center justify-end gap-2">
                                            {isTermsRejected && (
                                                <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handlePrintDiscrepancyLetter(inst.id, lgNum);
                                                        }}
                                                        disabled={isGracePeriod}
                                                        className={`inline-flex items-center justify-center px-2.5 py-1.5 border border-rose-300 text-xs font-semibold rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                    >
                                                        <Printer className="h-3.5 w-3.5 mr-1.5" /> Print Notice
                                                    </button>
                                                </GracePeriodTooltip>
                                            )}

                                            {!isIss && (
                                                inst.has_reminder_sent ? (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleViewReminderLetter(inst);
                                                        }}
                                                        title={`Reminder sent${inst.reminder_sent_at ? ` on ${moment(inst.reminder_sent_at).format('D MMM YYYY')}` : ''} — click to view/reprint reminder letter`}
                                                        className="inline-flex items-center justify-center w-[92px] px-2.5 py-1.5 border border-amber-200 text-xs font-semibold rounded-lg text-amber-800 bg-amber-50/70 hover:bg-amber-100 transition-all active:scale-95"
                                                    >
                                                        <Printer className="h-3.5 w-3.5 mr-1.5 text-amber-600" /> Reprint
                                                    </button>
                                                ) : (
                                                    <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); handleSendReminder(inst.id, inst.serial_number); }}
                                                            disabled={isGracePeriod || sendingReminderId === inst.id}
                                                            className={`inline-flex items-center justify-center w-[92px] px-2.5 py-1.5 border border-slate-200 text-xs font-semibold rounded-lg text-slate-700 bg-white hover:bg-slate-50 transition-all active:scale-95 ${(isGracePeriod || sendingReminderId === inst.id) ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                        >
                                                            {sendingReminderId === inst.id ? (
                                                                <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin text-slate-500" /> Sending</>
                                                            ) : (
                                                                <><Mail className="h-3.5 w-3.5 mr-1.5 text-slate-500" /> Remind</>
                                                            )}
                                                        </button>
                                                    </GracePeriodTooltip>
                                                )
                                            )}

                                            <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        if (isGracePeriod) {
                                                            toast.warn("Action disabled during grace period.");
                                                            return;
                                                        }
                                                        if (inst._source === 'issuance_lg') {
                                                            navigate('/end-user/issuance/issued-lgs', {
                                                                state: { openLgId: inst.id, openTab: 'timeline' },
                                                            });
                                                            return;
                                                        }
                                                        setSelectedInstructionForReply(inst);
                                                        setShowRecordBankReplyModal(true);
                                                    }}
                                                    disabled={isGracePeriod}
                                                    className={`inline-flex items-center justify-center px-3 py-1.5 border border-emerald-200 text-xs font-semibold rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-all active:scale-95 ${isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                >
                                                    <ArrowRight className="h-3.5 w-3.5 mr-1.5" /> Record Reply
                                                </button>
                                            </GracePeriodTooltip>
                                        </div>
                                    </td>
                                )}
                            </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        )
    )}
</div>

{/* ============== ISSUANCE MODULE SECTIONS (module-gated) ============== */}
{(issuanceApprovedRequests.length > 0 || issuanceApprovedMaintenance.length > 0 || issuanceApproachingExpiry.length > 0) && (
    <>
    {/* Section Divider */}
    <div className="flex items-center gap-3 mt-4 mb-1">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-indigo-300 to-transparent" />
        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-500">LG Issuance Actions</span>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-indigo-300 to-transparent" />
    </div>

    {/* Issuance: Approved Requests Ready to Process */}
    {issuanceApprovedRequests.length > 0 && (
        <div id="section-iss-approved-req" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
                 onClick={() => setIsApprovedRequestsOpen(!isApprovedRequestsOpen)}>
                <div className="flex items-center space-x-3 flex-1">
                    <div className="p-2 bg-green-100 rounded-xl"><ClipboardCheck className="h-4 w-4 text-green-600" /></div>
                    <h2 className="text-base font-bold text-slate-900 flex-1">Approved Requests — Ready to Process ({issuanceApprovedRequests.length})</h2>
                </div>
                {isApprovedRequestsOpen ? <ChevronUp className="h-5 w-5 text-slate-400" /> : <ChevronDown className="h-5 w-5 text-slate-400" />}
            </div>
            {isApprovedRequestsOpen && (
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Serial #</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Beneficiary</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Department</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Approved</th>
                                {!isCorporateAdminView && <th className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Action</th>}
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                            {issuanceApprovedRequests.map(r => (
                                <tr key={r.id} className="hover:bg-slate-50/80 cursor-pointer" onClick={() => navigate(isCorporateAdminView ? '/corporate-admin/issuance/requests' : '/end-user/issuance/requests', { state: { openRequestId: r.id } })}>
                                    <td className="px-4 py-2.5 text-sm font-bold text-indigo-600 whitespace-nowrap">{r.serial_number}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-700 max-w-[200px] truncate" title={r.beneficiary_name || ''}>{r.beneficiary_name || '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-600 whitespace-nowrap">{r.department || '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-500 whitespace-nowrap tabular-nums">{formatDate(r.approved_at)}</td>
                                    {!isCorporateAdminView && (
                                        <td className="px-4 py-2.5 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                            <button onClick={() => navigate(isCorporateAdminView ? '/corporate-admin/issuance/requests' : '/end-user/issuance/requests', { state: { openRequestId: r.id } })}
                                                className="inline-flex items-center px-3 py-1.5 border border-emerald-200 text-xs font-semibold rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition-all active:scale-95">
                                                <ArrowRight className="h-3.5 w-3.5 mr-1.5" /> Process
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )}

    {/* Issuance: Approved Maintenance Ready to Execute */}
    {issuanceApprovedMaintenance.length > 0 && (
        <div id="section-iss-approved-maint" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
                 onClick={() => setIsApprovedMaintenanceOpen(!isApprovedMaintenanceOpen)}>
                <div className="flex items-center space-x-3 flex-1">
                    <div className="p-2 bg-rose-100 rounded-xl"><Wrench className="h-4 w-4 text-rose-600" /></div>
                    <h2 className="text-base font-bold text-slate-900 flex-1">Approved Maintenance — Ready to Execute ({issuanceApprovedMaintenance.length})</h2>
                </div>
                {isApprovedMaintenanceOpen ? <ChevronUp className="h-5 w-5 text-slate-400" /> : <ChevronDown className="h-5 w-5 text-slate-400" />}
            </div>
            {isApprovedMaintenanceOpen && (
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">LG Number</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Action Type</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Beneficiary</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Approved</th>
                                {!isCorporateAdminView && <th className="px-4 py-2.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Action</th>}
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                            {issuanceApprovedMaintenance.map(a => (
                                <tr key={a.id} className="hover:bg-slate-50/80">
                                    <td className="px-4 py-2.5 text-sm font-medium text-slate-900 whitespace-nowrap">{a.lg_number || '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-600 whitespace-nowrap">{formatActionTypeLabel(a.action_type)}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-600 max-w-[200px] truncate" title={a.beneficiary || ''}>{a.beneficiary || '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-500 whitespace-nowrap tabular-nums">{formatDate(a.approved_at)}</td>
                                    {!isCorporateAdminView && (
                                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                            <button onClick={() => navigate(isCorporateAdminView ? '/corporate-admin/issuance/issued-lgs' : '/end-user/issuance/issued-lgs', { state: { openLgNumber: a.lg_number, actionId: a.id } })}
                                                className="inline-flex items-center px-3 py-1.5 border border-rose-200 text-xs font-semibold rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 transition-all active:scale-95">
                                                <ArrowRight className="h-3.5 w-3.5 mr-1.5" /> Execute
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )}

    {/* Issuance: Approaching Expiry */}
    {issuanceApproachingExpiry.length > 0 && (
        <div id="section-iss-expiry" className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden scroll-mt-24">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center bg-slate-50/60 cursor-pointer gap-3"
                 onClick={() => setIsIssuanceApproachingExpiryOpen(!isIssuanceApproachingExpiryOpen)}>
                <div className="flex items-center space-x-3 flex-1">
                    <div className="p-2 bg-amber-100 rounded-xl"><AlertCircle className="h-4 w-4 text-amber-600" /></div>
                    <h2 className="text-base font-bold text-slate-900 flex-1">Issuance — Approaching Expiry ({issuanceApproachingExpiry.length})</h2>
                </div>
                {isIssuanceApproachingExpiryOpen ? <ChevronUp className="h-5 w-5 text-slate-400" /> : <ChevronDown className="h-5 w-5 text-slate-400" />}
            </div>
            {isIssuanceApproachingExpiryOpen && (
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">LG Number</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Beneficiary</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Amount</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Expiry Date</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Days Left</th>
                                <th className="px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">Suggestion</th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                            {issuanceApproachingExpiry.map(lg => (
                                <tr key={lg.id} className="hover:bg-slate-50/80">
                                    <td className="px-4 py-2.5 text-sm font-medium text-slate-900 whitespace-nowrap">{lg.lg_number || '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-600 max-w-[180px] truncate" title={lg.beneficiary_name || ''}>{lg.beneficiary_name || '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-600 whitespace-nowrap tabular-nums">{lg.amount ? `${lg.currency || ''} ${parseFloat(lg.amount).toLocaleString()}` : '—'}</td>
                                    <td className="px-4 py-2.5 text-sm text-slate-600 whitespace-nowrap tabular-nums">{formatDate(lg.bank_lg_expiry_date)}</td>
                                    <td className="px-4 py-2.5 text-sm whitespace-nowrap">
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                            lg.days_to_expiry <= 7 ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                                            lg.days_to_expiry <= 14 ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                                            'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        }`}>{lg.days_to_expiry} days</span>
                                    </td>
                                    <td className="px-4 py-2.5 text-sm text-indigo-600 max-w-[200px] truncate" title={lg.suggestion || ''}>{lg.suggestion}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )}
    </>
)}

{/* Modals - Only render if NOT corporate admin view */}
{!isCorporateAdminView && (
    <>
        {showExtendModal && selectedLgRecordForExtend && (
            <ExtendLGModal
                lgRecord={selectedLgRecordForExtend}
                onClose={() => setShowExtendModal(false)}
                onSuccess={handleActionSuccess}
                isGracePeriod={isGracePeriod}
                initialTab={autoRenewalModalTab}
            />
        )}
        {showRecordDeliveryModal && selectedInstructionForDelivery && (
            <RecordDeliveryModal
                instruction={selectedInstructionForDelivery}
                onClose={() => setShowRecordDeliveryModal(false)}
                onSuccess={handleActionSuccess}
                isGracePeriod={isGracePeriod}
                initialTab={autoRenewalModalTab}
                apiUrl={selectedInstructionForDelivery._issuance
                    ? selectedInstructionForDelivery._source === 'issuance_maintenance'
                        ? `/issuance/maintenance/${selectedInstructionForDelivery.id}/delivery`
                        : `/issuance/lg-records/${selectedInstructionForDelivery.id}/record-delivery`
                    : undefined}
            />
        )}
        {showRecordBankReplyModal && selectedInstructionForReply && selectedInstructionForReply._source !== 'issuance_lg' && (
            <RecordBankReplyModal
                instruction={selectedInstructionForReply}
                onClose={() => setShowRecordBankReplyModal(false)}
                onSuccess={handleActionSuccess}
                isGracePeriod={isGracePeriod}
                initialTab={autoRenewalModalTab}
                apiUrl={selectedInstructionForReply._source === 'issuance_maintenance'
                    ? `/issuance/maintenance/${selectedInstructionForReply.id}/bank-reply`
                    : undefined}
            />
        )}
        {showBulkRemindersModal && (
            <BulkRemindersModal
                onClose={() => setShowBulkRemindersModal(false)}
                onSuccess={handleActionSuccess}
                isGracePeriod={isGracePeriod}
                initialTab={autoRenewalModalTab}
            />
        )}
        {showRunAutoRenewalModal && (
            <RunAutoRenewalModal
                onClose={() => setShowRunAutoRenewalModal(false)}
                onSuccess={() => fetchAllActionCenterData(true)}
                isGracePeriod={isGracePeriod}
                initialTab={autoRenewalModalTab}
            />
        )}
        {showBulkPrintModal && (
            <BulkPrintModal
                pendingItems={approvedPendingPrints}
                onClose={() => setShowBulkPrintModal(false)}
                onBatchComplete={() => fetchAllActionCenterData(true)}
                isGracePeriod={isGracePeriod}
                initialTab={bulkPrintModalTab}
            />
        )}
    </>
)}
        </div> 
    </> 
)}
</div> 
    );
};

export default EndUserActionCenter;