import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
    Download, FileSpreadsheet, Lock, CheckCircle2, AlertCircle, Info,
    Plus, Trash2, ChevronDown, Save, Eye, Settings2, Layers, Edit3, X,
    RefreshCw, Sparkles, ArrowRight, GripVertical, RotateCcw, Landmark, Filter,
    ArrowRightLeft, ShieldCheck, Building2
} from 'lucide-react';
import { apiRequest, API_BASE_URL } from '../../../services/apiService';
import { isCachedTrialSession } from '../../../components/Trial/useTrialExperience';

const DEFAULT_COLUMNS = [
    { source_field: 'booking_date', custom_header: 'Booking Date' },
    { source_field: 'value_date', custom_header: 'Value Date' },
    { source_field: 'account_number', custom_header: 'Account Number' },
    { source_field: 'raw_description', custom_header: 'Description' },
    { source_field: 'counterparty_name', custom_header: 'Counterparty' },
    { source_field: 'debit_amount', custom_header: 'Debit' },
    { source_field: 'credit_amount', custom_header: 'Credit' },
    { source_field: 'currency', custom_header: 'Currency' },
    { source_field: 'running_balance', custom_header: 'Running Balance' },
    { source_field: 'classification_category', custom_header: 'Category' },
    { source_field: 'internal_category', custom_header: 'GL Account' },
    { source_field: 'is_reconciled', custom_header: 'Reconciled' },
    { source_field: 'matched_erp_reference', custom_header: 'Matched ERP Ref' },
    { source_field: 'variance_amount', custom_header: 'Variance / Fee' }
];

const HANDOFF_MODES = [
    {
        key: 'ALL',
        title: 'Universal / All Rows',
        tag: 'All Lines',
        description: 'Exports every transaction in scope (flat statement or full double-entry journal).'
    },
    {
        key: 'ENRICHED_STATEMENT',
        title: '1. Enriched Statement (Grow First)',
        tag: 'Model 1 · Pre-ERP',
        description: 'Clean bank statement pre-tagged with ERP Invoice Refs & GLs (plus optional fee split) for ~100% ERP auto-match.'
    },
    {
        key: 'SUBLEDGER_CLEARING',
        title: '2A. AR/AP Clearing Batch',
        tag: 'Model 2 · Matched Only',
        description: 'Exports only matched open ERP Invoices & Bills (1 row per invoice + 3-leg fee/WHT write-offs).'
    },
    {
        key: 'MISSING_GL_JOURNAL',
        title: '2B. Missing Bank & Sweep GL',
        tag: 'Model 2 · Bank-Only',
        description: 'Books only non-ERP bank fees, taxes, interest & Cash-in-Transit sweeps; suppresses ghost reversals.'
    }
];

const ERP_PRESETS = [
    {
        key: 'standard',
        label: 'Standard Bank Statement',
        badge: '14 cols · Flat CSV',
        description: '1 row per bank transaction with balances & categories',
        fileFormat: 'CSV',
        dateFormat: '%Y-%m-%d',
        handoffMode: 'ALL',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: false,
        excludePairedReversals: false,
        expandJournalLegs: false,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: DEFAULT_COLUMNS
    },
    {
        key: 'enriched_grow_first',
        label: 'Enriched ERP Statement (Grow First)',
        badge: 'Model 1 · Fee-Split CSV',
        description: 'Pre-referenced statement for Odoo, SAP FF67 & NetSuite bank feeds',
        fileFormat: 'CSV',
        dateFormat: '%Y-%m-%d',
        handoffMode: 'ENRICHED_STATEMENT',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: true,
        excludePairedReversals: true,
        expandJournalLegs: false,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: [
            { source_field: 'booking_date', custom_header: 'Date' },
            { source_field: 'value_date', custom_header: 'Value Date' },
            { source_field: 'payment_or_erp_ref', custom_header: 'Payment Reference' },
            { source_field: 'counterparty_name', custom_header: 'Partner' },
            { source_field: 'raw_description', custom_header: 'Label / Memo' },
            { source_field: 'signed_amount', custom_header: 'Amount' },
            { source_field: 'currency', custom_header: 'Currency' },
            { source_field: 'running_balance', custom_header: 'Ending Balance' },
            { source_field: 'account_number', custom_header: 'Account Number' },
            { source_field: 'internal_category', custom_header: 'Target GL Account' }
        ]
    },
    {
        key: 'subledger_clearing',
        label: 'AR/AP Sub-Ledger Clearing Batch',
        badge: 'Model 2 · Cash App XLSX',
        description: 'Clears open ERP invoices & bills with fee/WHT write-off routing',
        fileFormat: 'XLSX',
        dateFormat: '%Y-%m-%d',
        handoffMode: 'SUBLEDGER_CLEARING',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: false,
        excludePairedReversals: true,
        expandJournalLegs: false,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: [
            { source_field: 'booking_date', custom_header: 'Payment Date' },
            { source_field: 'value_date', custom_header: 'Value Date' },
            { source_field: 'matched_erp_type', custom_header: 'ERP Doc Type' },
            { source_field: 'matched_erp_reference', custom_header: 'ERP Invoice / Bill Ref' },
            { source_field: 'matched_erp_entity', custom_header: 'ERP Partner Name' },
            { source_field: 'allocated_erp_amount', custom_header: 'Invoice Cleared Amt' },
            { source_field: 'absolute_amount', custom_header: 'Net Bank Cash Amt' },
            { source_field: 'variance_amount', custom_header: 'Fee / WHT Variance' },
            { source_field: 'variance_disposition', custom_header: 'Variance Type' },
            { source_field: 'variance_gl_account', custom_header: 'Variance GL Account' },
            { source_field: 'effective_bank_gl', custom_header: 'Bank / Clearing GL' },
            { source_field: 'e2e_id', custom_header: 'Bank E2E Ref' }
        ]
    },
    {
        key: 'missing_gl_sweeps',
        label: 'Missing Bank Lines & Sweeps GL',
        badge: 'Model 2 · GL Legs XLSX',
        description: 'Books bank fees, taxes, interest & Cash-in-Transit sweeps only',
        fileFormat: 'XLSX',
        dateFormat: '%Y-%m-%d',
        handoffMode: 'MISSING_GL_JOURNAL',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: false,
        excludePairedReversals: true,
        expandJournalLegs: true,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: [
            { source_field: 'booking_date', custom_header: 'Posting Date' },
            { source_field: 'account_number', custom_header: 'Bank Account' },
            { source_field: 'internal_category', custom_header: 'G/L Account' },
            { source_field: 'debit_amount', custom_header: 'Debit' },
            { source_field: 'credit_amount', custom_header: 'Credit' },
            { source_field: 'currency', custom_header: 'Currency' },
            { source_field: 'classification_category', custom_header: 'Category' },
            { source_field: 'raw_description', custom_header: 'Journal Narration' }
        ]
    },
    {
        key: 'sap_fi',
        label: 'SAP S/4HANA FI Journal',
        badge: '8 cols · GL Legs · XLSX',
        description: 'Balanced Bank + Offset + Fee Variance journal rows',
        fileFormat: 'XLSX',
        dateFormat: '%Y-%m-%d',
        handoffMode: 'ALL',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: false,
        excludePairedReversals: false,
        expandJournalLegs: true,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: [
            { source_field: 'booking_date', custom_header: 'Posting Date' },
            { source_field: 'account_number', custom_header: 'Bank Account' },
            { source_field: 'internal_category', custom_header: 'G/L Account' },
            { source_field: 'debit_amount', custom_header: 'Debit' },
            { source_field: 'credit_amount', custom_header: 'Credit' },
            { source_field: 'currency', custom_header: 'Currency' },
            { source_field: 'matched_erp_reference', custom_header: 'Assignment Ref' },
            { source_field: 'raw_description', custom_header: 'Line Narration' }
        ]
    },
    {
        key: 'oracle_netsuite',
        label: 'Oracle / NetSuite Cash',
        badge: '8 cols · GL Legs · CSV',
        description: 'Signed net amount & D/C indicator with journal legs',
        fileFormat: 'CSV',
        dateFormat: '%d-%b-%Y',
        handoffMode: 'ALL',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: false,
        excludePairedReversals: false,
        expandJournalLegs: true,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: [
            { source_field: 'booking_date', custom_header: 'Transaction Date' },
            { source_field: 'counterparty_name', custom_header: 'Entity Name' },
            { source_field: 'internal_category', custom_header: 'GL Account' },
            { source_field: 'signed_amount', custom_header: 'Net Amount' },
            { source_field: 'dc_indicator', custom_header: 'D/C Indicator' },
            { source_field: 'currency', custom_header: 'Currency' },
            { source_field: 'e2e_id', custom_header: 'External Ref' },
            { source_field: 'raw_description', custom_header: 'Memo' }
        ]
    },
    {
        key: 'audit_pack',
        label: 'Audit & Variance Pack',
        badge: '12 cols · Audit · XLSX',
        description: 'Classification source, AI confidence & ERP match audit',
        fileFormat: 'XLSX',
        dateFormat: '%Y-%m-%d',
        handoffMode: 'ALL',
        offsetAccountMode: 'MAIN_BANK_GL',
        splitVarianceAsFeeRow: false,
        excludePairedReversals: false,
        expandJournalLegs: false,
        bankGlAccount: '1010010 - Cash at Bank',
        columns: [
            { source_field: 'booking_date', custom_header: 'Booking Date' },
            { source_field: 'account_number', custom_header: 'Account Number' },
            { source_field: 'counterparty_name', custom_header: 'Counterparty' },
            { source_field: 'debit_amount', custom_header: 'Debit' },
            { source_field: 'credit_amount', custom_header: 'Credit' },
            { source_field: 'currency', custom_header: 'Currency' },
            { source_field: 'classification_category', custom_header: 'Category' },
            { source_field: 'internal_category', custom_header: 'GL Account' },
            { source_field: 'classification_source', custom_header: 'Source' },
            { source_field: 'classification_confidence', custom_header: 'Confidence %' },
            { source_field: 'matched_erp_reference', custom_header: 'Matched ERP Ref' },
            { source_field: 'variance_amount', custom_header: 'Variance / Fee' }
        ]
    }
];

const AMOUNT_SOURCE_FIELDS = new Set([
    'debit_amount',
    'credit_amount',
    'signed_amount',
    'absolute_amount',
    'running_balance',
    'variance_amount',
    'matched_erp_gross_amount',
    'allocated_erp_amount'
]);

const formatSampleDate = (isoDate, dateFormat) => {
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    const [yyyy, mm, dd] = parts;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mmm = months[Math.max(0, Math.min(11, parseInt(mm, 10) - 1))] || mm;
    switch (dateFormat) {
        case '%d/%m/%Y':
            return `${dd}/${mm}/${yyyy}`;
        case '%m/%d/%Y':
            return `${mm}/${dd}/${yyyy}`;
        case '%d-%b-%Y':
            return `${dd}-${mmm}-${yyyy}`;
        case '%Y-%m-%d':
        default:
            return `${yyyy}-${mm}-${dd}`;
    }
};

const formatCurrencyCell = (val) => {
    const num = Number(val);
    if (Number.isNaN(num)) return String(val);
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const shortGlCode = (val) => {
    if (!val) return '—';
    return String(val).split(' - ')[0].trim() || String(val);
};

const buildSampleRows = ({
    columnsConfig,
    dateFormat,
    expandJournalLegs,
    bankGlAccount,
    clearingSuspenseGlAccount,
    cashInTransitGlAccount,
    handoffMode,
    offsetAccountMode,
    splitVarianceAsFeeRow
}) => {
    const effBankGl = offsetAccountMode === 'BANK_CLEARING_SUSPENSE'
        ? (clearingSuspenseGlAccount || '1010999 - Bank Clearing Suspense')
        : (bankGlAccount || '1010010 - Cash at Bank');
    const bankLegTag = offsetAccountMode === 'BANK_CLEARING_SUSPENSE' ? '[CLEARING OFFSET LEG]' : '[BANK LEG]';

    const sampleTxns = [
        {
            booking_date: '2026-08-31',
            value_date: '2026-08-31',
            account_number: 'EG38001000010000123456789',
            effective_bank_gl: effBankGl,
            raw_description: 'IPN TRANSFER FROM DELTA TRADING CO INV-2026-104',
            description_line2: 'INSTAPAY REF 994021',
            debit_amount: 0,
            credit_amount: 98950,
            currency: 'EGP',
            running_balance: 1450950,
            counterparty_name: 'Delta Trading Co.',
            classification_category: 'COLLECTION_FROM_CUSTOMER',
            sub_category: 'Invoice Settlement',
            internal_category: '1020100 - Trade Receivables',
            classification_source: 'RULE',
            classification_confidence: 98,
            applied_rule_name: 'Customer IPN Collection',
            classification_reasoning: 'Matched counterparty Delta Trading Co. & INV-2026-104',
            is_reconciled: true,
            has_erp: true,
            matched_erp_reference: 'INV-2026-104',
            payment_or_erp_ref: 'INV-2026-104',
            matched_erp_entity: 'Delta Trading Co.',
            matched_erp_type: 'AR_INVOICE',
            matched_erp_gross_amount: 100000,
            allocated_erp_amount: 100000,
            variance_amount: 1050,
            variance_disposition: 'BANK_FEE_WRITEOFF',
            variance_gl_account: '5040100 - Bank Charges',
            back_office_ref: 'IPN-994021',
            e2e_id: 'E2E-8842019',
            cheque_number: '',
            counterparty_iban: 'EG84000200015555123400012'
        },
        {
            booking_date: '2026-08-30',
            value_date: '2026-08-30',
            account_number: 'EG38001000010000123456789',
            effective_bank_gl: effBankGl,
            raw_description: 'MONTHLY CORPORATE ACCOUNT MAINTENANCE & STAMP DUTY',
            description_line2: 'TARIFF CHG',
            debit_amount: 350,
            credit_amount: 0,
            currency: 'EGP',
            running_balance: 1352000,
            counterparty_name: 'House Bank Fees',
            classification_category: 'BANK_CHARGES',
            sub_category: 'Account Maintenance',
            internal_category: '5040100 - Bank Charges',
            classification_source: 'BUILTIN',
            classification_confidence: 92,
            applied_rule_name: 'Built-in Bank Charges',
            classification_reasoning: 'Matched built-in banking fee pattern',
            is_reconciled: false,
            has_erp: false,
            matched_erp_reference: '',
            payment_or_erp_ref: 'FEE-88410',
            matched_erp_entity: '',
            matched_erp_type: '',
            matched_erp_gross_amount: '',
            allocated_erp_amount: 350,
            variance_amount: 0,
            variance_disposition: '',
            variance_gl_account: '',
            back_office_ref: 'CHG-442100',
            e2e_id: 'FEE-88410',
            cheque_number: '',
            counterparty_iban: ''
        },
        {
            booking_date: '2026-08-29',
            value_date: '2026-08-29',
            account_number: 'EG38001000010000123456789',
            effective_bank_gl: effBankGl,
            raw_description: 'CASH POOL LIQUIDITY SWEEP TO HSBC OPERATING',
            description_line2: 'SWEEP REF 77102',
            debit_amount: 250000,
            credit_amount: 0,
            currency: 'EGP',
            running_balance: 1352350,
            counterparty_name: 'Internal Treasury Pool',
            classification_category: 'INTER_BANK_SWEEP',
            sub_category: 'Liquidity Sweep',
            internal_category: cashInTransitGlAccount || '1010800 - Cash in Transit',
            classification_source: 'BUILTIN',
            classification_confidence: 96,
            applied_rule_name: 'Cross-Bank Sweep Pair',
            classification_reasoning: 'Paired zero-sum cross-bank liquidity sweep',
            is_reconciled: false,
            is_sweep: true,
            has_erp: false,
            matched_erp_reference: '',
            payment_or_erp_ref: 'SWP-77102',
            matched_erp_entity: '',
            matched_erp_type: '',
            matched_erp_gross_amount: '',
            allocated_erp_amount: 250000,
            variance_amount: 0,
            variance_disposition: '',
            variance_gl_account: '',
            back_office_ref: 'SWP-77102',
            e2e_id: 'SWP-77102',
            cheque_number: '',
            counterparty_iban: ''
        }
    ];

    const scoped = sampleTxns.filter((t) => {
        if (handoffMode === 'SUBLEDGER_CLEARING') return t.has_erp;
        if (handoffMode === 'MISSING_GL_JOURNAL') return !t.has_erp;
        return true;
    });

    const extractSampleValue = (txn, fieldKey, overrides = null) => {
        const merged = overrides ? { ...txn, ...overrides } : txn;
        if (fieldKey === 'booking_date' || fieldKey === 'value_date') {
            return formatSampleDate(merged[fieldKey], dateFormat);
        }
        if (fieldKey === 'dc_indicator') {
            return (merged.credit_amount || 0) > 0 ? 'CR' : 'DR';
        }
        if (fieldKey === 'signed_amount') {
            return Number((merged.credit_amount || 0) - (merged.debit_amount || 0));
        }
        if (fieldKey === 'absolute_amount') {
            return Number(Math.max(merged.credit_amount || 0, merged.debit_amount || 0));
        }
        if (fieldKey.startsWith('custom_fields.') || fieldKey.startsWith('erp_custom_fields.')) {
            return 'Sample Value';
        }
        return merged[fieldKey] !== undefined && merged[fieldKey] !== null ? merged[fieldKey] : '';
    };

    const emit = (rowsArr, txn, overrides = null) => {
        const row = {};
        columnsConfig.forEach((col) => {
            const hdr = col.custom_header || col.source_field;
            row[hdr] = extractSampleValue(txn, col.source_field, overrides);
        });
        rowsArr.push(row);
    };

    const rows = [];
    scoped.forEach((txn) => {
        if (handoffMode === 'ENRICHED_STATEMENT' && !expandJournalLegs && splitVarianceAsFeeRow && txn.variance_amount > 0) {
            emit(rows, txn, {
                credit_amount: txn.matched_erp_gross_amount,
                debit_amount: 0,
                running_balance: txn.running_balance + txn.variance_amount,
                variance_amount: 0,
                raw_description: `${txn.matched_erp_reference} | ${txn.raw_description}`
            });
            emit(rows, txn, {
                credit_amount: 0,
                debit_amount: txn.variance_amount,
                running_balance: txn.running_balance,
                matched_erp_reference: '',
                payment_or_erp_ref: txn.e2e_id,
                classification_category: 'BANK_CHARGES',
                internal_category: txn.variance_gl_account,
                raw_description: `[BANK_CHARGES ON ${txn.matched_erp_reference}] ${txn.raw_description}`
            });
            return;
        }

        if (!expandJournalLegs) {
            emit(rows, txn);
        } else {
            const isCr = (txn.credit_amount || 0) > 0;
            const bankAmt = isCr ? txn.credit_amount : txn.debit_amount;
            const varAmt = txn.variance_amount || 0;
            const offsetTag = txn.is_sweep && handoffMode !== 'ALL'
                ? '[TRANSIT LEG]'
                : (handoffMode === 'SUBLEDGER_CLEARING' && txn.has_erp ? '[SUBLEDGER LEG]' : '[OFFSET LEG]');
            const legs = [
                {
                    internal_category: effBankGl,
                    debit_amount: isCr ? bankAmt : 0,
                    credit_amount: isCr ? 0 : bankAmt,
                    raw_description: `${bankLegTag} ${txn.raw_description}`
                },
                {
                    internal_category: txn.internal_category || txn.classification_category,
                    debit_amount: isCr ? 0 : bankAmt + varAmt,
                    credit_amount: isCr ? bankAmt + varAmt : 0,
                    raw_description: `${offsetTag} ${txn.raw_description}`
                }
            ];
            if (varAmt > 0) {
                legs.push({
                    internal_category: txn.variance_gl_account || 'BANK_CHARGES',
                    debit_amount: isCr ? varAmt : 0,
                    credit_amount: isCr ? 0 : varAmt,
                    raw_description: `[VARIANCE FEE LEG] ${txn.raw_description}`
                });
            }
            legs.forEach((leg) => emit(rows, txn, leg));
        }
    });
    return rows;
};

const AccountingExport = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const basePrefix = location.pathname.startsWith('/end-user') ? '/end-user' : '/corporate-admin';

    const [profiles, setProfiles] = useState([]);
    const [selectedProfileId, setSelectedProfileId] = useState('');
    const [profileName, setProfileName] = useState('');
    const [activePresetKey, setActivePresetKey] = useState('standard');
    const [availableFields, setAvailableFields] = useState([]);
    const [banks, setBanks] = useState([]);
    const [statements, setStatements] = useState([]);
    const [selectedBankId, setSelectedBankId] = useState('');
    const [selectedStatementId, setSelectedStatementId] = useState('');

    const [columnsConfig, setColumnsConfig] = useState(DEFAULT_COLUMNS);
    const [fileFormat, setFileFormat] = useState('CSV');
    const [dateFormat, setDateFormat] = useState('%Y-%m-%d');
    const [handoffMode, setHandoffMode] = useState('ALL');
    const [offsetAccountMode, setOffsetAccountMode] = useState('MAIN_BANK_GL');
    const [expandJournalLegs, setExpandJournalLegs] = useState(false);
    const [bankGlAccount, setBankGlAccount] = useState('1010010 - Cash at Bank');
    const [clearingSuspenseGlAccount, setClearingSuspenseGlAccount] = useState('1010999 - Bank Clearing Suspense');
    const [cashInTransitGlAccount, setCashInTransitGlAccount] = useState('1010800 - Cash in Transit');
    const [suspenseGlAccount, setSuspenseGlAccount] = useState('1010950 - Unapplied Cash Suspense');
    const [whtTaxGlAccount, setWhtTaxGlAccount] = useState('1090300 - Withholding Tax Receivable');
    const [fxVarianceGlAccount, setFxVarianceGlAccount] = useState('6060100 - FX Gain / Loss');
    const [splitVarianceAsFeeRow, setSplitVarianceAsFeeRow] = useState(false);
    const [excludePairedReversals, setExcludePairedReversals] = useState(false);

    // Per-Bank-Account & Default ERP GL Mapping Drawer State
    const [showDefaultGlInputs, setShowDefaultGlInputs] = useState(false);
    const [showAccountGlDrawer, setShowAccountGlDrawer] = useState(false);
    const [isEditingTemplateName, setIsEditingTemplateName] = useState(false);
    const [discoveredAccounts, setDiscoveredAccounts] = useState([]);
    const [accountGlMappings, setAccountGlMappings] = useState({});
    const [isSavingAccountGls, setIsSavingAccountGls] = useState(false);

    const [onlyReconciled, setOnlyReconciled] = useState(false);
    const [onlyClassified, setOnlyClassified] = useState(false);
    const [excludeExported, setExcludeExported] = useState(false);
    const [markAsExported, setMarkAsExported] = useState(false);

    const [summary, setSummary] = useState({
        total_transactions: 0,
        finalized_count: 0,
        unclassified_count: 0,
        exported_count: 0,
        matching_export_rows: 0,
        erp_matched_count: 0,
        bank_only_count: 0,
        paired_sweeps_count: 0,
        paired_reversals_count: 0,
        total_debit: 0,
        total_credit: 0,
        is_balanced: true,
        statements_breakdown: []
    });
    const [previewHeaders, setPreviewHeaders] = useState([]);
    const [previewRows, setPreviewRows] = useState([]);
    const [isLoadingPreview, setIsLoadingPreview] = useState(false);
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [isDeletingProfile, setIsDeletingProfile] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const [showBuilder, setShowBuilder] = useState(true);
    const [isColumnsExpanded, setIsColumnsExpanded] = useState(false);
    const [showSampleRows, setShowSampleRows] = useState(true);
    const [dragIdx, setDragIdx] = useState(null);
    const [dragOverIdx, setDragOverIdx] = useState(null);

    const [isTrialSandbox] = useState(() => {
        try {
            const u = JSON.parse(localStorage.getItem('user') || '{}');
            return isCachedTrialSession(u?.customer_id);
        } catch {
            return false;
        }
    });
    const [isAutoLoadingTrial, setIsAutoLoadingTrial] = useState(false);
    const isLoadedOnceRef = useRef(false);

    const fetchProfiles = useCallback(async () => {
        try {
            const data = await apiRequest('/reconciliation/export-profiles', 'GET');
            setProfiles(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Failed to load export profiles', err);
        }
    }, []);

    const fetchAvailableFields = useCallback(async () => {
        try {
            const data = await apiRequest('/reconciliation/export/available-fields', 'GET');
            if (data && Array.isArray(data.available_fields)) {
                setAvailableFields(data.available_fields);
            }
        } catch (err) {
            console.error('Failed to load available export fields', err);
        }
    }, []);

    const fetchScopeMetadata = useCallback(async () => {
        try {
            const [banksRes, stmtsRes, acctGlRes] = await Promise.all([
                apiRequest('/reconciliation/banks', 'GET'),
                apiRequest('/reconciliation/statements', 'GET'),
                apiRequest('/reconciliation/account-gl-mappings', 'GET').catch(() => ({ accounts: [] }))
            ]);
            setBanks(Array.isArray(banksRes) ? banksRes : []);
            setStatements(Array.isArray(stmtsRes) ? stmtsRes : []);
            const accts = Array.isArray(acctGlRes?.accounts) ? acctGlRes.accounts : [];
            setDiscoveredAccounts(accts);
            setAccountGlMappings((prev) => {
                const next = { ...prev };
                accts.forEach((a) => {
                    if (a.account_number && !next[a.account_number]) {
                        next[a.account_number] = {
                            main_gl: a.main_gl || '',
                            clearing_gl: a.clearing_gl || '',
                            bank_id: a.bank_id,
                            account_name: a.account_name,
                            currency: a.currency
                        };
                    }
                });
                return next;
            });
        } catch (err) {
            console.error('Failed to load banks/statements metadata', err);
        }
    }, []);

    const requestPayload = useMemo(() => ({
        profile_id: selectedProfileId ? parseInt(selectedProfileId, 10) : null,
        bank_id: selectedBankId ? parseInt(selectedBankId, 10) : null,
        statement_id: selectedStatementId ? parseInt(selectedStatementId, 10) : null,
        file_format: fileFormat,
        date_format: dateFormat,
        columns_config: columnsConfig,
        expand_journal_legs: expandJournalLegs,
        bank_gl_account: bankGlAccount,
        handoff_mode: handoffMode,
        offset_account_mode: offsetAccountMode,
        clearing_suspense_gl_account: clearingSuspenseGlAccount,
        cash_in_transit_gl_account: cashInTransitGlAccount,
        suspense_gl_account: suspenseGlAccount,
        wht_tax_gl_account: whtTaxGlAccount,
        fx_variance_gl_account: fxVarianceGlAccount,
        split_variance_as_fee_row: splitVarianceAsFeeRow,
        exclude_paired_reversals: excludePairedReversals,
        account_gl_mappings: accountGlMappings,
        only_reconciled: onlyReconciled ? true : null,
        only_classified: onlyClassified ? true : null,
        exclude_already_exported: excludeExported,
        mark_as_exported: false
    }), [
        selectedProfileId,
        selectedBankId,
        selectedStatementId,
        fileFormat,
        dateFormat,
        columnsConfig,
        expandJournalLegs,
        bankGlAccount,
        handoffMode,
        offsetAccountMode,
        clearingSuspenseGlAccount,
        cashInTransitGlAccount,
        suspenseGlAccount,
        whtTaxGlAccount,
        fxVarianceGlAccount,
        splitVarianceAsFeeRow,
        excludePairedReversals,
        accountGlMappings,
        onlyReconciled,
        onlyClassified,
        excludeExported
    ]);

    const loadPreview = useCallback(async () => {
        setIsLoadingPreview(true);
        try {
            const data = await apiRequest('/reconciliation/export/preview', 'POST', requestPayload);
            if (data) {
                setSummary(prev => data.summary ? { ...prev, ...data.summary } : prev);
                setPreviewHeaders(data.headers || []);
                setPreviewRows(data.preview_rows || []);
            }
        } catch (err) {
            console.error('Failed to load export preview', err);
        } finally {
            isLoadedOnceRef.current = true;
            setIsLoadingPreview(false);
        }
    }, [requestPayload]);

    useEffect(() => {
        fetchProfiles();
        fetchAvailableFields();
        fetchScopeMetadata();
    }, [fetchProfiles, fetchAvailableFields, fetchScopeMetadata]);

    useEffect(() => {
        const delay = isLoadedOnceRef.current ? 300 : 0;
        const timer = setTimeout(() => {
            loadPreview();
        }, delay);
        return () => clearTimeout(timer);
    }, [loadPreview]);

    useEffect(() => {
        const handleSampleLoaded = (evt) => {
            if (!evt?.detail?.scope || evt.detail.scope === 'reconciliation') {
                setIsAutoLoadingTrial(false);
                fetchProfiles();
                fetchAvailableFields();
                fetchScopeMetadata();
                loadPreview();
            }
        };
        window.addEventListener('grow-trial-sample-loaded', handleSampleLoaded);
        return () => window.removeEventListener('grow-trial-sample-loaded', handleSampleLoaded);
    }, [fetchProfiles, fetchAvailableFields, fetchScopeMetadata, loadPreview]);

    const filteredStatements = useMemo(() => {
        if (!selectedBankId) return statements;
        return statements.filter(s => String(s.bank_id) === String(selectedBankId));
    }, [statements, selectedBankId]);

    const groupedFields = useMemo(() => {
        const groups = new Map();
        availableFields.forEach((f) => {
            const g = f.group || 'Other Fields';
            if (!groups.has(g)) groups.set(g, []);
            groups.get(g).push(f);
        });
        return Array.from(groups.entries());
    }, [availableFields]);

    const headerToSourceField = useMemo(() => {
        const map = {};
        columnsConfig.forEach((col) => {
            const hdr = col.custom_header || col.source_field;
            map[hdr] = col.source_field;
        });
        return map;
    }, [columnsConfig]);

    const isShowingSample = !isLoadingPreview && previewRows.length === 0 && summary.total_transactions === 0 && showSampleRows;

    const samplePreviewRows = useMemo(() => {
        if (!isShowingSample) return [];
        return buildSampleRows({
            columnsConfig,
            dateFormat,
            expandJournalLegs,
            bankGlAccount,
            clearingSuspenseGlAccount,
            cashInTransitGlAccount,
            handoffMode,
            offsetAccountMode,
            splitVarianceAsFeeRow
        });
    }, [
        isShowingSample,
        columnsConfig,
        dateFormat,
        expandJournalLegs,
        bankGlAccount,
        clearingSuspenseGlAccount,
        cashInTransitGlAccount,
        handoffMode,
        offsetAccountMode,
        splitVarianceAsFeeRow
    ]);

    const displayedHeaders = useMemo(() => {
        if (previewHeaders.length > 0 && !isShowingSample) {
            return previewHeaders;
        }
        return columnsConfig.map(c => c.custom_header || c.source_field);
    }, [previewHeaders, isShowingSample, columnsConfig]);

    const displayedRows = isShowingSample ? samplePreviewRows : previewRows;

    const hasActiveFilters = Boolean(
        onlyClassified || onlyReconciled || excludeExported || selectedBankId || selectedStatementId || handoffMode !== 'ALL'
    );

    const readinessPct = summary.total_transactions > 0
        ? Math.round((summary.finalized_count / summary.total_transactions) * 100)
        : 0;

    const handleSelectProfile = (profId) => {
        setSelectedProfileId(profId);
        setIsEditingTemplateName(false);
        if (!profId) {
            setProfileName('');
            setActivePresetKey('');
            return;
        }
        const found = profiles.find(p => String(p.id) === String(profId));
        if (found) {
            setProfileName(found.profile_name || '');
            setColumnsConfig(found.columns_config_json || DEFAULT_COLUMNS);
            setFileFormat((found.file_format || 'CSV').toUpperCase());
            setDateFormat(found.date_format || '%Y-%m-%d');
            setExpandJournalLegs(Boolean(found.expand_journal_legs));
            setBankGlAccount(found.bank_gl_account || '1010010 - Cash at Bank');
            setHandoffMode((found.handoff_mode || 'ALL').toUpperCase());
            setOffsetAccountMode((found.offset_account_mode || 'MAIN_BANK_GL').toUpperCase());
            setClearingSuspenseGlAccount(found.clearing_suspense_gl_account || '1010999 - Bank Clearing Suspense');
            setCashInTransitGlAccount(found.cash_in_transit_gl_account || '1010800 - Cash in Transit');
            setSuspenseGlAccount(found.suspense_gl_account || '1010950 - Unapplied Cash Suspense');
            setWhtTaxGlAccount(found.wht_tax_gl_account || '1090300 - Withholding Tax Receivable');
            setFxVarianceGlAccount(found.fx_variance_gl_account || '6060100 - FX Gain / Loss');
            setSplitVarianceAsFeeRow(Boolean(found.split_variance_as_fee_row));
            setExcludePairedReversals(
                found.exclude_paired_reversals !== undefined && found.exclude_paired_reversals !== null
                    ? Boolean(found.exclude_paired_reversals)
                    : (found.handoff_mode && found.handoff_mode !== 'ALL')
            );
            if (found.account_gl_mappings_json && typeof found.account_gl_mappings_json === 'object') {
                setAccountGlMappings(prev => ({ ...prev, ...found.account_gl_mappings_json }));
            }
            setActivePresetKey('');
        }
    };

    const handleSwitchHandoffMode = (nextMode) => {
        setHandoffMode(nextMode);
        setActivePresetKey('');
        if (nextMode === 'ENRICHED_STATEMENT') {
            setExpandJournalLegs(false);
            setExcludePairedReversals(true);
        } else if (nextMode === 'MISSING_GL_JOURNAL') {
            setExpandJournalLegs(true);
            setExcludePairedReversals(true);
        } else if (nextMode === 'SUBLEDGER_CLEARING') {
            setExcludePairedReversals(true);
        }
    };

    const handleApplyPreset = (preset) => {
        setSelectedProfileId('');
        setActivePresetKey(preset.key);
        setColumnsConfig(preset.columns.map(c => ({ ...c })));
        setFileFormat(preset.fileFormat);
        setDateFormat(preset.dateFormat);
        setHandoffMode(preset.handoffMode || 'ALL');
        setOffsetAccountMode(preset.offsetAccountMode || 'MAIN_BANK_GL');
        setSplitVarianceAsFeeRow(Boolean(preset.splitVarianceAsFeeRow));
        setExcludePairedReversals(Boolean(preset.excludePairedReversals));
        setExpandJournalLegs(preset.expandJournalLegs);
        setBankGlAccount(preset.bankGlAccount);
        toast.info(`Applied "${preset.label}" layout preset.`);
    };

    const handleSaveAccountGlMappings = async () => {
        setIsSavingAccountGls(true);
        try {
            await apiRequest('/reconciliation/account-gl-mappings', 'PUT', { mappings: accountGlMappings });
            toast.success('Saved per-account ERP G/L mappings across all profiles.');
            await loadPreview();
        } catch (err) {
            console.error('Failed to save account GL mappings', err);
            toast.error(err?.message || 'Failed to save account G/L mappings.');
        } finally {
            setIsSavingAccountGls(false);
        }
    };

    const handleAddColumn = () => {
        const firstField = availableFields[0]?.source_field || 'raw_description';
        const firstHeader = availableFields[0]?.default_header || 'Description';
        setActivePresetKey('');
        setColumnsConfig(prev => [...prev, { source_field: firstField, custom_header: firstHeader }]);
    };

    const handleRemoveColumn = (idx) => {
        setActivePresetKey('');
        setColumnsConfig(prev => prev.filter((_, i) => i !== idx));
    };

    const handleMoveColumn = (idx, dir) => {
        const target = idx + dir;
        if (target < 0 || target >= columnsConfig.length) return;
        setActivePresetKey('');
        setColumnsConfig(prev => {
            const copy = [...prev];
            const temp = copy[idx];
            copy[idx] = copy[target];
            copy[target] = temp;
            return copy;
        });
    };

    const handleDragStart = (idx) => {
        setDragIdx(idx);
    };

    const handleDragOver = (e, idx) => {
        e.preventDefault();
        if (dragOverIdx !== idx) {
            setDragOverIdx(idx);
        }
    };

    const handleDrop = (targetIdx) => {
        if (dragIdx === null || dragIdx === targetIdx) {
            setDragIdx(null);
            setDragOverIdx(null);
            return;
        }
        setActivePresetKey('');
        setColumnsConfig(prev => {
            const copy = [...prev];
            const [moved] = copy.splice(dragIdx, 1);
            copy.splice(targetIdx, 0, moved);
            return copy;
        });
        setDragIdx(null);
        setDragOverIdx(null);
    };

    const handleDragEnd = () => {
        setDragIdx(null);
        setDragOverIdx(null);
    };

    const handleColumnChange = (idx, key, val) => {
        setActivePresetKey('');
        setColumnsConfig(prev => prev.map((col, i) => {
            if (i !== idx) return col;
            const updated = { ...col, [key]: val };
            if (key === 'source_field') {
                const matchField = availableFields.find(f => f.source_field === val);
                if (matchField) {
                    updated.custom_header = matchField.default_header;
                }
            }
            return updated;
        }));
    };

    const handleResetColumns = () => {
        setActivePresetKey('standard');
        setHandoffMode('ALL');
        setColumnsConfig(DEFAULT_COLUMNS.map(c => ({ ...c })));
    };

    const handleResetFilters = () => {
        setOnlyClassified(false);
        setOnlyReconciled(false);
        setExcludeExported(false);
        setSelectedBankId('');
        setSelectedStatementId('');
        setHandoffMode('ALL');
    };

    const handleSaveProfile = async () => {
        if (!profileName.trim()) {
            setIsEditingTemplateName(true);
            toast.warning('Please enter a template name to save this export layout.');
            return;
        }
        setIsSavingProfile(true);
        try {
            const payload = {
                profile_name: profileName.trim(),
                file_format: fileFormat,
                columns_config_json: columnsConfig,
                date_format: dateFormat,
                expand_journal_legs: expandJournalLegs,
                bank_gl_account: bankGlAccount,
                handoff_mode: handoffMode,
                offset_account_mode: offsetAccountMode,
                clearing_suspense_gl_account: clearingSuspenseGlAccount,
                cash_in_transit_gl_account: cashInTransitGlAccount,
                suspense_gl_account: suspenseGlAccount,
                wht_tax_gl_account: whtTaxGlAccount,
                fx_variance_gl_account: fxVarianceGlAccount,
                split_variance_as_fee_row: splitVarianceAsFeeRow,
                exclude_paired_reversals: excludePairedReversals,
                account_gl_mappings_json: accountGlMappings,
                is_default: profiles.length === 0,
                is_active: true
            };
            if (selectedProfileId) {
                await apiRequest(`/reconciliation/export-profiles/${selectedProfileId}`, 'PUT', payload);
                toast.success(`Updated template "${profileName.trim()}".`);
            } else {
                const created = await apiRequest('/reconciliation/export-profiles', 'POST', payload);
                if (created?.id) setSelectedProfileId(String(created.id));
                toast.success(`Saved template "${profileName.trim()}".`);
            }
            setIsEditingTemplateName(false);
            await fetchProfiles();
            await loadPreview();
        } catch (err) {
            console.error('Failed to save export profile', err);
            toast.error(err?.message || 'Failed to save export template.');
        } finally {
            setIsSavingProfile(false);
        }
    };

    const handleDeleteProfile = async () => {
        if (!selectedProfileId) return;
        const found = profiles.find(p => String(p.id) === String(selectedProfileId));
        const label = found?.profile_name || profileName || `#${selectedProfileId}`;
        if (!window.confirm(`Delete saved export template "${label}"? This action cannot be undone.`)) {
            return;
        }
        setIsDeletingProfile(true);
        try {
            await apiRequest(`/reconciliation/export-profiles/${selectedProfileId}`, 'DELETE');
            setSelectedProfileId('');
            setProfileName('');
            toast.success(`Deleted template "${label}".`);
            await fetchProfiles();
        } catch (err) {
            console.error('Failed to delete export profile', err);
            toast.error(err?.message || 'Failed to delete export template.');
        } finally {
            setIsDeletingProfile(false);
        }
    };

    const handleDownloadExport = async () => {
        if (columnsConfig.length === 0) {
            toast.warning('Add at least one column before exporting.');
            return;
        }
        setIsDownloading(true);
        try {
            const token = localStorage.getItem('jwt_token') || localStorage.getItem('token');
            const res = await fetch(`${API_BASE_URL}/reconciliation/export/download`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    ...requestPayload,
                    mark_as_exported: markAsExported
                })
            });
            if (!res.ok) throw new Error('Export download failed');
            const blob = await res.blob();
            const ext = fileFormat.toLowerCase() === 'xlsx' ? 'xlsx' : 'csv';
            const modeSlug = handoffMode !== 'ALL' ? `_${handoffMode.toLowerCase()}` : '';
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `reconciliation${modeSlug}_export_${new Date().toISOString().slice(0, 10)}.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success(
                markAsExported
                    ? `Downloaded ${fileFormat} export and locked exported transactions.`
                    : `Downloaded ${fileFormat} export.`
            );
            if (markAsExported) {
                await loadPreview();
            }
        } catch (err) {
            console.error('Download error:', err);
            toast.error(err?.message || 'Failed to download export file.');
        } finally {
            setIsDownloading(false);
        }
    };

    const renderCellContent = (hdr, rawVal) => {
        const sourceField = headerToSourceField[hdr] || '';
        const valStr = rawVal !== undefined && rawVal !== null ? String(rawVal) : '';

        if (!valStr) {
            return <span className="text-slate-300">—</span>;
        }

        if (sourceField === 'account_number') {
            return (
                <span
                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[11px] font-semibold whitespace-nowrap"
                    title={valStr}
                >
                    {valStr}
                </span>
            );
        }

        if (sourceField === 'is_reconciled') {
            const truthy = rawVal === true || valStr.toLowerCase() === 'true';
            return (
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    truthy ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                }`}>
                    {truthy ? 'Reconciled' : 'Open'}
                </span>
            );
        }

        if (sourceField === 'dc_indicator') {
            const isCr = valStr.toUpperCase() === 'CR';
            return (
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                    isCr ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}>
                    {valStr}
                </span>
            );
        }

        const legBadges = [
            { prefix: '[BANK LEG] ', label: 'BANK LEG', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
            { prefix: '[CLEARING OFFSET LEG] ', label: 'CLEARING SUSPENSE', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
            { prefix: '[SUBLEDGER LEG] ', label: 'SUBLEDGER AR/AP', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
            { prefix: '[TRANSIT LEG] ', label: 'CASH IN TRANSIT', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
            { prefix: '[OFFSET LEG] ', label: 'OFFSET LEG', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
            { prefix: '[VARIANCE FEE LEG] ', label: 'FEE VARIANCE', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
        ];
        const matchedLeg = legBadges.find(b => valStr.startsWith(b.prefix));
        if (matchedLeg) {
            const rest = valStr.slice(matchedLeg.prefix.length);
            return (
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-extrabold tracking-wide ${matchedLeg.cls}`}>
                        {matchedLeg.label}
                    </span>
                    <span className="truncate" title={valStr}>{rest}</span>
                </div>
            );
        }

        if (AMOUNT_SOURCE_FIELDS.has(sourceField)) {
            return (
                <span className="font-mono tabular-nums font-semibold text-slate-800 block text-right">
                    {formatCurrencyCell(rawVal)}
                </span>
            );
        }

        return (
            <div className="cell-truncate">
                <span className="truncate block max-w-[260px]" title={valStr}>{valStr}</span>
            </div>
        );
    };

    const getModeBadgeCount = (modeKey) => {
        if (modeKey === 'ALL') return summary.total_transactions || 0;
        if (modeKey === 'ENRICHED_STATEMENT') {
            return Math.max(0, (summary.total_transactions || 0) - (summary.paired_reversals_count || 0));
        }
        if (modeKey === 'SUBLEDGER_CLEARING') return summary.erp_matched_count || 0;
        if (modeKey === 'MISSING_GL_JOURNAL') return summary.bank_only_count || 0;
        return 0;
    };

    return (
        <div className="space-y-6 pb-10">
            {/* ==================== 1. EXECUTIVE HEADER & STEPPER ==================== */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-cyan-950 to-slate-900 text-white p-5 sm:p-6 shadow-lg border border-cyan-500/20">
                <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-cyan-500/10 blur-2xl pointer-events-none" />
                <div className="relative flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold mb-2">
                            <button
                                type="button"
                                onClick={() => navigate(`${basePrefix}/reconciliation`)}
                                className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                            >
                                1. Statements
                            </button>
                            <ArrowRight className="w-3 h-3 text-slate-400" />
                            <button
                                type="button"
                                onClick={() => navigate(`${basePrefix}/reconciliation/workspace`)}
                                className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                            >
                                2. Review &amp; Match
                            </button>
                            <ArrowRight className="w-3 h-3 text-cyan-400" />
                            <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 font-bold">
                                3. Export to Accounting
                            </span>
                        </div>

                        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                            Customizable Accounting &amp; ERP Export
                        </h1>
                        <p className="text-slate-300 text-xs sm:text-sm mt-1">
                            Export enriched bank statements (Grow First), sub-ledger AR/AP clearing batches, or balanced missing-entry G/L journals.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => setShowBuilder(!showBuilder)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white transition-all"
                        >
                            <Settings2 className="w-3.5 h-3.5 text-cyan-300" />
                            <span>{showBuilder ? 'Hide Layout Builder' : 'Customize Columns & Order'}</span>
                        </button>

                        <button
                            type="button"
                            onClick={loadPreview}
                            disabled={isLoadingPreview}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white transition-all disabled:opacity-60"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${isLoadingPreview ? 'animate-spin' : ''}`} />
                            <span>Refresh Preview</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleDownloadExport}
                            disabled={isDownloading}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold transition-all shadow-md disabled:opacity-60"
                        >
                            <Download className={`w-4 h-4 ${isDownloading ? 'animate-bounce' : ''}`} />
                            <span>{isDownloading ? `Exporting ${fileFormat}...` : `Download ${fileFormat}`}</span>
                            {summary.matching_export_rows > 0 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-slate-900/15 text-[10px] font-extrabold">
                                    {summary.matching_export_rows}
                                </span>
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================== 2. LIVE READINESS KPI CARDS ==================== */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200/90 p-5 relative overflow-hidden shadow-sm">
                    <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" />
                    <div className="flex items-start justify-between">
                        <div>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Classified / Reconciled</h3>
                            <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{summary.finalized_count}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                            <CheckCircle2 className="w-5 h-5" />
                        </div>
                    </div>
                    <div className="mt-3">
                        <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                            <span>Of {summary.total_transactions} total transactions</span>
                            <span className="font-bold text-slate-700">{readinessPct}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                                style={{ width: `${readinessPct}%` }}
                            />
                        </div>
                    </div>
                </div>

                <div
                    onClick={() => {
                        if (summary.unclassified_count > 0) {
                            navigate(`${basePrefix}/reconciliation/workspace`);
                        }
                    }}
                    className={`bg-white rounded-2xl border border-slate-200/90 p-5 relative overflow-hidden shadow-sm transition-all ${
                        summary.unclassified_count > 0 ? 'cursor-pointer hover:shadow-md hover:border-amber-300' : ''
                    }`}
                >
                    <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
                    <div className="flex items-start justify-between">
                        <div>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Unclassified</h3>
                            <div className="text-2xl font-extrabold text-amber-600 mt-1.5">{summary.unclassified_count}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                            <AlertCircle className="w-5 h-5" />
                        </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-3 flex items-center justify-between">
                        <span>Pending GL assignment</span>
                        {summary.unclassified_count > 0 && (
                            <span className="text-amber-700 font-bold inline-flex items-center gap-0.5">
                                Review <ArrowRight className="w-3 h-3" />
                            </span>
                        )}
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-5 relative overflow-hidden shadow-sm">
                    <div className="absolute inset-x-0 top-0 h-1 bg-blue-600" />
                    <div className="flex items-start justify-between">
                        <div>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Export Rows Ready</h3>
                            <div className="text-2xl font-extrabold text-blue-600 mt-1.5">{summary.matching_export_rows}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                            <Layers className="w-5 h-5" />
                        </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-3">
                        {expandJournalLegs ? 'Expanded Double-Entry GL Legs' : 'Direct Statement / Clearing Rows'}
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/90 p-5 relative overflow-hidden shadow-sm">
                    <div className="absolute inset-x-0 top-0 h-1 bg-slate-400" />
                    <div className="flex items-start justify-between">
                        <div>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Locked / Exported</h3>
                            <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{summary.exported_count}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600">
                            <Lock className="w-5 h-5" />
                        </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-3">
                        {markAsExported ? 'Next download will lock rows' : 'Previously exported'}
                    </p>
                </div>
            </div>

            {/* Zero-Transaction Onboarding Banner (Compact 1-line in Trial mode so it doesn't stack tall banners) */}
            {!isLoadingPreview && summary.total_transactions === 0 && (
                isTrialSandbox ? (
                    <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-950">
                        <span className="inline-flex items-center gap-2 font-medium">
                            <Info className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>
                                <strong>No statements loaded yet</strong> — previewing illustrative sample rows below.
                            </span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                                type="button"
                                disabled={isAutoLoadingTrial}
                                onClick={() => {
                                    setIsAutoLoadingTrial(true);
                                    window.dispatchEvent(
                                        new CustomEvent('grow-trial-trigger-autoload', { detail: { actionId: 'reconciliation_full' } })
                                    );
                                    setTimeout(() => setIsAutoLoadingTrial(false), 12000);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
                            >
                                <Sparkles className={`w-3.5 h-3.5 ${isAutoLoadingTrial ? 'animate-spin' : ''}`} />
                                <span>{isAutoLoadingTrial ? 'Loading Sample...' : 'Do It For Me (Load Sample)'}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate(`${basePrefix}/reconciliation`)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors"
                            >
                                <Landmark className="w-3.5 h-3.5" />
                                <span>Go to Statements</span>
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0 mt-0.5">
                                <Info className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-amber-950">
                                    No bank statement transactions uploaded yet
                                </h3>
                                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                                    You can still design and save your ERP export templates below — the live preview table displays an illustrative sample so you can see how Enriched Statements, AR/AP Clearing Batches, and Double-Entry GL legs behave before uploading statements.
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => navigate(`${basePrefix}/reconciliation`)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-100 transition-colors"
                            >
                                <Landmark className="w-3.5 h-3.5" />
                                <span>Go to Statements</span>
                            </button>
                        </div>
                    </div>
                )
            )}

            {/* ==================== 3. CUSTOM EXPORT BUILDER PANEL ==================== */}
            {showBuilder && (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-4">
                    {/* ERP Handoff Operating Mode Strip — Compact Segmented Tabs (Buttons only — no <select> before Saved Export Template) */}
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                                <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600" />
                                ERP Handoff Strategy
                            </span>
                            <span className="text-[11px] text-slate-500">
                                {(HANDOFF_MODES.find(m => m.key === handoffMode) || HANDOFF_MODES[0]).description}
                            </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-100/90 border border-slate-200/80">
                            {HANDOFF_MODES.map((m) => {
                                const isSel = handoffMode === m.key;
                                const badgeCnt = getModeBadgeCount(m.key);
                                return (
                                    <button
                                        key={m.key}
                                        type="button"
                                        onClick={() => handleSwitchHandoffMode(m.key)}
                                        title={m.description}
                                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-all ${
                                            isSel
                                                ? 'bg-white text-indigo-950 shadow-sm ring-1 ring-indigo-500/30'
                                                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                                        }`}
                                    >
                                        <span className="text-xs font-bold truncate">{m.title}</span>
                                        <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                            isSel ? 'bg-indigo-600 text-white' : 'bg-slate-200/80 text-slate-600'
                                        }`}>
                                            {summary.total_transactions > 0 ? `${badgeCnt} txns` : m.tag}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Quick-Start ERP Presets Strip — Compact Single-Row Chips (Buttons only — no <select> before Saved Export Template) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5 mr-1">
                            <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-600" />
                            Presets:
                        </span>
                        {ERP_PRESETS.map((preset) => {
                            const isActive = activePresetKey === preset.key && !selectedProfileId;
                            return (
                                <button
                                    key={preset.key}
                                    type="button"
                                    onClick={() => handleApplyPreset(preset)}
                                    title={`${preset.description} (${preset.badge})`}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-all ${
                                        isActive
                                            ? 'bg-cyan-50 border-cyan-400 text-cyan-950 ring-1 ring-cyan-400/30'
                                            : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-100/70'
                                    }`}
                                >
                                    <span>{preset.label}</span>
                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                        isActive ? 'bg-cyan-600 text-white' : 'bg-white border border-slate-200/80 text-slate-500'
                                    }`}>
                                        {preset.fileFormat}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Section 1: Template & File Settings (KEEP `Saved Export Template` AS FIRST <select> ON PAGE!) */}
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-t border-b border-slate-100 py-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                    Saved Export Template
                                </label>
                                <select
                                    value={selectedProfileId}
                                    onChange={(e) => handleSelectProfile(e.target.value)}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none"
                                >
                                    <option value="">-- Custom / Unsaved Layout --</option>
                                    {profiles.map(p => (
                                        <option key={p.id} value={p.id}>{p.profile_name} ({p.file_format})</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                    File Format
                                </label>
                                <select
                                    value={fileFormat}
                                    onChange={(e) => setFileFormat(e.target.value)}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none"
                                >
                                    <option value="CSV">CSV (UTF-8 with BOM)</option>
                                    <option value="XLSX">Excel Workbook (.xlsx)</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                    Date Format
                                </label>
                                <select
                                    value={dateFormat}
                                    onChange={(e) => setDateFormat(e.target.value)}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none"
                                >
                                    <option value="%Y-%m-%d">YYYY-MM-DD (2026-08-31)</option>
                                    <option value="%d/%m/%Y">DD/MM/YYYY (31/08/2026)</option>
                                    <option value="%m/%d/%Y">MM/DD/YYYY (08/31/2026)</option>
                                    <option value="%d-%b-%Y">DD-MMM-YYYY (31-Aug-2026)</option>
                                </select>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isEditingTemplateName ? (
                                <div className="flex items-center gap-1.5">
                                    <input
                                        type="text"
                                        autoFocus
                                        placeholder="Template name (e.g. SAP GL Import)"
                                        value={profileName}
                                        onChange={(e) => setProfileName(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSaveProfile();
                                            } else if (e.key === 'Escape') {
                                                const savedObj = profiles.find(p => String(p.id) === String(selectedProfileId));
                                                setProfileName(savedObj ? (savedObj.profile_name || '') : profileName);
                                                setIsEditingTemplateName(false);
                                            }
                                        }}
                                        className="w-52 sm:w-60 px-3 py-2 border border-indigo-300 rounded-xl text-xs font-medium bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleSaveProfile}
                                        disabled={isSavingProfile}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors disabled:opacity-60 shadow-sm"
                                    >
                                        <Save className="w-3.5 h-3.5" />
                                        <span>{isSavingProfile ? 'Saving...' : 'Save'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const savedObj = profiles.find(p => String(p.id) === String(selectedProfileId));
                                            if (savedObj) setProfileName(savedObj.profile_name || '');
                                            setIsEditingTemplateName(false);
                                        }}
                                        title="Cancel"
                                        className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (selectedProfileId && profileName.trim()) {
                                                handleSaveProfile();
                                            } else {
                                                setIsEditingTemplateName(true);
                                            }
                                        }}
                                        disabled={isSavingProfile}
                                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-colors disabled:opacity-60 shadow-sm"
                                    >
                                        <Save className="w-4 h-4" />
                                        <span>{selectedProfileId ? 'Update Template' : 'Save Template'}</span>
                                    </button>
                                    {selectedProfileId && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setIsEditingTemplateName(true)}
                                                title="Rename Template"
                                                className="inline-flex items-center gap-1 px-2.5 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-200 transition-colors"
                                            >
                                                <Edit3 className="w-3.5 h-3.5" />
                                                <span className="hidden sm:inline">Rename</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleDeleteProfile}
                                                disabled={isDeletingProfile}
                                                title="Delete Selected Template"
                                                className="inline-flex items-center gap-1 px-3 py-2 bg-rose-50 text-rose-600 border border-rose-200 rounded-xl text-xs font-bold hover:bg-rose-100 transition-colors disabled:opacity-60"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                                <span>Delete</span>
                                            </button>
                                        </>
                                    )}
                                </>
                            )}
                        </div>
                    </div>

                    {/* Section 2: Journal Mode, ERP Offset Routing & Row Filters */}
                    <div className="space-y-3">
                        {/* Double-Entry & ERP Offset Accounting Card */}
                        <div className={`p-4 rounded-xl border transition-all space-y-3 ${
                            expandJournalLegs || handoffMode !== 'ALL'
                                ? 'bg-indigo-50/70 border-indigo-200'
                                : 'bg-slate-50/80 border-slate-200/80'
                        }`}>
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div className="space-y-1">
                                    <label className="flex items-start sm:items-center gap-2.5 cursor-pointer text-sm">
                                        <input
                                            type="checkbox"
                                            checked={expandJournalLegs}
                                            onChange={(e) => setExpandJournalLegs(e.target.checked)}
                                            className="mt-0.5 sm:mt-0 rounded text-indigo-600 focus:ring-indigo-500"
                                        />
                                        <span className="font-bold text-slate-900">
                                            Expand Double-Entry GL Journal Legs (Bank + Offset + Fee Variance)
                                        </span>
                                    </label>
                                    <div className="pl-6 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                                        {expandJournalLegs ? (
                                            <>
                                                <span className="font-semibold text-slate-700">1 Bank Line →</span>
                                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                                    {offsetAccountMode === 'BANK_CLEARING_SUSPENSE' ? 'CLEARING SUSPENSE LEG' : 'BANK LEG'}
                                                </span>
                                                <span>+</span>
                                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">OFFSET / SUBLEDGER</span>
                                                <span>+</span>
                                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">VARIANCE FEE LEG</span>
                                                <span className="text-slate-500">(if fee &gt; 0)</span>
                                            </>
                                        ) : (
                                            <span>1 Bank Transaction → 1 Flat Statement / Clearing Row (check to generate balanced DR/CR GL entries)</span>
                                        )}
                                    </div>
                                </div>

                                {/* Offset Account Mode Switcher + Collapsible G/L Triggers */}
                                <div className="flex flex-wrap items-center gap-2 pl-6 lg:pl-0">
                                    <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 text-[11px] font-bold">
                                        <button
                                            type="button"
                                            onClick={() => setOffsetAccountMode('MAIN_BANK_GL')}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${
                                                offsetAccountMode === 'MAIN_BANK_GL'
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                            title="Use when statement has NOT been posted to Cash at Bank in ERP yet"
                                        >
                                            Direct Bank G/L
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setOffsetAccountMode('BANK_CLEARING_SUSPENSE')}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${
                                                offsetAccountMode === 'BANK_CLEARING_SUSPENSE'
                                                    ? 'bg-cyan-700 text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                            title="Use when raw bank statement was ALREADY uploaded to ERP (offsets ERP Bank Clearing Suspense so Cash is never double-counted)"
                                        >
                                            Statement Already in ERP (Suspense Offset)
                                        </button>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setShowDefaultGlInputs(prev => !prev)}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                                            showDefaultGlInputs
                                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                                : 'bg-white border-indigo-200 text-indigo-800 hover:bg-indigo-100/60'
                                        }`}
                                    >
                                        <Settings2 className="w-3.5 h-3.5" />
                                        <span>{showDefaultGlInputs ? 'Hide Default G/Ls' : 'Edit Default G/Ls'}</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setShowAccountGlDrawer(prev => !prev)}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors ${
                                            showAccountGlDrawer
                                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                                : 'bg-white border-indigo-200 text-indigo-800 hover:bg-indigo-100/60'
                                        }`}
                                    >
                                        <Building2 className="w-3.5 h-3.5" />
                                        <span>Per-Account G/Ls ({discoveredAccounts.length})</span>
                                    </button>
                                </div>
                            </div>

                            {/* Compact Mode Options & Collapsible Default ERP G/L Routing Inputs */}
                            {(expandJournalLegs || handoffMode !== 'ALL' || offsetAccountMode === 'BANK_CLEARING_SUSPENSE' || showDefaultGlInputs) && (
                                <div className="pt-2.5 border-t border-indigo-200/60 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                                        <div className="flex flex-wrap items-center gap-4">
                                            {handoffMode === 'ENRICHED_STATEMENT' && !expandJournalLegs && (
                                                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-indigo-950">
                                                    <input
                                                        type="checkbox"
                                                        checked={splitVarianceAsFeeRow}
                                                        onChange={(e) => setSplitVarianceAsFeeRow(e.target.checked)}
                                                        className="rounded text-indigo-600"
                                                    />
                                                    <span>
                                                        Pre-Split Batch Matches &amp; Deducted Fees into Separate Statement Lines
                                                    </span>
                                                </label>
                                            )}

                                            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                                                <input
                                                    type="checkbox"
                                                    checked={excludePairedReversals}
                                                    onChange={(e) => setExcludePairedReversals(e.target.checked)}
                                                    className="rounded text-indigo-600"
                                                />
                                                <span>
                                                    Auto-Suppress Paired Bank Error Reversals
                                                    {summary.paired_reversals_count > 0 && (
                                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                                                            {summary.paired_reversals_count} ghost lines
                                                        </span>
                                                    )}
                                                </span>
                                            </label>
                                        </div>

                                        {!showDefaultGlInputs && (
                                            <button
                                                type="button"
                                                onClick={() => setShowDefaultGlInputs(true)}
                                                title="Click to edit default ERP G/L account codes"
                                                className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 hover:text-indigo-800 bg-white/80 hover:bg-white px-2.5 py-1 rounded-lg border border-indigo-200/70 transition-colors"
                                            >
                                                <span>
                                                    <strong className="text-slate-700">{offsetAccountMode === 'MAIN_BANK_GL' ? 'Main:' : 'Suspense:'}</strong>{' '}
                                                    <span className="font-mono">{shortGlCode(offsetAccountMode === 'MAIN_BANK_GL' ? bankGlAccount : clearingSuspenseGlAccount)}</span>
                                                </span>
                                                {handoffMode !== 'SUBLEDGER_CLEARING' && (
                                                    <>
                                                        <span className="text-slate-300">·</span>
                                                        <span>
                                                            <strong className="text-slate-700">Transit:</strong>{' '}
                                                            <span className="font-mono">{shortGlCode(cashInTransitGlAccount)}</span>
                                                        </span>
                                                    </>
                                                )}
                                                <span className="text-slate-300">·</span>
                                                <span>
                                                    <strong className="text-slate-700">WHT:</strong>{' '}
                                                    <span className="font-mono">{shortGlCode(whtTaxGlAccount)}</span>
                                                </span>
                                                {handoffMode !== 'SUBLEDGER_CLEARING' && (
                                                    <>
                                                        <span className="text-slate-300">·</span>
                                                        <span>
                                                            <strong className="text-slate-700">Unapplied:</strong>{' '}
                                                            <span className="font-mono">{shortGlCode(suspenseGlAccount)}</span>
                                                        </span>
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    {showDefaultGlInputs && (
                                        <div className="p-3.5 rounded-xl bg-white border border-indigo-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                            {offsetAccountMode === 'MAIN_BANK_GL' ? (
                                                <div>
                                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-900 mb-1">
                                                        Default Main Bank G/L
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={bankGlAccount}
                                                        onChange={(e) => setBankGlAccount(e.target.value)}
                                                        placeholder="e.g. 1010010 - Cash at Bank"
                                                        className="w-full px-2.5 py-1.5 border border-indigo-200 rounded-lg text-xs bg-white font-medium text-slate-800 focus:border-indigo-500 outline-none"
                                                    />
                                                </div>
                                            ) : (
                                                <div>
                                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-cyan-900 mb-1">
                                                        ERP Bank Clearing Suspense G/L
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={clearingSuspenseGlAccount}
                                                        onChange={(e) => setClearingSuspenseGlAccount(e.target.value)}
                                                        placeholder="e.g. 1010999 - Bank Clearing Suspense"
                                                        className="w-full px-2.5 py-1.5 border border-cyan-300 rounded-lg text-xs bg-white font-medium text-slate-800 focus:border-cyan-600 outline-none"
                                                    />
                                                </div>
                                            )}

                                            {handoffMode !== 'SUBLEDGER_CLEARING' && (
                                                <div>
                                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                                        Cash-in-Transit G/L (Sweeps)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={cashInTransitGlAccount}
                                                        onChange={(e) => setCashInTransitGlAccount(e.target.value)}
                                                        placeholder="1010800 - Cash in Transit"
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-medium text-slate-800 focus:border-indigo-500 outline-none"
                                                    />
                                                </div>
                                            )}

                                            <div>
                                                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                                    Withholding Tax (WHT) G/L
                                                </label>
                                                <input
                                                    type="text"
                                                    value={whtTaxGlAccount}
                                                    onChange={(e) => setWhtTaxGlAccount(e.target.value)}
                                                    placeholder="1090300 - WHT Receivable"
                                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-medium text-slate-800 focus:border-indigo-500 outline-none"
                                                />
                                            </div>

                                            {handoffMode !== 'SUBLEDGER_CLEARING' && (
                                                <div>
                                                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                                        Unclassified Suspense G/L
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={suspenseGlAccount}
                                                        onChange={(e) => setSuspenseGlAccount(e.target.value)}
                                                        placeholder="1010950 - Unapplied Cash"
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-medium text-slate-800 focus:border-indigo-500 outline-none"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Collapsible Per-Bank-Account ERP GL Mapping Table */}
                            {showAccountGlDrawer && (
                                <div className="p-3.5 rounded-xl bg-white border border-indigo-200 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h4 className="text-xs font-extrabold text-slate-900">
                                                Per-Bank-Account ERP G/L Mapping
                                            </h4>
                                            <p className="text-[11px] text-slate-500">
                                                Override the default Bank G/L and Clearing Suspense G/L for each specific corporate account number.
                                            </p>
                                        </div>
                                        {discoveredAccounts.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={handleSaveAccountGlMappings}
                                                disabled={isSavingAccountGls}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60"
                                            >
                                                <Save className="w-3.5 h-3.5" />
                                                <span>{isSavingAccountGls ? 'Saving...' : 'Save Account G/Ls'}</span>
                                            </button>
                                        )}
                                    </div>
                                    {discoveredAccounts.length === 0 ? (
                                        <p className="text-xs text-slate-500 py-2">
                                            No bank accounts discovered yet. Upload a bank statement or register accounts under Bank Accounts.
                                        </p>
                                    ) : (
                                        <div className="grid grid-cols-1 gap-2 max-h-52 overflow-y-auto pr-1">
                                            {discoveredAccounts.map((acct) => {
                                                const cur = accountGlMappings[acct.account_number] || {};
                                                return (
                                                    <div
                                                        key={acct.account_number}
                                                        className="grid grid-cols-1 md:grid-cols-3 gap-2 items-center p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="font-bold text-slate-800 truncate">
                                                                {acct.bank_name} · <span className="font-mono">{acct.account_number}</span>
                                                            </div>
                                                            <div className="text-[10px] text-slate-500">
                                                                {acct.account_name} ({acct.currency})
                                                            </div>
                                                        </div>
                                                        <input
                                                            type="text"
                                                            value={cur.main_gl ?? acct.main_gl ?? ''}
                                                            onChange={(e) => setAccountGlMappings(prev => ({
                                                                ...prev,
                                                                [acct.account_number]: {
                                                                    ...cur,
                                                                    bank_id: acct.bank_id,
                                                                    account_name: acct.account_name,
                                                                    currency: acct.currency,
                                                                    main_gl: e.target.value
                                                                }
                                                            }))}
                                                            placeholder={`Main GL (default: ${bankGlAccount})`}
                                                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono text-xs"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={cur.clearing_gl ?? acct.clearing_gl ?? ''}
                                                            onChange={(e) => setAccountGlMappings(prev => ({
                                                                ...prev,
                                                                [acct.account_number]: {
                                                                    ...cur,
                                                                    bank_id: acct.bank_id,
                                                                    account_name: acct.account_name,
                                                                    currency: acct.currency,
                                                                    clearing_gl: e.target.value
                                                                }
                                                            }))}
                                                            placeholder={`Clearing GL (default: ${clearingSuspenseGlAccount})`}
                                                            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono text-xs"
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Scope & Governance Filter Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 text-xs">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1 mr-1">
                                    <Filter className="w-3.5 h-3.5" />
                                    Row Filters:
                                </span>

                                <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                                    onlyClassified ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/60'
                                }`}>
                                    <input
                                        type="checkbox"
                                        checked={onlyClassified}
                                        onChange={(e) => setOnlyClassified(e.target.checked)}
                                        className="rounded text-blue-600"
                                    />
                                    <span>Only Classified</span>
                                </label>

                                <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                                    onlyReconciled ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/60'
                                }`}>
                                    <input
                                        type="checkbox"
                                        checked={onlyReconciled}
                                        onChange={(e) => setOnlyReconciled(e.target.checked)}
                                        className="rounded text-blue-600"
                                    />
                                    <span>Only Reconciled with ERP</span>
                                </label>

                                <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                                    excludeExported ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/60'
                                }`}>
                                    <input
                                        type="checkbox"
                                        checked={excludeExported}
                                        onChange={(e) => setExcludeExported(e.target.checked)}
                                        className="rounded text-blue-600"
                                    />
                                    <span>Exclude Already Exported</span>
                                </label>

                                <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                                    markAsExported ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100/60'
                                }`}>
                                    <input
                                        type="checkbox"
                                        checked={markAsExported}
                                        onChange={(e) => setMarkAsExported(e.target.checked)}
                                        className="rounded text-amber-600"
                                    />
                                    <Lock className="w-3 h-3 text-slate-500" />
                                    <span>Lock &amp; Mark as Exported on Download</span>
                                </label>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    value={selectedBankId}
                                    onChange={(e) => {
                                        const nextBank = e.target.value;
                                        setSelectedBankId(nextBank);
                                        if (nextBank && selectedStatementId) {
                                            const stmtObj = statements.find(s => String(s.id) === String(selectedStatementId));
                                            if (stmtObj && String(stmtObj.bank_id) !== String(nextBank)) {
                                                setSelectedStatementId('');
                                            }
                                        }
                                    }}
                                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 max-w-[180px]"
                                    aria-label="Filter by Bank"
                                >
                                    <option value="">All Banks</option>
                                    {banks.map(b => (
                                        <option key={b.id} value={b.id}>{b.short_name || b.name}</option>
                                    ))}
                                </select>

                                <select
                                    value={selectedStatementId}
                                    onChange={(e) => setSelectedStatementId(e.target.value)}
                                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 max-w-[220px]"
                                    aria-label="Filter by Statement"
                                >
                                    <option value="">All Statements</option>
                                    {filteredStatements.map(s => (
                                        <option key={s.id} value={s.id}>{s.file_name}</option>
                                    ))}
                                </select>

                                {hasActiveFilters && (
                                    <button
                                        type="button"
                                        onClick={handleResetFilters}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
                                    >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Clear</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Section 3: Collapsible Column Selection & Ordering (Overflow-safe) */}
                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 overflow-hidden transition-all">
                        <div
                            role="button"
                            tabIndex={0}
                            aria-expanded={isColumnsExpanded}
                            onClick={() => setIsColumnsExpanded(prev => !prev)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setIsColumnsExpanded(prev => !prev);
                                }
                            }}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-slate-100/70 transition-colors select-none"
                        >
                            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                                <span className="mt-0.5 sm:mt-0 p-1 rounded-lg bg-white border border-slate-200 text-slate-600 shrink-0">
                                    <ChevronDown
                                        className={`w-4 h-4 transition-transform duration-200 ${
                                            isColumnsExpanded ? 'rotate-180' : ''
                                        }`}
                                    />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="text-sm font-bold text-slate-900">
                                            Export Columns &amp; Order ({columnsConfig.length} columns)
                                        </h3>
                                        <span className="text-[11px] font-semibold text-cyan-700 bg-cyan-50 border border-cyan-200/80 px-2 py-0.5 rounded-full">
                                            {isColumnsExpanded ? 'Collapse' : 'Expand to customize'}
                                        </span>
                                    </div>
                                    {isColumnsExpanded ? (
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            Pick a system or round-trip ERP field on the left, customize its header title on the right, and drag cards to reorder.
                                        </p>
                                    ) : (
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                            {columnsConfig.length === 0 ? (
                                                <span className="text-[11px] text-slate-400 italic">No columns configured</span>
                                            ) : (
                                                <>
                                                    {columnsConfig.slice(0, 10).map((col, idx) => (
                                                        <span
                                                            key={`${col.source_field}-${idx}`}
                                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200/90 text-[11px] font-medium text-slate-700"
                                                        >
                                                            <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                                                            <span className="truncate max-w-[140px]">{col.custom_header || col.source_field}</span>
                                                        </span>
                                                    ))}
                                                    {columnsConfig.length > 10 && (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-200/70 text-[11px] font-semibold text-slate-600">
                                                            +{columnsConfig.length - 10} more
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div
                                className="flex items-center gap-2 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => e.stopPropagation()}
                            >
                                {isColumnsExpanded && (
                                    <button
                                        type="button"
                                        onClick={handleResetColumns}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-100 transition-colors"
                                    >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        <span>Reset Default</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        handleAddColumn();
                                        setIsColumnsExpanded(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold hover:bg-blue-100 transition-colors"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Add Column</span>
                                </button>
                            </div>
                        </div>

                        {isColumnsExpanded && (
                            <div className="px-4 pb-4 pt-3 border-t border-slate-200/80 bg-white">
                                {columnsConfig.length === 0 ? (
                                    <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                                        No export columns configured. Click <strong>Add Column</strong> or <strong>Reset Default</strong> to add fields.
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto overflow-x-hidden pr-1">
                                        {columnsConfig.map((col, idx) => {
                                            const isDragging = dragIdx === idx;
                                            const isDragTarget = dragOverIdx === idx && dragIdx !== idx;
                                            return (
                                                <div
                                                    key={`${col.source_field}-${idx}`}
                                                    draggable
                                                    onDragStart={() => handleDragStart(idx)}
                                                    onDragOver={(e) => handleDragOver(e, idx)}
                                                    onDrop={() => handleDrop(idx)}
                                                    onDragEnd={handleDragEnd}
                                                    className={`min-w-0 flex items-center gap-2 p-2.5 rounded-xl border transition-all ${
                                                        isDragging
                                                            ? 'opacity-50 border-dashed border-slate-400 bg-slate-100'
                                                            : isDragTarget
                                                                ? 'bg-cyan-50 border-cyan-400 ring-1 ring-cyan-400/40 shadow-sm'
                                                                : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200'
                                                    }`}
                                                >
                                                    <span
                                                        tabIndex={0}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
                                                                e.preventDefault();
                                                                handleMoveColumn(idx, -1);
                                                            } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
                                                                e.preventDefault();
                                                                handleMoveColumn(idx, 1);
                                                            }
                                                        }}
                                                        className="text-slate-400 hover:text-slate-600 cursor-grab active:cursor-grabbing shrink-0 rounded focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                                                        title="Drag to reorder"
                                                    >
                                                        <GripVertical className="w-4 h-4" />
                                                    </span>
                                                    <span className="text-[11px] font-bold text-slate-400 w-6 text-center shrink-0">
                                                        #{idx + 1}
                                                    </span>
                                                    <select
                                                        value={col.source_field}
                                                        onChange={(e) => handleColumnChange(idx, 'source_field', e.target.value)}
                                                        className="min-w-0 flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-800 truncate focus:border-cyan-500 outline-none"
                                                    >
                                                        {groupedFields.length > 0 ? (
                                                            groupedFields.map(([groupName, fields]) => (
                                                                <optgroup key={groupName} label={groupName}>
                                                                    {fields.map(f => (
                                                                        <option key={f.source_field} value={f.source_field}>
                                                                            {f.default_header} ({f.source_field})
                                                                        </option>
                                                                    ))}
                                                                </optgroup>
                                                            ))
                                                        ) : (
                                                            <option value={col.source_field}>{col.source_field}</option>
                                                        )}
                                                    </select>
                                                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
                                                    <input
                                                        type="text"
                                                        draggable
                                                        onDragStart={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                        }}
                                                        value={col.custom_header}
                                                        onChange={(e) => handleColumnChange(idx, 'custom_header', e.target.value)}
                                                        placeholder="Custom Header"
                                                        className="w-28 sm:w-40 shrink-0 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-semibold text-slate-900 focus:border-cyan-500 outline-none"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveColumn(idx)}
                                                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0"
                                                        title="Remove Column"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ==================== 4. LIVE EXPORT LAYOUT PREVIEW ==================== */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
                    <div>
                        <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                            <Eye className="w-4 h-4 text-cyan-600" />
                            <span>Live Export Layout Preview (First 50 Rows)</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Verify column order, custom headers, and formatting before downloading. Preview updates automatically.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        {expandJournalLegs && summary.total_debit > 0 && summary.is_balanced && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Balanced DR {formatCurrencyCell(summary.total_debit)} = CR {formatCurrencyCell(summary.total_credit)}</span>
                            </span>
                        )}
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                            {columnsConfig.length} Columns
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800">
                            Mode: {handoffMode}
                        </span>
                        <span className={`px-2.5 py-1 rounded-full ${
                            expandJournalLegs ? 'bg-indigo-100 text-indigo-800' : 'bg-blue-50 text-blue-700'
                        }`}>
                            {expandJournalLegs ? 'Double-Entry GL Legs' : '1:1 Flat Rows'}
                        </span>
                        {summary.total_transactions === 0 && (
                            <button
                                type="button"
                                onClick={() => setShowSampleRows(prev => !prev)}
                                className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 transition-colors"
                            >
                                {showSampleRows ? 'Hide Sample Illustration' : 'Show Sample Illustration'}
                            </button>
                        )}
                    </div>
                </div>

                {!isShowingSample && !expandJournalLegs && Array.isArray(summary.statements_breakdown) && summary.statements_breakdown.length > 0 && (
                    <div className="px-5 sm:px-6 py-3 bg-slate-50/90 border-b border-slate-200 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="inline-flex items-center gap-1.5 font-bold text-slate-700">
                                <Landmark className="w-3.5 h-3.5 text-cyan-600" />
                                <span>
                                    Statement Running-Balance Continuity
                                    {summary.statements_breakdown.length > 1
                                        ? ` (${summary.statements_breakdown.length} accounts grouped sequentially — click an account to isolate)`
                                        : ''}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {(onlyClassified || onlyReconciled || excludeExported) && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                                        <Info className="w-3 h-3" />
                                        <span>Partial row filter active — balances reflect actual statement positions</span>
                                    </span>
                                )}
                                {selectedStatementId && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedStatementId('')}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-semibold transition-colors"
                                    >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Show All Statements</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {summary.statements_breakdown.map((st) => {
                                const isSelected = String(selectedStatementId) === String(st.statement_id);
                                const netPositive = Number(st.net_movement || 0) >= 0;
                                return (
                                    <button
                                        key={st.statement_id}
                                        type="button"
                                        onClick={() => setSelectedStatementId(isSelected ? '' : String(st.statement_id))}
                                        title={`Filter preview & export to ${st.file_name || st.account_label}`}
                                        className={`inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl border text-left text-xs transition-all ${
                                            isSelected
                                                ? 'bg-cyan-50 border-cyan-400 text-slate-900 shadow-sm ring-1 ring-cyan-400/30'
                                                : 'bg-white border-slate-200/90 text-slate-700 hover:border-cyan-300 hover:bg-cyan-50/30'
                                        }`}
                                    >
                                        <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                                            {st.account_label}
                                        </span>
                                        <span className="text-[11px] text-slate-500">
                                            Open <strong className="font-mono text-slate-800">{formatCurrencyCell(st.opening_balance)}</strong>
                                        </span>
                                        <span className={`text-[11px] font-mono font-semibold ${netPositive ? 'text-emerald-700' : 'text-rose-700'}`}>
                                            {netPositive ? '+' : ''}{formatCurrencyCell(st.net_movement)}
                                        </span>
                                        <ArrowRight className="w-3 h-3 text-slate-400" />
                                        <span className="text-[11px] text-slate-600">
                                            Close <strong className="font-mono text-slate-900">{formatCurrencyCell(st.closing_balance)} {st.currency}</strong>
                                        </span>
                                        <span className="text-[10px] font-semibold text-slate-400">
                                            ({st.txn_count} txns)
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {isShowingSample && (
                    <div className="px-5 sm:px-6 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                        <span className="font-medium">
                            <strong>Sample Illustration</strong> — Displaying illustrative transactions ({displayedRows.length} output rows) to demonstrate your active Handoff Mode (<strong>{handoffMode}</strong>), column order, and {expandJournalLegs ? 'Double-Entry GL Leg expansion' : 'row layout'}.
                        </span>
                        <span className="text-[11px] font-semibold text-amber-700">
                            Not included in downloaded files
                        </span>
                    </div>
                )}

                <div className="overflow-x-auto">
                    {isLoadingPreview ? (
                        <div className="p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
                            <RefreshCw className="w-4 h-4 animate-spin text-cyan-600" />
                            <span>Refreshing export preview...</span>
                        </div>
                    ) : displayedRows.length === 0 ? (
                        <div className="p-10 text-center space-y-2">
                            <p className="text-sm font-medium text-slate-500">
                                {summary.total_transactions === 0
                                    ? 'No bank statement transactions found yet.'
                                    : 'No transactions match the current export handoff mode or filter criteria.'}
                            </p>
                            {hasActiveFilters && summary.total_transactions > 0 && (
                                <button
                                    type="button"
                                    onClick={handleResetFilters}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Reset Mode &amp; Filters</span>
                                </button>
                            )}
                        </div>
                    ) : (
                        <table className="min-w-full divide-y divide-slate-200 text-xs">
                            <thead className="bg-slate-50">
                                <tr>
                                    {displayedHeaders.map((h, i) => {
                                        const isAmt = AMOUNT_SOURCE_FIELDS.has(headerToSourceField[h] || '');
                                        return (
                                            <th
                                                key={`${h}-${i}`}
                                                className={`px-4 py-3 font-bold text-slate-700 uppercase tracking-wider whitespace-nowrap ${
                                                    isAmt ? 'text-right' : 'text-left'
                                                }`}
                                            >
                                                {h}
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody className={`bg-white divide-y divide-slate-100 ${isShowingSample ? 'opacity-90' : ''}`}>
                                {displayedRows.map((row, rIdx) => (
                                    <tr key={rIdx} className="hover:bg-slate-50/80 transition-colors">
                                        {displayedHeaders.map((h, cIdx) => (
                                            <td key={`${rIdx}-${cIdx}`} className="px-4 py-2.5 text-slate-700 min-w-[110px]">
                                                {renderCellContent(h, row[h])}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
};

export default AccountingExport;
