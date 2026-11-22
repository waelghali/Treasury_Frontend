import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import {
    X, ShieldCheck, FileText, FileSpreadsheet, Download, Lock, Unlock,
    CheckCircle2, RefreshCw, Briefcase, Landmark
} from 'lucide-react';
import { apiRequest, API_BASE_URL } from '../../services/apiService';

const fmtMoney = (val, ccy = '') => {
    const num = Number(val || 0);
    if (Number.isNaN(num)) return String(val ?? '—');
    const txt = num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return ccy ? `${ccy} ${txt}` : txt;
};

export default function ReconciliationBRSAndPacksModal({
    isOpen,
    onClose,
    initialTab = 'brs', // 'brs' | 'packs'
    initialStatementId = null,
    initialBankId = null,
    isCorporateAdmin = false,
    onSignedChange = null
}) {
    const [activeTab, setActiveTab] = useState(initialTab);
    const [statements, setStatements] = useState([]);
    const [selectedStmtId, setSelectedStmtId] = useState(initialStatementId ? String(initialStatementId) : '');

    // BRS State
    const [brsData, setBrsData] = useState(null);
    const [loadingBrs, setLoadingBrs] = useState(false);
    const [bookBalanceInput, setBookBalanceInput] = useState('');
    const [signOffNotes, setSignOffNotes] = useState('');
    const [lockOnSignOff, setLockOnSignOff] = useState(true);
    const [isSigningOff, setIsSigningOff] = useState(false);
    const [isReopening, setIsReopening] = useState(false);
    const [activeScheduleTab, setActiveScheduleTab] = useState('deposits_in_transit');

    // Action Packs State
    const [packsSummary, setPacksSummary] = useState([]);
    const [selectedPackKey, setSelectedPackKey] = useState('AR_COLLECTIONS_AND_MYSTERY_CASH');
    const [packMeta, setPackMeta] = useState(null);
    const [packHeaders, setPackHeaders] = useState([]);
    const [packRows, setPackRows] = useState([]);
    const [loadingPacks, setLoadingPacks] = useState(false);
    const [downloadingFormat, setDownloadingFormat] = useState('');

    useEffect(() => {
        if (isOpen) {
            setActiveTab(initialTab || 'brs');
            if (initialStatementId && initialStatementId !== 'all') {
                setSelectedStmtId(String(initialStatementId));
            }
        }
    }, [isOpen, initialTab, initialStatementId]);

    const loadStatements = useCallback(async () => {
        try {
            const list = await apiRequest('/reconciliation/statements', 'GET');
            const arr = Array.isArray(list) ? list : [];
            setStatements(arr);
            setSelectedStmtId((prev) => {
                if (prev && arr.some(s => String(s.id) === String(prev))) return prev;
                return arr[0]?.id ? String(arr[0].id) : '';
            });
        } catch (err) {
            console.error('Failed to load statements for BRS modal', err);
        }
    }, []);

    const loadBrsReport = useCallback(async (stmtId, overrideBook = null) => {
        if (!stmtId) {
            setBrsData(null);
            return;
        }
        setLoadingBrs(true);
        try {
            const qs = overrideBook !== null && overrideBook !== '' && !Number.isNaN(Number(overrideBook))
                ? `?erp_book_balance=${encodeURIComponent(overrideBook)}`
                : '';
            const res = await apiRequest(`/reconciliation/statements/${stmtId}/brs${qs}`, 'GET');
            setBrsData(res);
            if (overrideBook === null) {
                if (res?.bridge?.has_explicit_erp_book_balance) {
                    setBookBalanceInput(String(res.bridge.erp_book_closing_balance));
                } else {
                    setBookBalanceInput('');
                }
                setSignOffNotes(res?.statement?.brs_signoff_notes || '');
            }
        } catch (err) {
            toast.error(err?.message || 'Failed to compute Bank Reconciliation Statement');
        } finally {
            setLoadingBrs(false);
        }
    }, []);

    const loadActionPacks = useCallback(async (packKey) => {
        setLoadingPacks(true);
        try {
            const params = new URLSearchParams();
            if (packKey) params.append('pack_key', packKey);
            if (initialBankId) params.append('bank_id', initialBankId);
            if (selectedStmtId && initialStatementId && initialStatementId !== 'all') {
                params.append('statement_id', selectedStmtId);
            }
            const res = await apiRequest(`/reconciliation/action-packs?${params.toString()}`, 'GET');
            if (res) {
                setPacksSummary(res.packs || []);
                setPackMeta(res.selected_meta || null);
                setPackHeaders(res.headers || []);
                setPackRows(res.preview_rows || []);
            }
        } catch (err) {
            toast.error(err?.message || 'Failed to load Departmental Action Packs');
        } finally {
            setLoadingPacks(false);
        }
    }, [initialBankId, initialStatementId, selectedStmtId]);

    useEffect(() => {
        if (!isOpen) return;
        loadStatements();
    }, [isOpen, loadStatements]);

    useEffect(() => {
        if (!isOpen) return;
        if (activeTab === 'brs' && selectedStmtId) {
            loadBrsReport(selectedStmtId, null);
        } else if (activeTab === 'packs') {
            loadActionPacks(selectedPackKey);
        }
    }, [isOpen, activeTab, selectedStmtId, selectedPackKey, loadBrsReport, loadActionPacks]);

    if (!isOpen) return null;

    const downloadAuthorizedBlob = async (pathUrl, fallbackName) => {
        setDownloadingFormat(fallbackName);
        try {
            const token = localStorage.getItem('jwt_token') || localStorage.getItem('token');
            const res = await fetch(`${API_BASE_URL}${pathUrl}`, {
                method: 'GET',
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            if (!res.ok) throw new Error('Export download failed');
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fallbackName;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success(`Downloaded ${fallbackName}`);
        } catch (err) {
            toast.error(err?.message || 'Failed to download file');
        } finally {
            setDownloadingFormat('');
        }
    };

    const handleSignOffBrs = async () => {
        if (!selectedStmtId) return;
        setIsSigningOff(true);
        try {
            const payload = {
                erp_book_closing_balance: bookBalanceInput !== '' && !Number.isNaN(Number(bookBalanceInput))
                    ? Number(bookBalanceInput)
                    : null,
                notes: signOffNotes,
                lock_transactions: lockOnSignOff
            };
            const res = await apiRequest(`/reconciliation/statements/${selectedStmtId}/brs/sign-off`, 'POST', payload);
            setBrsData(res);
            toast.success('Month-End BRS signed off & sealed in cryptographic WORM audit chain.');
            if (onSignedChange) onSignedChange();
        } catch (err) {
            toast.error(err?.message || 'Failed to sign off BRS');
        } finally {
            setIsSigningOff(false);
        }
    };

    const handleReopenBrs = async () => {
        if (!selectedStmtId) return;
        if (!window.confirm('Reopen this signed-off Bank Reconciliation Statement for adjustments?')) return;
        setIsReopening(true);
        try {
            const res = await apiRequest(`/reconciliation/statements/${selectedStmtId}/brs/reopen`, 'POST', {});
            setBrsData(res);
            toast.info('Statement BRS reopened for adjustment.');
            if (onSignedChange) onSignedChange();
        } catch (err) {
            toast.error(err?.message || 'Only Corporate Admins can reopen a signed BRS.');
        } finally {
            setIsReopening(false);
        }
    };

    const s = brsData?.statement || {};
    const b = brsData?.bridge || {};
    const sched = brsData?.schedules || {};
    const ccy = s.currency || 'EGP';

    const scheduleTabs = [
        { key: 'deposits_in_transit', label: `Deposits in Transit (${(sched.deposits_in_transit || []).length})` },
        { key: 'unpresented_payments', label: `Unpresented Payments (${(sched.unpresented_payments || []).length})` },
        { key: 'unbooked_bank_credits', label: `Unbooked Bank Credits (${(sched.unbooked_bank_credits || []).length})` },
        { key: 'unbooked_bank_debits', label: `Unbooked Bank Debits (${(sched.unbooked_bank_debits || []).length})` }
    ];
    const activeScheduleRows = sched[activeScheduleTab] || [];

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
                {/* Modal Top Header */}
                <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-cyan-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div>
                        <h2 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
                            <ShieldCheck className="w-5 h-5 text-cyan-400" />
                            <span>Post-Reconciliation Audit &amp; Operational Action Hub</span>
                        </h2>
                        <p className="text-xs text-slate-300 mt-0.5">
                            Generate WORM-sealed Month-End Proof-of-Cash certificates &amp; 1-click departmental exception packs
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-xl bg-white/10 p-1 text-xs font-bold">
                            <button
                                type="button"
                                onClick={() => setActiveTab('brs')}
                                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                                    activeTab === 'brs' ? 'bg-cyan-500 text-slate-950 shadow-xs' : 'text-slate-200 hover:text-white'
                                }`}
                            >
                                <Landmark className="w-3.5 h-3.5" />
                                <span>Month-End BRS Certificate</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('packs')}
                                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                                    activeTab === 'packs' ? 'bg-cyan-500 text-slate-950 shadow-xs' : 'text-slate-200 hover:text-white'
                                }`}
                            >
                                <Briefcase className="w-3.5 h-3.5" />
                                <span>Departmental Action Packs</span>
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                            aria-label="Close modal"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Modal Scrollable Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                    {activeTab === 'brs' ? (
                        statements.length === 0 ? (
                            <div className="py-16 text-center text-slate-500 text-sm">
                                Upload at least one bank statement to generate an Official Bank Reconciliation Statement (BRS).
                            </div>
                        ) : (
                            <>
                                {/* Statement Selector & Export Bar */}
                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                                    <div className="flex flex-wrap items-center gap-2.5 flex-1">
                                        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                                            Statement:
                                        </span>
                                        <select
                                            value={selectedStmtId}
                                            onChange={(e) => setSelectedStmtId(e.target.value)}
                                            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white text-slate-900 min-w-[260px]"
                                        >
                                            {statements.map((st) => (
                                                <option key={st.id} value={st.id}>
                                                    {st.file_name} ({st.account_number || `Stmt #${st.id}`})
                                                </option>
                                            ))}
                                        </select>

                                        {s.is_signed_off ? (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold">
                                                <Lock className="w-3 h-3" />
                                                <span>SIGNED &amp; WORM SEALED</span>
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                                                <span>DRAFT WORKING BRS</span>
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={!selectedStmtId || Boolean(downloadingFormat)}
                                            onClick={() => {
                                                const qs = bookBalanceInput !== '' ? `&erp_book_balance=${encodeURIComponent(bookBalanceInput)}` : '';
                                                downloadAuthorizedBlob(
                                                    `/reconciliation/statements/${selectedStmtId}/brs/export?format=PDF${qs}`,
                                                    `BRS_Certificate_${selectedStmtId}.pdf`
                                                );
                                            }}
                                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                                        >
                                            <FileText className="w-3.5 h-3.5 text-cyan-400" />
                                            <span>Download Audit PDF</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={!selectedStmtId || Boolean(downloadingFormat)}
                                            onClick={() => {
                                                const qs = bookBalanceInput !== '' ? `&erp_book_balance=${encodeURIComponent(bookBalanceInput)}` : '';
                                                downloadAuthorizedBlob(
                                                    `/reconciliation/statements/${selectedStmtId}/brs/export?format=XLSX${qs}`,
                                                    `BRS_Schedules_${selectedStmtId}.xlsx`
                                                );
                                            }}
                                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50"
                                        >
                                            <FileSpreadsheet className="w-3.5 h-3.5" />
                                            <span>5-Sheet Excel Pack</span>
                                        </button>
                                    </div>
                                </div>

                                {loadingBrs ? (
                                    <div className="py-16 text-center text-slate-500 text-sm flex items-center justify-center gap-2">
                                        <RefreshCw className="w-4 h-4 animate-spin text-cyan-600" />
                                        <span>Computing Proof-of-Cash Bridge...</span>
                                    </div>
                                ) : brsData && (
                                    <>
                                        {/* Dual Proof-of-Cash Bridge */}
                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                            {/* Section A: Bank Side */}
                                            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                                                <div className="px-4 py-2.5 bg-slate-900 text-white text-xs font-extrabold flex justify-between">
                                                    <span>Section A — Bank Statement to Adjusted Cash</span>
                                                    <span>{ccy}</span>
                                                </div>
                                                <div className="divide-y divide-slate-100 text-xs">
                                                    <div className="px-4 py-2.5 flex justify-between">
                                                        <span className="font-semibold text-slate-700">1. Bank Statement Closing Balance</span>
                                                        <span className="font-mono font-bold text-slate-900">{fmtMoney(b.bank_closing_balance)}</span>
                                                    </div>
                                                    <div className="px-4 py-2.5 flex justify-between">
                                                        <span className="text-slate-600">(+) Deposits in Transit ({b.deposits_in_transit_count} open ERP receipts)</span>
                                                        <span className="font-mono text-emerald-700">+{fmtMoney(b.plus_deposits_in_transit)}</span>
                                                    </div>
                                                    <div className="px-4 py-2.5 flex justify-between">
                                                        <span className="text-slate-600">(-) Unpresented Payments ({b.unpresented_payments_count} open ERP outflows)</span>
                                                        <span className="font-mono text-rose-700">-{fmtMoney(b.less_unpresented_payments)}</span>
                                                    </div>
                                                    <div className="px-4 py-3 bg-emerald-50/80 flex justify-between font-extrabold text-emerald-950">
                                                        <span>= Adjusted True Cash Position</span>
                                                        <span className="font-mono">{fmtMoney(b.adjusted_cash_balance, ccy)}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Section B: ERP Book Side */}
                                            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                                                <div className="px-4 py-2.5 bg-indigo-950 text-white text-xs font-extrabold flex justify-between">
                                                    <span>Section B — ERP Book Ledger to Adjusted Cash</span>
                                                    <span>{b.has_explicit_erp_book_balance ? 'Trial Balance Entered' : 'Implied Pre-Posting'}</span>
                                                </div>
                                                <div className="divide-y divide-slate-100 text-xs">
                                                    <div className="px-4 py-2 flex items-center justify-between gap-2">
                                                        <span className="font-semibold text-slate-700">1. ERP Cash Book Closing Balance</span>
                                                        <div className="flex items-center gap-1.5">
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={bookBalanceInput}
                                                                disabled={s.is_signed_off}
                                                                onChange={(e) => setBookBalanceInput(e.target.value)}
                                                                onBlur={() => loadBrsReport(selectedStmtId, bookBalanceInput || null)}
                                                                placeholder={`Implied: ${fmtMoney(b.implied_erp_book_balance)}`}
                                                                className="w-40 px-2.5 py-1 border border-indigo-200 rounded-lg text-right font-mono text-xs font-bold bg-indigo-50/40"
                                                            />
                                                            {bookBalanceInput !== '' && !s.is_signed_off && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setBookBalanceInput('');
                                                                        loadBrsReport(selectedStmtId, null);
                                                                    }}
                                                                    className="text-[10px] text-slate-400 hover:text-slate-700 underline"
                                                                >
                                                                    Auto
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="px-4 py-2.5 flex justify-between">
                                                        <span className="text-slate-600">(+) Unexported Bank Credits ({b.unbooked_bank_credits_count})</span>
                                                        <span className="font-mono text-emerald-700">+{fmtMoney(b.plus_unbooked_bank_credits)}</span>
                                                    </div>
                                                    <div className="px-4 py-2.5 flex justify-between">
                                                        <span className="text-slate-600">(-) Unexported Bank Debits &amp; Fees ({b.unbooked_bank_debits_count})</span>
                                                        <span className="font-mono text-rose-700">-{fmtMoney(b.less_unbooked_bank_debits)}</span>
                                                    </div>
                                                    <div className="px-4 py-2.5 flex justify-between">
                                                        <span className="text-slate-600">(-) Unexported Match Fee / WHT Variances</span>
                                                        <span className="font-mono text-rose-700">-{fmtMoney(b.less_unposted_match_variances)}</span>
                                                    </div>
                                                    <div className={`px-4 py-3 flex justify-between font-extrabold ${
                                                        b.is_proof_of_cash_balanced ? 'bg-emerald-50/80 text-emerald-950' : 'bg-rose-50 text-rose-900'
                                                    }`}>
                                                        <span>
                                                            {b.is_proof_of_cash_balanced
                                                                ? '✓ Proof of Cash Balanced (Δ 0.00)'
                                                                : `⚠ Unexplained Variance: ${fmtMoney(b.unexplained_variance, ccy)}`}
                                                        </span>
                                                        <span className="font-mono">{fmtMoney(b.book_side_adjusted_cash, ccy)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Period Sign-Off & Cryptographic WORM Seal Bar */}
                                        <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-3">
                                            {s.is_signed_off ? (
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                    <div className="space-y-1">
                                                        <div className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                                                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                                            <span>
                                                                Signed Off by {s.brs_signed_by_email || 'Authorized User'} on {s.brs_signed_at ? s.brs_signed_at.slice(0, 10) : '—'}
                                                            </span>
                                                        </div>
                                                        {s.brs_worm_hash && (
                                                            <div className="text-[11px] text-slate-600 font-mono break-all">
                                                                SHA-256 WORM Seal: <strong>{s.brs_worm_hash}</strong>
                                                            </div>
                                                        )}
                                                    </div>
                                                    {isCorporateAdmin && (
                                                        <button
                                                            type="button"
                                                            disabled={isReopening}
                                                            onClick={handleReopenBrs}
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-50"
                                                        >
                                                            <Unlock className="w-3.5 h-3.5" />
                                                            <span>{isReopening ? 'Reopening...' : 'Reopen BRS (Admin)'}</span>
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                                    <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2.5">
                                                        <input
                                                            type="text"
                                                            value={signOffNotes}
                                                            onChange={(e) => setSignOffNotes(e.target.value)}
                                                            placeholder="Optional month-end audit sign-off notes (e.g. Verified against SAP F.08 Trial Balance)..."
                                                            className="flex-1 px-3 py-1.5 border border-indigo-200 rounded-lg text-xs bg-white"
                                                        />
                                                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                checked={lockOnSignOff}
                                                                onChange={(e) => setLockOnSignOff(e.target.checked)}
                                                                className="rounded text-indigo-600"
                                                            />
                                                            <span>Lock Statement Lines</span>
                                                        </label>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={isSigningOff}
                                                        onClick={handleSignOffBrs}
                                                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-50 shrink-0"
                                                    >
                                                        <Lock className="w-3.5 h-3.5" />
                                                        <span>{isSigningOff ? 'Sealing BRS...' : 'Sign Off & WORM-Seal Period'}</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        {/* Itemized Reconciling Schedules */}
                                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                                            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
                                                {scheduleTabs.map((st) => (
                                                    <button
                                                        key={st.key}
                                                        type="button"
                                                        onClick={() => setActiveScheduleTab(st.key)}
                                                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                                            activeScheduleTab === st.key
                                                                ? 'bg-slate-900 text-white'
                                                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                                                        }`}
                                                    >
                                                        {st.label}
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="max-h-56 overflow-y-auto overflow-x-auto">
                                                {activeScheduleRows.length === 0 ? (
                                                    <div className="p-6 text-center text-xs text-slate-400 italic">
                                                        Zero reconciling items in this schedule.
                                                    </div>
                                                ) : (
                                                    <table className="min-w-full text-xs divide-y divide-slate-200">
                                                        <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500">
                                                            <tr>
                                                                {Object.keys(activeScheduleRows[0]).filter(k => k !== 'id').map((k) => (
                                                                    <th key={k} className="px-3 py-2 text-left">{k.replace(/_/g, ' ')}</th>
                                                                ))}
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-slate-100">
                                                            {activeScheduleRows.map((r, i) => (
                                                                <tr key={i} className="hover:bg-slate-50">
                                                                    {Object.entries(r).filter(([k]) => k !== 'id').map(([k, v]) => (
                                                                        <td key={k} className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[260px] truncate">
                                                                            {typeof v === 'number' && k.includes('amount') ? fmtMoney(v) : String(v ?? '—')}
                                                                        </td>
                                                                    ))}
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                )}
                                            </div>
                                        </div>
                                    </>
                                )}
                            </>
                        )
                    ) : (
                        /* ==================== TAB 2: 4 DEPARTMENTAL ACTION PACKS ==================== */
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                {packsSummary.map((p) => {
                                    const isSel = selectedPackKey === p.pack_key;
                                    return (
                                        <button
                                            key={p.pack_key}
                                            type="button"
                                            onClick={() => setSelectedPackKey(p.pack_key)}
                                            className={`text-left p-3.5 rounded-xl border transition-all ${
                                                isSel
                                                    ? 'bg-cyan-50/80 border-cyan-500 ring-1 ring-cyan-500/30 shadow-xs'
                                                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-800 bg-cyan-100/80 px-2 py-0.5 rounded">
                                                    {p.total_rows} items
                                                </span>
                                                <span className="text-xs font-mono font-bold text-slate-700">
                                                    {fmtMoney(p.total_amount)}
                                                </span>
                                            </div>
                                            <p className="text-xs font-extrabold text-slate-900 mt-2 line-clamp-2">
                                                {p.title}
                                            </p>
                                            <p className="text-[11px] font-semibold text-indigo-700 mt-1">
                                                {p.primary_metric_label}
                                            </p>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Selected Action Pack Export Bar & Live Table */}
                            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div>
                                        <h4 className="text-xs font-extrabold text-slate-900">
                                            {packMeta?.title || 'Departmental Action Pack'}
                                        </h4>
                                        <p className="text-[11px] text-slate-500">
                                            Audience: <strong>{packMeta?.audience}</strong> — {packMeta?.description}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        {['XLSX', 'CSV', 'PDF'].map((fmt) => {
                                            const params = new URLSearchParams({ format: fmt });
                                            if (initialBankId) params.append('bank_id', initialBankId);
                                            if (selectedStmtId && initialStatementId && initialStatementId !== 'all') {
                                                params.append('statement_id', selectedStmtId);
                                            }
                                            return (
                                                <button
                                                    key={fmt}
                                                    type="button"
                                                    disabled={Boolean(downloadingFormat)}
                                                    onClick={() =>
                                                        downloadAuthorizedBlob(
                                                            `/reconciliation/action-packs/${selectedPackKey}/export?${params.toString()}`,
                                                            `grow_${selectedPackKey.toLowerCase()}.${fmt.toLowerCase()}`
                                                        )
                                                    }
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
                                                >
                                                    <Download className="w-3 h-3 text-cyan-400" />
                                                    <span>{fmt}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="max-h-72 overflow-y-auto overflow-x-auto">
                                    {loadingPacks ? (
                                        <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                                            <RefreshCw className="w-4 h-4 animate-spin text-cyan-600" />
                                            <span>Building departmental queue...</span>
                                        </div>
                                    ) : packRows.length === 0 ? (
                                        <div className="p-10 text-center text-xs text-slate-400 italic">
                                            Zero items currently pending in this departmental pack.
                                        </div>
                                    ) : (
                                        <table className="min-w-full text-xs divide-y divide-slate-200">
                                            <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 sticky top-0">
                                                <tr>
                                                    {packHeaders.map((h) => (
                                                        <th key={h} className="px-3 py-2 text-left whitespace-nowrap">
                                                            {h.replace(/_/g, ' ')}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {packRows.map((row, idx) => (
                                                    <tr key={idx} className="hover:bg-slate-50">
                                                        {packHeaders.map((h) => {
                                                            const v = row[h];
                                                            const isNum = typeof v === 'number' && !h.includes('Days');
                                                            return (
                                                                <td
                                                                    key={h}
                                                                    className={`px-3 py-2 text-slate-700 max-w-[260px] truncate ${
                                                                        isNum ? 'text-right font-mono font-semibold' : ''
                                                                    }`}
                                                                    title={String(v ?? '')}
                                                                >
                                                                    {isNum ? fmtMoney(v) : (v !== '' && v !== null && v !== undefined ? String(v) : '—')}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
