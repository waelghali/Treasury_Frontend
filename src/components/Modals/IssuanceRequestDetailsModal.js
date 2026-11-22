import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../services/apiService';
import {
    X, CheckCircle, XCircle, Clock, FileText, Building, Globe, Zap, Printer,
    ShieldCheck, FileKey, User, Calendar, DollarSign, AlertTriangle, Hash,
    Briefcase, ArrowDownCircle, FileWarning, MessageSquare, Settings, Search, ChevronDown,
    Download, Loader2, Trash2, Edit3, Send, Lock, Unlock, FileSearch, RotateCcw
} from 'lucide-react';
import { toast } from 'react-toastify';
import ApprovalProgressTracker from '../ApprovalProgressTracker';
import IssuanceWizardModal from './IssuanceWizardModal';
import { openInNewTab, openPendingTab } from '../../utils/navUtils';
import { formatDate, formatDateTime } from '../../utils/dateFormat';

export default function IssuanceRequestDetailsModal({ request: requestProp, onClose, onStatusChange }) {
    const navigate = useNavigate();
    const [fullRequest, setFullRequest] = useState(requestProp);
    const [loadingFullRequest, setLoadingFullRequest] = useState(false);
    const [facilities, setFacilities] = useState([]);
    const [loadingFacilities, setLoadingFacilities] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [currentUserId, setCurrentUserId] = useState(null);
    const [userRole, setUserRole] = useState(null);
    const [similarityData, setSimilarityData] = useState(null);
    const [loadingSimilarity, setLoadingSimilarity] = useState(false);
    const [showSimilarity, setShowSimilarity] = useState(false);
    const [documents, setDocuments] = useState([]);
    const [loadingDocs, setLoadingDocs] = useState(false);
    const [showLetterDialog, setShowLetterDialog] = useState(false);
    const [letterSpecialWording, setLetterSpecialWording] = useState(false);
    const [letterAdditionalText, setLetterAdditionalText] = useState('');
    const [showWizard, setShowWizard] = useState(false);
    const [showCancelPrompt, setShowCancelPrompt] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelLoading, setCancelLoading] = useState(false);
    const [nearMatches, setNearMatches] = useState([]);
    const [loadingNearMatch, setLoadingNearMatch] = useState(false);
    const [docAnalysis, setDocAnalysis] = useState(null);
    const [analyzingDocId, setAnalyzingDocId] = useState(null);
    const [wordingScan, setWordingScan] = useState(requestProp?.metadata_json?.special_wording_analysis || null);
    const [scanningWording, setScanningWording] = useState(false);
    const [showPasteWording, setShowPasteWording] = useState(false);
    const [draftWordingText, setDraftWordingText] = useState('');

    // Use fullRequest as the canonical request object (keeps prop as fallback)
    const request = fullRequest || requestProp;

    // Fetch full request data by ID to get all nested objects
    useEffect(() => {
        if (!requestProp?.id) return;
        setLoadingFullRequest(true);
        apiRequest(`/issuance/requests/${requestProp.id}`, 'GET')
            .then(data => {
                if (data) {
                    setFullRequest(data);
                    if (data?.metadata_json?.special_wording_analysis) {
                        setWordingScan(data.metadata_json.special_wording_analysis);
                    }
                }
            })
            .catch(err => {
                console.warn('Could not fetch full request details, using list data:', err);
            })
            .finally(() => setLoadingFullRequest(false));
    }, [requestProp?.id]);

    // Get current user ID and role from JWT
    useEffect(() => {
        try {
            const token = localStorage.getItem('jwt_token');
            if (token) {
                const payload = JSON.parse(atob(token.split('.')[1]));
                setCurrentUserId(payload.user_id);
                setUserRole(payload.role);
            }
        } catch (e) { /* ignore parse errors */ }
    }, []);

    useEffect(() => {
        if (request?.status === 'APPROVED_INTERNAL' || request?.status === 'FACILITY_RESERVED') {
            fetchMatchingFacilities();
        }
    }, [request]);

    // On-demand similarity check
    useEffect(() => {
        if (request?.id) {
            fetchSimilarityCheck();
            fetchDocuments();
            // Beneficiary near-match check
            if (request?.beneficiary_name) {
                fetchBeneficiaryNearMatch(request.beneficiary_name);
            }
        }
    }, [request?.id]);

    const fetchBeneficiaryNearMatch = async (beneficiaryName) => {
        try {
            setLoadingNearMatch(true);
            const data = await apiRequest(`/issuance/beneficiary-nearmatch?name=${encodeURIComponent(beneficiaryName)}&threshold=0.85`, 'GET');
            setNearMatches(data || []);
        } catch (err) {
            console.error('Beneficiary near-match check failed:', err);
        } finally {
            setLoadingNearMatch(false);
        }
    };

    const fetchSimilarityCheck = async () => {
        try {
            setLoadingSimilarity(true);
            const data = await apiRequest(`/issuance/requests/${request.id}/similarity-check`, 'GET');
            setSimilarityData(data);
            if (data.matches?.length > 0) setShowSimilarity(true);
        } catch (err) {
            console.error('Similarity check failed:', err);
        } finally {
            setLoadingSimilarity(false);
        }
    };

    const fetchDocuments = async () => {
        try {
            setLoadingDocs(true);
            const data = await apiRequest(`/issuance/requests/${request.id}/documents`, 'GET');
            setDocuments(data || []);
        } catch (err) {
            console.error('Failed to load documents:', err);
        } finally {
            setLoadingDocs(false);
        }
    };

    const handleDownloadDoc = async (docId, fileName) => {
        try {
            const API_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:8000/api/v1';
            const authToken = localStorage.getItem('jwt_token');
            const resp = await fetch(`${API_URL}/issuance/requests/${request.id}/documents/${docId}/download`, {
                headers: { 'Authorization': `Bearer ${authToken}` }
            });
            if (!resp.ok) {
                toast.error('Failed to download document');
                return;
            }
            const contentType = resp.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
                // GCS path — response contains { download_url }
                const data = await resp.json();
                if (data?.download_url || data?.signed_url) {
                    openInNewTab(data.download_url || data.signed_url);
                } else {
                    toast.error('Download URL not available');
                }
            } else {
                // Local file — stream as blob and trigger download
                const blob = await resp.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName || 'document';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            }
        } catch (err) {
            toast.error('Failed to download document');
        }
    };

    // H2: Analyze a supporting document with AI 
    const handleAnalyzeDoc = async (doc) => {
        setAnalyzingDocId(doc.id);
        try {
            const formData = new FormData();
            formData.append('document_id', doc.id);
            formData.append('doc_type', doc.document_type || 'CONTRACT');

            const result = await apiRequest(`/issuance/requests/${request.id}/analyze-document`, 'POST', formData, true);
            setDocAnalysis({ docName: doc.file_name, docType: doc.document_type, ...result });
            // Refresh the documents list to pick up the saved ai_verification_result
            try {
                const refreshed = await apiRequest(`/issuance/requests/${request.id}/documents`, 'GET');
                setDocuments(refreshed || []);
            } catch (_) { /* non-critical */ }
        } catch (err) {
            setDocAnalysis({ docName: doc.file_name, status: 'ERROR', message: err.message || 'Analysis failed' });
        } finally {
            setAnalyzingDocId(null);
        }
    };


    const handleScanSpecialWording = async ({ docId = null, customText = null } = {}) => {
        setScanningWording(true);
        try {
            const formData = new FormData();
            if (docId) formData.append('document_id', docId);
            if (customText && customText.trim()) formData.append('wording_text', customText.trim());

            const result = await apiRequest(`/issuance/requests/${request.id}/analyze-special-wording`, 'POST', formData, true);
            setWordingScan(result);
            if (result?.status === 'OK') {
                setShowPasteWording(false);
                toast.success('Special-wording risk scan completed');
                try {
                    const refreshed = await apiRequest(`/issuance/requests/${request.id}/documents`, 'GET');
                    setDocuments(refreshed || []);
                } catch (_) { /* non-critical */ }
            }
        } catch (err) {
            toast.error(err?.message || 'Could not scan special wording');
        } finally {
            setScanningWording(false);
        }
    };

    const fetchMatchingFacilities = async () => {
        try {
            setLoadingFacilities(true);
            const data = await apiRequest(`/issuance/requests/${request.id}/suitable-facilities`, 'GET');
            const mapped = (data || []).map(f => ({
                id: f.facility_id,
                bank: { name: f.facility_bank, id: f.bank_id },
                bank_id: f.bank_id,
                sub_limit_id: f.sub_limit_id,
                facility_name: f.sub_limit_name,
                reference_number: `Sub-Limit #${f.sub_limit_id}`,
                currency: request?.currency?.iso_code || request?.currency?.code || '',
                facility_currency_code: f.facility_currency_code || '',
                available_limit: f.limit_available,
                availableFormatted: parseFloat(f.limit_available).toLocaleString(),
                isRecommended: f.has_sufficient_limit,
                total_used: f.total_used,
                total_limit: f.total_limit,
                utilization_pct: f.utilization_pct,
                tags: f.recommendation_tags || [],
                score: f.facility_score || 0,
                // Pricing
                price_commission_rate: f.price_commission_rate,
                price_cash_margin_pct: f.price_cash_margin_pct,
                estimated_commission_cost: f.estimated_commission_cost,
                required_cash_margin_amount: f.required_cash_margin_amount,
                // Phase 3: Pipeline Advisor fields
                pipeline_in_flight_amount: f.pipeline_in_flight_amount,
                pipeline_in_flight_count: f.pipeline_in_flight_count,
                real_net_headroom: f.real_net_headroom,
                post_issuance_headroom: f.post_issuance_headroom,
                headroom_status: f.headroom_status,
                // Additive: Rarity & Capability Preservation fields
                rarity_score: f.rarity_score,
                saved_capabilities: f.saved_capabilities || [],
            }));
            setFacilities(mapped);
        } catch (err) {
            console.error("Failed to fetch matching facilities:", err);
        } finally {
            setLoadingFacilities(false);
        }
    };

    const handleAction = async (action, endpoint) => {
        if (!window.confirm(`Are you sure you want to ${action} this request?`)) return;
        try {
            setIsProcessing(true);
            await apiRequest(`/issuance/requests/${request.id}/${endpoint}`, 'POST');
            toast.success(`Request ${action}d successfully`);
            onStatusChange();
            onClose();
        } catch (err) {
            toast.error(err?.message || `Failed to ${action} request`);
        } finally {
            setIsProcessing(false);
        }
    };

    if (!request) return null;

    const requestAmount = parseFloat(request.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 });
    const currencyCode = request.currency?.iso_code || request.currency?.code || '';
    const payableCurrencyCode = request.payable_currency?.iso_code || request.payable_currency?.code || '';
    const refCurrencyCode = request.reference_currency?.iso_code || request.reference_currency?.code || '';
    const isApprover = currentUserId && (
        request.pending_approver_users?.map(String).includes(String(currentUserId))
        || ((userRole === 'corporate_admin' || userRole === 'checker') && request.status === 'PENDING_APPROVAL')
    );    const pendingDiff = request.metadata_json?.pending_edit?.diff || {};
    const isFieldModified = (key) => Boolean(pendingDiff[key]);
    const pendingEditRequestedAt = request.metadata_json?.pending_edit?.requested_at;
    const newlyAttachedDocs = documents.filter(d => {
        if (!pendingEditRequestedAt) return false;
        const docTime = new Date(d.created_at).getTime();
        const editTime = new Date(pendingEditRequestedAt).getTime();
        // Uploaded within 15 minutes before edit was submitted or after
        return docTime >= editTime - 15 * 60 * 1000;
    });

    const formatDiffValue = (key, val) => {
        if (val === null || val === undefined || val === '' || val === 'None' || val === 'null') {
            return '— (Removed / None)';
        }
        if (key.includes('currency')) {
            const currencyMap = {
                '1': 'EGP', '2': 'USD', '3': 'EUR', '4': 'GBP', '5': 'SAR', '6': 'AED', '7': 'QAR', '8': 'KWD'
            };
            const mapped = currencyMap[String(val)] || (request.currency?.iso_code && String(val) === String(request.currency_id) ? request.currency.iso_code : null);
            return mapped ? `${mapped}` : `Currency #${val}`;
        }
        if (key === 'lg_type_id') {
            return request.lg_type?.name ? `${request.lg_type.name}` : `Type #${val}`;
        }
        if (key === 'issuing_entity_id') {
            return request.issuing_entity?.entity_name ? `${request.issuing_entity.entity_name}` : `Entity #${val}`;
        }
        if (key.includes('amount')) {
            const num = parseFloat(val);
            if (!isNaN(num)) return num.toLocaleString(undefined, { minimumFractionDigits: 2 });
        }
        if (typeof val === 'boolean') return val ? 'Yes' : 'No';
        return String(val);
    };

    const DetailRow = ({ label, value, icon: Icon, highlight, modified }) => {
        if (!value && value !== 0 && value !== false && !modified) return null;
        return (
            <div className={`flex items-start gap-2 py-1.5 min-w-0 transition-colors ${modified ? 'bg-amber-50/90 px-2 py-1.5 rounded-lg border border-amber-200/80' : ''}`}>
                {Icon && <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${modified ? 'text-amber-600' : highlight ? 'text-blue-500' : 'text-gray-400'}`} />}
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs text-gray-500">{label}</span>
                        {modified && (
                            <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 ring-1 ring-amber-300">
                                ✏️ Proposed Change
                            </span>
                        )}
                    </div>
                    <p className={`text-sm font-medium break-all ${modified ? 'text-amber-950 font-bold' : highlight ? 'text-blue-700' : 'text-gray-900'}`}>{String(value ?? '—')}</p>
                </div>
            </div>
        );
    };

    const Badge = ({ text, color = 'blue' }) => (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-${color}-100 text-${color}-700`}>
            {text}
        </span>
    );

    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm overflow-y-auto h-full w-full flex items-center justify-center z-50 p-2 sm:p-4">
            <div className="relative bg-white rounded-2xl border border-slate-200/80 shadow-2xl max-w-7xl w-full max-h-[92vh] flex flex-col mx-auto overflow-hidden">

                {/* Header */}
                <div className={`${request.status === 'APPROVED_INTERNAL' ? 'bg-emerald-700' : 'bg-blue-800'} text-white px-4 sm:px-6 py-3.5 sm:py-4 flex justify-between items-center shrink-0`}>
                    <div className="min-w-0 pr-3">
                        <h2 className="text-base sm:text-xl font-bold flex items-center flex-wrap gap-2">
                            <FileKey className="w-5 h-5 mr-1 shrink-0" />
                            <span className="truncate">{request.serial_number || `Request #${request.id}`}</span>
                            {request.status === 'APPROVED_INTERNAL' && (
                                <span className="bg-white/20 text-white text-[11px] px-2.5 py-0.5 rounded-full font-medium">READY FOR ISSUANCE</span>
                            )}
                        </h2>
                        <p className={`${request.status === 'APPROVED_INTERNAL' ? 'text-emerald-200' : 'text-blue-200'} text-xs sm:text-sm mt-1 truncate`}>
                            {request.department || 'General'} • {request.status?.replace(/_/g, ' ')}
                            {request.lg_type?.name && ` • ${request.lg_type.name}`}
                        </p>
                    </div>
                    <button onClick={onClose} className="text-white/80 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/15 shrink-0" aria-label="Close">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-3.5 sm:p-6 overflow-y-auto flex-1 bg-slate-50/70 flex flex-col lg:flex-row gap-4 sm:gap-6">

                    {/* LEFT — Request Details */}
                    <div className="w-full lg:w-2/3 space-y-4">

                        {/* Amount Card */}
                        <div className={`bg-white p-4 sm:p-5 rounded-xl shadow-sm border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isFieldModified('amount') || isFieldModified('currency_id') ? 'ring-2 ring-amber-400 bg-amber-50/30' : ''}`}>
                            <div>
                                <div className="flex items-center gap-2">
                                    <p className="text-xs text-gray-500 font-medium uppercase">Requested Amount</p>
                                    {(isFieldModified('amount') || isFieldModified('currency_id')) && (
                                        <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 ring-1 ring-amber-300">
                                            ✏️ Proposed Change
                                        </span>
                                    )}
                                </div>
                                <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1">{currencyCode} {requestAmount}</h3>
                                {payableCurrencyCode && payableCurrencyCode !== currencyCode && (
                                    <p className="text-xs text-gray-400 mt-1">Payable in: {payableCurrencyCode}</p>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center sm:flex-col sm:items-end gap-2">
                                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs sm:text-sm font-semibold ${request.status === 'APPROVED_INTERNAL' ? 'bg-green-100 text-green-800' :
                                    request.status === 'REJECTED' || request.status === 'CANCELLATION_REQUESTED' || request.status === 'CANCELLED' ? 'bg-red-100 text-red-800' :
                                    request.status === 'EDIT_REQUESTED' ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300' :
                                    request.status === 'PENDING_APPROVAL' ? 'bg-yellow-100 text-yellow-800' :
                                    request.status === 'REVISION_REQUIRED' ? 'bg-amber-100 text-amber-800' :
                                        'bg-blue-100 text-blue-800'
                                    }`}>
                                    {request.status === 'CANCELLATION_REQUESTED' ? '🚫 Cancel Pending' :
                                     request.status === 'EDIT_REQUESTED' ? '✏️ Edit Pending Review' :
                                     request.status === 'REVISION_REQUIRED' ? '🔄 Revision Required' :
                                     request.status?.replace(/_/g, ' ')}
                                </span>
                                {request.is_urgent && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">
                                        <AlertTriangle className="w-3 h-3" /> URGENT
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Cancellation Banner */}
                        {request.status === 'CANCELLATION_REQUESTED' && request.cancellation_reason && (
                            <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
                                <XCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                                <div>
                                    <p className="text-sm font-bold text-red-800">Cancellation Requested</p>
                                    <p className="text-sm text-red-700 mt-1">"{request.cancellation_reason}"</p>
                                </div>
                            </div>
                        )}

                        {/* Revision Required Banner */}
                        {request.status === 'REVISION_REQUIRED' && (
                            <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 flex items-start gap-3">
                                <RotateCcw className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                                <div>
                                    <p className="text-sm font-bold text-amber-800">Revision Required by Approver</p>
                                    {request.revision_notes && (
                                        <p className="text-sm text-amber-700 mt-1 whitespace-pre-wrap">"{request.revision_notes}"</p>
                                    )}
                                    <p className="text-xs text-amber-600 mt-1">Please edit the request and resubmit for approval.</p>
                                </div>
                            </div>
                        )}

                        {/* Pending Edit Request Banner */}
                        {(request.status === 'EDIT_REQUESTED' || request.metadata_json?.pending_edit) && (
                            <div className="bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-300 rounded-xl p-4 sm:p-5 shadow-sm space-y-3.5">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-xs">
                                            <Edit3 className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-bold text-amber-950">
                                                Pending Edit Request (Post-Submission)
                                            </h4>
                                            <p className="text-xs text-amber-700">
                                                {request.metadata_json?.pending_edit?.requested_at
                                                    ? `Requested on ${formatDate(request.metadata_json.pending_edit.requested_at)}`
                                                    : 'Awaiting Corporate Admin review'}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-200 text-amber-950 ring-1 ring-amber-300 shadow-xs">
                                        Awaiting Admin Review
                                    </span>
                                </div>

                                {request.metadata_json?.pending_edit?.change_reason && (
                                    <div className="text-xs text-amber-900 bg-white/90 p-3 rounded-lg border border-amber-200 shadow-xs">
                                        <span className="font-bold text-amber-950 uppercase tracking-wider text-[10px] block mb-1">Reason for modification:</span>
                                        <p className="italic font-medium">"{request.metadata_json.pending_edit.change_reason}"</p>
                                    </div>
                                )}

                                {/* Executive Comparison Table for Modified Fields */}
                                {request.metadata_json?.pending_edit?.diff && Object.keys(request.metadata_json.pending_edit.diff).length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-[11px] font-bold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                                            <span>Modified Fields Overview</span>
                                            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-200 text-amber-900 font-bold">
                                                {Object.keys(request.metadata_json.pending_edit.diff).length} field{Object.keys(request.metadata_json.pending_edit.diff).length > 1 ? 's' : ''} modified
                                            </span>
                                        </p>
                                        <div className="bg-white rounded-lg border border-amber-200 overflow-hidden shadow-xs">
                                            <table className="w-full text-xs">
                                                <thead className="bg-amber-100/60 text-amber-900 font-bold border-b border-amber-200">
                                                    <tr>
                                                        <th className="px-3 py-2 text-left w-1/3">Field</th>
                                                        <th className="px-3 py-2 text-left w-1/3 text-slate-500">Current Value</th>
                                                        <th className="px-3 py-2 text-left w-1/3 text-emerald-800">Proposed Value</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-amber-100">
                                                    {Object.entries(request.metadata_json.pending_edit.diff).map(([key, change]) => {
                                                        const fieldLabels = {
                                                            reference_currency_id: 'Reference Currency',
                                                            currency_id: 'LG Currency',
                                                            payable_currency_id: 'Payable Currency',
                                                            amount: 'LG Amount',
                                                            reference_amount: 'Reference Amount',
                                                            requested_expiry_date: 'Maturity / Expiry Date',
                                                            requested_issue_date: 'Suggested Issue Date',
                                                            beneficiary_name: 'Beneficiary Name',
                                                            beneficiary_address: 'Beneficiary Address',
                                                            beneficiary_country: 'Beneficiary Country',
                                                            reference_number: 'Reference Number',
                                                            reference_type: 'Reference Type',
                                                            lg_purpose: 'LG Purpose',
                                                            lg_type_id: 'LG Type',
                                                            project_id: 'Linked Project',
                                                            issuing_entity_id: 'Issuing Entity',
                                                            department: 'Department',
                                                            manager_email: 'Manager Email',
                                                            second_line_manager_email: '2nd Line Manager Email',
                                                            phone_number: 'Phone Number',
                                                            employee_id: 'Employee ID',
                                                            job_title: 'Job Title',
                                                        };
                                                        const label = fieldLabels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                                                        const oldFormatted = formatDiffValue(key, change?.old);
                                                        const newFormatted = formatDiffValue(key, change?.new);
                                                        return (
                                                            <tr key={key} className="hover:bg-amber-50/40">
                                                                <td className="px-3 py-2.5 font-bold text-slate-800">{label}</td>
                                                                <td className="px-3 py-2.5 text-red-600 bg-red-50/30">
                                                                    <span className="line-through">{oldFormatted}</span>
                                                                </td>
                                                                <td className="px-3 py-2.5 text-emerald-800 font-bold bg-emerald-50/30">
                                                                    <span className="inline-flex items-center gap-1">
                                                                        <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                                                                        {newFormatted}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* Newly Added Documents in this Edit */}
                                {newlyAttachedDocs.length > 0 && (
                                    <div className="space-y-2 pt-1">
                                        <p className="text-[11px] font-bold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                                            <FileText className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Newly Attached Supporting Document(s) ({newlyAttachedDocs.length})</span>
                                        </p>
                                        <div className="space-y-1.5">
                                            {newlyAttachedDocs.map(doc => (
                                                <div key={doc.id} className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-emerald-200 text-xs shadow-xs">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase tracking-wider">
                                                            🆕 New Document
                                                        </span>
                                                        <span className="font-semibold text-slate-800 truncate">{doc.file_name}</span>
                                                    </div>
                                                    <button onClick={() => handleDownloadDoc(doc.id, doc.file_name)} className="text-blue-600 hover:text-blue-800 text-xs font-semibold px-2 py-1 bg-blue-50 rounded">
                                                        View Document
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Requestor & Business Details */}
                        <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border">
                            <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2">Requestor & Business Details</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                <DetailRow label="Issuing Entity" value={request.issuing_entity?.entity_name || request.issuing_entity_id} icon={Building} highlight modified={isFieldModified('issuing_entity_id')} />
                                <DetailRow label="Requestor" value={request.requestor_name} icon={User} modified={isFieldModified('requestor_name')} />
                                <DetailRow label="Email" value={request.requestor_email} modified={isFieldModified('requestor_email')} />
                                <DetailRow label="Department" value={request.department} modified={isFieldModified('department')} />
                                <DetailRow label="Job Title" value={request.job_title} icon={Briefcase} modified={isFieldModified('job_title')} />
                                <DetailRow label="Phone" value={request.phone_number} modified={isFieldModified('phone_number')} />
                                <DetailRow label="Employee ID" value={request.employee_id} icon={Hash} modified={isFieldModified('employee_id')} />
                            </div>
                            {/* Manager Emails - full width to prevent overlap */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-1">
                                <DetailRow label="Direct Manager" value={request.manager_email} modified={isFieldModified('manager_email')} />
                                <DetailRow label="Second Line Manager" value={request.second_line_manager_email} modified={isFieldModified('second_line_manager_email')} />
                            </div>
                        </div>

                        {/* LG Details */}
                        <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border">
                            <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2">LG Details</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                <DetailRow label="LG Type" value={request.lg_type?.name} icon={FileText} modified={isFieldModified('lg_type_id')} />
                                <DetailRow label="LG Purpose" value={request.lg_purpose} modified={isFieldModified('lg_purpose')} />
                                <DetailRow label="Amount" value={`${currencyCode} ${requestAmount}`} icon={DollarSign} modified={isFieldModified('amount') || isFieldModified('currency_id')} />
                                {payableCurrencyCode && payableCurrencyCode !== currencyCode && (
                                    <DetailRow label="Payable Currency" value={payableCurrencyCode} modified={isFieldModified('payable_currency_id')} />
                                )}
                                <DetailRow label="Suggested Issue Date" value={request.requested_issue_date ? formatDate(request.requested_issue_date) : null} icon={Calendar} modified={isFieldModified('requested_issue_date')} />
                                {(() => {
                                    let maturityLabel = "Maturity Date";
                                    let maturityValue = request.requested_expiry_date ? formatDate(request.requested_expiry_date) : null;
                                    if (request.expiry_type === 'OPEN_ENDED' || request.is_open_ended) {
                                        maturityLabel = "Validity";
                                        maturityValue = "Open-Ended (ساري حتى الإلغاء)";
                                    } else if (request.expiry_type === 'PERIOD_FROM_ISSUANCE' && request.validity_period_value) {
                                        maturityLabel = "Validity Period";
                                        const u = request.validity_period_unit === 'DAYS' ? 'Days' : (request.validity_period_unit === 'MONTHS' ? 'Months' : 'Years');
                                        maturityValue = `${request.validity_period_value} ${u} from issuance`;
                                        if (request.requested_expiry_date) {
                                            maturityValue += ` (Tentative: ${formatDate(request.requested_expiry_date)})`;
                                        }
                                    }
                                    return (
                                        <DetailRow label={maturityLabel} value={maturityValue} icon={Calendar} modified={isFieldModified('requested_expiry_date') || isFieldModified('validity_period_value')} />
                                    );
                                })()}
                                <DetailRow label="Beneficiary Name" value={request.beneficiary_name} modified={isFieldModified('beneficiary_name')} />
                                <DetailRow label="Beneficiary Address" value={request.beneficiary_address} modified={isFieldModified('beneficiary_address')} />
                                {request.operational_status && (
                                    <DetailRow label="Operational Status" value={request.operational_status.replace(/_/g, ' ')} icon={Settings} modified={isFieldModified('operational_status')} />
                                )}
                                <DetailRow label="LG Language" value={request.lg_language === 'EN' ? 'English' : 'العربية (Arabic)'} icon={Globe} modified={isFieldModified('lg_language')} />
                                {request.applicable_rules && (
                                    <DetailRow label="Applicable Rules" value={{
                                        'URDG_758': 'URDG 758 (ICC)', 'ISP_98': 'ISP98 (ICC)', 'LOCAL_LAW': 'Local Law'
                                    }[request.applicable_rules] || request.applicable_rules} icon={ShieldCheck} modified={isFieldModified('applicable_rules')} />
                                )}
                            </div>
                        </div>

                        {/* Auto-Reduction (Advance Payment) */}
                        {request.is_auto_reducing && (
                            <div className="bg-amber-50 p-4 rounded-lg border border-amber-200">
                                <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                                    <ArrowDownCircle className="w-4 h-4" /> Auto-Reducing LG
                                </h4>
                                <p className="text-sm text-amber-900">{request.reduction_trigger || 'No reduction trigger specified'}</p>
                            </div>
                        )}

                        {/* Underlying Reference */}
                        {(request.reference_type || request.reference_number || request.reference_amount || isFieldModified('reference_currency_id') || isFieldModified('reference_type') || isFieldModified('reference_number')) && (
                            <div className={`bg-white p-4 sm:p-5 rounded-xl shadow-sm border ${isFieldModified('reference_currency_id') || isFieldModified('reference_amount') || isFieldModified('reference_number') ? 'border-amber-300 ring-1 ring-amber-200' : ''}`}>
                                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2">Underlying Reference</h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                    <DetailRow label="Reference Type" value={request.reference_type?.replace(/_/g, ' ')} icon={FileText} modified={isFieldModified('reference_type')} />
                                    <DetailRow label="Reference Number" value={request.reference_number} icon={Hash} modified={isFieldModified('reference_number')} />
                                    <DetailRow label="Reference Amount" value={request.reference_amount ? `${refCurrencyCode || currencyCode} ${parseFloat(request.reference_amount).toLocaleString()}` : null} icon={DollarSign} modified={isFieldModified('reference_amount') || isFieldModified('reference_currency_id')} />
                                    <DetailRow label="Start Date" value={request.reference_start_date ? formatDate(request.reference_start_date) : null} icon={Calendar} modified={isFieldModified('reference_start_date')} />
                                    <DetailRow label="End Date" value={request.reference_end_date ? formatDate(request.reference_end_date) : null} icon={Calendar} modified={isFieldModified('reference_end_date')} />
                                    {request.project && (
                                        <DetailRow label="Linked Project" value={`${request.project.name} (${request.project.project_type?.replace(/_/g, ' ')}${request.project.reference_number ? ' · #' + request.project.reference_number : ''})`} icon={Briefcase} highlight modified={isFieldModified('project_id')} />
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Risk Warning: LG maturity significantly exceeds reference end date */}
                        {(() => {
                            if (!request.requested_expiry_date || !request.reference_end_date) return null;
                            const maturity = new Date(request.requested_expiry_date);
                            const refEnd = new Date(request.reference_end_date);
                            const diffMs = maturity - refEnd;
                            const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
                            if (diffDays <= 90) return null;
                            const months = Math.floor(diffDays / 30);
                            const remainDays = diffDays % 30;
                            const gapText = months > 0
                                ? `${months} month${months > 1 ? 's' : ''}${remainDays > 0 ? `, ${remainDays} day${remainDays > 1 ? 's' : ''}` : ''}`
                                : `${diffDays} days`;
                            return (
                                <div className="bg-amber-50 p-4 rounded-lg border border-amber-300 flex items-start gap-3">
                                    <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                                    <div>
                                        <p className="text-sm font-semibold text-amber-800">Maturity Date Exceeds Reference Period</p>
                                        <p className="text-xs text-amber-700 mt-1">
                                            The LG maturity date ({formatDate(request.requested_expiry_date)}) extends <span className="font-bold">{gapText}</span> beyond the reference end date ({formatDate(request.reference_end_date)}).
                                            This may indicate over-coverage risk.
                                        </p>
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Beneficiary */}
                        <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border">
                            <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2">Beneficiary</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                <DetailRow label="Beneficiary ID" value={request.beneficiary_id_number} icon={Hash} />
                                <DetailRow label="Name" value={request.beneficiary_name} icon={Building} />
                                <DetailRow label="Country" value={request.beneficiary_country} icon={Globe} />
                                <DetailRow label="Address" value={request.beneficiary_address} />
                                <DetailRow label="Contact Person" value={request.beneficiary_contact_person} icon={User} />
                                <DetailRow label="Phone" value={request.beneficiary_phone} />
                                <DetailRow label="Email" value={request.beneficiary_email} />
                            </div>
                        </div>

                        {/* Beneficiary Near-Match Side Note */}
                        {nearMatches.length > 0 && (
                            <div className="bg-amber-50 p-4 rounded-lg border border-amber-300">
                                <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                                    <AlertTriangle className="w-4 h-4" /> Similar Beneficiary Detected
                                </h4>
                                <p className="text-xs text-amber-700 mb-2">The beneficiary name on this request closely matches existing records:</p>
                                <div className="space-y-2">
                                    {nearMatches.map((nm, idx) => (
                                        <div key={idx} className="flex items-center justify-between bg-white p-2.5 rounded-md border border-amber-200">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-gray-900">{nm.beneficiary_name}</p>
                                                {nm.beneficiary_id_number && <p className="text-[10px] text-gray-500">ID: {nm.beneficiary_id_number}</p>}
                                                <p className="text-[10px] text-gray-400">Last seen on: {nm.last_seen_request}</p>
                                            </div>
                                            <span className={`text-xs font-black px-2 py-0.5 rounded-full whitespace-nowrap ${
                                                nm.similarity >= 95 ? 'bg-red-200 text-red-900' : 'bg-amber-200 text-amber-900'
                                            }`}>
                                                {nm.similarity}% match
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Third Party */}
                        {request.is_third_party && (
                            <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border">
                                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2">Third Party</h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                    <DetailRow label="Name" value={request.third_party_name} />
                                    <DetailRow label="Commercial Registration (CR)" value={request.third_party_cr} />
                                    <DetailRow label="Relationship" value={request.third_party_relationship?.replace(/_/g, ' ')} />
                                    <DetailRow label="Address" value={request.third_party_address} />
                                </div>
                            </div>
                        )}

                        {/* Cross-Border */}
                        {request.is_cross_border && (
                            <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                                <h4 className="text-xs font-bold text-blue-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                                    <Globe className="w-4 h-4" /> Cross-Border Issuance
                                </h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                    <DetailRow label="Issuing Country" value={request.issuance_country} icon={Globe} />
                                    {request.cross_border_details?.advising_bank_name && (
                                        <DetailRow label="Advising Bank" value={request.cross_border_details.advising_bank_name} />
                                    )}
                                    {request.cross_border_details?.advising_bank_swift && (
                                        <DetailRow label="Advising SWIFT" value={request.cross_border_details.advising_bank_swift} />
                                    )}
                                    {request.cross_border_details?.governing_law_country && (
                                        <DetailRow label="Governing Law" value={request.cross_border_details.governing_law_country} />
                                    )}
                                    {request.cross_border_details?.delivery_channel && (
                                        <DetailRow label="Delivery Channel" value={request.cross_border_details.delivery_channel.replace(/_/g, ' ')} />
                                    )}
                                    {request.cross_border_details?.beneficiary_bank_name && (
                                        <DetailRow label="Beneficiary Bank" value={request.cross_border_details.beneficiary_bank_name} />
                                    )}
                                    {request.cross_border_details?.beneficiary_bank_swift && (
                                        <DetailRow label="Beneficiary SWIFT" value={request.cross_border_details.beneficiary_bank_swift} />
                                    )}
                                    {request.cross_border_details?.requires_counter_guarantee && (
                                        <DetailRow label="Counter-Guarantee" value="Required" highlight />
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Special Wording & Trap Detector (Arabic / English) */}
                        {!(request.requires_special_wording || request.other_conditions || wordingScan || showPasteWording || documents.some(d => ['SPECIAL_WORDING', 'BANK_LG_COPY'].includes(d.document_type))) && (
                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => setShowPasteWording(true)}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3 py-1.5 rounded-lg transition"
                                >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Scan Draft Special Wording Traps (AR / EN)
                                </button>
                            </div>
                        )}
                        {(request.requires_special_wording || request.other_conditions || wordingScan || showPasteWording || documents.some(d => ['SPECIAL_WORDING', 'BANK_LG_COPY'].includes(d.document_type))) && (() => {
                            const specialDoc = documents.find(d => d.document_type === 'SPECIAL_WORDING') || documents.find(d => d.document_type === 'BANK_LG_COPY');
                            const canAutoScan = Boolean(specialDoc || request.other_conditions);
                            const levelStyles = {
                                GREEN: { box: 'bg-emerald-50/80 border-emerald-200', pill: 'bg-emerald-600 text-white', text: 'text-emerald-900' },
                                AMBER: { box: 'bg-amber-50/80 border-amber-200', pill: 'bg-amber-500 text-white', text: 'text-amber-900' },
                                RED: { box: 'bg-rose-50/80 border-rose-200', pill: 'bg-rose-600 text-white', text: 'text-rose-900' },
                                INVALID: { box: 'bg-slate-100 border-slate-300', pill: 'bg-slate-700 text-white', text: 'text-slate-900' },
                            };
                            const curStyle = levelStyles[wordingScan?.risk_level] || { box: 'bg-purple-50 border-purple-200', pill: 'bg-purple-600 text-white', text: 'text-purple-900' };

                            return (
                                <div className={`p-4 rounded-xl border space-y-3 ${wordingScan?.status === 'OK' ? curStyle.box : 'bg-purple-50 border-purple-200'}`}>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <h4 className="text-xs font-bold text-purple-900 uppercase tracking-wider flex items-center gap-1.5">
                                            <FileWarning className="w-4 h-4 text-purple-700" />
                                            {request.requires_special_wording ? 'Requires Special Wording — Trap Detector (AR / EN)' : 'Guarantee Wording Trap Detector (AR / EN)'}
                                        </h4>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {canAutoScan && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleScanSpecialWording({ docId: specialDoc?.id || null })}
                                                    disabled={scanningWording}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold shadow-xs disabled:opacity-50 transition"
                                                >
                                                    {scanningWording ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                                                    {wordingScan?.status === 'OK' ? 'Re-Scan Wording' : (specialDoc ? 'Scan Attached Wording' : 'Scan Conditions Text')}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setShowPasteWording(v => !v)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-purple-100 text-purple-800 border border-purple-300 text-[11px] font-semibold transition"
                                            >
                                                <FileSearch className="w-3.5 h-3.5" />
                                                {showPasteWording ? 'Hide Text Box' : 'Paste AR/EN Text'}
                                            </button>
                                        </div>
                                    </div>

                                    {showPasteWording && (
                                        <div className="bg-white p-3 rounded-lg border border-purple-200 space-y-2">
                                            <label className="block text-[11px] font-semibold text-slate-600">
                                                Paste draft Arabic or English guarantee wording to check for legal/financial traps:
                                            </label>
                                            <textarea
                                                dir="auto"
                                                rows={4}
                                                value={draftWordingText}
                                                onChange={e => setDraftWordingText(e.target.value)}
                                                placeholder="Paste beneficiary guarantee wording (نص خطاب الضمان أو الصيغة الخاصة)..."
                                                className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:border-purple-500 outline-none"
                                            />
                                            <div className="flex justify-end">
                                                <button
                                                    type="button"
                                                    disabled={scanningWording || !draftWordingText.trim()}
                                                    onClick={() => handleScanSpecialWording({ customText: draftWordingText })}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold disabled:opacity-50 transition"
                                                >
                                                    {scanningWording ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                                                    Run Trap Scan
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {wordingScan?.status === 'TOO_LARGE' && (
                                        <div className="p-2.5 rounded-lg bg-amber-100 text-amber-900 text-xs font-medium">
                                            {wordingScan.message}
                                        </div>
                                    )}

                                    {wordingScan?.status === 'OK' && (
                                        <div className="bg-white/95 rounded-xl p-3.5 border border-slate-200 space-y-3">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase ${curStyle.pill}`}>
                                                        {wordingScan.risk_level === 'RED'
                                                            ? '🔴 High Risk'
                                                            : wordingScan.risk_level === 'AMBER'
                                                            ? '🟡 Caution'
                                                            : wordingScan.risk_level === 'INVALID'
                                                            ? '⚪ Invalid Document'
                                                            : '🟢 Low Risk'}
                                                    </span>
                                                    <span className={`text-xs font-bold ${curStyle.text}`}>
                                                        {wordingScan.risk_label}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500">
                                                    {wordingScan.detected_language && (
                                                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                                                            {wordingScan.detected_language}
                                                        </span>
                                                    )}
                                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                                        Risk Score: {wordingScan.risk_score ?? 0}/100
                                                    </span>
                                                </div>
                                            </div>

                                            {wordingScan.executive_summary && (
                                                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                                    {wordingScan.executive_summary}
                                                </p>
                                            )}

                                            {wordingScan.findings?.length > 0 && (
                                                <div className="space-y-2">
                                                    {wordingScan.findings.map((f, idx) => (
                                                        <div key={idx} className={`p-3 rounded-lg border space-y-1.5 ${f.severity === 'RED' ? 'bg-rose-50/70 border-rose-200' : 'bg-amber-50/70 border-amber-200'}`}>
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                                                    <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${f.severity === 'RED' ? 'text-rose-600' : 'text-amber-600'}`} />
                                                                    {f.title}
                                                                </span>
                                                                <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase ${f.severity === 'RED' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}`}>
                                                                    {f.severity}
                                                                </span>
                                                            </div>
                                                            <p className="text-xs text-slate-700">{f.plain_explanation}</p>
                                                            {f.quoted_excerpt && (
                                                                <div dir="auto" className="text-[11px] text-slate-800 bg-white/90 px-2.5 py-1.5 rounded border border-slate-200 italic">
                                                                    "{f.quoted_excerpt}"
                                                                </div>
                                                            )}
                                                            {f.suggested_protective_rewording && (
                                                                <div dir="auto" className="text-[11px] text-emerald-900 bg-emerald-50/90 px-2.5 py-1.5 rounded border border-emerald-200">
                                                                    <strong className="font-bold">Protective Rewording: </strong>
                                                                    {f.suggested_protective_rewording}
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {wordingScan.positive_protections?.length > 0 && (
                                                <div className="pt-1 space-y-1">
                                                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Protective Clauses Present</p>
                                                    {wordingScan.positive_protections.map((p, idx) => (
                                                        <div key={idx} className="flex items-start gap-1.5 text-xs text-emerald-800">
                                                            <CheckCircle className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                                                            <span>{p}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            <p className="text-[10px] text-slate-400 italic">
                                                Advisory risk check only — does not block approval, facility reservation, or issuance.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Other Conditions */}
                        {request.other_conditions && (
                            <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border">
                                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2 flex items-center gap-1">
                                    <FileText className="w-4 h-4" /> Other Conditions / Requirements
                                </h4>
                                <p className="text-sm text-gray-700 whitespace-pre-wrap">{request.other_conditions}</p>
                            </div>
                        )}

                        {/* Urgency */}
                        {request.is_urgent && request.urgency_justification && (
                            <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                                <h4 className="text-xs font-bold text-red-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                                    <AlertTriangle className="w-4 h-4" /> Urgency Justification
                                </h4>
                                <p className="text-sm text-red-900">{request.urgency_justification}</p>
                            </div>
                        )}

                        {/* Comments */}
                        {request.comments && (
                            <div className="bg-white p-4 sm:p-5 rounded-xl shadow-sm border">
                                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2 flex items-center gap-1">
                                    <MessageSquare className="w-4 h-4" /> Comments
                                </h4>
                                <p className="text-sm text-gray-700 whitespace-pre-wrap">{request.comments}</p>
                            </div>
                        )}

                        {/* Treasury Enrichment (read-only display) */}
                        {request.treasury_enrichment && Object.keys(request.treasury_enrichment).length > 0 && (
                            <div className="bg-emerald-50 p-4 sm:p-5 rounded-xl border border-emerald-200">
                                <h4 className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-3 border-b border-emerald-200 pb-2 flex items-center gap-1">
                                    <ShieldCheck className="w-4 h-4" /> Treasury Enrichment
                                </h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                                    {request.treasury_enrichment.applicable_rules && (
                                        <DetailRow label="Rules (Treasury)" value={{
                                            'URDG_758': 'URDG 758', 'ISP_98': 'ISP98', 'LOCAL_LAW': 'Local Law'
                                        }[request.treasury_enrichment.applicable_rules] || request.treasury_enrichment.applicable_rules} />
                                    )}
                                    {request.treasury_enrichment.margin_instructions && (
                                        <DetailRow label="Margin Instructions" value={request.treasury_enrichment.margin_instructions} />
                                    )}
                                    {request.treasury_enrichment.internal_notes && (
                                        <DetailRow label="Internal Notes" value={request.treasury_enrichment.internal_notes} />
                                    )}
                                    {request.treasury_enrichment.enriched_at && (
                                        <DetailRow label="Enriched At" value={formatDateTime(request.treasury_enrichment.enriched_at)} icon={Calendar} />
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Custom Fields */}
                        {(request.custom_field_1_value || request.custom_field_2_value) && (
                            <div className="bg-white p-5 rounded-lg shadow-sm border">
                                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2 flex items-center gap-1">
                                    <Settings className="w-4 h-4" /> Custom Fields
                                </h4>
                                <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                                    <DetailRow label={request.custom_field_1_label || 'Custom Field 1'} value={request.custom_field_1_value} />
                                    <DetailRow label={request.custom_field_2_label || 'Custom Field 2'} value={request.custom_field_2_value} />
                                </div>
                            </div>
                        )}

                        {/* Documents */}
                        <div className="bg-white p-5 rounded-lg shadow-sm border">
                            <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2 flex items-center gap-1">
                                <FileText className="w-4 h-4" /> Attached Documents
                                {documents.length > 0 && (
                                    <span className="bg-blue-100 text-blue-700 text-[10px] px-2 py-0.5 rounded-full font-bold ml-1">{documents.length}</span>
                                )}
                            </h4>
                            {loadingDocs ? (
                                <div className="flex items-center gap-2 text-sm text-gray-400 py-3"><Loader2 className="w-4 h-4 animate-spin" /> Loading documents...</div>
                            ) : documents.length === 0 ? (
                                <p className="text-sm text-gray-400 italic py-2">No documents uploaded.</p>
                            ) : (
                                <div className="space-y-2">
                                    {documents.map(doc => {
                                        const typeLabels = { CONTRACT: 'Contract/PO', SPECIAL_WORDING: 'Wording', FORMAL_REQUEST: 'Formal Request', THIRD_PARTY: 'Third Party', HANDOVER_SIGNED_COPY: 'Handover Copy', BANK_REJECTION_NOTICE: 'Rejection Notice', BANK_LG_COPY: 'Bank Issued Copy', BANK_INQUIRY: 'Bank Inquiry', BANK_REPLY: 'Bank Reply', DELIVERY_PROOF: 'Delivery Proof', OTHER: 'Other' };
                                        const typeColors = { CONTRACT: 'bg-blue-100 text-blue-700', SPECIAL_WORDING: 'bg-purple-100 text-purple-700', FORMAL_REQUEST: 'bg-gray-100 text-gray-700', THIRD_PARTY: 'bg-amber-100 text-amber-700', HANDOVER_SIGNED_COPY: 'bg-emerald-100 text-emerald-700', BANK_REJECTION_NOTICE: 'bg-red-100 text-red-700', BANK_LG_COPY: 'bg-blue-100 text-blue-700', BANK_INQUIRY: 'bg-amber-100 text-amber-700', BANK_REPLY: 'bg-blue-100 text-blue-700', DELIVERY_PROOF: 'bg-indigo-100 text-indigo-700', OTHER: 'bg-gray-100 text-gray-600' };
                                        return (
                                            <div key={doc.id} className="flex items-center justify-between p-2.5 rounded-lg border border-gray-200 bg-gray-50 hover:bg-white transition">
                                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                                    <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-medium text-gray-900 truncate">{doc.file_name}</p>
                                                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${typeColors[doc.document_type] || 'bg-gray-100 text-gray-600'}`}>
                                                                {typeLabels[doc.document_type] || doc.document_type}
                                                            </span>
                                                            {newlyAttachedDocs.some(d => d.id === doc.id) && (
                                                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase ring-1 ring-emerald-300">
                                                                    🆕 Added in this edit
                                                                </span>
                                                            )}
                                                            {doc.created_at && <span className="text-[10px] text-gray-400">{formatDate(doc.created_at)}</span>}
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleDownloadDoc(doc.id, doc.file_name)}
                                                    className="text-blue-500 hover:text-blue-700 transition p-1.5 rounded hover:bg-blue-50"
                                                    title="Download"
                                                >
                                                    <Download className="w-4 h-4" />
                                                </button>
                                                {['SPECIAL_WORDING', 'BANK_LG_COPY'].includes(doc.document_type) && (
                                                    doc.ai_verification_result?.wording_trap_analysis?.status === 'OK' ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setWordingScan(doc.ai_verification_result.wording_trap_analysis)}
                                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold cursor-pointer hover:opacity-80 transition-opacity ${
                                                                doc.ai_verification_result.wording_trap_analysis.risk_level === 'RED'
                                                                    ? 'bg-rose-100 text-rose-700'
                                                                    : doc.ai_verification_result.wording_trap_analysis.risk_level === 'AMBER'
                                                                    ? 'bg-amber-100 text-amber-700'
                                                                    : 'bg-emerald-100 text-emerald-700'
                                                            }`}
                                                            title="Click to view Special-Wording Trap Scorecard"
                                                        >
                                                            <ShieldCheck className="w-3 h-3" />
                                                            {doc.ai_verification_result.wording_trap_analysis.risk_level}
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleScanSpecialWording({ docId: doc.id })}
                                                            disabled={scanningWording}
                                                            className="text-purple-600 hover:text-purple-800 transition px-2 py-1 rounded hover:bg-purple-50 text-[10px] font-bold inline-flex items-center gap-1"
                                                            title="Scan Guarantee Wording Traps (Arabic / English)"
                                                        >
                                                            {scanningWording ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                                                            Scan Traps
                                                        </button>
                                                    )
                                                )}
                                                {['CONTRACT', 'PURCHASE_ORDER', 'FORMAL_REQUEST'].includes(doc.document_type) && doc.file_name?.toLowerCase().endsWith('.pdf') && (
                                                    doc.ai_verification_result?.status === 'OK' ? (
                                                        <button
                                                            onClick={() => setDocAnalysis({
                                                                docName: doc.file_name,
                                                                status: doc.ai_verification_result.status,
                                                                mismatches: doc.ai_verification_result.mismatches,
                                                                total_fields_compared: doc.ai_verification_result.total_fields_compared,
                                                                comparison: doc.ai_verification_result.comparison || [],
                                                                summary: doc.ai_verification_result.summary || null,
                                                            })}
                                                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold cursor-pointer hover:opacity-80 transition-opacity ${
                                                            doc.ai_verification_result.mismatches === 0
                                                                ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                                        }`} title="Click to view details"
                                                        >
                                                            {doc.ai_verification_result.mismatches === 0
                                                                ? <><CheckCircle className="w-3 h-3" /> Verified</>
                                                                : <><AlertTriangle className="w-3 h-3" /> {doc.ai_verification_result.mismatches} Issue{doc.ai_verification_result.mismatches !== 1 ? 's' : ''}</>
                                                            }
                                                        </button>
                                                    ) : (
                                                        <button
                                                            onClick={() => handleAnalyzeDoc(doc)}
                                                            disabled={analyzingDocId === doc.id}
                                                            className="text-violet-500 hover:text-violet-700 transition p-1.5 rounded hover:bg-violet-50"
                                                            title="AI Verify Document"
                                                        >
                                                            {analyzingDocId === doc.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSearch className="w-4 h-4" />}
                                                        </button>
                                                    )
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* RIGHT — Approval Timeline & Actions */}
                    <div className="w-full lg:w-1/3 flex flex-col gap-4">

                        {/* Approval Progress Tracker — Full Lifecycle Roadmap */}
                        <div className="bg-white p-5 rounded-lg shadow-sm border">
                            <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-4 border-b pb-2">Approval Roadmap</h4>
                            {request.status === 'DRAFT' ? (
                                <p className="text-sm text-gray-400 italic">Not yet submitted for approval.</p>
                            ) : (
                                <ApprovalProgressTracker
                                    requestId={request.id}
                                    requestStatus={request.status}
                                />
                            )}
                        </div>

                        {/* Potential Duplicates (Similarity Check) */}
                        <div className="bg-white rounded-lg shadow-sm border">
                            <button
                                onClick={() => setShowSimilarity(!showSimilarity)}
                                className="w-full px-5 py-3 flex items-center justify-between text-xs font-bold text-gray-800 uppercase tracking-wider hover:bg-gray-50 transition"
                            >
                                <span className="flex items-center gap-2">
                                    <Search className="w-4 h-4" />
                                    Duplicate Check
                                    {similarityData?.matches?.length > 0 && (
                                        <span className="bg-red-100 text-red-700 text-[10px] px-2 py-0.5 rounded-full font-bold">
                                            {similarityData.matches.length} match{similarityData.matches.length > 1 ? 'es' : ''}
                                        </span>
                                    )}
                                </span>
                                <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${showSimilarity ? 'rotate-180' : ''}`} />
                            </button>
                            {showSimilarity && (
                                <div className="px-5 pb-4 border-t border-gray-100">
                                    {loadingSimilarity ? (
                                        <p className="text-sm text-gray-400 py-3 text-center">Scanning issued LGs...</p>
                                    ) : !similarityData?.matches?.length ? (
                                        <div className="py-3 text-center">
                                            <p className="text-sm text-green-600 font-medium">✓ No similar issued LGs found</p>
                                            <p className="text-[10px] text-gray-400 mt-1">Compared against {similarityData?.total_issued_compared || 0} issued LGs</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-3 pt-3">
                                            <p className="text-[10px] text-gray-400">Compared against {similarityData.total_issued_compared} issued LGs (last 3 years)</p>
                                            {similarityData.matches.map((m, i) => (
                                                <div key={i} className={`rounded-lg border p-3 text-sm ${m.score >= 90 ? 'bg-red-50 border-red-300' : 'bg-amber-50 border-amber-200'
                                                    }`}>
                                                    <div className="flex justify-between items-start mb-2">
                                                        <div>
                                                            <p className="font-bold text-gray-900">{m.lg_ref_number}</p>
                                                            <p className="text-xs text-gray-600">{m.beneficiary_name}</p>
                                                        </div>
                                                        <span className={`text-xs font-black px-2 py-0.5 rounded-full ${m.score >= 90 ? 'bg-red-200 text-red-900' : 'bg-amber-200 text-amber-900'
                                                            }`}>
                                                            {m.score}% match
                                                        </span>
                                                    </div>
                                                    <div className="flex gap-3 text-[10px] text-gray-500 mb-2">
                                                        <span>{m.currency} {parseFloat(m.amount).toLocaleString()}</span>
                                                        <span>•</span>
                                                        <span>{m.status}</span>
                                                        {m.expiry_date && <><span>•</span><span>Exp: {m.expiry_date}</span></>}
                                                    </div>
                                                    {/* Score Breakdown */}
                                                    <div className="flex gap-1 flex-wrap">
                                                        {Object.entries(m.breakdown || {}).map(([key, bd]) => (
                                                            <span key={key} className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${bd.matched ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'
                                                                }`}>
                                                                {key === 'reference' ? 'Ref' : key === 'beneficiary' ? 'Ben' : key === 'amount' ? 'Amt' : key === 'lg_type' ? 'Type' : 'Exp'}
                                                                {bd.matched ? ` +${bd.score}` : ''}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Activity Timeline */}
                        {(() => {
                            const audit = request.approval_chain_audit || [];
                            if (audit.length === 0 && !request.revision_notes) return null;
                            const ACTION_CONFIG = {
                                'SUBMITTED': { icon: '📤', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', label: 'Submitted for approval' },
                                'RESUBMITTED': { icon: '🔄', color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', label: 'Resubmitted after revision' },
                                'APPROVED': { icon: '✅', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', label: 'Approved' },
                                'REJECTED': { icon: '❌', color: 'text-red-700', bg: 'bg-red-50 border-red-200', label: 'Rejected' },
                                'APPROVED_STEP': { icon: '✅', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', label: 'Approved (step)' },
                                'FULLY_APPROVED': { icon: '✅', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', label: 'Fully approved' },
                                'REVISION_REQUIRED': { icon: '🔄', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', label: 'Revision required' },
                                'SKIPPED_STEP': { icon: '⏭️', color: 'text-gray-500', bg: 'bg-gray-50 border-gray-200', label: 'Step skipped' },
                                'RE_APPROVAL_TRIGGERED': { icon: '🔁', color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200', label: 'Re-approval required (fields edited)' },
                                'SAFE_EDIT': { icon: '✏️', color: 'text-indigo-600', bg: 'bg-indigo-50 border-indigo-200', label: 'Request edited (no re-approval needed)' },
                                'EDIT_REQUESTED': { icon: '✏️', color: 'text-amber-800', bg: 'bg-amber-50 border-amber-200', label: 'Post-submission edit requested' },
                                'EDIT_RESOLVED': { icon: '📝', color: 'text-indigo-700', bg: 'bg-indigo-50 border-indigo-200', label: 'Edit decision' },
                                'EDIT_APPROVED': { icon: '✅', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', label: 'Edit approved by admin' },
                                'EDIT_REJECTED': { icon: '❌', color: 'text-red-700', bg: 'bg-red-50 border-red-200', label: 'Edit rejected by admin' },
                                'CANCELLATION_REQUESTED': { icon: '🚫', color: 'text-red-700', bg: 'bg-red-50 border-red-200', label: 'Cancellation requested' },
                                'CANCELLATION_APPROVED': { icon: '✅', color: 'text-red-700', bg: 'bg-red-50 border-red-200', label: 'Cancellation approved — request cancelled' },
                                'CANCELLATION_REJECTED': { icon: '↩️', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', label: 'Cancellation rejected — request restored' },
                                'BANK_REJECTED': { icon: '🏦❌', color: 'text-red-700', bg: 'bg-red-50 border-red-200', label: 'Bank rejected — request reopened' },
                                'BANK_NO_RESPONSE': { icon: '🏦⏰', color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', label: 'Bank no response — request reopened' },
                            };
                            return (
                                <div className="bg-white p-5 rounded-lg shadow-sm border">
                                    <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 border-b pb-2 flex items-center">
                                        <MessageSquare className="w-4 h-4 mr-2 text-indigo-500" /> Activity Timeline
                                    </h4>
                                    <div className="space-y-2">
                                        {audit.map((entry, idx) => {
                                            const cfg = ACTION_CONFIG[entry.action] || { icon: '•', color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200', label: entry.action };
                                            const message = entry.notes || entry.reason;
                                            return (
                                                <div key={idx} className={`flex items-start gap-2.5 p-2.5 rounded-lg border ${cfg.bg}`}>
                                                    <span className="text-sm flex-shrink-0 mt-0.5">{cfg.icon}</span>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className={`text-xs font-semibold ${cfg.color}`}>{cfg.label}</span>
                                                            {entry.timestamp && <span className="text-[10px] text-gray-400 flex-shrink-0">{entry.timestamp}</span>}
                                                        </div>
                                                        {(entry.user_name || entry.step) && (
                                                            <div className="flex items-center gap-2 mt-0.5">
                                                                {entry.user_name && <span className="text-[10px] text-gray-500">by {entry.user_name}</span>}
                                                                {entry.step && <span className="text-[10px] text-gray-400">· Step {entry.step}</span>}
                                                            </div>
                                                        )}
                                                        {message && (
                                                            <p className="text-xs text-gray-700 mt-1 whitespace-pre-wrap bg-white/60 rounded px-2 py-1.5 border border-gray-100">
                                                                "{message}"
                                                            </p>
                                                        )}
                                                        {entry.changed_fields && entry.changed_fields.length > 0 && (
                                                            <p className="text-[10px] text-gray-400 mt-0.5">Changed: {entry.changed_fields.map(f => f.replace(/_/g, ' ')).join(', ')}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {/* Fallback: show current revision_notes if no audit entries have it */}
                                        {audit.length === 0 && request.revision_notes && (
                                            <div className="flex items-start gap-2.5 p-2.5 rounded-lg border bg-amber-50 border-amber-200">
                                                <span className="text-sm flex-shrink-0 mt-0.5">↩️</span>
                                                <div>
                                                    <span className="text-xs font-semibold text-amber-700">Revision Notes</span>
                                                    <p className="text-xs text-gray-700 mt-1 whitespace-pre-wrap">"{request.revision_notes}"</p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Approve/Reject — only for designated approvers */}
                        {request.status === 'PENDING_APPROVAL' && isApprover && (
                            <div className="bg-yellow-50 p-5 rounded-lg shadow-sm border border-yellow-200">
                                <h4 className="text-sm font-bold text-yellow-800 uppercase tracking-wider mb-2 flex items-center">
                                    <ShieldCheck className="w-4 h-4 mr-2" /> Action Required
                                </h4>
                                <p className="text-xs text-yellow-700 mb-4">Review the details before registering your approval decision.</p>
                                <div className="flex space-x-2">
                                    <button
                                        onClick={() => handleAction('approve', 'approve')}
                                        disabled={isProcessing}
                                        className="flex-1 bg-green-600 hover:bg-green-700 text-white font-medium py-1.5 px-3 rounded-md shadow-sm text-xs transition-colors flex justify-center items-center"
                                    >
                                        <CheckCircle className="w-3.5 h-3.5 mr-1.5" /> Approve
                                    </button>
                                    <button
                                        onClick={async () => {
                                            const notes = window.prompt('Enter revision notes for the requestor (optional):');
                                            if (notes === null) return;
                                            try {
                                                setIsProcessing(true);
                                                await apiRequest(`/issuance/requests/${request.id}/return-for-revision`, 'POST', {
                                                    revision_notes: notes || null
                                                });
                                                toast.success('Request returned for revision — requestor will be notified');
                                                if (onStatusChange) onStatusChange();
                                                onClose();
                                            } catch (err) {
                                                toast.error(err?.message || 'Failed to return request');
                                            } finally {
                                                setIsProcessing(false);
                                            }
                                        }}
                                        disabled={isProcessing}
                                        className="flex-1 bg-amber-500 hover:bg-amber-600 text-white font-medium py-1.5 px-3 rounded-md shadow-sm text-xs transition-colors flex justify-center items-center"
                                    >
                                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Revise
                                    </button>
                                    <button
                                        onClick={async () => {
                                            const reason = window.prompt('Enter the reason for rejecting this request:');
                                            if (reason === null) return;
                                            if (!reason.trim()) {
                                                toast.error('A rejection reason is required');
                                                return;
                                            }
                                            try {
                                                setIsProcessing(true);
                                                await apiRequest(`/issuance/requests/${request.id}/reject`, 'POST', {
                                                    rejection_reason: reason.trim()
                                                });
                                                toast.success('Request rejected');
                                                if (onStatusChange) onStatusChange();
                                                onClose();
                                            } catch (err) {
                                                toast.error(err?.message || 'Failed to reject request');
                                            } finally {
                                                setIsProcessing(false);
                                            }
                                        }}
                                        disabled={isProcessing}
                                        className="flex-1 bg-red-100 hover:bg-red-200 text-red-800 font-medium py-1.5 px-3 rounded-md shadow-sm text-xs transition-colors flex justify-center items-center"
                                    >
                                        <XCircle className="w-3.5 h-3.5 mr-1.5" /> Reject
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Facility Matching */}
                        {request.status === 'APPROVED_INTERNAL' && (
                            <div className="bg-white p-5 rounded-lg shadow-sm border flex-1 flex flex-col">
                                <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-4 border-b pb-2 flex items-center">
                                    <Building className="w-4 h-4 mr-2" /> Facility Matching
                                </h4>
                                {loadingFacilities ? (
                                    <div className="text-center py-4 text-gray-400 text-sm">Searching active facilities...</div>
                                ) : facilities.length === 0 ? (
                                    <div className="bg-amber-50 p-3 rounded text-amber-700 text-xs text-center border border-amber-200">
                                        No matching facilities found. This could be due to currency, LG type, or country restrictions.
                                    </div>
                                ) : (
                                    <div className="space-y-3 overflow-y-auto flex-1">
                                        {facilities.map(f => {
                                            const pct = f.utilization_pct || 0;
                                            const barColor = pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500';
                                            return (
                                                <div key={f.id + '-' + f.reference_number} className={`p-3 rounded-lg border text-sm ${f.tags?.includes('BEST_OVERALL') ? 'bg-blue-50 border-blue-200 ring-1 ring-blue-300' : f.isRecommended ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}>
                                                    <div className="flex justify-between items-start mb-1">
                                                        <p className="font-bold text-gray-900">{f.bank?.name}</p>
                                                        <div className="flex gap-1 flex-wrap justify-end">
                                                            {f.tags?.includes('BEST_OVERALL') && <span className="bg-blue-600 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold">★ Recommended</span>}
                                                            {f.tags?.includes('DEDICATED') && <span className="bg-indigo-600 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold" title="Project-dedicated line — using this saves general credit lines">🎯 Project Line</span>}
                                                            {f.tags?.includes('COMMON_FIT') && <span className="bg-cyan-600 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold" title="Standard line fit — preserves rare facilities for specialized requests">Preserves Rare Lines</span>}
                                                            {f.tags?.includes('RARE_LINE_SAVE') && (
                                                                <span className="bg-cyan-100 text-cyan-800 border border-cyan-300 text-[10px] px-2 py-0.5 rounded-full uppercase font-bold" title={`Rare perks on this line: ${(f.saved_capabilities || []).join(', ')}. Still 100% selectable.`}>
                                                                    💎 Rare Line{f.saved_capabilities?.length ? ` (${f.saved_capabilities.slice(0, 2).join(', ')})` : ''}
                                                                </span>
                                                            )}
                                                            {f.tags?.includes('BEST_PRICE') && <span className="bg-green-600 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold">Best Price</span>}
                                                            {f.tags?.includes('FAST_TRACK') && <span className="bg-purple-600 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold">Fast Track</span>}
                                                            {f.tags?.includes('NO_MARGIN') && <span className="bg-teal-500 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold">No Margin</span>}
                                                            {f.tags?.includes('LOW_MARGIN') && <span className="bg-teal-400 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold">Low Margin</span>}
                                                            {!f.isRecommended && <span className="bg-amber-500 text-white text-[10px] px-2 py-0.5 rounded-full uppercase font-bold">Insufficient</span>}
                                                        </div>
                                                    </div>
                                                    <div className="flex justify-between items-center mb-2">
                                                        <p className="text-xs text-gray-600">{f.facility_name}</p>
                                                        <span className="text-[10px] font-bold text-slate-400">Score: {f.score}/100</span>
                                                    </div>
                                                    {/* Utilization Bar */}
                                                    <div className="mb-2">
                                                        <div className="flex justify-between text-[10px] text-gray-400 mb-0.5">
                                                            <span>Used: {parseFloat(f.total_used || 0).toLocaleString()}</span>
                                                            <span>{pct}%</span>
                                                        </div>
                                                        <div className="w-full bg-gray-200 rounded-full h-1.5">
                                                            <div className={`h-1.5 rounded-full ${barColor}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                                                        </div>
                                                    </div>
                                                    {/* Pricing Details */}
                                                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 mb-2 text-[10px]">
                                                        <div className="flex justify-between">
                                                            <span className="text-gray-400">Commission:</span>
                                                            <span className="font-bold text-gray-600">{f.price_commission_rate != null ? `${f.price_commission_rate}%` : '—'}</span>
                                                        </div>
                                                        <div className="flex justify-between">
                                                            <span className="text-gray-400">Est. Fee:</span>
                                                            <span className="font-bold text-emerald-700">{f.estimated_commission_cost != null ? `${f.currency} ${parseFloat(f.estimated_commission_cost).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}` : '—'}</span>
                                                        </div>
                                                        <div className="flex justify-between">
                                                            <span className="text-gray-400">Margin:</span>
                                                            <span className="font-bold text-gray-600">{f.price_cash_margin_pct != null ? `${f.price_cash_margin_pct}%` : '—'}</span>
                                                        </div>
                                                        <div className="flex justify-between">
                                                            <span className="text-gray-400">Req. Margin:</span>
                                                            <span className="font-bold text-teal-700">{f.required_cash_margin_amount != null ? `${f.currency} ${parseFloat(f.required_cash_margin_amount).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}` : '—'}</span>
                                                        </div>
                                                    </div>
                                                    <div className="flex justify-between items-center bg-white p-2 rounded border">
                                                        <span className="text-xs text-gray-500">Available</span>
                                                        <span className={`font-bold ${f.isRecommended ? 'text-green-700' : 'text-red-600'}`}>
                                                            {f.facility_currency_code || f.currency} {f.availableFormatted}
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={onClose}
                            className="px-5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl font-semibold text-sm shadow-sm transition-colors"
                        >
                            Close
                        </button>
                        {(userRole === 'end_user' || currentUserId === request.requestor_user_id) && ['PENDING_APPROVAL', 'APPROVED_INTERNAL', 'FACILITY_RESERVED'].includes(request.status) && (
                            <button
                                onClick={() => setShowCancelPrompt(true)}
                                className="flex items-center gap-1.5 px-3 py-2 text-slate-500 hover:text-rose-600 rounded-xl text-xs font-medium transition-colors"
                            >
                                <XCircle className="w-3.5 h-3.5" /> Cancel Request
                            </button>
                        )}
                    </div>
                    <div className="flex gap-2">
                        {/* === DRAFT ACTIONS (Maker / End User only) === */}
                        {userRole === 'end_user' && request.status === 'DRAFT' && (
                            <>
                                <button
                                    onClick={async () => {
                                        if (!window.confirm('Are you sure you want to permanently delete this draft?')) return;
                                        try {
                                            await apiRequest(`/issuance/requests/${request.id}`, 'DELETE');
                                            toast.success('Draft deleted');
                                            onStatusChange();
                                            onClose();
                                        } catch (err) {
                                            toast.error(err?.message || 'Failed to delete draft');
                                        }
                                    }}
                                    disabled={isProcessing}
                                    className="flex items-center gap-2 px-4 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-medium text-sm hover:bg-rose-100 transition-colors"
                                >
                                    <Trash2 className="w-4 h-4" /> Delete Draft
                                </button>
                                <button
                                    onClick={() => {
                                        onClose();
                                        navigate(`/end-user/issuance/requests/edit/${request.id}`);
                                    }}
                                    className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl font-medium text-sm hover:bg-slate-50 shadow-sm transition-colors"
                                >
                                    <Edit3 className="w-4 h-4" /> Edit Draft
                                </button>
                                <button
                                    onClick={async () => {
                                        if (!window.confirm('Submit this draft for approval?')) return;
                                        try {
                                            setIsProcessing(true);
                                            await apiRequest(`/issuance/requests/${request.id}/submit`, 'POST');
                                            toast.success('Request submitted for approval');
                                            onStatusChange();
                                            onClose();
                                        } catch (err) {
                                            toast.error(err?.message || 'Failed to submit');
                                        } finally {
                                            setIsProcessing(false);
                                        }
                                    }}
                                    disabled={isProcessing}
                                    className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-sm"
                                >
                                    <Send className="w-4 h-4" /> Submit
                                </button>
                            </>
                        )}

                        {/* === REVISION_REQUIRED ACTIONS (Maker / End User only) === */}
                        {userRole === 'end_user' && request.status === 'REVISION_REQUIRED' && (
                            <>
                                <button
                                    onClick={() => {
                                        onClose();
                                        navigate(`/end-user/issuance/requests/edit/${request.id}`);
                                    }}
                                    className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 text-amber-700 rounded-xl font-medium text-sm hover:bg-amber-100 transition-colors"
                                >
                                    <Edit3 className="w-4 h-4" /> Edit Request
                                </button>
                                <button
                                    onClick={async () => {
                                        if (!window.confirm('Resubmit this request for approval? It will resume from the approver who requested the revision.')) return;
                                        try {
                                            setIsProcessing(true);
                                            await apiRequest(`/issuance/requests/${request.id}/submit`, 'POST');
                                            toast.success('Request resubmitted for approval');
                                            onStatusChange();
                                            onClose();
                                        } catch (err) {
                                            toast.error(err?.message || 'Failed to resubmit');
                                        } finally {
                                            setIsProcessing(false);
                                        }
                                    }}
                                    disabled={isProcessing}
                                    className="flex items-center gap-2 px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-sm"
                                >
                                    <Send className="w-4 h-4" /> Resubmit for Approval
                                </button>
                            </>
                        )}

                        {/* === RESERVE / RELEASE FACILITY (Maker / End User only) === */}
                        {userRole === 'end_user' && request.status === 'FACILITY_RESERVED' && (
                            <button
                                onClick={async () => {
                                    if (!window.confirm('Release the facility reservation? The reserved amount will be freed.')) return;
                                    try {
                                        setIsProcessing(true);
                                        await apiRequest(`/issuance/requests/${request.id}/release-reservation`, 'POST');
                                        toast.success('Facility reservation released');
                                        onStatusChange();
                                        onClose();
                                    } catch (err) {
                                        toast.error(err?.message || 'Failed to release reservation');
                                    } finally {
                                        setIsProcessing(false);
                                    }
                                }}
                                disabled={isProcessing}
                                className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 text-amber-700 rounded-xl font-medium text-sm hover:bg-amber-100 transition-colors"
                            >
                                <Unlock className="w-4 h-4" /> Release Reservation
                            </button>
                        )}

                        {/* Reprint letter — only available AFTER issuance */}
                        {request.status === 'ISSUED' && (
                            <button
                                onClick={() => setShowLetterDialog(true)}
                                className="flex items-center gap-2 px-4 py-2 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl font-medium text-sm hover:bg-blue-100 transition-colors"
                            >
                                <FileText className="w-4 h-4" /> Reprint Letter
                            </button>
                        )}

                        {/* Reserve Facility — only for APPROVED_INTERNAL, end_user, with matching facilities */}
                        {userRole === 'end_user' && request.status === 'APPROVED_INTERNAL' && facilities.length > 0 && (
                            <button
                                onClick={() => {
                                    if (typeof onStatusChange === 'function') onStatusChange('EXECUTE', request);
                                }}
                                className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 text-amber-700 rounded-xl font-medium text-sm hover:bg-amber-100 transition-colors"
                            >
                                <Lock className="w-4 h-4" /> Reserve Facility
                            </button>
                        )}

                        {/* Issue to Bank — available on APPROVED_INTERNAL or FACILITY_RESERVED */}
                        {userRole === 'end_user' && (request.status === 'APPROVED_INTERNAL' || request.status === 'FACILITY_RESERVED') && (
                            <button
                                onClick={() => setShowWizard(true)}
                                className="flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-sm"
                            >
                                <Zap className="w-4 h-4" /> Issue to Bank
                            </button>
                        )}



                        {/* Admin: Approve/Reject Cancellation */}
                        {userRole === 'corporate_admin' && request.status === 'CANCELLATION_REQUESTED' && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-rose-600 font-medium mr-1">Cancellation pending:</span>
                                <button
                                    onClick={async () => {
                                        try {
                                            await apiRequest(`/issuance/requests/${request.id}/resolve-cancellation`, 'POST', { approved: true, note: '' });
                                            toast.success('Cancellation approved. Request has been cancelled.');
                                            if (typeof onStatusChange === 'function') onStatusChange('REFRESH');
                                            onClose();
                                        } catch (err) { toast.error(err.message || 'Failed to approve cancellation.'); }
                                    }}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-semibold hover:bg-rose-700 transition-colors shadow-sm"
                                >
                                    <CheckCircle className="w-3.5 h-3.5" /> Approve Cancel
                                </button>
                                <button
                                    onClick={async () => {
                                        try {
                                            await apiRequest(`/issuance/requests/${request.id}/resolve-cancellation`, 'POST', { approved: false, note: '' });
                                            toast.info('Cancellation rejected. Request restored to previous status.');
                                            if (typeof onStatusChange === 'function') onStatusChange('REFRESH');
                                            onClose();
                                        } catch (err) { toast.error(err.message || 'Failed to reject cancellation.'); }
                                    }}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-colors shadow-sm"
                                >
                                    <XCircle className="w-3.5 h-3.5" /> Reject Cancel
                                </button>
                            </div>
                        )}

                        {/* Admin: Approve/Reject Edit Request */}
                        {userRole === 'corporate_admin' && request.status === 'EDIT_REQUESTED' && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs text-amber-700 font-bold mr-1">Edit pending approval:</span>
                                <button
                                    onClick={async () => {
                                        try {
                                            await apiRequest(`/issuance/requests/${request.id}/resolve-edit`, 'POST', { approved: true, note: '' });
                                            toast.success('Edit approved. Changes applied successfully.');
                                            if (typeof onStatusChange === 'function') onStatusChange('REFRESH');
                                            onClose();
                                        } catch (err) { toast.error(err.message || 'Failed to approve edit.'); }
                                    }}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition-colors shadow-sm"
                                >
                                    <CheckCircle className="w-3.5 h-3.5" /> Approve Edit
                                </button>
                                <button
                                    onClick={async () => {
                                        const note = window.prompt('Reason for rejecting edit (optional):');
                                        if (note === null) return;
                                        try {
                                            await apiRequest(`/issuance/requests/${request.id}/resolve-edit`, 'POST', { approved: false, note: note || '' });
                                            toast.info('Edit rejected. Request restored to previous values.');
                                            if (typeof onStatusChange === 'function') onStatusChange('REFRESH');
                                            onClose();
                                        } catch (err) { toast.error(err.message || 'Failed to reject edit.'); }
                                    }}
                                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-colors shadow-sm"
                                >
                                    <XCircle className="w-3.5 h-3.5" /> Reject Edit
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Cancellation Reason Dialog */}
                {showCancelPrompt && (
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-5 border-b border-slate-200 bg-rose-50/60">
                                <h3 className="text-lg font-bold text-rose-700 flex items-center gap-2">
                                    <XCircle className="w-5 h-5" /> Request Cancellation
                                </h3>
                                <p className="text-sm text-slate-600 mt-1">
                                    This will send a cancellation request to the admin for approval. Please provide a reason.
                                </p>
                            </div>
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="text-xs font-bold text-slate-600 uppercase block mb-1">Reason for cancellation *</label>
                                    <textarea
                                        value={cancelReason}
                                        onChange={e => setCancelReason(e.target.value)}
                                        className="w-full p-3 border border-slate-300 rounded-xl text-sm resize-none h-24 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
                                        placeholder="e.g., Duplicate request, terms changed, beneficiary no longer requires guarantee..."
                                    />
                                    {cancelReason.length > 0 && cancelReason.length < 5 && (
                                        <p className="text-[11px] text-rose-600 mt-1">Reason must be at least 5 characters.</p>
                                    )}
                                </div>
                            </div>
                            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
                                <button
                                    onClick={() => { setShowCancelPrompt(false); setCancelReason(''); }}
                                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl shadow-sm transition-colors"
                                >
                                    Nevermind
                                </button>
                                <button
                                    disabled={cancelReason.trim().length < 5 || cancelLoading}
                                    onClick={async () => {
                                        setCancelLoading(true);
                                        try {
                                            await apiRequest(`/issuance/requests/${request.id}/request-cancellation`, 'POST', { reason: cancelReason.trim() });
                                            toast.success('Cancellation request submitted. Awaiting admin approval.');
                                            setShowCancelPrompt(false);
                                            setCancelReason('');
                                            if (typeof onStatusChange === 'function') onStatusChange('REFRESH');
                                            onClose();
                                        } catch (err) {
                                            toast.error(err.message || 'Failed to submit cancellation request.');
                                        } finally {
                                            setCancelLoading(false);
                                        }
                                    }}
                                    className="flex items-center gap-2 px-5 py-2 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
                                >
                                    {cancelLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                                    Submit Cancellation Request
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Letter Reprint Dialog */}
                {showLetterDialog && (
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-md overflow-hidden">
                            <div className="p-5 border-b border-slate-200 bg-slate-50/70">
                                <h3 className="text-lg font-bold text-slate-900">Reprint Letter</h3>
                                <p className="text-sm text-slate-500 mt-1">Add any extra instructions for the reprint</p>
                            </div>
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="text-xs font-bold text-slate-600 uppercase block mb-1">Additional Instructions (Optional)</label>
                                    <textarea
                                        value={letterAdditionalText}
                                        onChange={e => setLetterAdditionalText(e.target.value)}
                                        className="w-full p-3 border border-slate-300 rounded-xl text-sm resize-none h-24 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                        placeholder="Enter any additional instructions or notes for the bank..."
                                    />
                                </div>
                            </div>
                            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
                                <button onClick={() => setShowLetterDialog(false)}
                                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl shadow-sm transition-colors">
                                    Cancel
                                </button>
                                <button
                                    onClick={async () => {
                                        const tab = openPendingTab('Generating Bank Letter...');
                                        try {
                                            setShowLetterDialog(false);
                                            toast.info('Generating bank letter...');
                                            const params = new URLSearchParams();
                                            if (letterAdditionalText) params.set('additional_text', letterAdditionalText);
                                            const url = `/issuance/requests/${request.id}/generate-letter${params.toString() ? '?' + params.toString() : ''}`;
                                            const blob = await apiRequest(url, 'GET', null, 'application/json', 'blob');
                                            tab.setBlob(blob);
                                        } catch (err) {
                                            tab.close();
                                            toast.error(err.message || 'Failed to generate letter.');
                                        }
                                    }}
                                    className="px-5 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 shadow-sm transition-colors flex items-center gap-2"
                                >
                                    <FileText className="w-4 h-4" /> Generate & Print
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* H2: Document Analysis Result Overlay */}
            {docAnalysis && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[70]" onClick={() => setDocAnalysis(null)}>
                    <div className="bg-white rounded-2xl border border-slate-200/80 max-w-lg w-full mx-4 max-h-[80vh] overflow-auto shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="p-5 border-b border-slate-100 bg-slate-50/70">
                            <div className="flex justify-between items-center">
                                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                    <FileSearch className="w-5 h-5 text-violet-600" />
                                    Document Verification
                                </h3>
                                <button onClick={() => setDocAnalysis(null)} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200/60 transition-colors" aria-label="Close">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <p className="text-xs text-slate-400 mt-1">{docAnalysis.docName}</p>
                        </div>
                        <div className="p-5 space-y-3">
                            {docAnalysis.status === 'TOO_LARGE' && (
                                <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
                                    <AlertTriangle className="text-amber-600 shrink-0 w-5 h-5" />
                                    <p className="text-sm font-semibold text-amber-800">{docAnalysis.message}</p>
                                </div>
                            )}
                            {docAnalysis.status === 'ERROR' && (
                                <div className="flex items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200">
                                    <XCircle className="text-red-600 shrink-0 w-5 h-5" />
                                    <p className="text-sm font-semibold text-red-800">{docAnalysis.message}</p>
                                </div>
                            )}
                            {docAnalysis.status === 'OK' && (
                                <>
                                    {docAnalysis.summary && (
                                        <p className="text-sm text-slate-600 bg-slate-50 p-3 rounded-lg">{docAnalysis.summary}</p>
                                    )}

                                    {/* Phase 3: AI Contract Clause & Expiry Harvester */}
                                    {docAnalysis.clause_harvest && docAnalysis.clause_harvest.clause_citation && (
                                        <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 to-blue-50 border border-blue-200 shadow-xs space-y-2.5">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-base">✨</span>
                                                    <h4 className="text-xs font-black uppercase tracking-wider text-blue-900">
                                                        {docAnalysis.clause_harvest.clause_title || 'AI Harvested Contract Expiry Clause'}
                                                    </h4>
                                                </div>
                                                {docAnalysis.clause_harvest.recommended_expiry_date && (
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono text-xs font-bold text-blue-800 bg-blue-100/90 px-2.5 py-1 rounded-lg border border-blue-200">
                                                            Proposed Expiry: {formatDate(docAnalysis.clause_harvest.recommended_expiry_date)}
                                                        </span>
                                                        {userRole === 'end_user' && fullRequest?.requested_expiry_date !== docAnalysis.clause_harvest.recommended_expiry_date && (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    try {
                                                                        await apiRequest(`/issuance/requests/${request.id}`, 'PUT', {
                                                                            requested_expiry_date: docAnalysis.clause_harvest.recommended_expiry_date
                                                                        });
                                                                        setFullRequest(prev => ({
                                                                            ...prev,
                                                                            requested_expiry_date: docAnalysis.clause_harvest.recommended_expiry_date
                                                                        }));
                                                                        toast.success(`Expiry date updated to ${formatDate(docAnalysis.clause_harvest.recommended_expiry_date)}`);
                                                                    } catch (err) {
                                                                        toast.error(err?.message || 'Failed to update expiry date');
                                                                    }
                                                                }}
                                                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs transition-colors shadow-xs"
                                                                title="Update request expiry date to match harvested contract clause"
                                                            >
                                                                Apply Date
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="text-xs text-blue-950 bg-white/90 p-3 rounded-xl border border-blue-100 font-serif italic leading-relaxed">
                                                "{docAnalysis.clause_harvest.clause_citation}"
                                            </div>
                                            {docAnalysis.clause_harvest.calculation_basis && (
                                                <p className="text-[11px] text-blue-700">
                                                    <strong>Calculation Basis:</strong> {docAnalysis.clause_harvest.calculation_basis}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-50">
                                        <span className="text-sm font-bold text-slate-600">
                                            {docAnalysis.mismatches === 0
                                                ? '✅ All fields match the request'
                                                : `⚠️ ${docAnalysis.mismatches} potential mismatch${docAnalysis.mismatches > 1 ? 'es' : ''} found`
                                            }
                                        </span>
                                    </div>
                                    {docAnalysis.comparison?.map((c, i) => (
                                        <div key={i} className={`flex items-start gap-3 p-3 rounded-xl border ${
                                            c.match ? 'border-green-100 bg-green-50/50' : 'border-amber-100 bg-amber-50/50'
                                        }`}>
                                            {c.match ? <CheckCircle className="w-4 h-4 text-green-600 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />}
                                            <div className="flex-1">
                                                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{c.label}</p>
                                                <div className="flex gap-4 mt-1">
                                                    <span className="text-xs"><span className="text-slate-400">Request:</span> <span className="font-bold text-slate-700">{c.request_value || '—'}</span></span>
                                                    <span className="text-xs"><span className="text-slate-400">Document:</span> <span className="font-bold text-slate-700">{c.document_value}</span></span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    <p className="text-[10px] text-slate-400 italic text-center pt-2">This is an advisory AI analysis — for reference only</p>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Issuance Wizard */}
            {showWizard && (
                <IssuanceWizardModal
                    request={request}
                    matchedFacilities={facilities}
                    onClose={() => setShowWizard(false)}
                    onIssued={(result) => {
                        setShowWizard(false);
                        // Close the details modal and refresh the parent list
                        if (typeof onStatusChange === 'function') onStatusChange('REFRESH');
                        // Safety net: ensure modal closes even if onStatusChange doesn't handle it
                        if (typeof onClose === 'function') onClose();
                    }}
                />
            )}
        </div>
    );
}
