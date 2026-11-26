import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { Plus, Send, FileText, CheckCircle2, Clock, Landmark, Building, DollarSign, Copy, Check, ExternalLink, AlertCircle, AlertTriangle, Sparkles, Undo2, RefreshCw, ArrowLeft, Calendar, Shield, ShieldAlert, Info, RotateCcw, CheckSquare, Square, Trash2, Layers, SlidersHorizontal, Save, MessageSquare, Lock, ChevronDown, Zap, BarChart2, EyeOff, Phone } from 'lucide-react';
import apiClient from '../../../services/apiClient';
import { safeLocalStorage } from '../../../utils/safeStorage';
import { getCurrentUser } from '../../../utils/authUtils';
import ResultsView from './ResultsView';
import CorporateMobileAlertsBanner from '../../../components/CorporateMobileAlertsBanner';
import FormattedDateInput from 'components/FormattedDateInput';
import FormattedDateTimeInput from '../../../components/FormattedDateTimeInput';
import AmountInWordsHint from '../../../components/Common/AmountInWordsHint';

const MAX_PAIRS = 4;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const formatDate = (d) => {
    if (!d) return '—';
    try {
        if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) {
            const parts = d.split('T')[0].split('-');
            const year = parts[0];
            const month = MONTHS[parseInt(parts[1], 10) - 1] || parts[1];
            const day = String(parseInt(parts[2], 10)).padStart(2, '0');
            return `${day}-${month}-${year}`;
        }
        const date = new Date(d);
        if (isNaN(date.getTime())) return d;
        const day = String(date.getDate()).padStart(2, '0');
        const month = MONTHS[date.getMonth()];
        const year = date.getFullYear();
        return `${day}-${month}-${year}`;
    } catch {
        return d;
    }
};

const formatFileSize = (bytes) => {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Canonicalizes trade direction + currency pair so economically identical legs
// (e.g., Buy USD/EGP vs Sell EGP/USD) share a key, while opposite directions
// on the same pair (Buy USD/EGP vs Sell USD/EGP) stay distinct for RFQ-level routing.
const getBankLegNormalizedKey = (buyCurr, sellCurr, direction) => {
    const b = (buyCurr || '').trim().toUpperCase();
    const s = (sellCurr || '').trim().toUpperCase();
    const d = (direction || 'Buy').trim().toUpperCase();
    if (b <= s) {
        return `${b}/${s}:${d}`;
    } else {
        const invDir = d === 'BUY' ? 'SELL' : 'BUY';
        return `${s}/${b}:${invDir}`;
    }
};

const findDuplicatePairConflict = (pairsList) => {
    if (!pairsList || pairsList.length <= 1) return null;
    for (let i = 0; i < pairsList.length; i++) {
        const p1 = pairsList[i];
        const c1Buy = (p1.buyCurrency || '').trim().toUpperCase();
        const c1Sell = (p1.sellCurrency || '').trim().toUpperCase();
        const dir1 = (p1.direction || 'Buy').trim();
        const d1 = (p1.valueDate || '').trim().split('T')[0];
        const b1 = (p1.quotationBase || 'Execution').trim().toLowerCase();
        const tradeKey1 = getBankLegNormalizedKey(c1Buy, c1Sell, dir1);

        for (let j = i + 1; j < pairsList.length; j++) {
            const p2 = pairsList[j];
            const c2Buy = (p2.buyCurrency || '').trim().toUpperCase();
            const c2Sell = (p2.sellCurrency || '').trim().toUpperCase();
            const dir2 = (p2.direction || 'Buy').trim();
            const d2 = (p2.valueDate || '').trim().split('T')[0];
            const b2 = (p2.quotationBase || 'Execution').trim().toLowerCase();
            const tradeKey2 = getBankLegNormalizedKey(c2Buy, c2Sell, dir2);

            // Conflict only if economically identical trade (currencies + normalized direction),
            // identical value date, and identical quotation base.
            // Opposite directions (e.g. Buy USD/EGP and Sell USD/EGP) are permitted so they can be routed to different banks.
            if (tradeKey1 === tradeKey2 && d1 && d2 && d1 === d2 && b1 === b2) {
                return {
                    firstIndex: i,
                    secondIndex: j,
                    pairLabel: `${c1Buy}/${c1Sell}`,
                    valueDate: d1,
                    quotationBase: p1.quotationBase || 'Execution',
                    message: `Similar pairs detected: Pair #${i + 1} (${dir1} ${c1Buy}/${c1Sell}) and Pair #${j + 1} (${dir2} ${c2Buy}/${c2Sell}) represent the same trade on the same settlement date (${formatDate(d1)}) and quotation base (${p1.quotationBase || 'Execution'}). Multiple identical legs on the same date and quotation base are not permitted.`
                };
            }
        }
    }
    return null;
};

// Modular signature for Bank-level leg uniqueness:
// [Unordered CurrencyPair] + [Effective Value Date] + [Effective Quotation Base].
// Direction is intentionally omitted so a single counterparty cannot receive
// both Buy and Sell legs for the same pair on the same value date and base.
const getBankLegSignature = (leg) => {
    const b = (leg.buyCurrency || '').trim().toUpperCase();
    const s = (leg.sellCurrency || '').trim().toUpperCase();
    const pairKey = b <= s ? `${b}/${s}` : `${s}/${b}`;
    const valDate = (leg.effectiveValueDate || '').trim().split('T')[0];
    const base = (leg.effectiveBase || 'Execution').trim().toLowerCase();
    return `${pairKey}:${valDate}:${base}`;
};

const findBankLegConflict = (selectedBanksList, pairsList, formData) => {
    if (!selectedBanksList || !selectedBanksList.length || !pairsList || pairsList.length <= 1) {
        return null;
    }
    if (formData.type !== 'FX_SPOT') return null;

    for (const b of selectedBanksList) {
        const bankName = b.name || b.bank?.name || `Bank #${b.bank_id || b.id}`;
        const bankId = b.bank_id || b.id;
        const seenSignatures = new Map();

        for (let i = 0; i < pairsList.length; i++) {
            const p = pairsList[i];
            const cfg = (b.customPairTariffs && b.pairConfigs && b.pairConfigs[p.id]) ? b.pairConfigs[p.id] : null;

            const rawValueDate = (b.customPairTariffs && cfg)
                ? (cfg._dateCustomized && cfg.valueDate ? cfg.valueDate : (p.valueDate || formData.valueDate || ''))
                : (b._dateCustomized && b.valueDate ? b.valueDate : (p.valueDate || b.valueDate || formData.valueDate || ''));
            const effectiveValueDate = rawValueDate ? String(rawValueDate).split('T')[0] : '';

            const effectiveBase = b.is_cross_entity
                ? 'Indicative'
                : ((b.customPairTariffs && cfg)
                    ? ((cfg._baseCustomized || String(cfg.quotationBase || '').trim().toLowerCase() === 'invisible') && cfg.quotationBase
                        ? cfg.quotationBase
                        : (p.quotationBase || formData.quotationBase || 'Execution'))
                    : (b._baseCustomized && b.quotationBase
                        ? b.quotationBase
                        : (p.quotationBase || formData.quotationBase || 'Execution')));

            const normalizedBase = String(effectiveBase || '').trim().toLowerCase();
            if (['invisible', 'skipped', 'excluded'].includes(normalizedBase) || cfg?.isInvited === false) {
                continue;
            }

            const legInfo = {
                buyCurrency: p.buyCurrency || 'USD',
                sellCurrency: p.sellCurrency || 'EGP',
                direction: p.direction || formData.direction || 'Buy',
                effectiveValueDate,
                effectiveBase
            };

            const sig = getBankLegSignature(legInfo);

            if (seenSignatures.has(sig)) {
                const prev = seenSignatures.get(sig);
                return {
                    bankId,
                    bankName,
                    firstPairIndex: prev.pairIndex,
                    secondPairIndex: i,
                    pair1Label: `${prev.leg.buyCurrency}/${prev.leg.sellCurrency}`,
                    pair2Label: `${legInfo.buyCurrency}/${legInfo.sellCurrency}`,
                    effectiveValueDate,
                    quotationBase: effectiveBase,
                    message: `Counterparty conflict for ${bankName}: Pair #${prev.pairIndex + 1} (${prev.leg.direction} ${prev.leg.buyCurrency}/${prev.leg.sellCurrency}) and Pair #${i + 1} (${legInfo.direction} ${legInfo.buyCurrency}/${legInfo.sellCurrency}) share the same currency pair, effective value date (${formatDate(effectiveValueDate)}), and quotation base (${effectiveBase}). A bank cannot receive colliding requests on the same value date and base.`
                };
            }

            seenSignatures.set(sig, { pairIndex: i, leg: legInfo });
        }
    }
    return null;
};

const BaseTypeDropdown = ({ value, onChange, allowInvisible }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 192, openUpwards: false });
    const buttonRef = useRef(null);
    const menuRef = useRef(null);

    const options = [
        {
            value: 'Execution',
            label: 'Execution',
            badge: 'Binding',
            badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
            dotClass: 'bg-emerald-500',
            icon: Zap,
            iconClass: 'text-emerald-600'
        },
        {
            value: 'Indicative',
            label: 'Indicative',
            badge: 'Benchmark',
            badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
            dotClass: 'bg-blue-500',
            icon: BarChart2,
            iconClass: 'text-blue-600'
        },
        ...(allowInvisible ? [{
            value: 'Invisible',
            label: 'Invisible',
            badge: 'Excluded',
            badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
            dotClass: 'bg-rose-500',
            icon: EyeOff,
            iconClass: 'text-rose-500'
        }] : [])
    ];

    const current = options.find(o => o.value === value) || options[0];

    const updatePosition = useCallback(() => {
        if (!buttonRef.current) return;
        const rect = buttonRef.current.getBoundingClientRect();

        // If button is off-screen, close the dropdown
        if (rect.bottom < 0 || rect.top > window.innerHeight) {
            setIsOpen(false);
            return;
        }

        const menuHeight = (allowInvisible ? 3 : 2) * 36 + 36; // ~108px - 144px
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const shouldOpenUpwards = spaceBelow < menuHeight + 12 && spaceAbove > spaceBelow;
        const menuWidth = Math.max(rect.width, 192);

        setDropdownPosition({
            top: shouldOpenUpwards
                ? Math.max(8, rect.top - menuHeight - 4)
                : Math.min(rect.bottom + 4, window.innerHeight - menuHeight - 8),
            left: Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8)),
            width: menuWidth,
            openUpwards: shouldOpenUpwards
        });
    }, [allowInvisible]);

    const toggleOpen = () => {
        if (!isOpen) {
            const curIdx = options.findIndex(o => o.value === value);
            setHighlightedIndex(curIdx >= 0 ? curIdx : 0);
            updatePosition();
            setIsOpen(true);
        } else {
            setIsOpen(false);
        }
    };

    const findNextMatch = (key, startIndex = -1) => {
        if (!key || key.length !== 1) return -1;
        const k = key.toLowerCase();

        // 1. Prefix match (starts with key)
        const prefixIndices = [];
        options.forEach((opt, i) => {
            if (opt.label.toLowerCase().startsWith(k)) {
                prefixIndices.push(i);
            }
        });

        if (prefixIndices.length > 0) {
            const next = prefixIndices.find(idx => idx > startIndex);
            return next !== undefined ? next : prefixIndices[0];
        }

        // 2. Contains match fallback (e.g. 'x' for Execution)
        const containsIndices = [];
        options.forEach((opt, i) => {
            if (opt.label.toLowerCase().includes(k)) {
                containsIndices.push(i);
            }
        });
        if (containsIndices.length > 0) {
            const next = containsIndices.find(idx => idx > startIndex);
            return next !== undefined ? next : containsIndices[0];
        }

        return -1;
    };

    const handleButtonKeyDown = (e) => {
        // When closed
        if (!isOpen) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                const curIdx = options.findIndex(o => o.value === value);
                setHighlightedIndex(curIdx >= 0 ? curIdx : 0);
                updatePosition();
                setIsOpen(true);
                return;
            }

            if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                const curIdx = options.findIndex(o => o.value === value);
                const matchIdx = findNextMatch(e.key, curIdx);
                if (matchIdx !== -1) {
                    e.preventDefault();
                    onChange(options[matchIdx].value);
                    setHighlightedIndex(matchIdx);
                }
                return;
            }
            return;
        }

        // When open
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightedIndex(prev => (prev < 0 ? 0 : (prev + 1) % options.length));
            return;
        }

        if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightedIndex(prev => (prev < 0 ? options.length - 1 : (prev - 1 + options.length) % options.length));
            return;
        }

        if (e.key === 'Home') {
            e.preventDefault();
            setHighlightedIndex(0);
            return;
        }

        if (e.key === 'End') {
            e.preventDefault();
            setHighlightedIndex(options.length - 1);
            return;
        }

        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (highlightedIndex >= 0 && highlightedIndex < options.length) {
                onChange(options[highlightedIndex].value);
            }
            setIsOpen(false);
            return;
        }

        if (e.key === 'Escape') {
            e.preventDefault();
            setIsOpen(false);
            return;
        }

        if (e.key === 'Tab') {
            setIsOpen(false);
            return;
        }

        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
            const matchIdx = findNextMatch(e.key, highlightedIndex);
            if (matchIdx !== -1) {
                e.preventDefault();
                setHighlightedIndex(matchIdx);
            }
            return;
        }
    };

    useEffect(() => {
        if (!isOpen) return;

        updatePosition();

        const handleScrollOrResize = () => {
            updatePosition();
        };

        const handleClickOutside = (e) => {
            if (
                buttonRef.current && !buttonRef.current.contains(e.target) &&
                menuRef.current && !menuRef.current.contains(e.target)
            ) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        window.addEventListener('scroll', handleScrollOrResize, true);
        window.addEventListener('resize', handleScrollOrResize);

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('scroll', handleScrollOrResize, true);
            window.removeEventListener('resize', handleScrollOrResize);
        };
    }, [isOpen, updatePosition]);

    return (
        <div className="relative w-full">
            <button
                ref={buttonRef}
                type="button"
                onClick={toggleOpen}
                onKeyDown={handleButtonKeyDown}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-label="Counterparty Base Type"
                className={`w-full h-8 bg-white border rounded-lg px-2 py-1 text-xs outline-none transition-all flex items-center justify-between gap-1 shadow-2xs cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-black/15 ${
                    isOpen 
                        ? 'border-black ring-1 ring-black/10' 
                        : 'border-gray-200 hover:border-gray-300 focus:border-black'
                }`}
            >
                <span className="flex items-center gap-1.5 truncate">
                    <span className={`w-2 h-2 rounded-full ${current.dotClass} shrink-0`} />
                    <span className="font-semibold text-gray-900 truncate">{current.label}</span>
                </span>
                <ChevronDown size={13} className={`text-gray-400 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180 text-gray-700' : ''}`} />
            </button>

            {isOpen && createPortal(
                <div
                    ref={menuRef}
                    style={{
                        position: 'fixed',
                        top: `${dropdownPosition.top}px`,
                        left: `${dropdownPosition.left}px`,
                        width: `${dropdownPosition.width}px`,
                        zIndex: 9999
                    }}
                    role="listbox"
                    aria-label="Counterparty Base Options"
                    className="bg-white border border-gray-200 rounded-xl shadow-2xl py-1 text-xs overflow-hidden animate-fade-in"
                >
                    <div className="px-2.5 py-1 text-[9px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100 flex items-center justify-between">
                        <span>Counterparty Base</span>
                        <span className="text-[8px] text-gray-400 font-mono tracking-tight font-normal">↑↓ / letters</span>
                    </div>
                    {options.map((opt, idx) => {
                        const isSelected = opt.value === value;
                        const isHighlighted = idx === highlightedIndex;
                        const OptIcon = opt.icon;
                        return (
                            <button
                                key={opt.value}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                    onChange(opt.value);
                                    setIsOpen(false);
                                }}
                                onMouseEnter={() => setHighlightedIndex(idx)}
                                className={`w-full px-2.5 py-1.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                                    isHighlighted
                                        ? 'bg-slate-100/90 font-bold text-gray-900 ring-1 ring-inset ring-slate-300'
                                        : isSelected
                                            ? 'bg-slate-50 font-semibold text-gray-900'
                                            : 'hover:bg-slate-50 text-gray-700 font-medium'
                                }`}
                            >
                                <span className="flex items-center gap-2 truncate">
                                    <OptIcon size={13} className={`${opt.iconClass} shrink-0`} />
                                    <span className="truncate">{opt.label}</span>
                                </span>
                                <span className={`text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 ${opt.badgeClass}`}>
                                    {opt.badge}
                                </span>
                            </button>
                        );
                    })}
                </div>,
                document.body
            )}
        </div>
    );
};

const LegalEntityDropdown = ({ entities, value, onChange, disabled, requiresSelection }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const selected = entities.find(e => String(e.id) === String(value));

    return (
        <div className="relative w-full" ref={dropdownRef}>
            <button
                type="button"
                disabled={disabled}
                onClick={() => !disabled && setIsOpen(prev => !prev)}
                className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold text-gray-900 outline-none transition-all flex items-center justify-between gap-2 shadow-2xs select-none ${
                    disabled
                        ? 'opacity-70 bg-gray-100 cursor-not-allowed border border-gray-200'
                        : isOpen
                            ? 'bg-white border-2 border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs cursor-pointer'
                            : requiresSelection
                                ? 'bg-indigo-50/40 border-2 border-indigo-400 ring-2 ring-indigo-500/15 shadow-xs hover:border-indigo-500 cursor-pointer'
                                : 'bg-slate-50 hover:bg-white border border-slate-200 hover:border-slate-300 cursor-pointer'
                }`}
            >
                <div className="flex items-center gap-2 truncate">
                    <Building size={14} className={selected ? 'text-indigo-600 shrink-0' : 'text-gray-400 shrink-0'} />
                    {selected ? (
                        <div className="flex items-center gap-1.5 truncate">
                            <span className="font-bold text-gray-900 truncate">
                                {selected.entity_name || selected.name || selected.code}
                            </span>
                            {selected.code && (
                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-semibold shrink-0">
                                    {selected.code}
                                </span>
                            )}
                        </div>
                    ) : (
                        <span className="text-gray-400 font-normal">-- Select Legal Entity --</span>
                    )}
                </div>
                {!disabled && (
                    <ChevronDown size={14} className={`text-gray-400 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180 text-indigo-600' : ''}`} />
                )}
            </button>

            {isOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-full bg-white border border-gray-200 rounded-xl shadow-xl py-1.5 z-50 animate-fade-in text-xs max-h-60 overflow-y-auto">
                    <div className="px-3 py-1 text-[9px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100 mb-1 flex items-center justify-between">
                        <span>Select Requesting Entity</span>
                        <span>{entities.length} Available</span>
                    </div>
                    {entities.map(ent => {
                        const isChosen = String(ent.id) === String(value);
                        const entityName = ent.entity_name || ent.name || ent.code;
                        return (
                            <button
                                key={ent.id}
                                type="button"
                                onClick={() => {
                                    onChange(String(ent.id));
                                    setIsOpen(false);
                                }}
                                className={`w-full px-3 py-2 flex items-center justify-between text-left transition-colors cursor-pointer ${
                                    isChosen
                                        ? 'bg-indigo-50/80 text-indigo-950 font-bold'
                                        : 'hover:bg-slate-50 text-gray-700 font-medium'
                                }`}
                            >
                                <div className="flex items-center gap-2 truncate">
                                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                        isChosen ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
                                    }`}>
                                        <Building size={12} />
                                    </div>
                                    <div className="truncate">
                                        <div className="truncate">{entityName}</div>
                                        {ent.code && ent.code !== entityName && (
                                            <div className="text-[10px] text-gray-400 font-mono">{ent.code}</div>
                                        )}
                                    </div>
                                </div>
                                {isChosen && (
                                    <Check size={14} className="text-indigo-600 shrink-0 ml-2" />
                                )}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

const toLocalISOString = (d) => {
    if (!d) return '';
    const date = new Date(d);
    if (isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const getInitialFormData = (entityId = '') => {
    const now = new Date();
    const freshStart = toLocalISOString(new Date(now.getTime() + 60000));
    const todayDate = freshStart ? freshStart.split('T')[0] : '';
    return {
        entityId: entityId || '',
        type: 'FX_SPOT',
        direction: 'Buy',
        valueDate: todayDate,
        allowAlternativeValueDate: false,
        amount: '',
        minTicketAmount: '',
        buyCurrency: 'USD',
        sellCurrency: 'EGP',
        settlementDateStart: todayDate,
        settlementDateEnd: '',
        maturityDateStart: '',
        maturityDateEnd: '',
        evalRate: '',
        windowStart: freshStart,
        windowDuration: '120',
        quotationBase: 'Execution',
        maxTolerancePercent: '0.05',
        tokenValidityHours: '24',
        internalNotes: '',
        commentsToBanks: '',
    };
};

const DRAFT_STORAGE_KEY_PREFIX = 'rfq_builder_draft_';
const getDraftStorageKey = () => {
    try {
        const user = getCurrentUser();
        const customerId = user?.customer_id || 'default';
        const userId = user?.id || 'anon';
        return `${DRAFT_STORAGE_KEY_PREFIX}${customerId}_${userId}`;
    } catch {
        return `${DRAFT_STORAGE_KEY_PREFIX}generic`;
    }
};

const getInitialPair = (valDate = '') => {
    const today = toLocalISOString(new Date()).split('T')[0];
    return {
        id: `pair-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        direction: 'Buy',
        buyCurrency: 'USD',
        sellCurrency: 'EGP',
        amount: '',
        minTicketAmount: '',
        valueDate: valDate || today,
        allowAlternativeValueDate: false,
        quotationBase: 'Execution',
        maxTolerancePercent: '0.05'
    };
};

export default function QuotationRequestDashboard() {
    const location = useLocation();
    const navigate = useNavigate();
    const queryParams = new URLSearchParams(location.search);
    const revisionRfqId = queryParams.get('revision_rfq_id') || queryParams.get('edit_rfq_id');
    const retradeRfqId = queryParams.get('retrade_rfq_id');
    const cloneRfqId = queryParams.get('clone_rfq_id');
    const isRetrade = Boolean(retradeRfqId);
    const isClone = Boolean(cloneRfqId);

    const [sourceRfq, setSourceRfq] = useState(null);
    const [loadingSource, setLoadingSource] = useState(false);
    const [userNotes, setUserNotes] = useState('');
    const prevTypeRef = useRef('FX_SPOT');
    const isPrefillingRef = useRef(false);

    const [entities, setEntities] = useState([]);
    const [entitiesLoading, setEntitiesLoading] = useState(true);
    const [banks, setBanks] = useState([]);
    const [selectedBanks, setSelectedBanks] = useState([]);
    const [includeCrossEntityBanks, setIncludeCrossEntityBanks] = useState(false);

    // Smart Cross-Entity Bank Partitioning
    const directBanks = React.useMemo(() => (banks || []).filter(b => !b.is_cross_entity), [banks]);
    const crossEntityBanks = React.useMemo(() => (banks || []).filter(b => b.is_cross_entity), [banks]);
    const manualEnabledBanks = React.useMemo(
        () => (banks || []).filter(b => b.allow_manual_recording || b.bank?.allow_manual_recording),
        [banks]
    );
    const [isManualDealMode, setIsManualDealMode] = useState(false);
    const [manualRatesByPair, setManualRatesByPair] = useState({});
    const [manualTbillRate, setManualTbillRate] = useState('');
    const [manualDealReference, setManualDealReference] = useState('');
    const displayedBanks = isManualDealMode
        ? manualEnabledBanks
        : (includeCrossEntityBanks ? banks : directBanks);

    // Automatically enable cross-entity toggle if any selected bank is cross-entity
    useEffect(() => {
        if (selectedBanks.some(sb => crossEntityBanks.some(cb => String(cb.bank_id) === String(sb.id)))) {
            setIncludeCrossEntityBanks(true);
        }
    }, [selectedBanks, crossEntityBanks]);

    const [isSelectingAll, setIsSelectingAll] = useState(false);
    const [recommendations, setRecommendations] = useState([]);
    const [bankAnalytics, setBankAnalytics] = useState({});
    const [evalRateDetails, setEvalRateDetails] = useState(null);
    const hasUserChangedEvalRateRef = useRef(false);
    const [formData, setFormData] = useState(() => getInitialFormData(''));
    // Guard: When customer has multiple legal entities and none is selected yet, require entity selection before showing banks
    const requiresEntitySelection = !entitiesLoading && entities.length > 1 && !formData.entityId;
    const [pairs, setPairs] = useState(() => [getInitialPair('')]);
    const [activePairIndex, setActivePairIndex] = useState(0);
    const [bankActivePairTab, setBankActivePairTab] = useState({});
    const [files, setFiles] = useState([]);
    const [existingDocs, setExistingDocs] = useState([]);
    const [releaseDocsToWinnerOnly, setReleaseDocsToWinnerOnly] = useState(false);
    const [fileLegMap, setFileLegMap] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [createdRfq, setCreatedRfq] = useState(null);
    const [copiedToken, setCopiedToken] = useState(null);
    const [legalAcknowledged, setLegalAcknowledged] = useState(false);

    // Auto-Save Draft State
    const [savedDraft, setSavedDraft] = useState(null);
    const [showDraftBanner, setShowDraftBanner] = useState(false);
    const [lastSavedTime, setLastSavedTime] = useState(null);
    const [expandedCosts, setExpandedCosts] = useState({});
    const [includeHistoricalTariffs, setIncludeHistoricalTariffs] = useState(false);
    const [isTrialSandbox, setIsTrialSandbox] = useState(false);
    const trialFormPrefilledRef = useRef(false);
    const trialBanksPrefilledRef = useRef(false);

    const handleReset = () => {
        if (location.search) {
            navigate('/end-user/quotations/active', { replace: true });
        }
        try {
            safeLocalStorage.removeItem(getDraftStorageKey());
        } catch (e) {}
        setSavedDraft(null);
        setShowDraftBanner(false);
        setLastSavedTime(null);
        setExpandedCosts({});
        setSourceRfq(null);
        setUserNotes('');
        isPrefillingRef.current = false;
        hasUserChangedEvalRateRef.current = false;
        const defaultEntityId = entities.length === 1 ? entities[0].id : '';
        const initialForm = getInitialFormData(defaultEntityId);
        setFormData(initialForm);
        setPairs([getInitialPair(initialForm.valueDate)]);
        setActivePairIndex(0);
        setBankActivePairTab({});
        setSelectedBanks([]);
        setFiles([]);
        setExistingDocs([]);
        setReleaseDocsToWinnerOnly(false);
        setFileLegMap({});
        setCreatedRfq(null);
        setLegalAcknowledged(false);
        setCopiedToken(null);
        setIsManualDealMode(false);
        setManualRatesByPair({});
        setManualTbillRate('');
        setManualDealReference('');
        toast.info('Quotation form reset to original state.');
    };

    // Auto-transition when created RFQ deal is resolved via global popup or external action
    useEffect(() => {
        const handleDealResolved = (e) => {
            if (createdRfq && (!e.detail?.rfqId || String(e.detail.rfqId) === String(createdRfq.rfq_id))) {
                navigate(`/end-user/quotations/results/${createdRfq.rfq_id}`);
            }
        };
        window.addEventListener('quotation-deal-resolved', handleDealResolved);
        return () => window.removeEventListener('quotation-deal-resolved', handleDealResolved);
    }, [createdRfq, navigate]);

    // Detect Guided Trial Sandbox strictly per-tenant (0% effect on commercial accounts)
    useEffect(() => {
        if (revisionRfqId || retradeRfqId || cloneRfqId) return;
        let cancelled = false;
        (async () => {
            try {
                const u = getCurrentUser();
                const cid = u?.customer_id;
                if (!cid) return;
                const probeKey = `grow_trial_mode_probe_v2_${cid}`;
                const cached = sessionStorage.getItem(probeKey);
                if (cached === 'true') {
                    if (!cancelled) setIsTrialSandbox(true);
                    return;
                }
                if (cached === 'false') return;
                const res = await apiClient.get('/trial-sandbox/status').catch(() => null);
                const active = Boolean(res?.data?.trial_mode === true);
                sessionStorage.setItem(probeKey, active ? 'true' : 'false');
                if (!cancelled && active) setIsTrialSandbox(true);
            } catch {}
        })();
        return () => { cancelled = true; };
    }, [revisionRfqId, retradeRfqId, cloneRfqId]);

    // Check for existing saved draft on initial page mount
    useEffect(() => {
        if (revisionRfqId || retradeRfqId) return;
        try {
            const raw = safeLocalStorage.getItem(getDraftStorageKey());
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && !parsed.isTrialSample && (parsed.formData || parsed.pairs?.length || parsed.selectedBanks?.length)) {
                    const ageDays = (Date.now() - (parsed.timestamp || 0)) / (1000 * 60 * 60 * 24);
                    if (ageDays <= 7) {
                        setSavedDraft(parsed);
                        setShowDraftBanner(true);
                        if (parsed.savedAtFormatted) {
                            setLastSavedTime(parsed.savedAtFormatted);
                        }
                    }
                }
            }
        } catch (e) {
            console.warn('Error reading saved RFQ draft:', e);
        }
    }, [revisionRfqId, retradeRfqId]);

    // Check if current form has user data worth saving
    const isFormDirty = Boolean(
        formData.amount ||
        pairs.some(p => p.amount && parseFloat(p.amount) > 0) ||
        pairs.length > 1 ||
        selectedBanks.length > 0 ||
        (formData.entityId && entities.length > 1) ||
        userNotes ||
        formData.internalNotes ||
        formData.commentsToBanks
    );

    // Auto-save debounced effect (800ms)
    useEffect(() => {
        if (revisionRfqId || retradeRfqId || createdRfq) return;
        if (!isFormDirty) return;

        const timer = setTimeout(() => {
            try {
                const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const isUntouchedTrialSample = Boolean(
                    isTrialSandbox && (formData.commentsToBanks || '').startsWith('[TRIAL SAMPLE]')
                );
                const draftData = {
                    timestamp: Date.now(),
                    savedAtFormatted: nowTime,
                    isTrialSample: isUntouchedTrialSample,
                    formData,
                    pairs,
                    selectedBanks,
                    includeCrossEntityBanks,
                    userNotes,
                    releaseDocsToWinnerOnly,
                    hasFilesAttached: files.length > 0
                };
                safeLocalStorage.setItem(getDraftStorageKey(), JSON.stringify(draftData));
                setLastSavedTime(nowTime);
            } catch (e) {
                console.warn('Failed to auto-save RFQ draft:', e);
            }
        }, 800);

        return () => clearTimeout(timer);
    }, [formData, pairs, selectedBanks, includeCrossEntityBanks, userNotes, releaseDocsToWinnerOnly, files.length, isFormDirty, revisionRfqId, retradeRfqId, createdRfq, isTrialSandbox]);

    const handleManualSaveDraft = () => {
        try {
            const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const draftData = {
                timestamp: Date.now(),
                savedAtFormatted: nowTime,
                formData,
                pairs,
                selectedBanks,
                includeCrossEntityBanks,
                userNotes,
                releaseDocsToWinnerOnly,
                hasFilesAttached: files.length > 0
            };
            safeLocalStorage.setItem(getDraftStorageKey(), JSON.stringify(draftData));
            setLastSavedTime(nowTime);
            setSavedDraft(draftData);
            toast.success('RFQ draft saved! You can safely navigate away and resume anytime.');
        } catch (e) {
            console.error('Failed to save draft:', e);
            toast.error('Could not save draft to local storage.');
        }
    };

    const handleRestoreDraft = () => {
        if (!savedDraft) return;
        try {
            if (savedDraft.formData) {
                const restoredForm = { ...savedDraft.formData };
                // Adjust windowStart if it is already in the past
                if (restoredForm.windowStart) {
                    const ws = new Date(restoredForm.windowStart);
                    if (ws.getTime() <= Date.now()) {
                        restoredForm.windowStart = toLocalISOString(new Date(Date.now() + 60000));
                    }
                }
                setFormData(restoredForm);
            }
            if (Array.isArray(savedDraft.pairs) && savedDraft.pairs.length > 0) {
                setPairs(savedDraft.pairs);
                setActivePairIndex(0);
            }
            if (Array.isArray(savedDraft.selectedBanks)) {
                setSelectedBanks(savedDraft.selectedBanks);
            }
            if (typeof savedDraft.includeCrossEntityBanks === 'boolean') {
                setIncludeCrossEntityBanks(savedDraft.includeCrossEntityBanks);
            }
            if (savedDraft.userNotes) {
                setUserNotes(savedDraft.userNotes);
            }
            if (typeof savedDraft.releaseDocsToWinnerOnly === 'boolean') {
                setReleaseDocsToWinnerOnly(savedDraft.releaseDocsToWinnerOnly);
            }
            setShowDraftBanner(false);
            if (savedDraft.hasFilesAttached) {
                toast.info('Draft restored. Please re-attach your supporting documents if needed.');
            } else {
                toast.success('RFQ draft restored successfully!');
            }
        } catch (err) {
            console.error('Error restoring draft:', err);
            toast.error('Failed to restore saved draft.');
        }
    };

    const handleDiscardDraft = () => {
        try {
            safeLocalStorage.removeItem(getDraftStorageKey());
        } catch (e) {}
        setSavedDraft(null);
        setShowDraftBanner(false);
        setLastSavedTime(null);
        toast.info('Draft discarded.');
    };

    const handleAddPair = () => {
        if (pairs.length >= MAX_PAIRS) {
            toast.warn(`A maximum of ${MAX_PAIRS} currency pairs can be quoted in a single session.`);
            return;
        }
        const invalidPair = pairs.find((p) => !p.amount || parseFloat(p.amount) <= 0);
        if (invalidPair) {
            const pIdx = pairs.indexOf(invalidPair) + 1;
            toast.warn(`Please enter a positive amount for Pair #${pIdx} (${invalidPair.buyCurrency || 'USD'}/${invalidPair.sellCurrency || 'EGP'}) before adding another pair.`);
            return;
        }
        const masterDate = formData.valueDate || (pairs[0] ? pairs[0].valueDate : '');
        const usedBuyCurrencies = new Set(pairs.map(p => p.buyCurrency));
        const candidateCurrencies = ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'CHF', 'CAD', 'JPY'];
        const nextCurr = candidateCurrencies.find(c => !usedBuyCurrencies.has(c)) || 'EUR';

        const newPair = {
            id: `pair-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            direction: 'Buy',
            buyCurrency: nextCurr,
            sellCurrency: 'EGP',
            amount: '',
            minTicketAmount: '',
            valueDate: masterDate,
            allowAlternativeValueDate: formData.allowAlternativeValueDate || false,
            quotationBase: formData.quotationBase || 'Execution',
            maxTolerancePercent: formData.maxTolerancePercent || '0.05'
        };

        setPairs(prev => [...prev, newPair]);
        setActivePairIndex(pairs.length);

        // Pre-populate bank pair configs for the new currency pair (preserving bank-level customizations when in 'Same for All' mode)
        setSelectedBanks(prev => prev.map(b => {
            const existingConfigs = { ...(b.pairConfigs || {}) };
            const inheritBankCustom = !b.customPairTariffs;
            const pBase = b.is_cross_entity
                ? 'Indicative'
                : ((inheritBankCustom && b._baseCustomized && b.quotationBase)
                    ? b.quotationBase
                    : (newPair.quotationBase || b.quotationBase || formData.quotationBase || 'Execution'));
            const pDate = (inheritBankCustom && b._dateCustomized && b.valueDate)
                ? b.valueDate
                : (newPair.valueDate || b.valueDate || formData.valueDate || '');
            const pAlt = (inheritBankCustom && b._altCustomized && b.allowAlternativeValueDate !== undefined)
                ? b.allowAlternativeValueDate
                : (newPair.allowAlternativeValueDate ?? b.allowAlternativeValueDate ?? false);
            const pDoc = b.is_cross_entity
                ? false
                : ((inheritBankCustom && b._docCustomized && b.isDocumentVisible !== undefined)
                    ? Boolean(b.isDocumentVisible)
                    : (pBase === 'Execution'));
            existingConfigs[newPair.id] = {
                costMin: b.costMin ?? 0,
                costPercent: b.costPercent ?? 0,
                costMax: b.costMax ?? 0,
                costFlat: b.costFlat ?? 0,
                quotationBase: pBase,
                valueDate: pDate,
                allowAlternativeValueDate: pAlt,
                isDocumentVisible: pDoc,
                _dateCustomized: Boolean(inheritBankCustom && b._dateCustomized),
                _baseCustomized: Boolean(inheritBankCustom && b._baseCustomized),
                _altCustomized: Boolean(inheritBankCustom && b._altCustomized),
                _docCustomized: Boolean(inheritBankCustom && b._docCustomized)
            };
            return { ...b, pairConfigs: existingConfigs };
        }));

        toast.info(`Added Pair #${pairs.length + 1} (${nextCurr}/EGP)`);
    };

    const handleRemovePair = (indexToRemove) => {
        if (pairs.length <= 1) {
            toast.warn('At least one currency pair is required.');
            return;
        }
        const removed = pairs[indexToRemove];
        setPairs(prev => prev.filter((_, idx) => idx !== indexToRemove));
        setActivePairIndex(prev => (prev >= indexToRemove && prev > 0 ? prev - 1 : 0));

        // Update document-to-leg attachments for existingDocs and fileLegMap
        setExistingDocs(prev => prev.map(d => {
            if (d.leg_index === indexToRemove) {
                return { ...d, leg_index: null, pair: null };
            }
            if (d.leg_index > indexToRemove) {
                return { ...d, leg_index: d.leg_index - 1 };
            }
            return d;
        }));

        setFileLegMap(prev => {
            const nextMap = {};
            Object.entries(prev).forEach(([key, meta]) => {
                if (!meta || meta.leg_index === null || meta.leg_index === undefined) {
                    nextMap[key] = meta;
                } else if (meta.leg_index === indexToRemove) {
                    nextMap[key] = { leg_index: null, pair: null };
                } else if (meta.leg_index > indexToRemove) {
                    nextMap[key] = { ...meta, leg_index: meta.leg_index - 1 };
                } else {
                    nextMap[key] = meta;
                }
            });
            return nextMap;
        });

        toast.info(`Removed ${removed.buyCurrency}/${removed.sellCurrency}`);
    };

    const updateActivePair = (field, value) => {
        setPairs(prev => {
            const next = [...prev];
            if (!next[activePairIndex]) return prev;
            next[activePairIndex] = { ...next[activePairIndex], [field]: value };
            return next;
        });

        if (field === 'buyCurrency' || field === 'sellCurrency') {
            const newBuy = field === 'buyCurrency' ? value : pairs[activePairIndex]?.buyCurrency;
            const newSell = field === 'sellCurrency' ? value : pairs[activePairIndex]?.sellCurrency;
            const newPairStr = `${newBuy || 'BUY'}/${newSell || 'SELL'}`;

            setExistingDocs(prev => prev.map(d => d.leg_index === activePairIndex ? { ...d, pair: newPairStr } : d));
            setFileLegMap(prev => {
                const nextMap = { ...prev };
                Object.keys(nextMap).forEach(k => {
                    if (nextMap[k]?.leg_index === activePairIndex) {
                        nextMap[k] = { ...nextMap[k], pair: newPairStr };
                    }
                });
                return nextMap;
            });
        }

        if (activePairIndex === 0) {
            setFormData(prev => ({
                ...prev,
                ...(field === 'buyCurrency' ? { buyCurrency: value } : {}),
                ...(field === 'sellCurrency' ? { sellCurrency: value } : {}),
                ...(field === 'amount' ? { amount: value } : {}),
                ...(field === 'minTicketAmount' ? { minTicketAmount: value } : {}),
                ...(field === 'valueDate' ? { valueDate: value } : {}),
                ...(field === 'direction' ? { direction: value } : {}),
                ...(field === 'quotationBase' ? { quotationBase: value } : {}),
                ...(field === 'maxTolerancePercent' ? { maxTolerancePercent: value } : {}),
                ...(field === 'allowAlternativeValueDate' ? { allowAlternativeValueDate: value } : {}),
            }));
        }

        // When pair's value date changes, cascade to that pair's uncustomized bank configs
        if (field === 'valueDate') {
            const curPairId = pairs[activePairIndex]?.id;
            setSelectedBanks(prev => prev.map(b => {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                if (curPairId && updatedConfigs[curPairId] && !updatedConfigs[curPairId]._dateCustomized) {
                    updatedConfigs[curPairId] = {
                        ...updatedConfigs[curPairId],
                        valueDate: value
                    };
                }
                const updatedBankDate = (activePairIndex === 0 && !b.customPairTariffs && !b._dateCustomized)
                    ? value
                    : b.valueDate;
                return {
                    ...b,
                    valueDate: updatedBankDate,
                    pairConfigs: updatedConfigs
                };
            }));
        }

        // When allowAlternativeValueDate is toggled on currency pair side,
        // cascade to that pair's uncustomized bank configs
        if (field === 'allowAlternativeValueDate') {
            const curPairId = pairs[activePairIndex]?.id;
            setSelectedBanks(prev => prev.map(b => {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                if (curPairId && updatedConfigs[curPairId] && !updatedConfigs[curPairId]._altCustomized) {
                    updatedConfigs[curPairId] = {
                        ...updatedConfigs[curPairId],
                        allowAlternativeValueDate: value
                    };
                }
                const updatedBankAlt = (activePairIndex === 0 && !b.customPairTariffs && !b._altCustomized)
                    ? value
                    : b.allowAlternativeValueDate;
                return {
                    ...b,
                    allowAlternativeValueDate: updatedBankAlt,
                    pairConfigs: updatedConfigs
                };
            }));
        }

        // When quotation base is toggled (e.g. from Execution to Indicative),
        // cascade base type to that pair's uncustomized bank configs
        if (field === 'quotationBase') {
            const curPairId = pairs[activePairIndex]?.id;
            setSelectedBanks(prev => prev.map(b => {
                if (b.is_cross_entity) {
                    return b; // Cross-entity banks are strictly locked to Indicative benchmark
                }
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                if (curPairId && updatedConfigs[curPairId] && !updatedConfigs[curPairId]._baseCustomized) {
                    updatedConfigs[curPairId] = {
                        ...updatedConfigs[curPairId],
                        quotationBase: value,
                        isDocumentVisible: updatedConfigs[curPairId]._docCustomized ? updatedConfigs[curPairId].isDocumentVisible : (value === 'Execution')
                    };
                }
                const shouldSyncBankBase = activePairIndex === 0 && !b.customPairTariffs && !b._baseCustomized;
                const updatedBankBase = shouldSyncBankBase ? value : b.quotationBase;
                const updatedBankDoc = shouldSyncBankBase
                    ? (b._docCustomized ? b.isDocumentVisible : (value === 'Execution'))
                    : b.isDocumentVisible;
                return {
                    ...b,
                    quotationBase: updatedBankBase,
                    isDocumentVisible: updatedBankDoc,
                    pairConfigs: updatedConfigs
                };
            }));
        }
    };

    const applyValueDateToAllPairs = (dateVal) => {
        const d = dateVal || formData.valueDate || pairs[activePairIndex]?.valueDate;
        if (!d) return;
        setPairs(prev => prev.map(p => ({ ...p, valueDate: d })));
        setFormData(prev => ({ ...prev, valueDate: d }));
        setSelectedBanks(prev => prev.map(b => {
            const existingConfigs = b.pairConfigs || {};
            const updatedConfigs = { ...existingConfigs };
            pairs.forEach(p => {
                if (updatedConfigs[p.id] && !updatedConfigs[p.id]._dateCustomized) {
                    updatedConfigs[p.id] = {
                        ...updatedConfigs[p.id],
                        valueDate: d
                    };
                }
            });
            return {
                ...b,
                valueDate: !b._dateCustomized ? d : b.valueDate,
                pairConfigs: updatedConfigs
            };
        }));
        toast.success(`Value Date (${formatDate(d)}) synced to all ${pairs.length} currency pair(s) and selected counterparties.`);
    };

    const toggleBankPairCustomization = (bankId, isCustomized) => {
        setSelectedBanks(prev => prev.map(b => {
            if (String(b.id) !== String(bankId) && String(b.bank_id) !== String(bankId)) return b;
            const existingPairConfigs = { ...(b.pairConfigs || {}) };
            if (isCustomized) {
                pairs.forEach(p => {
                    const pDate = (b._dateCustomized && b.valueDate) ? b.valueDate : (p.valueDate || b.valueDate || formData.valueDate || '');
                    const pBase = b.is_cross_entity ? 'Indicative' : ((b._baseCustomized && b.quotationBase) ? b.quotationBase : (p.quotationBase || b.quotationBase || formData.quotationBase || 'Execution'));
                    const pAlt = (b._altCustomized && b.allowAlternativeValueDate !== undefined) ? b.allowAlternativeValueDate : (p.allowAlternativeValueDate ?? b.allowAlternativeValueDate ?? false);
                    const pDoc = b.is_cross_entity ? false : (b._docCustomized && b.isDocumentVisible !== undefined ? b.isDocumentVisible : (pBase === 'Execution'));
                    if (!existingPairConfigs[p.id]) {
                        existingPairConfigs[p.id] = {
                            costMin: b.costMin ?? 0,
                            costPercent: b.costPercent ?? 0,
                            costMax: b.costMax ?? 0,
                            costFlat: b.costFlat ?? 0,
                            quotationBase: pBase,
                            valueDate: pDate,
                            allowAlternativeValueDate: pAlt,
                            isDocumentVisible: pDoc,
                            _dateCustomized: Boolean(b._dateCustomized),
                            _baseCustomized: Boolean(b._baseCustomized),
                            _altCustomized: Boolean(b._altCustomized),
                            _docCustomized: Boolean(b._docCustomized)
                        };
                    } else {
                        if (!existingPairConfigs[p.id]._dateCustomized) {
                            existingPairConfigs[p.id] = {
                                ...existingPairConfigs[p.id],
                                valueDate: pDate,
                                _dateCustomized: Boolean(b._dateCustomized)
                            };
                        }
                        if (!existingPairConfigs[p.id]._baseCustomized) {
                            existingPairConfigs[p.id] = {
                                ...existingPairConfigs[p.id],
                                quotationBase: pBase,
                                isDocumentVisible: existingPairConfigs[p.id]._docCustomized ? existingPairConfigs[p.id].isDocumentVisible : pDoc,
                                _baseCustomized: Boolean(b._baseCustomized)
                            };
                        }
                        if (!existingPairConfigs[p.id]._altCustomized) {
                            existingPairConfigs[p.id] = {
                                ...existingPairConfigs[p.id],
                                allowAlternativeValueDate: pAlt,
                                _altCustomized: Boolean(b._altCustomized)
                            };
                        }
                    }
                });
            }
            return {
                ...b,
                customPairTariffs: isCustomized,
                pairConfigs: existingPairConfigs
            };
        }));
    };

    const updateBankPairConfig = (bankId, pairId, field, value) => {
        setSelectedBanks(prev => prev.map(b => {
            if (String(b.id) !== String(bankId) && String(b.bank_id) !== String(bankId)) return b;
            const existingPairConfigs = b.pairConfigs || {};
            const currentPairConfig = existingPairConfigs[pairId] || {
                costMin: b.costMin,
                costPercent: b.costPercent,
                costMax: b.costMax,
                costFlat: b.costFlat,
                quotationBase: b.quotationBase,
                valueDate: b.valueDate,
                allowAlternativeValueDate: b.allowAlternativeValueDate,
                isDocumentVisible: b.isDocumentVisible
            };

            const isDateCustom = field === 'valueDate' ? Boolean(value) : currentPairConfig._dateCustomized;
            const isBaseCustom = field === 'quotationBase' ? true : currentPairConfig._baseCustomized;
            const isDocCustom = field === 'isDocumentVisible' ? true : currentPairConfig._docCustomized;
            const isAltCustom = field === 'allowAlternativeValueDate' ? true : currentPairConfig._altCustomized;

            return {
                ...b,
                pairConfigs: {
                    ...existingPairConfigs,
                    [pairId]: {
                        ...currentPairConfig,
                        [field]: value,
                        ...(field === 'valueDate' ? { _dateCustomized: isDateCustom } : {}),
                        ...(field === 'quotationBase' ? { _baseCustomized: isBaseCustom, isDocumentVisible: value === 'Execution', _docCustomized: false } : {}),
                        ...(field === 'isDocumentVisible' ? { _docCustomized: isDocCustom } : {}),
                        ...(field === 'allowAlternativeValueDate' ? { _altCustomized: isAltCustom } : {})
                    }
                }
            };
        }));
    };

    // Fetch accessible customer legal entities
    useEffect(() => {
        setEntitiesLoading(true);
        apiClient.get('/end-user/quotations/entities')
            .then(res => {
                const list = res.data || [];
                setEntities(list);
                if (list.length === 1 && !formData.entityId) {
                    setFormData(prev => ({ ...prev, entityId: list[0].id }));
                }
            })
            .catch(err => {
                console.warn("Could not fetch accessible entities:", err);
            })
            .finally(() => {
                setEntitiesLoading(false);
            });
    }, []);

    // Fetch CBE corridor evaluation benchmark rates (mid + customer margin)
    useEffect(() => {
        apiClient.get('/end-user/quotations/evaluation-rate')
            .then(res => {
                if (res.data) {
                    setEvalRateDetails(res.data);
                    if (!revisionRfqId && !retradeRfqId && !cloneRfqId) {
                        setFormData(prev => {
                            if (prev.evalRate || hasUserChangedEvalRateRef.current) return prev;
                            return { ...prev, evalRate: String(res.data.eval_rate) };
                        });
                    }
                }
            })
            .catch(err => {
                console.warn("Could not fetch quotation evaluation rate info:", err);
            });
    }, [revisionRfqId, retradeRfqId, cloneRfqId]);

    // Pre-fill T-Bill / Money Market RFQ when launched from Bank Reconciliation Idle-Cash Forecast
    useEffect(() => {
        if (revisionRfqId || retradeRfqId || cloneRfqId) return;
        const sp = new URLSearchParams(location.search);
        const pfType = (sp.get('prefill_type') || '').toUpperCase();
        const pfAmt = sp.get('prefill_amount');
        if (pfType === 'TBILL' && pfAmt) {
            const pfSettle = sp.get('prefill_settlement') || '';
            const pfMat = sp.get('prefill_maturity') || '';
            const pfCcy = sp.get('prefill_currency') || 'EGP';
            prevTypeRef.current = 'TBILL';
            setFormData(prev => ({
                ...prev,
                type: 'TBILL',
                amount: String(pfAmt),
                settlementDateStart: pfSettle || prev.settlementDateStart,
                maturityDateStart: pfMat || prev.maturityDateStart,
                internalNotes: `Auto-prefilled from Bank Reconciliation 30-Day Verified Excess Cash (${pfCcy} ${Number(pfAmt).toLocaleString()}).`,
            }));
            toast.info(`Pre-filled ${pfCcy} ${Number(pfAmt).toLocaleString()} T-Bill / Yield RFQ from verified idle cash forecast.`, {
                toastId: 'recon-idle-cash-prefill',
            });
        }
    }, [location.search, revisionRfqId, retradeRfqId, cloneRfqId]);

    // Pre-fill state when opening in Revision Mode, Re-Trade Mode, or Clone Mode
    useEffect(() => {
        const targetRfqId = revisionRfqId || retradeRfqId || cloneRfqId;
        if (!targetRfqId) return;

        setLoadingSource(true);
        isPrefillingRef.current = true;
        apiClient.get(`/end-user/quotations/${targetRfqId}/results`)
            .then(res => {
                const rfq = res.data?.rfq;
                const results = res.data?.results || [];
                if (!rfq) return;

                setSourceRfq(rfq);

                const now = new Date();
                const freshStart = toLocalISOString(new Date(now.getTime() + 60000));
                let preservedStart = freshStart;
                if (rfq.window_start) {
                    const parsedStart = new Date(rfq.window_start);
                    // Preserve original scheduled start time if in the future
                    if (!isNaN(parsedStart.getTime()) && parsedStart > now) {
                        preservedStart = toLocalISOString(parsedStart);
                    }
                }

                let durationSecs = '120';
                if (rfq.window_start && rfq.window_end) {
                    const diff = Math.round((new Date(rfq.window_end) - new Date(rfq.window_start)) / 1000);
                    if (diff > 0) durationSecs = String(diff);
                }

                prevTypeRef.current = rfq.type || 'FX_SPOT';

                const cleanD = (d) => d ? String(d).split('T')[0] : '';

                setFormData({
                    entityId: rfq.entity_id || '',
                    type: rfq.type || 'FX_SPOT',
                    direction: rfq.direction || 'Buy',
                    valueDate: cleanD(rfq.value_date),
                    allowAlternativeValueDate: rfq.allow_alternative_value_date || false,
                    amount: rfq.amount ? String(rfq.amount) : '',
                    minTicketAmount: rfq.min_ticket_amount ? String(rfq.min_ticket_amount) : '',
                    buyCurrency: rfq.buy_currency || 'USD',
                    sellCurrency: rfq.sell_currency || 'EGP',
                    settlementDateStart: cleanD(rfq.settlement_date_start),
                    settlementDateEnd: cleanD(rfq.settlement_date_end),
                    maturityDateStart: cleanD(rfq.maturity_date_start),
                    maturityDateEnd: cleanD(rfq.maturity_date_end),
                    evalRate: rfq.eval_rate !== null && rfq.eval_rate !== undefined 
                        ? String(rfq.eval_rate) 
                        : (evalRateDetails?.eval_rate ? String(evalRateDetails.eval_rate) : ''),
                    windowStart: preservedStart,
                    windowDuration: durationSecs,
                    quotationBase: rfq.quotation_base || 'Execution',
                    maxTolerancePercent: rfq.max_tolerance_percent !== null && rfq.max_tolerance_percent !== undefined ? String(rfq.max_tolerance_percent) : '0.05',
                    tokenValidityHours: rfq.token_validity_hours ? String(rfq.token_validity_hours) : '24',
                    internalNotes: rfq.internal_notes || '',
                    commentsToBanks: rfq.comments_to_banks || '',
                });

                // Multi-pair leg prefill
                const rfqLegs = res.data?.legs || rfq.legs || [];
                if (rfqLegs && rfqLegs.length > 0) {
                    setPairs(rfqLegs.map((l, idx) => ({
                        id: l.id || `pair-${idx + 1}`,
                        direction: l.direction || rfq.direction || 'Buy',
                        buyCurrency: l.buy_currency || 'USD',
                        sellCurrency: l.sell_currency || 'EGP',
                        amount: l.amount ? String(l.amount) : '',
                        minTicketAmount: l.min_ticket_amount ? String(l.min_ticket_amount) : '',
                        valueDate: cleanD(l.value_date) || cleanD(rfq.value_date) || '',
                        allowAlternativeValueDate: l.allow_alternative_value_date || false,
                        quotationBase: l.quotation_base || rfq.quotation_base || 'Execution',
                        maxTolerancePercent: l.max_tolerance_percent !== null && l.max_tolerance_percent !== undefined ? String(l.max_tolerance_percent) : '0.05'
                    })));
                } else if (rfq.type === 'FX_SPOT') {
                    setPairs([{
                        id: 'pair-1',
                        direction: rfq.direction || 'Buy',
                        buyCurrency: rfq.buy_currency || 'USD',
                        sellCurrency: rfq.sell_currency || 'EGP',
                        amount: rfq.amount ? String(rfq.amount) : '',
                        minTicketAmount: rfq.min_ticket_amount ? String(rfq.min_ticket_amount) : '',
                        valueDate: cleanD(rfq.value_date),
                        allowAlternativeValueDate: rfq.allow_alternative_value_date || false,
                        quotationBase: rfq.quotation_base || 'Execution',
                        maxTolerancePercent: rfq.max_tolerance_percent !== null && rfq.max_tolerance_percent !== undefined ? String(rfq.max_tolerance_percent) : '0.05'
                    }]);
                }
                setActivePairIndex(0);

                if (results && results.length > 0) {
                    const prefilledBanks = results.map(r => {
                        const bId = r.bank_id;
                        const pairConfigs = {};
                        let isBankCustomized = false;
                        const bankBase = r.quotation_base || rfq.quotation_base || 'Execution';
                        const bankDoc = r.is_document_visible !== false;
                        const bankDate = cleanD(r.assigned_value_date) || cleanD(rfq.value_date) || '';
                        const bankAlt = r.allow_alternative_value_date ?? rfq.allow_alternative_value_date ?? false;

                        if (rfqLegs && rfqLegs.length > 0) {
                            rfqLegs.forEach((leg, lIdx) => {
                                const legId = leg.id || `pair-${lIdx + 1}`;
                                const legRes = (leg.results || []).find(lr => String(lr.bank_id) === String(bId));
                                if (legRes) {
                                    const legBase = (legRes.is_invited === false || legRes.is_excluded)
                                        ? 'Invisible'
                                        : (legRes.quotation_base || leg.quotation_base || bankBase);
                                    const legValDate = cleanD(legRes.assigned_value_date) || cleanD(leg.value_date) || bankDate;
                                    const legAlt = legRes.allow_alternative_value_date !== undefined && legRes.allow_alternative_value_date !== null
                                        ? Boolean(legRes.allow_alternative_value_date)
                                        : Boolean(leg.allow_alternative_value_date ?? bankAlt);
                                    const legDoc = legRes.is_document_visible !== false;
                                    pairConfigs[legId] = {
                                        costMin: legRes.cost_min ?? r.cost_min ?? 0,
                                        costPercent: legRes.cost_percent ?? r.cost_percent ?? 0,
                                        costMax: legRes.cost_max ?? r.cost_max ?? 0,
                                        costFlat: legRes.cost_flat ?? r.cost_flat ?? 0,
                                        quotationBase: legBase,
                                        valueDate: legValDate,
                                        allowAlternativeValueDate: legAlt,
                                        isDocumentVisible: legDoc,
                                        _baseCustomized: Boolean(legBase !== (leg.quotation_base || rfq.quotation_base || 'Execution')),
                                        _dateCustomized: Boolean(legValDate && legValDate !== (cleanD(leg.value_date) || cleanD(rfq.value_date))),
                                        _altCustomized: Boolean(legAlt !== Boolean(leg.allow_alternative_value_date ?? rfq.allow_alternative_value_date)),
                                        _docCustomized: Boolean(legDoc !== (legBase === 'Execution'))
                                    };
                                    const legCostsDiffer = (
                                        (legRes.cost_min !== undefined && legRes.cost_min !== null && Number(legRes.cost_min) !== Number(r.cost_min ?? 0)) ||
                                        (legRes.cost_percent !== undefined && legRes.cost_percent !== null && Number(legRes.cost_percent) !== Number(r.cost_percent ?? 0)) ||
                                        (legRes.cost_max !== undefined && legRes.cost_max !== null && Number(legRes.cost_max) !== Number(r.cost_max ?? 0)) ||
                                        (legRes.cost_flat !== undefined && legRes.cost_flat !== null && Number(legRes.cost_flat) !== Number(r.cost_flat ?? 0))
                                    );
                                    if (
                                        legBase === 'Invisible' ||
                                        legBase !== bankBase ||
                                        legAlt !== bankAlt ||
                                        (legValDate && bankDate && legValDate !== bankDate) ||
                                        (legValDate && cleanD(leg.value_date) && legValDate !== cleanD(leg.value_date)) ||
                                        legDoc !== bankDoc ||
                                        legCostsDiffer
                                    ) {
                                        isBankCustomized = true;
                                    }
                                } else {
                                    pairConfigs[legId] = {
                                        costMin: r.cost_min ?? 0,
                                        costPercent: r.cost_percent ?? 0,
                                        costMax: r.cost_max ?? 0,
                                        costFlat: r.cost_flat ?? 0,
                                        quotationBase: bankBase,
                                        valueDate: bankDate,
                                        allowAlternativeValueDate: bankAlt,
                                        isDocumentVisible: bankDoc,
                                        _baseCustomized: false,
                                        _dateCustomized: false,
                                        _altCustomized: false,
                                        _docCustomized: false
                                    };
                                }
                            });
                        }

                        return {
                            id: r.bank_id,
                            name: r.bank_name || `Bank ${r.bank_id}`,
                            costMin: r.cost_min ?? 0,
                            costPercent: r.cost_percent ?? 0,
                            costMax: r.cost_max ?? 0,
                            costFlat: r.cost_flat ?? 0,
                            quotationBase: bankBase,
                            isDocumentVisible: bankDoc,
                            valueDate: bankDate,
                            allowAlternativeValueDate: bankAlt,
                            customPairTariffs: isBankCustomized,
                            pairConfigs: Object.keys(pairConfigs).length > 0 ? pairConfigs : undefined,
                            _baseCustomized: Boolean(r.quotation_base && r.quotation_base !== rfq.quotation_base),
                            _dateCustomized: Boolean(r.assigned_value_date && cleanD(r.assigned_value_date) !== cleanD(rfq.value_date)),
                            _altCustomized: r.allow_alternative_value_date !== undefined && r.allow_alternative_value_date !== null && r.allow_alternative_value_date !== rfq.allow_alternative_value_date
                        };
                    });
                    setSelectedBanks(prefilledBanks);
                }

                if (rfq.document_path) {
                    try {
                        const parsed = JSON.parse(rfq.document_path);
                        const rawDocs = (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
                            ? (Array.isArray(parsed.documents) ? parsed.documents : [])
                            : (Array.isArray(parsed) ? parsed : [{ name: 'Attached Document', path: rfq.document_path }]);

                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            setReleaseDocsToWinnerOnly(Boolean(parsed.release_to_winner_only));
                        } else if (Array.isArray(parsed)) {
                            setReleaseDocsToWinnerOnly(parsed.some(d => d.release_to_winner_only));
                        }

                        const loadedDocs = rawDocs.map(d => {
                            let legIdx = d.leg_index;
                            let legPair = d.pair;
                            if (rfqLegs && rfqLegs.length > 0) {
                                if (legPair) {
                                    const matchIdx = rfqLegs.findIndex(l => `${l.buy_currency || 'BUY'}/${l.sell_currency || 'SELL'}`.toUpperCase() === legPair.toUpperCase());
                                    if (matchIdx !== -1) {
                                        legIdx = matchIdx;
                                    }
                                } else if (legIdx !== null && legIdx !== undefined && rfqLegs[legIdx]) {
                                    legPair = `${rfqLegs[legIdx].buy_currency || 'BUY'}/${rfqLegs[legIdx].sell_currency || 'SELL'}`;
                                }
                            }
                            const isInternal = Boolean(d.is_internal_only || d.scope === 'INTERNAL_ONLY');
                            let docScope = d.scope;
                            if (!docScope) {
                                docScope = isInternal ? 'INTERNAL_ONLY' : (legIdx !== null && legIdx !== undefined ? 'SPECIFIC_LEG' : 'ALL_PAIRS');
                            }
                            let docTiming = d.release_timing;
                            if (!docTiming && !isInternal) {
                                docTiming = (d.release_to_winner_only || Boolean(parsed?.release_to_winner_only)) ? 'WINNER_ONLY' : 'BIDDING';
                            }
                            return {
                                ...d,
                                scope: docScope,
                                release_timing: isInternal ? null : docTiming,
                                is_internal_only: isInternal,
                                leg_index: isInternal ? null : (legIdx !== undefined ? legIdx : null),
                                pair: isInternal ? null : (legPair || null)
                            };
                        });
                        setExistingDocs(loadedDocs);
                    } catch {
                        const docsArr = rfq.document_path.split(',').map(p => ({ name: p.trim(), path: p.trim(), leg_index: null, pair: null }));
                        setExistingDocs(docsArr);
                    }
                } else {
                    setExistingDocs([]);
                    setReleaseDocsToWinnerOnly(false);
                }
            })
            .catch(err => {
                console.error("Failed to load source quotation:", err);
                toast.error("Could not load quotation details.");
            })
            .finally(() => {
                setLoadingSource(false);
                setTimeout(() => { isPrefillingRef.current = false; }, 300);
            });
    }, [revisionRfqId, retradeRfqId, cloneRfqId]);

    useEffect(() => {
        // Wait until legal entities are loaded from the backend
        if (entitiesLoading) return;

        // If customer has multiple entities and user hasn't selected one yet, do not fetch or display banks
        if (entities.length > 1 && !formData.entityId) {
            setBanks([]);
            return;
        }

        // Fetch banks configured for this customer, dynamically filtering by trade type and selected legal entity
        // Strictly exclude counterparties whose dealer contacts are all still pending handshake
        let url = `/end-user/quotations/banks?trade_type=${formData.type}&exclude_all_pending=true`;
        if (formData.entityId) {
            url += `&entity_id=${formData.entityId}`;
        }
        apiClient.get(url)
            .then(res => {
                const activeBanks = (res.data || []).filter(b => !b.all_contacts_pending && b.has_active_contacts !== false);
                setBanks(activeBanks);
            })
            .catch(err => console.error("Error fetching banks", err));

        // Clear previously selected banks only when trade type changes manually, not during prefilling
        if (!isPrefillingRef.current && prevTypeRef.current !== formData.type) {
            setSelectedBanks([]);
            prevTypeRef.current = formData.type;
        }
    }, [formData.type, formData.entityId, entitiesLoading, entities.length]);

    // Guided Trial Sandbox: Pre-fill ready-to-launch 2-pair FX Spot package + main Legal Entity + 3 Relationship Banks
    useEffect(() => {
        if (!isTrialSandbox || entitiesLoading || entities.length === 0) return;
        if (revisionRfqId || retradeRfqId || cloneRfqId || trialFormPrefilledRef.current) return;

        trialFormPrefilledRef.current = true;
        const nowIso = toLocalISOString(new Date());
        const todayDate = nowIso ? nowIso.split('T')[0] : '';
        const tbillMaturity = toLocalISOString(new Date(Date.now() + 91 * 86400000)).split('T')[0];

        const trialPair1 = {
            id: 'trial-pair-usd',
            direction: 'Buy',
            buyCurrency: 'USD',
            sellCurrency: 'EGP',
            amount: '250000',
            minTicketAmount: '',
            valueDate: todayDate,
            allowAlternativeValueDate: false,
            quotationBase: 'Execution',
            maxTolerancePercent: '0.05',
        };
        const trialPair2 = {
            id: 'trial-pair-eur',
            direction: 'Buy',
            buyCurrency: 'EUR',
            sellCurrency: 'EGP',
            amount: '100000',
            minTicketAmount: '',
            valueDate: todayDate,
            allowAlternativeValueDate: false,
            quotationBase: 'Execution',
            maxTolerancePercent: '0.05',
        };

        setFormData(prev => ({
            ...prev,
            entityId: prev.entityId || String(entities[0].id),
            valueDate: todayDate,
            settlementDateStart: todayDate,
            maturityDateStart: tbillMaturity,
            amount: prev.amount || '10000000',
            windowStart: nowIso,
            windowDuration: '3600',
            commentsToBanks:
                prev.commentsToBanks ||
                '[TRIAL SAMPLE] Spot FX cover for equipment & import invoice settlement',
        }));
        setPairs([trialPair1, trialPair2]);
        setActivePairIndex(0);
    }, [isTrialSandbox, entitiesLoading, entities, revisionRfqId, retradeRfqId, cloneRfqId]);

    useEffect(() => {
        if (!isTrialSandbox || !trialFormPrefilledRef.current || trialBanksPrefilledRef.current) return;
        if (revisionRfqId || retradeRfqId || cloneRfqId) return;
        if (!directBanks || directBanks.length === 0) return;

        trialBanksPrefilledRef.current = true;
        if (selectedBanks.length > 0) return;

        const curDate = formData.valueDate || toLocalISOString(new Date()).split('T')[0];
        const preselected = directBanks.map(bank => {
            const initialPairConfigs = {};
            pairs.forEach(p => {
                initialPairConfigs[p.id] = {
                    costMin: 0,
                    costPercent: 0,
                    costMax: 0,
                    costFlat: 0,
                    quotationBase: p.quotationBase || 'Execution',
                    isDocumentVisible: true,
                    valueDate: p.valueDate || curDate,
                    allowAlternativeValueDate: false,
                    _baseCustomized: false,
                    _altCustomized: false,
                    _dateCustomized: false,
                    _docCustomized: false,
                };
            });
            return {
                id: bank.bank_id,
                name: bank.bank?.name || `Bank ${bank.bank_id}`,
                emails: bank.emails,
                contacts: bank.contacts || [],
                costMin: 0,
                costPercent: 0,
                costMax: 0,
                costFlat: 0,
                quotationBase: 'Execution',
                isDocumentVisible: true,
                valueDate: curDate,
                allowAlternativeValueDate: false,
                _baseCustomized: false,
                _altCustomized: false,
                _dateCustomized: false,
                _docCustomized: false,
                is_cross_entity: false,
                pairConfigs: initialPairConfigs,
            };
        });
        setSelectedBanks(preselected);
    }, [isTrialSandbox, directBanks, pairs, formData.valueDate, selectedBanks.length, revisionRfqId, retradeRfqId, cloneRfqId]);

    const activePair = pairs[activePairIndex] || pairs[0] || {};

    // Mind-Reader: Fetch counterparty recommendations based on asset type, active currency pair, ticket amount, and multi-leg package
    useEffect(() => {
        if (entitiesLoading || (entities.length > 1 && !formData.entityId)) {
            setRecommendations([]);
            setBankAnalytics({});
            return;
        }

        const curAmount = activePair?.amount || formData.amount;
        const curBase = activePair?.quotationBase || formData.quotationBase || 'Execution';
        const curBuy = activePair?.buyCurrency || formData.buyCurrency;
        const curSell = activePair?.sellCurrency || formData.sellCurrency;
        const allPairs = pairs.map(p => `${p.buyCurrency || ''}/${p.sellCurrency || ''}`).filter(p => p !== '/').join(',');

        apiClient.get('/end-user/quotations/recommendations', {
            params: {
                trade_type: formData.type,
                buy_currency: formData.type === 'FX_SPOT' ? curBuy : undefined,
                sell_currency: formData.type === 'FX_SPOT' ? curSell : undefined,
                amount: curAmount ? parseFloat(curAmount) : undefined,
                quotation_base: curBase,
                currency_pairs: allPairs || undefined
            }
        })
        .then(res => {
            setRecommendations(res.data?.recommendations || []);
            setBankAnalytics(res.data?.all_bank_analytics || {});
        })
        .catch(err => {
            console.error("Failed to load recommendations", err);
            setRecommendations([]);
            setBankAnalytics({});
        });
    }, [formData.type, formData.buyCurrency, formData.sellCurrency, activePair?.buyCurrency, activePair?.sellCurrency, activePair?.amount, activePair?.quotationBase, pairs, formData.entityId, entitiesLoading, entities.length]);

    const todayStr = toLocalISOString(new Date()).split('T')[0];
    const nowLocalIso = toLocalISOString(new Date());
    const pairConflict = findDuplicatePairConflict(pairs);
    const bankConflict = findBankLegConflict(selectedBanks, pairs, formData);

    // Value Date (Settlement Date) is the primary anchor set by Treasury.
    // The Quotation Window (bidding window) must occur on or before the Value Date (window <= valueDate).
    const targetValueDate = formData.type === 'TBILL' 
        ? formData.settlementDateStart 
        : (pairs.length > 0 ? pairs.map(p => p.valueDate).filter(Boolean).sort()[0] || formData.valueDate : formData.valueDate);

    const maxWindowDateTime = targetValueDate ? `${targetValueDate}T23:59` : undefined;
    const windowStartDate = formData.windowStart ? formData.windowStart.split('T')[0] : '';

    const hasInvalidPairValueDate = formData.type === 'FX_SPOT' && pairs.some(p => {
        return p.valueDate && windowStartDate && p.valueDate < windowStartDate;
    });

    const hasInvalidBankValueDate = formData.type === 'FX_SPOT' && selectedBanks.some(b => {
        if (b.customPairTariffs && b.pairConfigs) {
            return Object.values(b.pairConfigs).some(cfg => cfg.valueDate && windowStartDate && cfg.valueDate < windowStartDate);
        }
        const bDate = b.valueDate || formData.valueDate;
        return bDate && windowStartDate && bDate < windowStartDate;
    });

    const hasInvalidWindowDate = Boolean(
        targetValueDate && windowStartDate && windowStartDate > targetValueDate
    );
    const hasDateDiscrepancy = hasInvalidPairValueDate || hasInvalidBankValueDate || hasInvalidWindowDate;
    const hasUnsyncedBankDates = formData.type === 'FX_SPOT' && 
        selectedBanks.length > 0 && 
        Boolean(formData.valueDate) && 
        selectedBanks.some(b => b.valueDate && b.valueDate !== formData.valueDate);

    const handleApplySmartSelection = async () => {
        if (!recommendations || recommendations.length === 0 || !banks || banks.length === 0) return;
        
        const banksToSelect = [];
        for (const rec of recommendations) {
            const matchedBank = banks.find(b => b.bank_id === rec.bank_id);
            if (matchedBank && !banksToSelect.find(b => b.id === matchedBank.bank_id)) {
                const base = formData.quotationBase || 'Execution';
                let costData = { cost_min: 0, cost_percent: 0, cost_max: 0, cost_flat: 0 };
                if (includeHistoricalTariffs) {
                    try {
                        const costRes = await apiClient.get(`/end-user/quotations/banks/latest-costs?bank_id=${matchedBank.bank_id}`);
                        if (costRes.data) {
                            costData = costRes.data;
                        }
                    } catch (e) {}
                }

                const effectiveInitialDate = formData.valueDate || todayStr;
                banksToSelect.push({
                    id: matchedBank.bank_id,
                    name: matchedBank.bank?.name || `Bank ${matchedBank.bank_id}`,
                    costMin: costData.cost_min || 0,
                    costPercent: costData.cost_percent || 0,
                    costMax: costData.cost_max || 0,
                    costFlat: costData.cost_flat || 0,
                    quotationBase: base,
                    isDocumentVisible: base === 'Execution',
                    valueDate: effectiveInitialDate,
                    allowAlternativeValueDate: formData.allowAlternativeValueDate || false
                });
            }
        }
        if (banksToSelect.length > 0) {
            setSelectedBanks(banksToSelect);
        }
    };

    const handleSelectAllBanks = async () => {
        if (!banks || banks.length === 0 || isSelectingAll) return;
        setIsSelectingAll(true);
        try {
            const curPairBase = pairs[activePairIndex]?.quotationBase || formData.quotationBase || 'Execution';
            const curPairDate = pairs[activePairIndex]?.valueDate || formData.valueDate || todayStr;
            const curPairAlt = pairs[activePairIndex]?.allowAlternativeValueDate ?? (formData.allowAlternativeValueDate || false);

            const unselectedBanks = displayedBanks.filter(b => !selectedBanks.some(sb => String(sb.id) === String(b.bank_id)));

            const newBankEntries = unselectedBanks.map(bank => {
                const isCross = Boolean(bank.is_cross_entity);
                const bankBase = isCross ? 'Indicative' : curPairBase;
                const initialPairConfigs = {};
                pairs.forEach(p => {
                    const pBase = isCross ? 'Indicative' : (p.quotationBase || curPairBase);
                    const pDate = p.valueDate || curPairDate;
                    const pAlt = p.allowAlternativeValueDate ?? curPairAlt;
                    initialPairConfigs[p.id] = {
                        costMin: 0,
                        costPercent: 0,
                        costMax: 0,
                        costFlat: 0,
                        quotationBase: pBase,
                        isDocumentVisible: isCross ? false : (pBase === 'Execution'),
                        valueDate: pDate,
                        allowAlternativeValueDate: pAlt,
                        _baseCustomized: false,
                        _altCustomized: false,
                        _dateCustomized: false,
                        _docCustomized: false
                    };
                });

                return {
                    id: bank.bank_id,
                    name: bank.bank?.name || `Bank ${bank.bank_id}`,
                    emails: bank.emails,
                    contacts: bank.contacts || [],
                    costMin: 0,
                    costPercent: 0,
                    costMax: 0,
                    costFlat: 0,
                    quotationBase: bankBase,
                    isDocumentVisible: isCross ? false : (bankBase === 'Execution'),
                    valueDate: curPairDate,
                    allowAlternativeValueDate: curPairAlt,
                    _baseCustomized: false,
                    _altCustomized: false,
                    _dateCustomized: false,
                    _docCustomized: false,
                    is_cross_entity: isCross,
                    pairConfigs: initialPairConfigs
                };
            });

            setSelectedBanks(prev => {
                const existingIds = new Set(prev.map(b => String(b.id)));
                const additions = newBankEntries.filter(b => !existingIds.has(String(b.id)));
                return [...prev, ...additions];
            });
        } finally {
            setIsSelectingAll(false);
        }
    };

    const handleDeselectAllBanks = () => {
        setSelectedBanks([]);
    };

    const handleBankToggle = (bank) => {
        const bankId = bank.bank_id;
        const exists = selectedBanks.some(b => String(b.id) === String(bankId));
        if (exists) {
            setSelectedBanks(prev => prev.filter(b => String(b.id) !== String(bankId)));
        } else {
            const isCross = Boolean(bank.is_cross_entity);
            const curPairBase = isCross ? 'Indicative' : (pairs[activePairIndex]?.quotationBase || formData.quotationBase || 'Execution');
            const curPairDate = pairs[activePairIndex]?.valueDate || formData.valueDate || todayStr;
            const curPairAlt = pairs[activePairIndex]?.allowAlternativeValueDate ?? (formData.allowAlternativeValueDate || false);
            const initialPairConfigs = {};
            pairs.forEach(p => {
                const pBase = isCross ? 'Indicative' : (p.quotationBase || curPairBase);
                const pDate = p.valueDate || curPairDate;
                const pAlt = p.allowAlternativeValueDate ?? curPairAlt;
                initialPairConfigs[p.id] = {
                    costMin: 0,
                    costPercent: 0,
                    costMax: 0,
                    costFlat: 0,
                    quotationBase: pBase,
                    isDocumentVisible: isCross ? false : (pBase === 'Execution'),
                    valueDate: pDate,
                    allowAlternativeValueDate: pAlt,
                    _baseCustomized: false,
                    _altCustomized: false,
                    _dateCustomized: false,
                    _docCustomized: false
                };
            });

            const newBankEntry = { 
                id: bank.bank_id, 
                name: bank.bank?.name || `Bank ${bank.bank_id}`, 
                emails: bank.emails, 
                contacts: bank.contacts || [],
                allow_manual_recording: Boolean(bank.allow_manual_recording || bank.bank?.allow_manual_recording),
                costMin: 0, 
                costPercent: 0, 
                costMax: 0, 
                costFlat: 0,
                quotationBase: isManualDealMode ? 'Execution' : curPairBase,
                isDocumentVisible: isCross ? false : (curPairBase === 'Execution'),
                valueDate: curPairDate,
                allowAlternativeValueDate: curPairAlt,
                _baseCustomized: false,
                _altCustomized: false,
                _dateCustomized: false,
                _docCustomized: false,
                is_cross_entity: isCross,
                pairConfigs: initialPairConfigs
            };

            if (isManualDealMode) {
                setSelectedBanks([newBankEntry]);
            } else {
                setSelectedBanks(prev => [
                    ...prev.filter(b => String(b.id) !== String(bankId)), 
                    newBankEntry
                ]);
            }
        }
    };

    const handleRetrieveLastCosts = async (bankId, pairId = null) => {
        try {
            const res = await apiClient.get(`/end-user/quotations/banks/latest-costs?bank_id=${bankId}`);
            if (res.data) {
                const fetched = {
                    costMin: res.data.cost_min ?? 0,
                    costPercent: res.data.cost_percent ?? 0,
                    costMax: res.data.cost_max ?? 0,
                    costFlat: res.data.cost_flat ?? 0
                };
                const costKey = pairId ? `${bankId}_${pairId}` : String(bankId);
                setExpandedCosts(prev => ({ ...prev, [costKey]: true }));

                if (pairId) {
                    updateBankPairConfig(bankId, pairId, 'costMin', fetched.costMin);
                    updateBankPairConfig(bankId, pairId, 'costPercent', fetched.costPercent);
                    updateBankPairConfig(bankId, pairId, 'costMax', fetched.costMax);
                    updateBankPairConfig(bankId, pairId, 'costFlat', fetched.costFlat);
                } else {
                    updateBankCost(bankId, 'costMin', fetched.costMin);
                    updateBankCost(bankId, 'costPercent', fetched.costPercent);
                    updateBankCost(bankId, 'costMax', fetched.costMax);
                    updateBankCost(bankId, 'costFlat', fetched.costFlat);
                }

                const feeParts = [];
                if (fetched.costPercent) feeParts.push(`${fetched.costPercent}%`);
                if (fetched.costFlat) feeParts.push(`Flat ${fetched.costFlat}`);
                if (fetched.costMin) feeParts.push(`Min ${fetched.costMin}`);
                if (fetched.costMax) feeParts.push(`Max ${fetched.costMax}`);
                const feeText = feeParts.length > 0 ? feeParts.join(', ') : '0 fees';
                toast.success(`Retrieved last recorded costs: ${feeText}`);
            } else {
                toast.info('No prior recorded tariff costs found for this bank.');
            }
        } catch (err) {
            console.warn('Failed to retrieve latest bank costs', err);
            toast.error('Could not retrieve historical costs.');
        }
    };

    const handleClearCosts = (bankId, pairId = null, costKey = null) => {
        const key = costKey || (pairId ? `${bankId}_${pairId}` : String(bankId));
        setExpandedCosts(prev => ({ ...prev, [key]: false }));
        if (pairId) {
            updateBankPairConfig(bankId, pairId, 'costMin', 0);
            updateBankPairConfig(bankId, pairId, 'costPercent', 0);
            updateBankPairConfig(bankId, pairId, 'costMax', 0);
            updateBankPairConfig(bankId, pairId, 'costFlat', 0);
        } else {
            updateBankCost(bankId, 'costMin', 0);
            updateBankCost(bankId, 'costPercent', 0);
            updateBankCost(bankId, 'costMax', 0);
            updateBankCost(bankId, 'costFlat', 0);
        }
    };

    const handleMasterValueDateChange = (newVal) => {
        setFormData(prev => {
            const next = { ...prev, valueDate: newVal };
            // If quotation window is currently scheduled after this value date, clamp it to this value date
            if (newVal && prev.windowStart) {
                const currentWinDate = prev.windowStart.split('T')[0];
                if (currentWinDate > newVal) {
                    const timePart = prev.windowStart.split('T')[1] || '10:00';
                    next.windowStart = `${newVal}T${timePart}`;
                    toast.info(`Quotation window adjusted to ${formatDate(newVal)}: bidding must take place on or before Value Date.`);
                }
            }
            return next;
        });

        if (newVal) {
            setSelectedBanks(prev => prev.map(b => {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                pairs.forEach(p => {
                    if (updatedConfigs[p.id] && !updatedConfigs[p.id]._dateCustomized) {
                        updatedConfigs[p.id] = {
                            ...updatedConfigs[p.id],
                            valueDate: newVal
                        };
                    }
                });
                if (b._dateCustomized) {
                    return { ...b, pairConfigs: updatedConfigs };
                }
                if (!b.valueDate || b.valueDate === formData.valueDate || (windowStartDate && b.valueDate < windowStartDate)) {
                    return { ...b, valueDate: newVal, pairConfigs: updatedConfigs };
                }
                return { ...b, pairConfigs: updatedConfigs };
            }));
        }
    };

    const handleTbillSettlementChange = (newSettlement) => {
        setFormData(prev => {
            const next = { ...prev, settlementDateStart: newSettlement };
            if (newSettlement && prev.windowStart) {
                const currentWinDate = prev.windowStart.split('T')[0];
                if (currentWinDate > newSettlement) {
                    const timePart = prev.windowStart.split('T')[1] || '10:00';
                    next.windowStart = `${newSettlement}T${timePart}`;
                    toast.info(`Quotation window adjusted to ${formatDate(newSettlement)}: bidding must take place on or before Settlement Date.`);
                }
            }
            return next;
        });
    };

    const handleWindowStartChange = (newStart) => {
        const newStartDate = newStart ? newStart.split('T')[0] : '';
        const limitDate = formData.type === 'TBILL' ? formData.settlementDateStart : formData.valueDate;

        if (limitDate && newStartDate && newStartDate > limitDate) {
            toast.error(`Quotation window cannot be scheduled after Value Date (${formatDate(limitDate)}). Bidding must occur on or before settlement.`);
            const timePart = newStart.split('T')[1] || '10:00';
            setFormData(prev => ({ ...prev, windowStart: `${limitDate}T${timePart}` }));
            return;
        }

        setFormData(prev => ({ ...prev, windowStart: newStart }));

        if (newStartDate) {
            setSelectedBanks(prev => prev.map(b => {
                if (b.valueDate && b.valueDate < newStartDate) {
                    return { ...b, valueDate: newStartDate };
                }
                return b;
            }));
        }
    };

    const applyValueDateToAllBanks = () => {
        if (!formData.valueDate) {
            toast.info("Please set a master value date first.");
            return;
        }
        const masterDate = formData.valueDate;
        setSelectedBanks(prev => prev.map(b => {
            const existingConfigs = b.pairConfigs || {};
            const updatedConfigs = { ...existingConfigs };
            pairs.forEach(p => {
                if (updatedConfigs[p.id]) {
                    updatedConfigs[p.id] = {
                        ...updatedConfigs[p.id],
                        valueDate: masterDate,
                        _dateCustomized: false
                    };
                }
            });
            return {
                ...b,
                valueDate: masterDate,
                _dateCustomized: false,
                pairConfigs: updatedConfigs
            };
        }));
        toast.success(`Value Date (${formatDate(masterDate)}) synced to all ${selectedBanks.length} selected banks.`);
    };

    const toggleMasterAlternativeValueDate = (enabled) => {
        setFormData(prev => ({ ...prev, allowAlternativeValueDate: enabled }));
        setSelectedBanks(prev => prev.map(b => {
            if (b._altCustomized) return b;
            return { ...b, allowAlternativeValueDate: enabled };
        }));
    };

    const handleApplyCbeBenchmarkRate = () => {
        if (evalRateDetails?.eval_rate) {
            hasUserChangedEvalRateRef.current = false;
            setFormData(prev => ({ ...prev, evalRate: String(evalRateDetails.eval_rate) }));
            toast.info(`Pre-filled Evaluation Rate: ${evalRateDetails.eval_rate}% (CBE Mid ${evalRateDetails.cbe_mid}% + Margin ${evalRateDetails.margin}%)`);
        }
    };

    const toggleAllAlternativeValueDate = (enabled) => {
        setFormData(prev => ({ ...prev, allowAlternativeValueDate: enabled }));
        setSelectedBanks(prev => prev.map(b => {
            const existingConfigs = b.pairConfigs || {};
            const updatedConfigs = { ...existingConfigs };
            pairs.forEach(p => {
                if (updatedConfigs[p.id]) {
                    updatedConfigs[p.id] = {
                        ...updatedConfigs[p.id],
                        allowAlternativeValueDate: enabled,
                        _altCustomized: false
                    };
                }
            });
            return {
                ...b,
                allowAlternativeValueDate: enabled,
                _altCustomized: false,
                pairConfigs: updatedConfigs
            };
        }));
        toast.info(`${enabled ? 'Enabled' : 'Disabled'} alternative value date proposals for all selected banks.`);
    };

    const updateBankCost = (bankId, field, value) => {
        setSelectedBanks(prev => prev.map(b => {
            if (String(b.id) !== String(bankId) && String(b.bank_id) !== String(bankId)) return b;
            if (field === 'quotationBase') {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                pairs.forEach(p => {
                    if (updatedConfigs[p.id]) {
                        updatedConfigs[p.id] = {
                            ...updatedConfigs[p.id],
                            quotationBase: value,
                            isDocumentVisible: value === 'Execution',
                            _baseCustomized: true,
                            _docCustomized: false
                        };
                    }
                });
                return {
                    ...b,
                    quotationBase: value,
                    isDocumentVisible: value === 'Execution',
                    _baseCustomized: true,
                    _docCustomized: false,
                    pairConfigs: updatedConfigs
                };
            }
            if (field === 'isDocumentVisible') {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                pairs.forEach(p => {
                    if (updatedConfigs[p.id]) {
                        updatedConfigs[p.id] = {
                            ...updatedConfigs[p.id],
                            isDocumentVisible: value,
                            _docCustomized: true
                        };
                    }
                });
                return {
                    ...b,
                    isDocumentVisible: value,
                    _docCustomized: true,
                    pairConfigs: updatedConfigs
                };
            }
            if (field === 'valueDate') {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                pairs.forEach(p => {
                    if (updatedConfigs[p.id]) {
                        updatedConfigs[p.id] = {
                            ...updatedConfigs[p.id],
                            valueDate: value,
                            _dateCustomized: Boolean(value)
                        };
                    }
                });
                return {
                    ...b,
                    valueDate: value,
                    _dateCustomized: Boolean(value),
                    pairConfigs: updatedConfigs
                };
            }
            if (field === 'allowAlternativeValueDate') {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                pairs.forEach(p => {
                    if (updatedConfigs[p.id]) {
                        updatedConfigs[p.id] = {
                            ...updatedConfigs[p.id],
                            allowAlternativeValueDate: value,
                            _altCustomized: true
                        };
                    }
                });
                return {
                    ...b,
                    allowAlternativeValueDate: value,
                    _altCustomized: true,
                    pairConfigs: updatedConfigs
                };
            }
            if (['costMin', 'costPercent', 'costMax', 'costFlat'].includes(field)) {
                const existingConfigs = b.pairConfigs || {};
                const updatedConfigs = { ...existingConfigs };
                pairs.forEach(p => {
                    if (updatedConfigs[p.id]) {
                        updatedConfigs[p.id] = {
                            ...updatedConfigs[p.id],
                            [field]: value
                        };
                    }
                });
                return {
                    ...b,
                    [field]: value,
                    pairConfigs: updatedConfigs
                };
            }
            return { ...b, [field]: value };
        }));
    };

    // Helper to detect if a selected bank's settings diverge from main quotation details
    const getBankDivergence = (bankObj) => {
        if (!bankObj) return { isDivergent: false, curTabDivergent: false };
        const curTabId = bankActivePairTab[bankObj.bank_id || bankObj.id] || pairs[activePairIndex]?.id || pairs[0]?.id;
        const curPair = pairs.find(p => p.id === curTabId) || pairs[0] || {};
        const masterDateForCur = curPair.valueDate || formData.valueDate || '';
        const masterBaseForCur = curPair.quotationBase || formData.quotationBase || 'Execution';
        const masterAltForCur = Boolean(curPair.allowAlternativeValueDate ?? formData.allowAlternativeValueDate ?? false);
        const masterDocVisForCur = !bankObj.is_cross_entity && (masterBaseForCur === 'Execution');

        let curTabDivergent = false;
        let anyDivergent = false;

        if (bankObj.customPairTariffs && bankObj.pairConfigs) {
            // Multi-pair per-leg mode
            for (const p of pairs) {
                const cfg = bankObj.pairConfigs[p.id];
                if (!cfg) continue;
                const pMasterDate = p.valueDate || formData.valueDate || '';
                const pMasterBase = p.quotationBase || formData.quotationBase || 'Execution';
                const pMasterAlt = Boolean(p.allowAlternativeValueDate ?? formData.allowAlternativeValueDate ?? false);
                const pMasterDocVis = !bankObj.is_cross_entity && (pMasterBase === 'Execution');

                const isDateDiff = Boolean(cfg._dateCustomized && cfg.valueDate && pMasterDate && String(cfg.valueDate).split('T')[0] !== String(pMasterDate).split('T')[0]);
                const isBaseDiff = Boolean(!bankObj.is_cross_entity && cfg._baseCustomized && cfg.quotationBase && cfg.quotationBase !== pMasterBase);
                const isAltDiff = Boolean(cfg._altCustomized && typeof cfg.allowAlternativeValueDate === 'boolean' && cfg.allowAlternativeValueDate !== pMasterAlt);
                const cfgDocVis = cfg.isDocumentVisible !== undefined ? Boolean(cfg.isDocumentVisible) : (cfg.quotationBase || pMasterBase) === 'Execution';
                const isDocDiff = Boolean(!bankObj.is_cross_entity && cfg._docCustomized && cfgDocVis !== pMasterDocVis);

                if (isDateDiff || isBaseDiff || isAltDiff || isDocDiff) {
                    anyDivergent = true;
                    if (p.id === curTabId) {
                        curTabDivergent = true;
                    }
                }
            }
        } else {
            // Single-pair or same-for-all mode
            const bankDate = bankObj.valueDate || '';
            const isDateDiff = Boolean(bankObj._dateCustomized && bankDate && masterDateForCur && String(bankDate).split('T')[0] !== String(masterDateForCur).split('T')[0]);
            const isBaseDiff = Boolean(!bankObj.is_cross_entity && bankObj._baseCustomized && bankObj.quotationBase && bankObj.quotationBase !== masterBaseForCur);
            const isAltDiff = Boolean(bankObj._altCustomized && typeof bankObj.allowAlternativeValueDate === 'boolean' && bankObj.allowAlternativeValueDate !== masterAltForCur);
            const bankDocVis = bankObj.isDocumentVisible !== undefined ? Boolean(bankObj.isDocumentVisible) : (bankObj.quotationBase || masterBaseForCur) === 'Execution';
            const isDocDiff = Boolean(!bankObj.is_cross_entity && bankObj._docCustomized && bankDocVis !== masterDocVisForCur);

            if (isDateDiff || isBaseDiff || isAltDiff || isDocDiff) {
                anyDivergent = true;
                curTabDivergent = true;
            }
        }

        return { isDivergent: anyDivergent, curTabDivergent };
    };

    const handleResyncBank = (bankId) => {
        const bankToSync = banks.find(b => b.bank_id === bankId || b.id === bankId);
        const bankName = bankToSync?.bank?.name || bankToSync?.name || `Bank #${bankId}`;
        const masterDate = pairs[0]?.valueDate || formData.valueDate || '';
        const masterBase = pairs[0]?.quotationBase || formData.quotationBase || 'Execution';
        const masterAlt = Boolean(pairs[0]?.allowAlternativeValueDate ?? formData.allowAlternativeValueDate ?? false);

        setSelectedBanks(prev => prev.map(b => {
            if (String(b.id) !== String(bankId) && String(b.bank_id) !== String(bankId)) return b;

            const isCross = Boolean(b.is_cross_entity);
            const effMasterBase = isCross ? 'Indicative' : masterBase;

            const updatedPairConfigs = { ...(b.pairConfigs || {}) };
            pairs.forEach(p => {
                const pDate = p.valueDate || formData.valueDate || '';
                const pBase = isCross ? 'Indicative' : (p.quotationBase || formData.quotationBase || 'Execution');
                const pAlt = Boolean(p.allowAlternativeValueDate ?? formData.allowAlternativeValueDate ?? false);
                const pDocVis = !isCross && (pBase === 'Execution');

                if (updatedPairConfigs[p.id]) {
                    updatedPairConfigs[p.id] = {
                        ...updatedPairConfigs[p.id],
                        valueDate: pDate,
                        quotationBase: pBase,
                        allowAlternativeValueDate: pAlt,
                        isDocumentVisible: pDocVis,
                        _dateCustomized: false,
                        _baseCustomized: false,
                        _altCustomized: false,
                        _docCustomized: false
                    };
                }
            });

            return {
                ...b,
                valueDate: masterDate,
                _dateCustomized: false,
                quotationBase: effMasterBase,
                _baseCustomized: false,
                allowAlternativeValueDate: masterAlt,
                _altCustomized: false,
                isDocumentVisible: !isCross && (masterBase === 'Execution'),
                _docCustomized: false,
                pairConfigs: updatedPairConfigs
            };
        }));

        toast.success(`${bankName} re-synced with main quotation details.`);
    };

    const handleResyncBankLeg = (bankId, legId) => {
        const bankToSync = banks.find(b => b.bank_id === bankId || b.id === bankId);
        const bankName = bankToSync?.bank?.name || bankToSync?.name || `Bank #${bankId}`;
        const targetPair = pairs.find(p => p.id === legId) || pairs[0] || {};
        const pDate = targetPair.valueDate || formData.valueDate || '';
        const pBase = bankToSync?.is_cross_entity ? 'Indicative' : (targetPair.quotationBase || formData.quotationBase || 'Execution');
        const pAlt = Boolean(targetPair.allowAlternativeValueDate ?? formData.allowAlternativeValueDate ?? false);
        const pDocVis = !bankToSync?.is_cross_entity && (pBase === 'Execution');

        setSelectedBanks(prev => prev.map(b => {
            if (String(b.id) !== String(bankId) && String(b.bank_id) !== String(bankId)) return b;

            const updatedPairConfigs = { ...(b.pairConfigs || {}) };
            if (updatedPairConfigs[legId]) {
                updatedPairConfigs[legId] = {
                    ...updatedPairConfigs[legId],
                    valueDate: pDate,
                    quotationBase: pBase,
                    allowAlternativeValueDate: pAlt,
                    isDocumentVisible: pDocVis,
                    _dateCustomized: false,
                    _baseCustomized: false,
                    _altCustomized: false,
                    _docCustomized: false
                };
            }

            return {
                ...b,
                pairConfigs: updatedPairConfigs
            };
        }));

        toast.success(`${bankName} (${targetPair.buyCurrency}/${targetPair.sellCurrency}) re-synced with main quote.`);
    };

    const handleMasterQuotationBaseChange = (type) => {
        setFormData(prev => ({ ...prev, quotationBase: type }));
        setSelectedBanks(prev => prev.map(b => {
            if (b.is_cross_entity) {
                return {
                    ...b,
                    quotationBase: 'Indicative',
                    isDocumentVisible: false
                };
            }
            if (b._baseCustomized) return b;
            return {
                ...b,
                quotationBase: type,
                isDocumentVisible: type === 'Execution'
            };
        }));
    };

    const applyQuotationBaseToAllBanks = () => {
        const base = formData.quotationBase || 'Execution';
        setSelectedBanks(prev => prev.map(b => {
            if (b.is_cross_entity) {
                return {
                    ...b,
                    quotationBase: 'Indicative',
                    isDocumentVisible: false,
                    _baseCustomized: false,
                    _docCustomized: false
                };
            }
            const existingConfigs = b.pairConfigs || {};
            const updatedConfigs = { ...existingConfigs };
            pairs.forEach(p => {
                if (updatedConfigs[p.id]) {
                    updatedConfigs[p.id] = {
                        ...updatedConfigs[p.id],
                        quotationBase: base,
                        isDocumentVisible: base === 'Execution',
                        _baseCustomized: false,
                        _docCustomized: false
                    };
                }
            });
            return {
                ...b,
                quotationBase: base,
                isDocumentVisible: base === 'Execution',
                _baseCustomized: false,
                _docCustomized: false,
                pairConfigs: updatedConfigs
            };
        }));
        toast.success(`Quotation Base (${base}) synced to eligible banks.`);
    };

    const uniqueBases = Array.from(new Set(selectedBanks.map(b => b.quotationBase || formData.quotationBase)));
    const hasMixedBases = selectedBanks.length > 1 && uniqueBases.length > 1;

    // Detect if any selected Execution bank has an internal Approver layer
    const selectedBanksWithApprovers = selectedBanks.filter(sb => {
        const isExecution = (sb.quotationBase || formData.quotationBase) === 'Execution';
        if (!isExecution) return false;
        const fullBank = banks.find(b => b.bank_id === sb.id);
        const contacts = fullBank?.contacts || sb.contacts || [];
        return contacts.some(c => c.role === 'APPROVER');
    });

    const windowStartMs = formData.windowStart ? new Date(formData.windowStart).getTime() : null;
    const nowMs = Date.now();
    const diffMinsToStart = windowStartMs !== null ? Math.round((windowStartMs - nowMs) / 60000) : null;
    const isApproverWindowTight = selectedBanksWithApprovers.length > 0 && diffMinsToStart !== null && diffMinsToStart < 30;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);

        if (entities.length > 1 && !formData.entityId) {
            toast.error("Please select a Legal Entity for this quotation request.");
            setIsSubmitting(false);
            return;
        }

        if (isManualDealMode) {
            if (selectedBanks.length !== 1) {
                toast.error("Please select the counterparty bank with which the offline deal was executed.");
                setIsSubmitting(false);
                return;
            }
            const targetBank = selectedBanks[0];
            if (formData.type === 'FX_SPOT') {
                for (let i = 0; i < pairs.length; i++) {
                    const p = pairs[i];
                    if (!p.amount || parseFloat(p.amount) <= 0) {
                        toast.error(`Please enter a valid positive amount for Pair #${i + 1} (${p.buyCurrency}/${p.sellCurrency}).`);
                        setIsSubmitting(false);
                        return;
                    }
                    const rateVal = parseFloat(manualRatesByPair[p.id]);
                    if (!rateVal || rateVal <= 0) {
                        toast.error(`Please enter the executed rate for Pair #${i + 1} (${p.buyCurrency}/${p.sellCurrency}).`);
                        setIsSubmitting(false);
                        return;
                    }
                }
            } else {
                if (!formData.amount || parseFloat(formData.amount) <= 0) {
                    toast.error("Please enter a valid positive T-Bill amount.");
                    setIsSubmitting(false);
                    return;
                }
                const tbRate = parseFloat(manualTbillRate);
                if (!tbRate || tbRate <= 0) {
                    toast.error("Please enter the executed T-Bill discount rate (%).");
                    setIsSubmitting(false);
                    return;
                }
            }

            let uploadedDocs = [];
            if (files && files.length > 0) {
                try {
                    const uploadData = new FormData();
                    files.forEach(f => uploadData.append('files', f));
                    const uploadRes = await apiClient.post('/end-user/quotations/upload-documents', uploadData, {
                        headers: { 'Content-Type': 'multipart/form-data' }
                    });
                    if (uploadRes.data && uploadRes.data.documents) {
                        uploadedDocs = uploadRes.data.documents;
                    }
                } catch (uploadErr) {
                    console.error('Document upload failed:', uploadErr);
                }
            }

            const manualCombinedDocs = [
                ...existingDocs,
                ...uploadedDocs.map((d, i) => ({
                    id: `doc_new_${Math.random().toString(36).substring(2, 9)}`,
                    name: d.name,
                    path: d.path,
                    scope: 'INTERNAL_ONLY',
                    is_internal_only: true
                }))
            ];
            const manualDocPath = manualCombinedDocs.length > 0
                ? JSON.stringify({ release_to_winner_only: false, documents: manualCombinedDocs })
                : null;

            const manualLegs = formData.type === 'TBILL'
                ? [{
                    direction: formData.direction || 'Buy',
                    buy_currency: 'EGP',
                    sell_currency: 'EGP',
                    amount: parseFloat(formData.amount),
                    value_date: formData.settlementDateStart || todayStr,
                    settlement_date: formData.settlementDateStart || todayStr,
                    maturity_date: formData.maturityDateStart || todayStr,
                    executed_rate: parseFloat(manualTbillRate),
                    notes: manualDealReference || undefined,
                    cost_min: targetBank.costMin ?? 0,
                    cost_percent: targetBank.costPercent ?? 0,
                    cost_max: targetBank.costMax ?? 0,
                    cost_flat: targetBank.costFlat ?? 0
                }]
                : pairs.map(p => {
                    const cfg = (targetBank.customPairTariffs && targetBank.pairConfigs && targetBank.pairConfigs[p.id])
                        ? targetBank.pairConfigs[p.id]
                        : targetBank;
                    return {
                        direction: p.direction || 'Buy',
                        buy_currency: p.buyCurrency || 'USD',
                        sell_currency: p.sellCurrency || 'EGP',
                        amount: parseFloat(p.amount),
                        value_date: p.valueDate || formData.valueDate || todayStr,
                        executed_rate: parseFloat(manualRatesByPair[p.id]),
                        notes: manualDealReference || undefined,
                        cost_min: cfg?.costMin ?? targetBank.costMin ?? 0,
                        cost_percent: cfg?.costPercent ?? targetBank.costPercent ?? 0,
                        cost_max: cfg?.costMax ?? targetBank.costMax ?? 0,
                        cost_flat: cfg?.costFlat ?? targetBank.costFlat ?? 0
                    };
                });

            try {
                const res = await apiClient.post('/end-user/quotations/manual-deal', {
                    entity_id: formData.entityId ? parseInt(formData.entityId, 10) : undefined,
                    type: formData.type,
                    bank_id: targetBank.id,
                    deal_reference: (manualDealReference || '').trim() || undefined,
                    internal_notes: (formData.internalNotes || '').trim() || undefined,
                    document_path: manualDocPath,
                    eval_rate: formData.evalRate ? parseFloat(formData.evalRate) : undefined,
                    legs: manualLegs
                });
                toast.success(`Manual deal ${res.data.ref_no} recorded with ${res.data.winner_bank_name}!`);
                setCreatedRfq({
                    rfq_id: res.data.rfq_id,
                    ref_no: res.data.ref_no,
                    assignments: [],
                    is_manual_deal: true,
                    winner_bank_name: res.data.winner_bank_name
                });
            } catch (err) {
                console.error('Manual deal recording error:', err);
                toast.error(err.response?.data?.detail || err.message || 'Failed to record manual deal');
            } finally {
                setIsSubmitting(false);
            }
            return;
        }

        if (selectedBanks.length === 1) {
            if (!window.confirm("You have only selected 1 bank. It is recommended to select multiple banks for competitive pricing. Do you want to proceed?")) {
                setIsSubmitting(false);
                return;
            }
        }

        const windowStart = new Date(formData.windowStart);
        const windowEnd = new Date(windowStart.getTime() + parseInt(formData.windowDuration) * 1000);

        // Strict Positive Amount and Consistency Checks
        if (formData.type === 'FX_SPOT') {
            if (pairs.length > MAX_PAIRS) {
                toast.error(`A maximum of ${MAX_PAIRS} currency pairs can be submitted in a single quotation.`);
                setIsSubmitting(false);
                return;
            }

            for (let i = 0; i < pairs.length; i++) {
                const p = pairs[i];
                const pairNum = i + 1;
                if (!p.amount || parseFloat(p.amount) <= 0) {
                    toast.error(`Please enter a valid positive amount greater than 0 for Pair #${pairNum} (${p.buyCurrency || 'USD'}/${p.sellCurrency || 'EGP'}).`);
                    setActivePairIndex(i);
                    setIsSubmitting(false);
                    return;
                }
                if (!p.buyCurrency || !p.sellCurrency || p.buyCurrency === p.sellCurrency) {
                    toast.error(`Pair #${pairNum} cannot have identical Buy and Sell currencies (${p.buyCurrency}).`);
                    setActivePairIndex(i);
                    setIsSubmitting(false);
                    return;
                }
            }

            const conflict = findDuplicatePairConflict(pairs);
            if (conflict) {
                toast.error(conflict.message);
                setActivePairIndex(conflict.secondIndex);
                setIsSubmitting(false);
                return;
            }

            const bankLegConflict = findBankLegConflict(selectedBanks, pairs, formData);
            if (bankLegConflict) {
                toast.error(bankLegConflict.message);
                setIsSubmitting(false);
                return;
            }
        } else if (formData.type === 'TBILL') {
            if (!formData.amount || parseFloat(formData.amount) <= 0) {
                toast.error("Total quotation amount must be a positive number strictly greater than 0.");
                setIsSubmitting(false);
                return;
            }
        }

        // Date Consistency Check: Value Date and Settlement Date cannot precede quotation window date
        const windowStartDate = formData.windowStart ? formData.windowStart.split('T')[0] : '';
        if (windowStartDate) {
            if (formData.type === 'FX_SPOT') {
                for (let i = 0; i < pairs.length; i++) {
                    const p = pairs[i];
                    const pairNum = i + 1;
                    if (p.valueDate && p.valueDate < windowStartDate) {
                        toast.error(`Pair #${pairNum} (${p.buyCurrency}/${p.sellCurrency}) Value Date (${formatDate(p.valueDate)}) cannot be earlier than quotation window date (${formatDate(windowStartDate)}).`);
                        setIsSubmitting(false);
                        return;
                    }
                }

                for (const b of selectedBanks) {
                    if (b.customPairTariffs && b.pairConfigs) {
                        for (const [pId, cfg] of Object.entries(b.pairConfigs)) {
                            const effectiveValDate = cfg.valueDate || b.valueDate || formData.valueDate;
                            if (effectiveValDate && effectiveValDate < windowStartDate) {
                                toast.error(`Bank "${b.name || 'Selected Bank'}" has a custom Value Date (${formatDate(effectiveValDate)}) earlier than quotation window date (${formatDate(windowStartDate)}).`);
                                setIsSubmitting(false);
                                return;
                            }
                        }
                    } else {
                        const effectiveBankValDate = b.valueDate || formData.valueDate;
                        if (effectiveBankValDate && effectiveBankValDate < windowStartDate) {
                            toast.error(`Bank "${b.name || 'Selected Bank'}" has a Value Date (${formatDate(effectiveBankValDate)}) earlier than quotation window date (${formatDate(windowStartDate)}). Value date must be on or after the quotation window date.`);
                            setIsSubmitting(false);
                            return;
                        }
                    }
                }
            } else if (formData.type === 'TBILL') {
                if (formData.settlementDateStart && formData.settlementDateStart < windowStartDate) {
                    toast.error(`Settlement Date (${formatDate(formData.settlementDateStart)}) cannot be earlier than quotation window date (${formatDate(windowStartDate)}).`);
                    setIsSubmitting(false);
                    return;
                }
                if (formData.settlementDateEnd && formData.settlementDateEnd < formData.settlementDateStart) {
                    toast.error("Settlement Range End cannot be earlier than Settlement Date Start.");
                    setIsSubmitting(false);
                    return;
                }
                if (formData.maturityDateStart && formData.maturityDateStart <= formData.settlementDateStart) {
                    toast.error("Maturity Date must be strictly after Settlement Date.");
                    setIsSubmitting(false);
                    return;
                }
            }
        }

        // Approver Timing Notice Check: If window starts in less than 30 mins and approver layer is present
        if (isApproverWindowTight) {
            const bankNames = selectedBanksWithApprovers.map(b => b.name).join(', ');
            const leadTimeText = diffMinsToStart <= 0 ? 'immediately' : `in ${diffMinsToStart} minutes`;
            if (!window.confirm(
                `Notice: ${bankNames} require internal Bank Approver sign-off before quoting, but this quotation starts ${leadTimeText}.\n\nApprovers may not have sufficient lead time to authorize participation. Do you want to proceed anyway?`
            )) {
                setIsSubmitting(false);
                return;
            }
        }

        // Time Safety Check: If closing_time is less than 30 mins from now
        const now = new Date();
        const diffMins = Math.round((windowEnd - now) / 60000);
        if (diffMins < 30) {
            const msg = diffMins < 0
                ? "This quotation's window is already in the past. Are you sure you want to proceed?"
                : `This quotation has only ${diffMins} minutes remaining before it closes. Are you sure you want to proceed?`;
            if (!window.confirm(msg)) {
                setIsSubmitting(false);
                return;
            }
        }

        let uploadedDocs = [];
        if (files && files.length > 0) {
            try {
                const uploadData = new FormData();
                files.forEach(f => uploadData.append('files', f));
                const uploadRes = await apiClient.post('/end-user/quotations/upload-documents', uploadData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                if (uploadRes.data && uploadRes.data.documents) {
                    uploadedDocs = uploadRes.data.documents;
                }
            } catch (uploadErr) {
                console.error('Document upload failed:', uploadErr);
                alert('Warning: Failed to upload attached documents.');
            }
        }

        const formattedBanks = selectedBanks.map(b => {
            const bBase = b.is_cross_entity
                ? 'Indicative'
                : ((b._baseCustomized && b.quotationBase)
                    ? b.quotationBase
                    : ((pairs.length === 1 && pairs[0]?.quotationBase)
                        ? pairs[0].quotationBase
                        : (b.quotationBase || formData.quotationBase || 'Execution')));
            const bValDate = (b._dateCustomized && b.valueDate)
                ? String(b.valueDate).split('T')[0]
                : ((pairs.length === 1 && pairs[0]?.valueDate)
                    ? String(pairs[0].valueDate).split('T')[0]
                    : (b.valueDate
                        ? String(b.valueDate).split('T')[0]
                        : (formData.valueDate ? String(formData.valueDate).split('T')[0] : null)));
            const bDocVis = b.is_cross_entity
                ? false
                : (b._docCustomized && b.isDocumentVisible !== undefined
                    ? Boolean(b.isDocumentVisible)
                    : (bBase === 'Execution' && b.isDocumentVisible !== false));
            return {
                id: b.id,
                costMin: b.costMin ?? 0,
                costPercent: b.costPercent ?? 0,
                costMax: b.costMax ?? 0,
                costFlat: b.costFlat ?? 0,
                quotationBase: bBase,
                isInvited: bBase !== 'Invisible',
                isDocumentVisible: bDocVis,
                valueDate: bValDate,
                allowAlternativeValueDate: (b._altCustomized && b.allowAlternativeValueDate !== undefined)
                    ? b.allowAlternativeValueDate
                    : ((pairs.length === 1 && pairs[0]?.allowAlternativeValueDate !== undefined)
                        ? pairs[0].allowAlternativeValueDate
                        : (b.allowAlternativeValueDate ?? formData.allowAlternativeValueDate ?? false))
            };
        });

        let formattedPairs = undefined;
        if (formData.type === 'FX_SPOT' && pairs.length > 0) {
            formattedPairs = pairs.map((p, idx) => {
                const legBanks = selectedBanks.map(b => {
                    const cfg = (b.customPairTariffs && b.pairConfigs && b.pairConfigs[p.id]) ? b.pairConfigs[p.id] : null;
                    const qBase = b.is_cross_entity
                        ? 'Indicative'
                        : ((b.customPairTariffs && cfg && (cfg._baseCustomized || cfg.quotationBase === 'Invisible') && cfg.quotationBase)
                            ? cfg.quotationBase
                            : (b._baseCustomized && b.quotationBase
                                ? b.quotationBase
                                : (p.quotationBase || formData.quotationBase || 'Execution')));
                    const allowAlt = (b.customPairTariffs && cfg && cfg._altCustomized)
                        ? Boolean(cfg.allowAlternativeValueDate)
                        : (b._altCustomized && b.allowAlternativeValueDate !== undefined
                            ? Boolean(b.allowAlternativeValueDate)
                            : Boolean(p.allowAlternativeValueDate ?? b.allowAlternativeValueDate ?? false));
                    const valDate = (b.customPairTariffs && cfg && cfg._dateCustomized && cfg.valueDate)
                        ? String(cfg.valueDate).split('T')[0]
                        : ((b._dateCustomized && b.valueDate)
                            ? String(b.valueDate).split('T')[0]
                            : (p.valueDate
                                ? String(p.valueDate).split('T')[0]
                                : (b.valueDate
                                    ? String(b.valueDate).split('T')[0]
                                    : (formData.valueDate ? String(formData.valueDate).split('T')[0] : null))));
                    const docVis = b.is_cross_entity
                        ? false
                        : ((b.customPairTariffs && cfg && cfg.isDocumentVisible !== undefined)
                            ? Boolean(cfg.isDocumentVisible)
                            : (b._docCustomized && b.isDocumentVisible !== undefined
                                ? Boolean(b.isDocumentVisible)
                                : (qBase === 'Execution' && b.isDocumentVisible !== false)));
                    return {
                        id: b.id,
                        costMin: cfg?.costMin !== undefined ? cfg.costMin : (b.costMin ?? 0),
                        costPercent: cfg?.costPercent !== undefined ? cfg.costPercent : (b.costPercent ?? 0),
                        costMax: cfg?.costMax !== undefined ? cfg.costMax : (b.costMax ?? 0),
                        costFlat: cfg?.costFlat !== undefined ? cfg.costFlat : (b.costFlat ?? 0),
                        quotationBase: qBase,
                        isInvited: qBase !== 'Invisible',
                        isDocumentVisible: docVis,
                        valueDate: valDate,
                        allowAlternativeValueDate: allowAlt
                    };
                });

                return {
                    direction: p.direction || 'Buy',
                    buyCurrency: p.buyCurrency || 'USD',
                    sellCurrency: p.sellCurrency || 'EGP',
                    amount: p.amount ? parseFloat(p.amount) : null,
                    minTicketAmount: p.minTicketAmount ? parseFloat(p.minTicketAmount) : null,
                    valueDate: p.valueDate ? String(p.valueDate).split('T')[0] : null,
                    allowAlternativeValueDate: Boolean(p.allowAlternativeValueDate),
                    quotationBase: p.quotationBase || 'Execution',
                    maxTolerancePercent: p.maxTolerancePercent ? parseFloat(p.maxTolerancePercent) : null,
                    selectedBanks: legBanks
                };
            });
        }

        const computedOverallBase = (() => {
            if (formattedPairs && formattedPairs.length > 0) {
                const allLegBases = [];
                formattedPairs.forEach(fp => {
                    if (fp.quotationBase) allLegBases.push(fp.quotationBase.toLowerCase());
                    (fp.selectedBanks || []).forEach(sb => {
                        if (sb.isInvited !== false && sb.quotationBase && sb.quotationBase.toLowerCase() !== 'invisible') {
                            allLegBases.push(sb.quotationBase.toLowerCase());
                        }
                    });
                });
                const hasExec = allLegBases.includes('execution');
                const hasIndic = allLegBases.includes('indicative');
                if (hasExec && hasIndic) return 'Mixed';
                if (hasIndic) return 'Indicative';
                if (hasExec) return 'Execution';
            }
            return (pairs && pairs[0] ? pairs[0].quotationBase : (formData.quotationBase || 'Execution'));
        })();

        const combinedDocs = [
            ...existingDocs.map(d => {
                const isInternal = Boolean(d.is_internal_only || d.scope === 'INTERNAL_ONLY');
                let legIdx = isInternal ? null : (d.leg_index !== undefined ? d.leg_index : null);
                let legPair = isInternal ? null : (d.pair || null);
                if (legIdx !== null && pairs[legIdx]) {
                    legPair = `${pairs[legIdx].buyCurrency || 'BUY'}/${pairs[legIdx].sellCurrency || 'SELL'}`;
                }
                const docScope = isInternal ? 'INTERNAL_ONLY' : (d.scope || (legIdx !== null ? 'SPECIFIC_LEG' : 'ALL_PAIRS'));
                const docTiming = isInternal ? null : (d.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING'));
                return {
                    id: d.id || `doc_ext_${Math.random().toString(36).substring(2, 9)}`,
                    name: d.name || d.filename || 'Document',
                    path: d.path,
                    scope: docScope,
                    release_timing: docTiming,
                    is_internal_only: isInternal,
                    leg_index: isInternal ? null : legIdx,
                    pair: isInternal ? null : legPair,
                    release_to_winner_only: docTiming === 'WINNER_ONLY'
                };
            }),
            ...uploadedDocs.map((d, i) => {
                const fObj = files[i];
                const fileKey = fObj?._uid || i;
                const meta = fileLegMap[fileKey] || fileLegMap[i] || {};
                const isInternal = Boolean(meta.is_internal_only || meta.scope === 'INTERNAL_ONLY');
                let legIdx = isInternal ? null : (meta.leg_index !== undefined ? meta.leg_index : null);
                let legPair = isInternal ? null : (meta.pair || null);
                if (legIdx !== null && pairs[legIdx]) {
                    legPair = `${pairs[legIdx].buyCurrency || 'BUY'}/${pairs[legIdx].sellCurrency || 'SELL'}`;
                }
                const docScope = isInternal ? 'INTERNAL_ONLY' : (meta.scope || (legIdx !== null ? 'SPECIFIC_LEG' : 'ALL_PAIRS'));
                const docTiming = isInternal ? null : (meta.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING'));
                return {
                    id: `doc_new_${Math.random().toString(36).substring(2, 9)}`,
                    name: d.name,
                    path: d.path,
                    scope: docScope,
                    release_timing: docTiming,
                    is_internal_only: isInternal,
                    leg_index: isInternal ? null : legIdx,
                    pair: isInternal ? null : legPair,
                    release_to_winner_only: docTiming === 'WINNER_ONLY'
                };
            })
        ];
        const finalDocPayload = {
            release_to_winner_only: Boolean(releaseDocsToWinnerOnly),
            documents: combinedDocs
        };
        const finalDocPath = combinedDocs.length > 0 ? JSON.stringify(finalDocPayload) : null;

        if (entities.length > 1 && !formData.entityId) {
            toast.error("Please select a Legal Entity for this quotation request.");
            setIsSubmitting(false);
            return;
        }

        if (formData.type === 'FX_SPOT' && pairs.length > 1) {
            for (let i = 0; i < pairs.length; i++) {
                const p = pairs[i];
                const legBanks = formattedPairs?.[i]?.selectedBanks || [];
                const invitedLegBanks = legBanks.filter(b => b.isInvited !== false && b.quotationBase !== 'Invisible');
                if (invitedLegBanks.length === 0) {
                    toast.error(`Currency Pair #${i + 1} (${p.buyCurrency}/${p.sellCurrency}) has no invited counterparties. Please set Base Type to Execution or Indicative for at least one bank.`);
                    setIsSubmitting(false);
                    return;
                }
            }
            for (const b of selectedBanks) {
                if (b.customPairTariffs) {
                    const visibleCount = pairs.filter(p => {
                        const pCfg = b.pairConfigs?.[p.id];
                        return pCfg ? pCfg.quotationBase !== 'Invisible' : true;
                    }).length;
                    if (visibleCount === 0) {
                        const bName = b.bank?.name || b.name || `Bank #${b.bank_id || b.id}`;
                        toast.error(`Counterparty ${bName} has all currency legs set to Invisible. Please invite them to at least one leg, or remove the bank.`);
                        setIsSubmitting(false);
                        return;
                    }
                }
            }
        }

        const hasExecutionCounterparties = selectedBanks.some(b => (b.quotationBase || formData.quotationBase) === 'Execution') || (!selectedBanks.length && formData.quotationBase === 'Execution');
        if (hasExecutionCounterparties && !legalAcknowledged) {
            toast.error("Please accept the mandatory Counterparty Liability & Execution Acknowledgment before submitting.");
            setIsSubmitting(false);
            return;
        }

        const primaryPair = formattedPairs && formattedPairs[0] ? formattedPairs[0] : null;

        // If in Revision Mode, call resubmit endpoint to update existing RFQ and return to PENDING_APPROVAL
        if (revisionRfqId) {
            const revisionPayload = {
                entity_id: formData.entityId ? parseInt(formData.entityId, 10) : undefined,
                type: formData.type,
                direction: primaryPair ? primaryPair.direction : (formData.direction || null),
                value_date: primaryPair ? primaryPair.valueDate : (formData.valueDate || null),
                allow_alternative_value_date: primaryPair ? primaryPair.allowAlternativeValueDate : (formData.allowAlternativeValueDate || false),
                amount: primaryPair ? primaryPair.amount : (formData.amount ? parseFloat(formData.amount) : null),
                min_ticket_amount: primaryPair ? primaryPair.minTicketAmount : (formData.minTicketAmount ? parseFloat(formData.minTicketAmount) : null),
                buy_currency: primaryPair ? primaryPair.buyCurrency : (formData.buyCurrency || null),
                sell_currency: primaryPair ? primaryPair.sellCurrency : (formData.sellCurrency || null),
                settlement_date_start: formData.settlementDateStart || null,
                settlement_date_end: formData.settlementDateEnd || null,
                maturity_date_start: formData.maturityDateStart || null,
                maturity_date_end: formData.maturityDateEnd || null,
                eval_rate: formData.evalRate ? parseFloat(formData.evalRate) : null,
                window_start: windowStart.toISOString(),
                window_end: windowEnd.toISOString(),
                quotation_base: computedOverallBase,
                max_tolerance_percent: primaryPair ? primaryPair.maxTolerancePercent : (formData.maxTolerancePercent ? parseFloat(formData.maxTolerancePercent) : null),
                document_path: finalDocPath,
                release_docs_to_winner_only: Boolean(releaseDocsToWinnerOnly),
                releaseDocsToWinnerOnly: Boolean(releaseDocsToWinnerOnly),
                selected_banks: JSON.stringify(formattedBanks),
                token_validity_hours: parseInt(formData.tokenValidityHours, 10),
                user_notes: (userNotes || '').trim() || undefined,
                internal_notes: (formData.internalNotes || '').trim() || undefined,
                comments_to_banks: (formData.commentsToBanks || '').trim() || undefined,
                legal_disclaimer_accepted: hasExecutionCounterparties ? Boolean(legalAcknowledged) : false,
                legalDisclaimerAccepted: hasExecutionCounterparties ? Boolean(legalAcknowledged) : false,
                pairs: formattedPairs,
            };

            try {
                await apiClient.post(`/end-user/quotations/${revisionRfqId}/resubmit`, revisionPayload);
                try {
                    safeLocalStorage.removeItem(getDraftStorageKey());
                } catch (e) {}
                setSavedDraft(null);
                setShowDraftBanner(false);
                setLastSavedTime(null);
                toast.success(`RFQ ${sourceRfq?.ref_no || ''} revised and resubmitted for Corporate Admin approval!`);
                window.dispatchEvent(new CustomEvent('check-deal-acceptance'));
                navigate('/end-user/quotations/history');
                return;
            } catch (err) {
                console.error('Revision resubmission error:', err);
                toast.error(err.response?.data?.detail || err.message || 'Resubmission failed');
            } finally {
                setIsSubmitting(false);
            }
            return;
        }

        // Prepare JSON payload according to backend schema (Standard or Re-Trade)
        const payload = {
            entity_id: formData.entityId ? parseInt(formData.entityId, 10) : undefined,
            type: formData.type,
            direction: primaryPair ? primaryPair.direction : (formData.direction || null),
            valueDate: primaryPair ? primaryPair.valueDate : (formData.valueDate || null),
            allowAlternativeValueDate: primaryPair ? primaryPair.allowAlternativeValueDate : (formData.allowAlternativeValueDate || false),
            amount: primaryPair ? primaryPair.amount : (formData.amount ? parseFloat(formData.amount) : null),
            minTicketAmount: primaryPair ? primaryPair.minTicketAmount : (formData.minTicketAmount ? parseFloat(formData.minTicketAmount) : null),
            buyCurrency: primaryPair ? primaryPair.buyCurrency : (formData.buyCurrency || null),
            sellCurrency: primaryPair ? primaryPair.sellCurrency : (formData.sellCurrency || null),
            settlementDateStart: formData.settlementDateStart || null,
            settlementDateEnd: formData.settlementDateEnd || null,
            maturityDateStart: formData.maturityDateStart || null,
            maturityDateEnd: formData.maturityDateEnd || null,
            evalRate: formData.evalRate ? parseFloat(formData.evalRate) : null,
            windowStart: windowStart.toISOString(),
            windowEnd: windowEnd.toISOString(),
            quotationBase: computedOverallBase,
            maxTolerancePercent: primaryPair ? primaryPair.maxTolerancePercent : (formData.maxTolerancePercent ? parseFloat(formData.maxTolerancePercent) : null),
            documentPath: finalDocPath,
            release_docs_to_winner_only: Boolean(releaseDocsToWinnerOnly),
            releaseDocsToWinnerOnly: Boolean(releaseDocsToWinnerOnly),
            selectedBanks: JSON.stringify(formattedBanks),
            token_validity_hours: parseInt(formData.tokenValidityHours, 10),
            parent_rfq_id: retradeRfqId || undefined,
            internal_notes: (formData.internalNotes || '').trim() || undefined,
            internalNotes: (formData.internalNotes || '').trim() || undefined,
            comments_to_banks: (formData.commentsToBanks || '').trim() || undefined,
            commentsToBanks: (formData.commentsToBanks || '').trim() || undefined,
            legal_disclaimer_accepted: hasExecutionCounterparties ? Boolean(legalAcknowledged) : false,
            legalDisclaimerAccepted: hasExecutionCounterparties ? Boolean(legalAcknowledged) : false,
            pairs: formattedPairs,
        };

        try {
            const res = await apiClient.post('/end-user/quotations/', payload);
            console.log('RFQ Created:', res.data);
            try {
                safeLocalStorage.removeItem(getDraftStorageKey());
            } catch (e) {}
            setSavedDraft(null);
            setShowDraftBanner(false);
            setLastSavedTime(null);
            if (res.data.bank_email_dispatched === false && res.data.bank_dispatch_status === 'SUPPRESSED_NO_SMTP') {
                const label = retradeRfqId ? 'Re-trade RFQ' : (cloneRfqId ? 'Cloned RFQ' : 'RFQ');
                toast.warn(
                    `${label} ${res.data.ref_no} created. Notice: Bank emails were not sent (Custom SMTP not configured). Please copy and share the links manually.`,
                    { autoClose: 10000 }
                );
            } else if (retradeRfqId) {
                toast.success(`Re-trade RFQ ${res.data.ref_no} launched successfully!`);
            } else if (cloneRfqId) {
                toast.success(`Cloned RFQ ${res.data.ref_no} launched successfully!`);
            } else {
                toast.success(`RFQ ${res.data.ref_no} created successfully!`);
            }
            setCreatedRfq(res.data);
            window.dispatchEvent(new CustomEvent('check-deal-acceptance'));
        } catch (err) {
            console.error('RFQ Submission Error:', err);
            toast.error(err.response?.data?.detail || err.message || 'Submission failed');
        } finally {
            setIsSubmitting(false);
        }
    };

    if (createdRfq) {
        return (
            <div className="w-full min-w-0">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div
                        className="lg:col-span-1 bg-white p-6 sm:p-8 rounded-xl border border-gray-100 h-fit lg:sticky lg:top-6 transition-all duration-500 ease-out transform translate-y-0 opacity-100"
                    >
                        <div className="flex items-center gap-4 mb-6">
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${createdRfq.is_manual_deal ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-600'}`}>
                                <CheckCircle2 size={24} />
                            </div>
                            <div>
                                <h2 className="text-xl sm:text-2xl font-semibold">
                                    {createdRfq.is_manual_deal ? 'Manual Deal Recorded' : 'RFQ Active'}
                                </h2>
                                {createdRfq.is_manual_deal && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 mt-1">
                                        <Phone className="w-3 h-3" /> Offline / Manual Record
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="mb-6 p-3 bg-gray-50 rounded-xl border border-gray-100">
                            <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Reference Number</label>
                            <p className="text-base sm:text-lg font-mono font-bold text-black break-all">{createdRfq.ref_no || 'Generating...'}</p>
                        </div>

                        {createdRfq.is_manual_deal ? (
                            <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
                                <p className="font-bold text-sm">
                                    Awarded Counterparty: {createdRfq.winner_bank_name || selectedBanks[0]?.name || 'Counterparty Bank'}
                                </p>
                                <p className="text-amber-800 leading-relaxed">
                                    This offline deal has been recorded directly with a frozen CBE / Interbank market benchmark snapshot for your treasury analytics. Zero emails or portal links were dispatched to the bank.
                                </p>
                            </div>
                        ) : (
                            <>
                                {createdRfq.bank_email_dispatched === false && createdRfq.bank_dispatch_status === 'SUPPRESSED_NO_SMTP' && (
                                    isTrialSandbox ? (
                                        <div className="mb-6 p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 animate-fade-in shadow-xs">
                                            <div className="flex items-start gap-3">
                                                <CheckCircle2 className="shrink-0 text-indigo-600 mt-0.5" size={20} />
                                                <div className="text-xs leading-relaxed">
                                                    <p className="font-bold text-indigo-950 text-sm mb-1">Trial Sandbox Active — Simulated Bank Desks Connected</p>
                                                    <p className="text-indigo-900">
                                                        External bank emails are safely suppressed during your Free Trial. Simulated Banks #2 &amp; #3 have already submitted sealed AES-256 quotes, and you can test Bank #1 yourself using <strong>Open Bank Trader Screen</strong> or click <strong>Finish Timer Now</strong> in the Trial bar above!
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 animate-fade-in shadow-xs">
                                            <div className="flex items-start gap-3">
                                                <AlertTriangle className="shrink-0 text-amber-600 mt-0.5" size={20} />
                                                <div className="text-xs leading-relaxed">
                                                    <p className="font-bold text-amber-950 text-sm mb-1">Bank Invitations Not Emailed</p>
                                                    <p className="text-amber-800">
                                                        Your organization does not have a verified <strong>Custom SMTP</strong> server configured. To prevent domain spoofing, automatic emails to external banks are disabled.
                                                    </p>
                                                    <div className="mt-2.5 p-2 bg-amber-100/70 rounded-lg font-medium text-amber-950">
                                                        👉 <strong>Action Required:</strong> Please copy the secure bank links below and forward them directly to your bank dealers.
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )
                                )}

                                {createdRfq.bank_email_dispatched === true && (
                                    <div className="mb-6 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5 animate-fade-in">
                                        <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                                        <span>Invitations successfully emailed to all selected bank contacts via your company's email server.</span>
                                    </div>
                                )}

                                <p className="text-gray-600 mb-5 text-sm">
                                    Secure tokens generated for {selectedBanks.length} banks. Monitoring submissions in real-time.
                                </p>
                                <div className="space-y-3.5 max-h-none lg:max-h-[82vh] overflow-y-auto pr-1">
                                    {createdRfq.assignments?.map((a) => {
                                        const bank = selectedBanks.find(b => b.id === a.bankId);
                                        // Adjusting link to point to the public portal segment
                                        const publicRoute = window.location.origin.includes('localhost') ? 'http://localhost:3000' : window.location.origin;
                                        const link = `${publicRoute}/public-quotation/${a.token}`;
                                        return (
                                            <div key={a.token} className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                                                <div className="flex justify-between items-center mb-2 flex-wrap gap-2">
                                                    <span className="font-medium text-sm text-gray-800">{bank?.name || `Bank ${a.bankId}`}</span>
                                                    {createdRfq.bank_email_dispatched === false && createdRfq.bank_dispatch_status === 'SUPPRESSED_NO_SMTP' && (
                                                        isTrialSandbox ? (
                                                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200">
                                                                Simulated Sandbox Desk
                                                            </span>
                                                        ) : (
                                                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                                                                Manual Link Delivery
                                                            </span>
                                                        )
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        readOnly
                                                        value={link}
                                                        className="flex-1 min-w-0 bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-[10px] sm:text-xs font-mono text-gray-400 truncate"
                                                    />
                                                    <button
                                                        onClick={() => window.open(link, '_blank')}
                                                        title="Open Link"
                                                        className="p-2 sm:px-3 sm:py-1.5 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors shrink-0"
                                                    >
                                                        <ExternalLink size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => {
                                                            navigator.clipboard.writeText(link);
                                                            setCopiedToken(a.token);
                                                            toast.success('Link copied to clipboard!');
                                                            setTimeout(() => setCopiedToken(null), 2000);
                                                        }}
                                                        title={copiedToken === a.token ? "Copied!" : "Copy Link"}
                                                        className={`p-2 sm:px-3 sm:py-1.5 rounded-lg transition-all shrink-0 flex items-center gap-1 cursor-pointer ${
                                                            copiedToken === a.token 
                                                                ? 'bg-emerald-600 text-white shadow-xs' 
                                                                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                                                        }`}
                                                    >
                                                        {copiedToken === a.token ? <Check size={16} /> : <Copy size={16} />}
                                                        {copiedToken === a.token && <span className="text-[10px] sm:text-xs font-semibold">Copied</span>}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                        <button
                            onClick={handleReset}
                            className="mt-6 w-full py-3 sm:py-4 border-2 border-black rounded-2xl font-medium hover:bg-black hover:text-white transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <RotateCcw size={16} />
                            Create New RFQ (Reset Form)
                        </button>
                    </div>

                    <div className="lg:col-span-2">
                        <ResultsView rfqId={createdRfq.rfq_id} />
                    </div>
                </div>
            </div>
        );
    }

    const hasExecutionBanks = selectedBanks.length > 0 && selectedBanks.some(b => (b.quotationBase || formData.quotationBase) === 'Execution');
    const selectedEntity = entities.find(e => String(e.id) === String(formData.entityId)) || (entities.length === 1 ? entities[0] : null);
    const selectedEntityName = selectedEntity ? `${selectedEntity.code ? `[${selectedEntity.code}] ` : ''}${selectedEntity.name}` : 'Your Legal Entity';

    return (
        <div className="w-full min-w-0">
            {/* Corporate Quotation Mobile Alerts Banner */}
            <CorporateMobileAlertsBanner
                title="Quotation Mobile Alerts"
                description="Pair your phone to receive instant sound alerts the moment banks submit quotes or when your RFQ request is awarded."
                dismissKey="end_user_rfq_request_alerts_dismissed"
                className="mb-6"
            />

            {revisionRfqId && (
                <div className="mb-6 p-5 sm:p-6 rounded-3xl bg-amber-50/90 border border-amber-200 text-amber-950 shadow-sm animate-fade-in space-y-4">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-2xl bg-amber-200 text-amber-900 flex items-center justify-center shrink-0">
                                <Undo2 size={20} />
                            </div>
                            <div>
                                <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Quotation Returned for Revision</span>
                                <h3 className="text-base font-bold text-amber-950 font-mono">
                                    Ref: {sourceRfq?.ref_no || revisionRfqId}
                                </h3>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/end-user/quotations/history')}
                            className="text-xs font-semibold text-amber-800 hover:text-amber-950 bg-amber-100 hover:bg-amber-200/80 px-3.5 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                            <ArrowLeft size={13} /> Back to History
                        </button>
                    </div>

                    {sourceRfq?.admin_revision_notes && (
                        <div className="p-4 bg-white/90 rounded-2xl border border-amber-200 text-xs text-amber-900 shadow-xs">
                            <span className="font-bold text-amber-800 uppercase text-[10px] tracking-wide block mb-1 flex items-center gap-1.5">
                                <AlertCircle size={13} className="text-amber-600" />
                                Corporate Admin Revision Notes:
                            </span>
                            <p className="italic text-slate-800 font-medium pl-4 leading-relaxed">
                                "{sourceRfq.admin_revision_notes}"
                            </p>
                        </div>
                    )}

                    <div className="pt-1">
                        <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1.5">
                            Your Revision Response / Remarks for Corporate Admin (Optional)
                        </label>
                        <input
                            type="text"
                            value={userNotes}
                            onChange={(e) => setUserNotes(e.target.value)}
                            placeholder="e.g. Adjusted trade amount to 500,000 USD and added CIB to counterparties as requested."
                            className="w-full px-4 py-2.5 text-xs bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 text-slate-800 font-medium placeholder:text-slate-400"
                        />
                    </div>
                </div>
            )}

            {retradeRfqId && (
                <div className="mb-6 p-5 sm:p-6 rounded-3xl bg-indigo-50/90 border border-indigo-200 text-indigo-950 shadow-sm animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-200 text-indigo-900 flex items-center justify-center shrink-0">
                            <RefreshCw size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider">Re-Trade / Re-Tender Order</span>
                                <span className="text-[10px] font-bold bg-indigo-200 text-indigo-900 px-2 py-0.5 rounded-full flex items-center gap-1">
                                    <Lock size={10} /> Core Specs Locked
                                </span>
                            </div>
                            <h3 className="text-base font-bold text-indigo-950 mt-0.5">
                                Re-Trading Quotation <span className="font-mono">{sourceRfq?.ref_no || retradeRfqId}</span>
                            </h3>
                            <p className="text-xs text-indigo-800 mt-0.5">
                                Core trade specifications (Legal Entity, Trade Type, Direction, Currencies & Amounts) are locked to maintain tender integrity. You can adjust the quotation timing window, counterparty banks, and tolerances.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleReset}
                        className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 bg-white border border-indigo-200 hover:bg-indigo-50 px-3.5 py-2 rounded-xl transition-colors shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                        <RotateCcw size={13} />
                        Clear & Start Blank
                    </button>
                </div>
            )}

            {cloneRfqId && (
                <div className="mb-6 p-5 sm:p-6 rounded-3xl bg-slate-50 border border-slate-300 text-slate-900 shadow-sm animate-fade-in flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-slate-200 text-slate-800 flex items-center justify-center shrink-0">
                            <Copy size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">Cloned Draft Quotation</span>
                                <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                    Fully Unlocked
                                </span>
                            </div>
                            <h3 className="text-base font-bold text-slate-950 mt-0.5">
                                Cloned from Quotation <span className="font-mono">{sourceRfq?.ref_no || cloneRfqId}</span>
                            </h3>
                            <p className="text-xs text-slate-600 mt-0.5">
                                All parameters and counterparties have been cloned into a new unlocked draft. You can freely modify any field before launching.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleReset}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 px-3.5 py-2 rounded-xl transition-colors shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                        <RotateCcw size={13} />
                        Clear & Start Blank
                    </button>
                </div>
            )}

            {/* Unsaved Draft Notification Banner */}
            {showDraftBanner && savedDraft && !revisionRfqId && !retradeRfqId && !cloneRfqId && (
                <div className="mb-6 p-4 sm:p-5 rounded-3xl bg-slate-900 text-white shadow-lg animate-fade-in flex flex-col md:flex-row md:items-center justify-between gap-4 border border-slate-800">
                    <div className="flex items-center gap-3.5">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
                            <FileText size={20} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    Unsaved Draft Found
                                </span>
                                <span className="text-xs text-slate-400">
                                    Saved at {savedDraft.savedAtFormatted || formatDate(savedDraft.timestamp)}
                                </span>
                            </div>
                            <h4 className="text-sm font-bold text-white mt-1">
                                {savedDraft.pairs?.length > 1
                                    ? `Multi-Pair Package (${savedDraft.pairs.length} Legs • ${savedDraft.pairs.map(p => `${p.buyCurrency || 'USD'}/${p.sellCurrency || 'EGP'}`).join(', ')})`
                                    : `${savedDraft.formData?.buyCurrency || 'USD'}/${savedDraft.formData?.sellCurrency || 'EGP'} Spot FX`
                                }
                                {savedDraft.selectedBanks?.length > 0 && (
                                    <span className="text-slate-400 font-normal ml-2">
                                        • {savedDraft.selectedBanks.length} bank{savedDraft.selectedBanks.length > 1 ? 's' : ''} configured
                                    </span>
                                )}
                            </h4>
                            <p className="text-xs text-slate-400 mt-0.5">
                                You have an unsubmitted quotation draft. Would you like to restore all parameters and counterparties or discard it?
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
                        <button
                            type="button"
                            onClick={handleDiscardDraft}
                            className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition-all cursor-pointer"
                        >
                            Discard Draft
                        </button>
                        <button
                            type="button"
                            onClick={handleRestoreDraft}
                            className="px-4 py-2 rounded-xl text-xs font-black text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                        >
                            <RotateCcw size={14} />
                            Restore Draft
                        </button>
                    </div>
                </div>
            )}

            <header className="mb-8 sm:mb-12">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-gray-900">
                            {revisionRfqId
                                ? `Revise Quotation Request`
                                : retradeRfqId
                                ? `Re-Trade Quotation Request`
                                : cloneRfqId
                                ? `Clone Quotation Request`
                                : `New Quotation Request`}
                        </h1>
                        <p className="text-xs text-gray-500 mt-1">
                            Configure parameters, select counterparty banks, and submit your RFQ.
                        </p>
                    </div>
                    <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
                        {lastSavedTime && !revisionRfqId && !retradeRfqId && !cloneRfqId && (
                            <span className="text-[11px] text-gray-400 flex items-center gap-1 font-medium bg-gray-50 px-2.5 py-1.5 rounded-lg border border-gray-100">
                                <Check size={12} className="text-emerald-500" /> Draft saved ({lastSavedTime})
                            </span>
                        )}
                        {!revisionRfqId && !retradeRfqId && !cloneRfqId && (
                            <button
                                type="button"
                                onClick={handleManualSaveDraft}
                                title="Save current quotation parameters as a draft"
                                className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-gray-700 bg-white border border-gray-200 hover:border-gray-400 hover:bg-gray-50 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                            >
                                <Save size={14} className="text-blue-600" />
                                Save Draft
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleReset}
                            title="Reset entire form and page to initial blank state"
                            className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 bg-white border border-gray-200 hover:border-gray-400 hover:bg-gray-50 hover:text-gray-900 transition-all flex items-center gap-2 shadow-xs cursor-pointer"
                        >
                            <RotateCcw size={14} className="text-gray-500" />
                            Reset Page
                        </button>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-6">
                    {['FX_SPOT', 'TBILL'].map(type => (
                        <button
                            key={type}
                            type="button"
                            disabled={Boolean(revisionRfqId || isRetrade)}
                            onClick={() => {
                                setFormData(prev => ({
                                    ...prev,
                                    type: type,
                                    evalRate: (!prev.evalRate && !hasUserChangedEvalRateRef.current && type === 'TBILL' && evalRateDetails?.eval_rate)
                                        ? String(evalRateDetails.eval_rate)
                                        : prev.evalRate
                                }));
                            }}
                            className={`px-4 sm:px-6 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border-2 flex-grow sm:flex-grow-0 ${
                                formData.type === type
                                    ? 'bg-black border-black text-white'
                                    : 'bg-white border-gray-100 text-gray-400 hover:border-gray-200'
                            } ${revisionRfqId || isRetrade ? 'cursor-not-allowed opacity-80' : ''}`}
                            title={isRetrade ? "Trade type is locked to match original tender" : ""}
                        >
                            {type === 'FX_SPOT' ? 'FX Spot' : 'Treasury Bills (T-Bills)'}
                        </button>
                    ))}
                    {manualEnabledBanks.length > 0 && !revisionRfqId && !isRetrade && (
                        <button
                            type="button"
                            onClick={() => {
                                const nextMode = !isManualDealMode;
                                setIsManualDealMode(nextMode);
                                if (nextMode) {
                                    const currentManualSelected = selectedBanks.filter(sb =>
                                        manualEnabledBanks.some(mb => String(mb.bank_id) === String(sb.id))
                                    );
                                    if (currentManualSelected.length >= 1) {
                                        setSelectedBanks([currentManualSelected[0]]);
                                    } else if (manualEnabledBanks.length === 1) {
                                        const onlyBank = manualEnabledBanks[0];
                                        const curPairDate = pairs[activePairIndex]?.valueDate || formData.valueDate || todayStr;
                                        const initialPairConfigs = {};
                                        pairs.forEach(p => {
                                            initialPairConfigs[p.id] = {
                                                costMin: 0,
                                                costPercent: 0,
                                                costMax: 0,
                                                costFlat: 0,
                                                quotationBase: 'Execution',
                                                isDocumentVisible: true,
                                                valueDate: p.valueDate || curPairDate,
                                                allowAlternativeValueDate: false,
                                                _baseCustomized: false,
                                                _altCustomized: false,
                                                _dateCustomized: false,
                                                _docCustomized: false
                                            };
                                        });
                                        setSelectedBanks([{
                                            id: onlyBank.bank_id,
                                            name: onlyBank.bank?.name || `Bank ${onlyBank.bank_id}`,
                                            emails: onlyBank.emails,
                                            contacts: onlyBank.contacts || [],
                                            allow_manual_recording: true,
                                            costMin: 0,
                                            costPercent: 0,
                                            costMax: 0,
                                            costFlat: 0,
                                            quotationBase: 'Execution',
                                            isDocumentVisible: true,
                                            valueDate: curPairDate,
                                            allowAlternativeValueDate: false,
                                            is_cross_entity: false,
                                            pairConfigs: initialPairConfigs
                                        }]);
                                    } else {
                                        setSelectedBanks([]);
                                    }
                                }
                            }}
                            className={`px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all border-2 flex items-center gap-2 cursor-pointer ml-auto ${
                                isManualDealMode
                                    ? 'bg-amber-600 border-amber-600 text-white shadow-md shadow-amber-500/20'
                                    : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                            }`}
                            title="Log a completed offline / phone deal directly with a bank enabled for manual recording (zero emails sent to bank)"
                        >
                            <span>📞</span>
                            <span>{isManualDealMode ? 'Manual / Offline Deal Mode (Active)' : 'Record Manual / Offline Deal'}</span>
                        </button>
                    )}
                    {isRetrade && (
                        <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-2.5 py-1 rounded-xl flex items-center gap-1.5 self-center">
                            <Lock size={12} className="text-indigo-600" /> Structure Locked
                        </span>
                    )}
                </div>
            </header>

            <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7">
                {/* Left Column: RFQ Details */}
                <div className="lg:col-span-5 space-y-6">
                    <section className="bg-white p-5 sm:p-6 rounded-xl border border-gray-100">
                        <h3 className="text-xs font-bold uppercase tracking-widest text-blue-600 mb-6 flex items-center gap-2">
                            <FileText size={14} /> {formData.type === 'TBILL' ? 'T-Bill Details' : 'Trade Details'}
                        </h3>

                        <div className="space-y-5">
                            {/* Legal Entity Selection */}
                            {entities.length > 1 ? (
                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <label className="block text-[10px] font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                                            <Building size={13} className="text-indigo-600" />
                                            Requesting Legal Entity <span className="text-rose-500">*</span>
                                            {isRetrade && <Lock size={11} className="text-indigo-600" title="Locked for Re-Trade" />}
                                        </label>
                                        {isRetrade ? (
                                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                                                <Lock size={10} /> Locked for Re-Trade
                                            </span>
                                        ) : requiresEntitySelection ? (
                                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full animate-pulse">
                                                Select first to load banks
                                            </span>
                                        ) : null}
                                    </div>
                                    <LegalEntityDropdown
                                        entities={entities}
                                        value={formData.entityId || ''}
                                        disabled={isRetrade}
                                        requiresSelection={requiresEntitySelection}
                                        onChange={(nextEntityId) => {
                                             setFormData(prev => ({ ...prev, entityId: nextEntityId }));
                                             setSelectedBanks([]);
                                        }}
                                    />
                                    <p className="text-[10px] text-gray-400 mt-1">
                                        Quotes and bank counterparty routing will be specific to this legal entity.
                                    </p>
                                </div>
                            ) : entities.length === 1 ? (
                                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs">
                                    <div className="flex items-center gap-2 text-slate-700">
                                        <Building size={14} className="text-indigo-600 shrink-0" />
                                        <div>
                                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Legal Entity</span>
                                            <span className="text-xs font-bold text-slate-900">
                                                {entities[0].code ? `[${entities[0].code}] ` : ''}{entities[0].name}
                                            </span>
                                        </div>
                                    </div>
                                    <span className="text-[9px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full uppercase">
                                        Active
                                    </span>
                                </div>
                            ) : (
                                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs flex items-center gap-2">
                                    <AlertCircle size={14} className="shrink-0 text-amber-600" />
                                    <span>No legal entities assigned to your account. Contact your Corporate Administrator.</span>
                                </div>
                            )}

                            {formData.type === 'TBILL' ? (
                                <>
                                    <div>
                                        <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Direction</label>
                                        <div className="flex gap-2">
                                            {['Buy', 'Sell'].map(dir => (
                                                <button
                                                    key={dir}
                                                    type="button"
                                                    disabled={isRetrade}
                                                    onClick={() => setFormData({ ...formData, direction: dir })}
                                                    className={`flex-1 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                                                        isRetrade ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                                                    } ${formData.direction === dir
                                                        ? 'bg-black text-white'
                                                        : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                                                        }`}
                                                >
                                                    {dir}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <div className="flex items-center justify-between mb-1">
                                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">Total Amount</label>
                                            </div>
                                            <div className={`flex items-center bg-gray-50 border rounded-xl overflow-hidden focus-within:bg-white focus-within:ring-2 transition-all ${
                                                formData.amount !== '' && formData.amount !== undefined && parseFloat(formData.amount) <= 0
                                                    ? 'border-rose-300 focus-within:border-rose-500 focus-within:ring-rose-500/20'
                                                    : 'border-gray-200 focus-within:ring-black/5 focus-within:border-gray-400'
                                            }`}>
                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="any"
                                                    required
                                                    disabled={isRetrade}
                                                    placeholder="0.00"
                                                    className={`w-full bg-transparent px-3.5 py-2.5 sm:py-3 text-base font-semibold text-gray-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                                        isRetrade ? 'cursor-not-allowed opacity-70' : ''
                                                    }`}
                                                    value={formData.amount}
                                                    onChange={e => setFormData({ ...formData, amount: e.target.value })}
                                                    onWheel={(e) => e.target.blur()}
                                                />
                                                <span className="shrink-0 mr-3 px-2 py-0.5 bg-gray-200/80 rounded-md text-xs font-bold text-gray-600 uppercase select-none">
                                                    EGP
                                                </span>
                                            </div>
                                            <AmountInWordsHint amount={formData.amount} currencyCode="EGP" />
                                            {formData.amount !== '' && formData.amount !== undefined && parseFloat(formData.amount) <= 0 && (
                                                <p className="text-[10px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                                                    <AlertCircle size={11} /> Amount must be a positive value greater than 0
                                                </p>
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Min Ticket Amount</label>
                                            <div className="flex items-center bg-gray-50 border border-gray-200 rounded-xl overflow-hidden focus-within:bg-white focus-within:ring-2 focus-within:ring-black/5 focus-within:border-gray-400 transition-all">
                                                <input
                                                    type="number"
                                                    required
                                                    disabled={isRetrade}
                                                    placeholder="0.00"
                                                    className={`w-full bg-transparent px-3.5 py-2.5 sm:py-3 text-base font-semibold text-gray-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                                        isRetrade ? 'cursor-not-allowed opacity-70' : ''
                                                    }`}
                                                    value={formData.minTicketAmount}
                                                    onChange={e => setFormData({ ...formData, minTicketAmount: e.target.value })}
                                                    onWheel={(e) => e.target.blur()}
                                                />
                                                <span className="shrink-0 mr-3 px-2 py-0.5 bg-gray-200/80 rounded-md text-xs font-bold text-gray-600 uppercase select-none">
                                                    EGP
                                                </span>
                                            </div>
                                            <AmountInWordsHint amount={formData.minTicketAmount} currencyCode="EGP" />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
                                        <div>
                                            <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">
                                                Settlement Date {formData.direction === 'Sell' ? '(Fixed)' : '(Exact or Start)'}
                                            </label>
                                            <FormattedDateInput
                                                required
                                                min={todayStr}
                                                className="w-full bg-gray-50 border-none rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all"
                                                value={formData.settlementDateStart}
                                                onChange={e => handleTbillSettlementChange(e.target.value)}
                                            />
                                        </div>
                                        <div>
                                            <label className={`block text-[10px] font-bold text-gray-400 uppercase mb-1 ${formData.direction === 'Sell' ? 'opacity-30' : ''}`}>
                                                Settlement Range End (Optional)
                                            </label>
                                            <FormattedDateInput
                                                disabled={formData.direction === 'Sell'}
                                                min={formData.settlementDateStart || todayStr}
                                                className={`w-full bg-gray-50 border-none rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all ${formData.direction === 'Sell' ? 'opacity-30 cursor-not-allowed' : ''}`}
                                                value={formData.direction === 'Sell' ? '' : formData.settlementDateEnd}
                                                onChange={e => setFormData({
                                                    ...formData,
                                                    settlementDateEnd: e.target.value,
                                                    evalRate: (!formData.evalRate && !hasUserChangedEvalRateRef.current && evalRateDetails?.eval_rate)
                                                        ? String(evalRateDetails.eval_rate)
                                                        : formData.evalRate
                                                })}
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
                                        <div>
                                            <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">
                                                Maturity Date {formData.direction === 'Sell' ? '(Fixed)' : '(Exact or Start)'}
                                            </label>
                                            <FormattedDateInput
                                                required
                                                min={formData.settlementDateStart || todayStr}
                                                className="w-full bg-gray-50 border-none rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all"
                                                value={formData.maturityDateStart}
                                                onChange={e => setFormData({ ...formData, maturityDateStart: e.target.value })}
                                            />
                                        </div>
                                        <div>
                                            <label className={`block text-[10px] font-bold text-gray-400 uppercase mb-1 ${formData.direction === 'Sell' ? 'opacity-30' : ''}`}>
                                                Maturity Range End (Optional)
                                            </label>
                                            <FormattedDateInput
                                                disabled={formData.direction === 'Sell'}
                                                min={formData.maturityDateStart || formData.settlementDateStart || todayStr}
                                                className={`w-full bg-gray-50 border-none rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all ${formData.direction === 'Sell' ? 'opacity-30 cursor-not-allowed' : ''}`}
                                                value={formData.direction === 'Sell' ? '' : formData.maturityDateEnd}
                                                onChange={e => setFormData({
                                                    ...formData,
                                                    maturityDateEnd: e.target.value,
                                                    evalRate: (!formData.evalRate && !hasUserChangedEvalRateRef.current && evalRateDetails?.eval_rate)
                                                        ? String(evalRateDetails.eval_rate)
                                                        : formData.evalRate
                                                })}
                                            />
                                        </div>
                                    </div>

                                    {formData.direction === 'Buy' && (formData.settlementDateEnd || formData.maturityDateEnd) && (
                                        <div className="animate-fade-in-up">
                                            <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                                                <label className="block text-[10px] font-bold text-gray-400 uppercase">
                                                    Evaluation Interest Rate (%)
                                                </label>
                                                {evalRateDetails?.eval_rate && (
                                                    <div className="flex items-center gap-1.5 text-[10px]">
                                                        <span className="text-blue-700 bg-blue-50/80 border border-blue-200/60 px-2 py-0.5 rounded-md font-medium">
                                                            CBE Mid ({evalRateDetails.cbe_mid}%) + Margin ({evalRateDetails.margin}%) = <span className="font-bold">{evalRateDetails.eval_rate}%</span>
                                                        </span>
                                                        {formData.evalRate !== String(evalRateDetails.eval_rate) && (
                                                            <button
                                                                type="button"
                                                                onClick={handleApplyCbeBenchmarkRate}
                                                                className="text-blue-600 hover:text-blue-800 underline font-semibold cursor-pointer"
                                                                title="Re-apply CBE Mid + Margin benchmark rate"
                                                            >
                                                                Pre-fill
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="relative">
                                                <input
                                                    type="number"
                                                    step="0.0001"
                                                    required
                                                    placeholder={evalRateDetails?.eval_rate ? `e.g. ${evalRateDetails.eval_rate}` : "e.g. 18.5"}
                                                    className="w-full bg-gray-50 border-none rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all font-semibold text-gray-900"
                                                    value={formData.evalRate}
                                                    onChange={e => {
                                                        hasUserChangedEvalRateRef.current = true;
                                                        setFormData({ ...formData, evalRate: e.target.value });
                                                    }}
                                                    onWheel={(e) => e.target.blur()}
                                                />
                                                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-xs uppercase tracking-wider pointer-events-none select-none">
                                                    %
                                                </div>
                                            </div>
                                            <p className="text-[10px] text-gray-500 mt-1">
                                                Pre-filled with official CBE Mid-Corridor Rate plus customer margin. You can adjust or override this rate as needed.
                                            </p>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <>
                                    {/* Multi-Pair FX Spot Workstation Header */}
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between pb-2.5 border-b border-gray-100">
                                            <div className="flex items-center gap-2">
                                                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                                                    <Layers size={13} className="text-blue-600" />
                                                    Currency Pairs
                                                </span>
                                                <span className="text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200/80 px-2 py-0.5 rounded-full">
                                                    {pairs.length} / {MAX_PAIRS}
                                                </span>
                                            </div>
                                            {pairs.length < MAX_PAIRS && !isRetrade && (
                                                <button
                                                    type="button"
                                                    onClick={handleAddPair}
                                                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                                                    title={`Add another currency pair (up to ${MAX_PAIRS} pairs)`}
                                                >
                                                    <Plus size={13} /> Add Pair
                                                </button>
                                            )}
                                        </div>

                                        {/* Multi-Pair Tabs Strip (Wrap-enabled to avoid scroll clipping) */}
                                        {pairs.length > 1 && (
                                            <div className="flex flex-wrap gap-2 pt-0.5">
                                                {pairs.map((p, idx) => {
                                                    const isActive = activePairIndex === idx;
                                                    const isConflicting = pairConflict && (pairConflict.firstIndex === idx || pairConflict.secondIndex === idx);
                                                    const isAmountValid = p.amount && parseFloat(p.amount) > 0;
                                                    const amountFormatted = isAmountValid ? Number(p.amount).toLocaleString() : null;
                                                    return (
                                                        <div
                                                            key={p.id}
                                                            onClick={() => setActivePairIndex(idx)}
                                                            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all border select-none ${
                                                                isActive
                                                                    ? 'bg-slate-900 border-slate-900 text-white shadow-xs ring-2 ring-blue-500/20'
                                                                    : isConflicting
                                                                    ? 'bg-amber-50/80 border-amber-300 text-slate-800 hover:bg-amber-100/70'
                                                                    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider ${
                                                                isActive ? 'bg-blue-600 text-white' : isConflicting ? 'bg-amber-200 text-amber-900' : 'bg-slate-100 text-slate-600'
                                                            }`}>
                                                                P{idx + 1}
                                                            </span>
                                                            <span className="font-bold flex items-center gap-1">
                                                                {p.buyCurrency || 'USD'}/{p.sellCurrency || 'EGP'}
                                                                {isConflicting && <AlertTriangle size={11} className={isActive ? "text-amber-300" : "text-amber-600"} title="Similar pair conflict detected" />}
                                                            </span>
                                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                                                                !isAmountValid
                                                                    ? (isActive ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30' : 'bg-rose-50 text-rose-700 border border-rose-200')
                                                                    : p.direction === 'Sell' 
                                                                        ? (isActive ? 'bg-rose-500/30 text-rose-200' : 'bg-rose-50 text-rose-700')
                                                                        : (isActive ? 'bg-emerald-500/30 text-emerald-200' : 'bg-emerald-50 text-emerald-700')
                                                            }`}>
                                                                {isAmountValid ? (
                                                                    `${p.direction || 'Buy'} ${amountFormatted}`
                                                                ) : (
                                                                    <>
                                                                        <AlertCircle size={10} className={isActive ? "text-rose-300" : "text-rose-600"} />
                                                                        Amount required
                                                                    </>
                                                                )}
                                                            </span>
                                                            <span className={`text-[9px] font-black px-1.5 py-0.5 rounded tracking-wide ${
                                                                (p.quotationBase || formData.quotationBase || 'Execution') === 'Execution'
                                                                    ? (isActive ? 'bg-amber-400 text-slate-950 shadow-2xs' : 'bg-amber-100 text-amber-900 border border-amber-300')
                                                                    : (isActive ? 'bg-sky-400 text-slate-950 shadow-2xs' : 'bg-sky-100 text-sky-900 border border-sky-300')
                                                            }`}>
                                                                {(p.quotationBase || formData.quotationBase || 'Execution') === 'Execution' ? '⚡ EXEC' : '📊 INDIC'}
                                                            </span>
                                                            {(p.valueDate || formData.valueDate) && (
                                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                                                                    isActive 
                                                                        ? 'bg-slate-800 text-slate-200 border border-slate-700' 
                                                                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                                                                }`} title={`Value Date: ${p.valueDate || formData.valueDate}`}>
                                                                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">VD:</span> {formatDate(p.valueDate || formData.valueDate)}
                                                                </span>
                                                            )}
                                                            {pairs.length > 1 && !isRetrade && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleRemovePair(idx);
                                                                    }}
                                                                    className={`p-0.5 rounded-md transition-colors ${
                                                                        isActive
                                                                            ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                                                            : 'text-slate-400 hover:text-rose-600 hover:bg-slate-100'
                                                                    }`}
                                                                    title={`Remove ${p.buyCurrency}/${p.sellCurrency}`}
                                                                >
                                                                    <Trash2 size={12} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Active Pair Card Editor */}
                                    <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-4">
                                        {/* Duplicate / Similar Pair Conflict Alert */}
                                        {pairConflict && (
                                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 animate-fade-in">
                                                <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                                                <div>
                                                    <span className="font-bold text-amber-950 block">Similar Pair Conflict</span>
                                                    <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                                                        {pairConflict.message}
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {/* Trade Action (Buy vs Sell) */}
                                        <div>
                                            <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">Trade Action</label>
                                            <div className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-xl gap-1">
                                                {['Buy', 'Sell'].map(dir => {
                                                    const isCurDir = (activePair.direction || 'Buy') === dir;
                                                    return (
                                                        <button
                                                            key={dir}
                                                            type="button"
                                                            disabled={isRetrade}
                                                            onClick={() => updateActivePair('direction', dir)}
                                                            className={`py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                                                isRetrade ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                                                            } ${
                                                                isCurDir
                                                                    ? (dir === 'Buy'
                                                                        ? 'bg-emerald-600 text-white shadow-xs'
                                                                        : 'bg-rose-600 text-white shadow-xs')
                                                                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                                                            }`}
                                                        >
                                                            <span>{dir === 'Buy' ? 'Buy' : 'Sell'}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Currencies (Action-first natural labeling, zero base/quote confusion) */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                                                    {activePair.direction === 'Sell' ? 'Currency to Sell' : 'Currency to Buy'}
                                                </label>
                                                <select
                                                    disabled={isRetrade}
                                                    className={`w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all ${
                                                        isRetrade ? 'cursor-not-allowed bg-slate-100 opacity-70' : ''
                                                    }`}
                                                    value={activePair.buyCurrency || 'USD'}
                                                    onChange={e => updateActivePair('buyCurrency', e.target.value)}
                                                >
                                                    {['USD', 'EUR', 'GBP', 'EGP', 'AED', 'SAR', 'CHF', 'CAD', 'JPY', 'CNY', 'KWD'].map(c => (
                                                        <option key={c} value={c}>{c}</option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div>
                                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                                                    {activePair.direction === 'Sell' ? 'Against (Receive)' : 'Against (Pay with)'}
                                                </label>
                                                <select
                                                    disabled={isRetrade}
                                                    className={`w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all ${
                                                        isRetrade ? 'cursor-not-allowed bg-slate-100 opacity-70' : ''
                                                    }`}
                                                    value={activePair.sellCurrency || 'EGP'}
                                                    onChange={e => updateActivePair('sellCurrency', e.target.value)}
                                                >
                                                    {['EGP', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'CHF', 'CAD', 'JPY', 'CNY', 'KWD'].map(c => (
                                                        <option key={c} value={c}>{c}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>

                                        {/* Amount (Matching font size, Min Ticket hidden for now) */}
                                        <div>
                                            <div className="flex items-center justify-between mb-1">
                                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                                                    {activePair.direction === 'Sell' ? 'Amount to Sell' : 'Amount to Buy'} ({activePair.buyCurrency || 'USD'})
                                                </label>
                                            </div>
                                            <div className={`flex items-center bg-white border rounded-xl overflow-hidden focus-within:ring-2 transition-all ${
                                                activePair.amount !== '' && activePair.amount !== undefined && parseFloat(activePair.amount) <= 0
                                                    ? 'border-rose-300 focus-within:border-rose-500 focus-within:ring-rose-500/20 bg-rose-50/10'
                                                    : 'border-slate-200 focus-within:ring-blue-500/20 focus-within:border-blue-500'
                                            }`}>
                                                <input
                                                    type="number"
                                                    min="0.01"
                                                    step="any"
                                                    required
                                                    disabled={isRetrade}
                                                    placeholder="0.00"
                                                    className={`w-full bg-transparent px-3 py-2 text-xs font-semibold text-gray-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                                        isRetrade ? 'cursor-not-allowed opacity-70' : ''
                                                    }`}
                                                    value={activePair.amount || ''}
                                                    onChange={e => updateActivePair('amount', e.target.value)}
                                                    onWheel={(e) => e.target.blur()}
                                                />
                                                <span className="shrink-0 mr-2.5 px-2 py-0.5 bg-slate-100 border border-slate-200/80 rounded-md text-[11px] font-bold text-slate-600 uppercase select-none">
                                                    {activePair.buyCurrency || 'USD'}
                                                </span>
                                            </div>
                                            <AmountInWordsHint amount={activePair.amount} currencyCode={activePair.buyCurrency || 'USD'} />
                                            {activePair.amount !== '' && activePair.amount !== undefined && parseFloat(activePair.amount) <= 0 && (
                                                <p className="text-[10px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                                                    <AlertCircle size={11} /> Amount must be a positive value greater than 0
                                                </p>
                                            )}
                                        </div>

                                        {/* Value Date & Alternative Value Date */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                                                    Value Date (Settlement Date)
                                                </label>
                                                {pairs.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => applyValueDateToAllPairs(activePair.valueDate)}
                                                        className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 transition-colors cursor-pointer"
                                                        title="Sync this value date to all currency pairs"
                                                    >
                                                        <Copy size={11} /> Sync Date to All Pairs
                                                    </button>
                                                )}
                                            </div>
                                            <FormattedDateInput
                                                required
                                                min={todayStr}
                                                className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all text-slate-800"
                                                value={activePair.valueDate || ''}
                                                onChange={e => {
                                                    const newVal = e.target.value;
                                                    updateActivePair('valueDate', newVal);
                                                    if (activePairIndex === 0) {
                                                        handleMasterValueDateChange(newVal);
                                                    }
                                                }}
                                            />

                                            <div className="flex items-center justify-between p-2.5 bg-white border border-slate-200 rounded-xl">
                                                <div className="flex items-center gap-2 pr-2">
                                                    <Calendar size={13} className="text-blue-600 shrink-0" />
                                                    <div>
                                                        <span className="text-xs font-semibold text-gray-900 block leading-tight">Allow Alternative Value Date</span>
                                                        <p className="text-[9px] text-gray-500 leading-tight">Counterparties may propose another settlement date for this pair</p>
                                                    </div>
                                                </div>
                                                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                                                    <input
                                                        type="checkbox"
                                                        className="sr-only peer"
                                                        checked={Boolean(activePair.allowAlternativeValueDate)}
                                                        onChange={e => updateActivePair('allowAlternativeValueDate', e.target.checked)}
                                                    />
                                                    <div className="w-8 h-4 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-blue-600"></div>
                                                </label>
                                            </div>
                                        </div>

                                        {/* Quotation Base for Active Pair (Clean Segmented Control) */}
                                        <div>
                                            <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                                                Quotation Base for This Pair
                                            </label>
                                            <div className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-xl gap-1">
                                                {[
                                                    { id: 'Execution', label: 'Execution (Binding)' },
                                                    { id: 'Indicative', label: 'Indicative (Non-Binding)' }
                                                ].map(item => {
                                                    const isCurBase = (activePair.quotationBase || formData.quotationBase || 'Execution') === item.id;
                                                    return (
                                                        <button
                                                            key={item.id}
                                                            type="button"
                                                            onClick={() => updateActivePair('quotationBase', item.id)}
                                                            className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                                                isCurBase
                                                                    ? 'bg-slate-900 text-white shadow-xs'
                                                                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                                                            }`}
                                                        >
                                                            {item.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Max Tolerance for Active Pair */}
                                        <div>
                                            <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                                                Max Tolerance (%) vs Indicative
                                            </label>
                                            <div className="flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 transition-all">
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    placeholder="0.05"
                                                    className="w-full bg-transparent px-3 py-1.5 text-xs font-semibold text-gray-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                    value={activePair.maxTolerancePercent !== undefined ? activePair.maxTolerancePercent : (formData.maxTolerancePercent || '0.05')}
                                                    onChange={e => updateActivePair('maxTolerancePercent', e.target.value)}
                                                    onWheel={(e) => e.target.blur()}
                                                />
                                                <span className="shrink-0 mr-2.5 px-2 py-0.5 bg-slate-100 border border-slate-200/80 rounded-md text-[11px] font-bold text-slate-600 select-none">
                                                    %
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Portfolio Recap Bar for Multi-Pair RFQs */}
                                    {pairs.length > 1 && (
                                        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-slate-50 via-blue-50/40 to-slate-50 border border-slate-200/80 text-xs shadow-2xs space-y-2">
                                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                                                <span className="flex items-center gap-1.5 uppercase tracking-wider text-slate-500 text-[10px]">
                                                    <Layers size={13} className="text-blue-600" />
                                                    Multi-Pair Portfolio Summary
                                                </span>
                                                <span className="text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-md font-semibold text-[10px]">
                                                    {pairs.length} Legs
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                                                <div className="p-2 bg-white rounded-xl border border-slate-200/60">
                                                    <span className="text-[9px] font-bold text-gray-400 uppercase block">Earliest Settlement</span>
                                                    <span className="font-bold text-slate-900">{formatDate(targetValueDate)}</span>
                                                </div>
                                                <div className="p-2 bg-white rounded-xl border border-slate-200/60">
                                                    <span className="text-[9px] font-bold text-gray-400 uppercase block">Configured Pairs</span>
                                                    <span className="font-bold text-slate-900 truncate block">
                                                        {pairs.map(p => `${p.buyCurrency}/${p.sellCurrency}`).join(', ')}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            {/* Internal Notes / Remarks */}
                            <div className="pt-2 border-t border-gray-100">
                                <label className="block text-[10px] font-bold text-blue-600 uppercase mb-1">
                                    Internal Notes / References (Optional)
                                </label>
                                <textarea
                                    rows={2}
                                    placeholder="Add internal notes, list related payments, invoices, or business context..."
                                    className="w-full bg-gray-50 border border-gray-200/60 rounded-xl px-3.5 py-2.5 text-xs focus:bg-white focus:ring-2 focus:ring-black/5 outline-none transition-all resize-none"
                                    value={formData.internalNotes || ''}
                                    onChange={e => setFormData({ ...formData, internalNotes: e.target.value })}
                                />
                                <p className="text-[10px] text-gray-400 mt-1">
                                    Visible to Corporate Admin and stored in Quotation History. Counterparties cannot see this.
                                </p>
                            </div>

                            {/* Special Instructions / Comments to Banks */}
                            <div className="pt-2 border-t border-gray-100">
                                <label className="block text-[10px] font-bold text-emerald-700 uppercase mb-1 flex items-center gap-1.5">
                                    <MessageSquare size={12} className="text-emerald-600" />
                                    <span>Special Instructions / Comments to Banks (Optional)</span>
                                </label>
                                <textarea
                                    rows={2}
                                    placeholder="Add instructions, preferred settlement channels, or specific requirements for participating banks..."
                                    className="w-full bg-emerald-50/40 border border-emerald-200/70 rounded-xl px-3.5 py-2.5 text-xs focus:bg-white focus:ring-2 focus:ring-emerald-500/20 outline-none transition-all resize-none text-slate-800 placeholder:text-gray-400"
                                    value={formData.commentsToBanks || ''}
                                    onChange={e => setFormData({ ...formData, commentsToBanks: e.target.value })}
                                />
                                <p className="text-[10px] text-emerald-600/80 mt-1">
                                    Visible to all invited banks in their offer portal and quotation invitation email.
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* Time Window Section */}
                    <section className="bg-white p-5 sm:p-6 rounded-xl border border-gray-100">
                        <h3 className="text-xs font-bold uppercase tracking-widest text-blue-600 mb-6 flex items-center gap-2">
                            <Clock size={14} /> Time Window & Validity
                        </h3>
                        <div className="space-y-4">
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="block text-[10px] font-bold text-gray-400 uppercase">Offer Window Start Time</label>
                                    {targetValueDate && (
                                        <span className="text-[10px] font-medium text-gray-500">
                                            Allowed: Today → {formatDate(targetValueDate)}
                                        </span>
                                    )}
                                </div>
                                <FormattedDateTimeInput
                                    required
                                    min={nowLocalIso}
                                    max={maxWindowDateTime}
                                    value={formData.windowStart}
                                    onChange={e => handleWindowStartChange(e.target.value)}
                                />
                                {targetValueDate && (
                                    <p className="text-[10px] text-gray-500 mt-1">
                                        Quotation window can be scheduled any day from today until Value Date ({formatDate(targetValueDate)}).
                                    </p>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Duration</label>
                                    <select
                                        className="w-full bg-gray-50 border-none rounded-xl px-3 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all"
                                        value={formData.windowDuration}
                                        onChange={e => setFormData({ ...formData, windowDuration: e.target.value })}
                                    >
                                        <option value="30">30s</option>
                                        <option value="60">1m</option>
                                        <option value="120">2m</option>
                                        <option value="180">3m</option>
                                        <option value="300">5m</option>
                                        <option value="600">10m</option>
                                        <option value="900">15m</option>
                                        <option value="1800">30m</option>
                                        <option value="3600">60m</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-bold text-gray-400 uppercase mb-1">Link Validity</label>
                                    <select
                                        className="w-full bg-gray-50 border-none rounded-xl px-3 py-2.5 sm:py-3 text-sm focus:ring-2 focus:ring-black/5 outline-none transition-all"
                                        value={formData.tokenValidityHours}
                                        onChange={e => setFormData({ ...formData, tokenValidityHours: e.target.value })}
                                    >
                                        <option value="1">1 Hour</option>
                                        <option value="3">3 Hours</option>
                                        <option value="12">12 Hours</option>
                                        <option value="24">24 Hours (1 Day)</option>
                                        <option value="48">48 Hours (2 Days)</option>
                                        <option value="72">72 Hours (3 Days)</option>
                                    </select>
                                </div>
                            </div>
                            {isApproverWindowTight && (
                                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                                    <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                                    <div>
                                        <strong className="block font-bold text-amber-950 text-[11px] uppercase tracking-wide">
                                            Tight Approver Authorization Window
                                        </strong>
                                        <p className="mt-0.5 text-amber-800 leading-relaxed text-[11px]">
                                            {selectedBanksWithApprovers.map(b => b.name).join(', ')} {selectedBanksWithApprovers.length === 1 ? 'has' : 'have'} an internal Bank Approver layer configured. Since the quotation starts in {diffMinsToStart <= 0 ? 'less than a minute' : `${diffMinsToStart} minutes`}, bank approvers may have limited time to review parameters and authorize participation before bidding opens.
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Documents Section */}
                    <section className="bg-white p-5 sm:p-6 rounded-xl border border-gray-100 shadow-2xs">
                        <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
                            <h3 className="text-xs font-bold uppercase tracking-widest text-blue-600 flex items-center gap-2">
                                <FileText size={14} /> Supporting Documents
                            </h3>
                            {(existingDocs.length > 0 || files.length > 0) && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                    {existingDocs.length + files.length} attached
                                </span>
                            )}
                        </div>
                        <p className="text-[11px] text-gray-500 mb-4 leading-relaxed">
                            Upload commercial invoices, purchase orders, or trade contracts. In multi-pair tenders, each file can be scoped to a specific currency pair leg so uninvited or non-visible counterparties never receive it.
                        </p>

                        {/* Confidentiality & Release Policy Toggle */}
                        <div className="mb-4 p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                                    <Lock size={13} />
                                </div>
                                <div className="min-w-0">
                                    <label htmlFor="releaseDocsToWinnerOnly" className="cursor-pointer text-xs font-bold text-slate-900 block select-none">
                                        Default attachments to Winner-Only release
                                    </label>
                                    <p className="text-[11px] text-slate-500 truncate leading-tight">
                                        When enabled, trade documents stay sealed and are released only to the winning bank.
                                    </p>
                                </div>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer shrink-0">
                                <input
                                    type="checkbox"
                                    id="releaseDocsToWinnerOnly"
                                    checked={releaseDocsToWinnerOnly}
                                    onChange={e => setReleaseDocsToWinnerOnly(e.target.checked)}
                                    className="sr-only peer"
                                />
                                <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                            </label>
                        </div>

                        {/* Drag and Drop Zone */}
                        <div className="border-2 border-dashed border-gray-200 rounded-2xl p-5 text-center hover:border-black/20 hover:bg-gray-50/70 transition-all cursor-pointer relative overflow-hidden group">
                            <input
                                type="file"
                                multiple
                                className="absolute inset-0 opacity-0 cursor-pointer h-full w-full z-10"
                                onChange={e => {
                                    if (e.target.files && e.target.files.length > 0) {
                                        const newFiles = Array.from(e.target.files).map(f => {
                                            if (!f._uid) {
                                                f._uid = `${f.name}_${f.size}_${f.lastModified}_${Math.random().toString(36).substring(2, 9)}`;
                                            }
                                            return f;
                                        });
                                        setFiles(prev => [...prev, ...newFiles]);
                                    }
                                }}
                            />
                            <Plus className="mx-auto text-gray-300 group-hover:text-black mb-1.5 transition-colors" size={20} />
                            <p className="text-xs sm:text-sm font-medium text-gray-700">Click or drag to attach files</p>
                            <p className="text-[10px] text-gray-400 mt-0.5">PDF, DOCX, XLSX, PNG, JPG (multiple files allowed)</p>
                        </div>

                        {/* Existing Attachments from previous submission */}
                        {existingDocs.length > 0 && (
                            <div className="mt-4 space-y-2.5">
                                <div className="flex items-center justify-between text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                                    <span>Attached Documents</span>
                                    <span>{existingDocs.length}</span>
                                </div>
                                {existingDocs.map((doc, idx) => {
                                    const isInternal = Boolean(doc.is_internal_only || doc.scope === 'INTERNAL_ONLY');
                                    const timing = doc.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING');
                                    const assignedScope = isInternal ? 'INTERNAL_ONLY' : (doc.leg_index !== null && doc.leg_index !== undefined ? `LEG_${doc.leg_index}` : 'ALL_PAIRS');

                                    return (
                                        <div
                                            key={`existing-${idx}`}
                                            className={`p-3 rounded-xl border text-xs transition-all ${
                                                isInternal
                                                    ? 'bg-amber-50/60 border-amber-200/90 shadow-2xs'
                                                    : timing === 'WINNER_ONLY'
                                                    ? 'bg-indigo-50/30 border-indigo-100 shadow-2xs'
                                                    : 'bg-slate-50/80 border-slate-200 shadow-2xs'
                                            }`}
                                        >
                                            {/* Header Row: Icon, File name, Badge, Remove button */}
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                                        isInternal
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : timing === 'WINNER_ONLY'
                                                            ? 'bg-indigo-100 text-indigo-700'
                                                            : 'bg-blue-100 text-blue-600'
                                                    }`}>
                                                        <FileText size={15} />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <span className="font-semibold text-slate-900 block truncate text-xs" title={doc.name || doc.filename || 'Document'}>
                                                            {doc.name || doc.filename || 'Document'}
                                                        </span>
                                                        {doc.size ? (
                                                            <span className="text-[10px] text-slate-400 font-medium">
                                                                {formatFileSize(doc.size)}
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0">
                                                    {isInternal ? (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shadow-2xs">
                                                            🔒 Internal Vault
                                                        </span>
                                                    ) : timing === 'WINNER_ONLY' ? (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1 shadow-2xs">
                                                            🏆 Winner Only
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shadow-2xs">
                                                            ⚡ During Bidding
                                                        </span>
                                                    )}

                                                    <button
                                                        type="button"
                                                        onClick={() => setExistingDocs(prev => prev.filter((_, i) => i !== idx))}
                                                        className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                                                        title="Remove document"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Controls Row: Scope dropdown + Timing dropdown (or Air-Gap banner) */}
                                            <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-1.5 flex-1 min-w-[170px]">
                                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0">Scope:</span>
                                                    <select
                                                        value={assignedScope}
                                                        onChange={e => {
                                                            const val = e.target.value;
                                                            if (val === 'INTERNAL_ONLY') {
                                                                setExistingDocs(prev => prev.map((d, i) => i === idx ? {
                                                                    ...d,
                                                                    scope: 'INTERNAL_ONLY',
                                                                    is_internal_only: true,
                                                                    release_timing: null,
                                                                    leg_index: null,
                                                                    pair: null
                                                                } : d));
                                                            } else if (val.startsWith('LEG_')) {
                                                                const pIdx = parseInt(val.replace('LEG_', ''), 10);
                                                                const selPair = pairs[pIdx] ? `${pairs[pIdx].buyCurrency || 'BUY'}/${pairs[pIdx].sellCurrency || 'SELL'}` : null;
                                                                setExistingDocs(prev => prev.map((d, i) => i === idx ? {
                                                                    ...d,
                                                                    scope: 'SPECIFIC_LEG',
                                                                    is_internal_only: false,
                                                                    leg_index: pIdx,
                                                                    pair: selPair,
                                                                    release_timing: d.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING')
                                                                } : d));
                                                            } else {
                                                                setExistingDocs(prev => prev.map((d, i) => i === idx ? {
                                                                    ...d,
                                                                    scope: 'ALL_PAIRS',
                                                                    is_internal_only: false,
                                                                    leg_index: null,
                                                                    pair: null,
                                                                    release_timing: d.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING')
                                                                } : d));
                                                            }
                                                        }}
                                                        className="w-full text-[11px] font-semibold bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-800 shadow-2xs cursor-pointer outline-none focus:border-blue-500"
                                                    >
                                                        <option value="ALL_PAIRS">🌐 All Pairs (Global)</option>
                                                        {formData.type === 'FX_SPOT' && pairs.map((p, pIdx) => (
                                                            <option key={pIdx} value={`LEG_${pIdx}`}>
                                                                🎯 Leg {pIdx + 1}: {p.buyCurrency || 'BUY'}/{p.sellCurrency || 'SELL'}
                                                            </option>
                                                        ))}
                                                        <option value="INTERNAL_ONLY">🔒 Internal Use Only (Vault)</option>
                                                    </select>
                                                </div>

                                                {!isInternal ? (
                                                    <div className="flex items-center gap-1.5 min-w-[135px]">
                                                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0">Timing:</span>
                                                        <select
                                                            value={timing}
                                                            onChange={e => {
                                                                const val = e.target.value;
                                                                setExistingDocs(prev => prev.map((d, i) => i === idx ? { ...d, release_timing: val } : d));
                                                            }}
                                                            className="w-full text-[11px] font-semibold bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-800 shadow-2xs cursor-pointer outline-none focus:border-blue-500"
                                                        >
                                                            <option value="BIDDING">⚡ During Bidding</option>
                                                            <option value="WINNER_ONLY">🏆 Winner Only</option>
                                                        </select>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-1 text-[10px] text-amber-800 bg-amber-100/70 border border-amber-200/80 px-2 py-1 rounded-lg">
                                                        <Shield size={11} className="text-amber-700 shrink-0" />
                                                        <span className="font-semibold">100% Bank Air-Gap &bull; Hidden from counterparties</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {files.length > 0 && (
                            <div className="mt-4 space-y-2.5">
                                <div className="flex items-center justify-between text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                                    <span>New Files</span>
                                    <span>{files.length}</span>
                                </div>
                                {files.map((f, idx) => {
                                    const fileKey = f._uid || `file-${idx}`;
                                    const meta = fileLegMap[fileKey] || fileLegMap[idx] || {};
                                    const isInternal = Boolean(meta.is_internal_only || meta.scope === 'INTERNAL_ONLY');
                                    const timing = meta.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING');
                                    const assignedScope = isInternal ? 'INTERNAL_ONLY' : (meta.leg_index !== null && meta.leg_index !== undefined ? `LEG_${meta.leg_index}` : (meta.scope || 'ALL_PAIRS'));

                                    return (
                                        <div
                                            key={fileKey}
                                            className={`p-3 rounded-xl border text-xs transition-all ${
                                                isInternal
                                                    ? 'bg-amber-50/60 border-amber-200/90 shadow-2xs'
                                                    : timing === 'WINNER_ONLY'
                                                    ? 'bg-indigo-50/30 border-indigo-100 shadow-2xs'
                                                    : 'bg-slate-50/80 border-slate-200 shadow-2xs'
                                            }`}
                                        >
                                            {/* Header Row: Icon, File name, Badge, Remove button */}
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                                        isInternal
                                                            ? 'bg-amber-100 text-amber-700'
                                                            : timing === 'WINNER_ONLY'
                                                            ? 'bg-indigo-100 text-indigo-700'
                                                            : 'bg-blue-100 text-blue-600'
                                                    }`}>
                                                        <FileText size={15} />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <span className="font-semibold text-slate-900 block truncate text-xs" title={f.name}>
                                                            {f.name}
                                                        </span>
                                                        {f.size ? (
                                                            <span className="text-[10px] text-slate-400 font-medium">
                                                                {formatFileSize(f.size)}
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0">
                                                    {isInternal ? (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shadow-2xs">
                                                            🔒 Internal Vault
                                                        </span>
                                                    ) : timing === 'WINNER_ONLY' ? (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1 shadow-2xs">
                                                            🏆 Winner Only
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shadow-2xs">
                                                            ⚡ During Bidding
                                                        </span>
                                                    )}

                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setFiles(prev => prev.filter(item => (item._uid ? item._uid !== f._uid : item !== f)));
                                                            setFileLegMap(prev => {
                                                                const copy = { ...prev };
                                                                delete copy[fileKey];
                                                                delete copy[idx];
                                                                return copy;
                                                            });
                                                        }}
                                                        className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                                                        title="Remove document"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Controls Row: Scope dropdown + Timing dropdown (or Air-Gap banner) */}
                                            <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-1.5 flex-1 min-w-[170px]">
                                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0">Scope:</span>
                                                    <select
                                                        value={assignedScope}
                                                        onChange={e => {
                                                            const val = e.target.value;
                                                            let update = {};
                                                            if (val === 'INTERNAL_ONLY') {
                                                                update = {
                                                                    scope: 'INTERNAL_ONLY',
                                                                    is_internal_only: true,
                                                                    release_timing: null,
                                                                    leg_index: null,
                                                                    pair: null
                                                                };
                                                            } else if (val.startsWith('LEG_')) {
                                                                const pIdx = parseInt(val.replace('LEG_', ''), 10);
                                                                const selPair = pairs[pIdx] ? `${pairs[pIdx].buyCurrency || 'BUY'}/${pairs[pIdx].sellCurrency || 'SELL'}` : null;
                                                                update = {
                                                                    scope: 'SPECIFIC_LEG',
                                                                    is_internal_only: false,
                                                                    leg_index: pIdx,
                                                                    pair: selPair,
                                                                    release_timing: meta.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING')
                                                                };
                                                            } else {
                                                                update = {
                                                                    scope: 'ALL_PAIRS',
                                                                    is_internal_only: false,
                                                                    leg_index: null,
                                                                    pair: null,
                                                                    release_timing: meta.release_timing || (releaseDocsToWinnerOnly ? 'WINNER_ONLY' : 'BIDDING')
                                                                };
                                                            }
                                                            setFileLegMap(prev => ({
                                                                ...prev,
                                                                [fileKey]: { ...(prev[fileKey] || {}), ...update },
                                                                [idx]: { ...(prev[idx] || {}), ...update }
                                                            }));
                                                        }}
                                                        className="w-full text-[11px] font-semibold bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-800 shadow-2xs cursor-pointer outline-none focus:border-blue-500"
                                                    >
                                                        <option value="ALL_PAIRS">🌐 All Pairs (Global)</option>
                                                        {formData.type === 'FX_SPOT' && pairs.map((p, pIdx) => (
                                                            <option key={pIdx} value={`LEG_${pIdx}`}>
                                                                🎯 Leg {pIdx + 1}: {p.buyCurrency || 'BUY'}/{p.sellCurrency || 'SELL'}
                                                            </option>
                                                        ))}
                                                        <option value="INTERNAL_ONLY">🔒 Internal Use Only (Vault)</option>
                                                    </select>
                                                </div>

                                                {!isInternal ? (
                                                    <div className="flex items-center gap-1.5 min-w-[135px]">
                                                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0">Timing:</span>
                                                        <select
                                                            value={timing}
                                                            onChange={e => {
                                                                const val = e.target.value;
                                                                setFileLegMap(prev => ({
                                                                    ...prev,
                                                                    [fileKey]: { ...(prev[fileKey] || {}), release_timing: val },
                                                                    [idx]: { ...(prev[idx] || {}), release_timing: val }
                                                                }));
                                                            }}
                                                            className="w-full text-[11px] font-semibold bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-800 shadow-2xs cursor-pointer outline-none focus:border-blue-500"
                                                        >
                                                            <option value="BIDDING">⚡ During Bidding</option>
                                                            <option value="WINNER_ONLY">🏆 Winner Only</option>
                                                        </select>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-1 text-[10px] text-amber-800 bg-amber-100/70 border border-amber-200/80 px-2 py-1 rounded-lg">
                                                        <Shield size={11} className="text-amber-700 shrink-0" />
                                                        <span className="font-semibold">100% Bank Air-Gap &bull; Hidden from counterparties</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>

                {/* Right Column: Bank Selection */}
                <div className="lg:col-span-7 space-y-6">
                    <section className="bg-white p-5 sm:p-8 rounded-xl border border-gray-100 min-h-full flex flex-col">
                        <div className="flex justify-between items-center mb-6 sm:mb-8 gap-3 flex-wrap">
                            <h3 className="text-xs font-bold uppercase tracking-widest text-blue-600 flex items-center gap-2">
                                <Landmark size={14} /> Bank Selection & Costs
                            </h3>
                            <div className="flex items-center gap-2 flex-wrap">
                                {!requiresEntitySelection && !entitiesLoading && (
                                    <>
                                        {crossEntityBanks.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setIncludeCrossEntityBanks(prev => !prev)}
                                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                                                    includeCrossEntityBanks
                                                        ? 'bg-purple-100 text-purple-900 border-purple-300 shadow-2xs'
                                                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                                }`}
                                                title="Show counterparties from other group entities for indicative market benchmark comparison"
                                            >
                                                <span>🌐</span>
                                                <span>Group Benchmark Banks ({crossEntityBanks.length})</span>
                                                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${includeCrossEntityBanks ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                                                    {includeCrossEntityBanks ? 'Active' : 'Off'}
                                                </span>
                                            </button>
                                        )}
                                        {displayedBanks && displayedBanks.length > 0 && (
                                            <>
                                                {selectedBanks.length < displayedBanks.length && (
                                                    <button
                                                        type="button"
                                                        onClick={handleSelectAllBanks}
                                                        disabled={isSelectingAll}
                                                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-50"
                                                        title="Select all available counterparty banks"
                                                    >
                                                        {isSelectingAll ? (
                                                            <RefreshCw size={12} className="animate-spin text-blue-600" />
                                                        ) : (
                                                            <CheckSquare size={13} className="text-blue-600" />
                                                        )}
                                                        Select All
                                                    </button>
                                                )}
                                                {selectedBanks.length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={handleDeselectAllBanks}
                                                        disabled={isSelectingAll}
                                                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                                        title="Deselect all counterparty banks"
                                                    >
                                                        <Square size={13} className="text-gray-500" /> Deselect All
                                                    </button>
                                                )}
                                            </>
                                        )}
                                        <span className="text-xs font-medium bg-black text-white px-3 py-1 rounded-full shrink-0">
                                            {selectedBanks.length} Selected
                                        </span>
                                    </>
                                )}
                                {requiresEntitySelection && (
                                    <span className="text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-2xs animate-fade-in">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                                        Select Entity First
                                    </span>
                                )}
                            </div>
                        </div>

                        {entitiesLoading ? (
                            <div className="flex-1 flex flex-col items-center justify-center py-20 text-center text-slate-400">
                                <RefreshCw size={24} className="animate-spin text-indigo-500 mb-3" />
                                <span className="text-xs font-semibold text-slate-600">Loading authorized entities & banks...</span>
                            </div>
                        ) : requiresEntitySelection ? (
                            <div className="flex-1 flex flex-col items-center justify-center py-16 px-6 text-center bg-slate-50/70 rounded-2xl border-2 border-dashed border-indigo-200/90 my-auto animate-fade-in">
                                <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mb-4 shadow-sm">
                                    <Building size={32} className="text-indigo-600" />
                                </div>
                                <h4 className="text-base font-bold text-slate-900 mb-1.5">
                                    Select a Requesting Legal Entity
                                </h4>
                                <p className="text-xs text-slate-500 max-w-md leading-relaxed mb-5">
                                    Quotes, bank counterparty credit limits, and dealer routing are configured specifically per requesting legal entity. Please select your entity in <strong>Trade Details</strong> on the left to reveal authorized counterparties and pricing benchmarks.
                                </p>
                                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-indigo-200 text-indigo-700 text-xs font-bold shadow-2xs">
                                    <span className="text-base leading-none">👈</span>
                                    <span>Step 1: Choose Legal Entity</span>
                                </div>
                            </div>
                        ) : (
                            <>

                        {includeCrossEntityBanks && crossEntityBanks.length > 0 && (
                            <div className="mb-5 p-3 sm:p-3.5 rounded-2xl bg-purple-50/90 border border-purple-200 text-purple-900 flex items-center justify-between gap-3 text-xs animate-fade-in shadow-2xs">
                                <div className="flex items-center gap-2.5">
                                    <span className="text-base shrink-0">🌐</span>
                                    <div>
                                        <strong className="block text-purple-950 font-bold uppercase tracking-wider text-[10px]">Cross-Entity Benchmark Mode Enabled</strong>
                                        <span className="text-purple-800/90 text-[11px]">
                                            Including {crossEntityBanks.length} counterparty bank(s) from other group entities. All cross-entity counterparties are strictly locked to <strong>Indicative benchmark only</strong>.
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIncludeCrossEntityBanks(false)}
                                    className="text-purple-700 hover:text-purple-900 font-bold underline text-[11px] shrink-0 cursor-pointer"
                                >
                                    Hide
                                </button>
                            </div>
                        )}

                        {hasMixedBases && (
                            <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm animate-fade-in-up">
                                <div className="flex items-center gap-2.5">
                                    <AlertCircle size={18} className="text-amber-600 shrink-0" />
                                    <div>
                                        <strong className="block text-amber-950 font-bold uppercase tracking-wider text-[10px]">Mixed Base Types Selected</strong>
                                        <span>
                                            {selectedBanks.filter(b => (b.quotationBase || formData.quotationBase) === 'Execution').length} Execution, {selectedBanks.filter(b => (b.quotationBase || formData.quotationBase) === 'Indicative').length} Indicative counterparty bases.
                                        </span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => handleMasterQuotationBaseChange(formData.quotationBase)}
                                    className="px-3 py-1.5 bg-amber-200/90 hover:bg-amber-300 text-amber-950 font-bold rounded-xl text-[11px] transition-colors shrink-0 shadow-sm"
                                >
                                    Sync All to {formData.quotationBase}
                                </button>
                            </div>
                        )}

                        {/* 1-Click Alternative Value Date Toolbar for selected banks - appears only if dates are not synced */}
                        {formData.type === 'FX_SPOT' && selectedBanks.length > 0 && hasUnsyncedBankDates && (
                            <div className="mb-5 p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-blue-50/70 via-slate-50 to-indigo-50/60 border border-blue-100 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs animate-fade-in-up">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-2xs shrink-0">
                                        <Calendar size={15} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="font-extrabold text-blue-950 text-xs uppercase tracking-wide">Alternative Value Date Sync</span>
                                            <span className="text-[10px] font-bold bg-blue-100/90 text-blue-800 px-2 py-0.5 rounded-full">
                                                {selectedBanks.filter(b => b.allowAlternativeValueDate).length} of {selectedBanks.length} Allowed
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-gray-500 mt-0.5">
                                            Master settlement date: <strong className="text-gray-800">{formData.valueDate ? formatDate(formData.valueDate) : 'Not specified'}</strong>
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => toggleAllAlternativeValueDate(true)}
                                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-[11px] transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
                                        title="Allow all selected banks to propose alternative value dates"
                                    >
                                        <CheckCircle2 size={13} /> Allow for All Banks
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => toggleAllAlternativeValueDate(false)}
                                        className="px-3 py-1.5 bg-white hover:bg-gray-100 text-gray-700 font-semibold border border-gray-200 rounded-xl text-[11px] transition-colors shadow-2xs cursor-pointer"
                                        title="Lock all selected banks to fixed value date"
                                    >
                                        Disallow for All
                                    </button>
                                    <button
                                        type="button"
                                        onClick={applyValueDateToAllBanks}
                                        className="px-3 py-1.5 bg-white hover:bg-gray-100 text-blue-700 font-semibold border border-blue-200 rounded-xl text-[11px] transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
                                        title="Apply master value date to all selected banks"
                                    >
                                        <Copy size={12} /> Sync Master Date
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Mind-Reader Smart Recommendation Banner (Appears only when user hasn't selected counterparties yet) */}
                        {recommendations.length > 0 && selectedBanks.length === 0 && (
                            <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-blue-50/90 via-indigo-50/90 to-sky-50/90 border border-blue-200/90 flex flex-wrap items-center justify-between gap-3 shadow-xs animate-fade-in">
                                <div className="flex items-center gap-3">
                                    <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs shrink-0">
                                        <Sparkles size={17} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-extrabold text-blue-950 uppercase tracking-wide">
                                                Smart Counterparty Suggestions
                                            </span>
                                            <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full border border-blue-200">
                                                {formData.type === 'FX_SPOT' ? `${formData.buyCurrency}/${formData.sellCurrency}` : 'T-Bills'}
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-blue-800/80 mt-0.5 font-medium">
                                            Historical leaders: {recommendations.map(r => r.bank_name).join(', ')}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-900 cursor-pointer select-none bg-white/70 hover:bg-white px-2.5 py-1 rounded-lg border border-blue-200 transition-colors">
                                        <input
                                            type="checkbox"
                                            checked={includeHistoricalTariffs}
                                            onChange={(e) => setIncludeHistoricalTariffs(e.target.checked)}
                                            className="w-3.5 h-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                                        />
                                        <span>Include Historical Tariffs</span>
                                    </label>
                                    <button
                                        type="button"
                                        onClick={handleApplySmartSelection}
                                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer shrink-0"
                                    >
                                        <Sparkles size={13} /> Auto-Select Top {recommendations.length}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Offline Deal Executed Rate(s) & Reference Card (Manual Deal Mode) */}
                        {isManualDealMode && (
                            <div className="mb-5 p-4 sm:p-5 rounded-2xl bg-amber-50/90 border-2 border-amber-300 text-amber-950 space-y-4 shadow-sm animate-fade-in">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 mb-1">
                                            📞 Direct Offline Deal Recording
                                        </span>
                                        <h4 className="text-sm font-bold text-amber-950">
                                            Executed Rate(s) & Bank Deal Reference
                                        </h4>
                                        <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                                            Select one manual-recording bank below and enter the executed rate(s) agreed offline. The deal will be logged as completed with a frozen CBE / Interbank market benchmark snapshot and zero emails sent to the bank.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setIsManualDealMode(false)}
                                        className="text-[11px] font-bold text-amber-800 hover:text-amber-950 bg-white border border-amber-200 px-2.5 py-1 rounded-lg shrink-0 cursor-pointer"
                                    >
                                        Exit Manual Mode
                                    </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                    {formData.type === 'FX_SPOT' ? (
                                        pairs.map((p, idx) => (
                                            <div key={p.id} className="bg-white p-3 rounded-xl border border-amber-200">
                                                <label className="block text-[10px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                                                    Executed Rate — Leg #{idx + 1} ({p.direction || 'Buy'} {p.buyCurrency}/{p.sellCurrency}) <span className="text-rose-600">*</span>
                                                </label>
                                                <input
                                                    type="number"
                                                    step="0.0001"
                                                    placeholder="e.g. 48.5500"
                                                    value={manualRatesByPair[p.id] || ''}
                                                    onChange={(e) => setManualRatesByPair(prev => ({ ...prev, [p.id]: e.target.value }))}
                                                    className="w-full h-9 bg-amber-50/40 border border-amber-300 rounded-lg px-3 text-sm font-mono font-bold text-gray-900 focus:outline-none focus:border-amber-600"
                                                />
                                            </div>
                                        ))
                                    ) : (
                                        <div className="bg-white p-3 rounded-xl border border-amber-200">
                                            <label className="block text-[10px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                                                Executed T-Bill Yield / Rate (%) <span className="text-rose-600">*</span>
                                            </label>
                                            <input
                                                type="number"
                                                step="0.0001"
                                                placeholder="e.g. 26.4500"
                                                value={manualTbillRate}
                                                onChange={(e) => setManualTbillRate(e.target.value)}
                                                className="w-full h-9 bg-amber-50/40 border border-amber-300 rounded-lg px-3 text-sm font-mono font-bold text-gray-900 focus:outline-none focus:border-amber-600"
                                            />
                                        </div>
                                    )}

                                    <div className="bg-white p-3 rounded-xl border border-amber-200">
                                        <label className="block text-[10px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                                            Bank Deal Reference / Ticket # (Optional)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. FX-2026-99412 or Phone Dealer Name"
                                            value={manualDealReference}
                                            onChange={(e) => setManualDealReference(e.target.value)}
                                            className="w-full h-9 bg-amber-50/40 border border-amber-300 rounded-lg px-3 text-xs font-medium text-gray-900 focus:outline-none focus:border-amber-600"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col gap-3.5 flex-1 relative z-10">
                            {displayedBanks.map(bank => {
                                const isSelected = selectedBanks.find(b => b.id === bank.bank_id);
                                const rec = recommendations.find(r => r.bank_id === bank.bank_id);
                                const analytics = bankAnalytics[bank.bank_id] || rec;
                                const hasApprover = bank.contacts?.some(c => c.role === 'APPROVER');
                                const isManualBank = Boolean(bank.allow_manual_recording || bank.bank?.allow_manual_recording);
                                return (
                                    <div
                                        key={bank.id}
                                        className={`p-3.5 sm:p-4 rounded-2xl border transition-all relative ${
                                            isSelected ? 'border-slate-900 bg-slate-50/70 shadow-xs ring-1 ring-slate-900/10' : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                                    isSelected ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-100 text-slate-500'
                                                }`}>
                                                    <Landmark size={17} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <h4 className="font-bold text-xs sm:text-sm text-slate-900 truncate leading-snug">
                                                            {bank.bank?.name || `Bank ${bank.bank_id}`}
                                                        </h4>
                                                        {isManualBank && (
                                                            <span
                                                                className="inline-flex items-center gap-1 text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded-full uppercase tracking-wider"
                                                                title="System Owner enabled Manual / Offline Recording for this bank. Zero emails are sent to this bank."
                                                            >
                                                                📞 Manual / Offline Recording
                                                            </span>
                                                        )}
                                                        {analytics?.is_top_recommended && (
                                                            <span className="inline-flex items-center gap-1 text-[9px] font-extrabold text-blue-800 bg-blue-100/90 border border-blue-300 px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                                                                <Sparkles size={10} className="text-blue-600 shrink-0" />
                                                                Top Pick
                                                            </span>
                                                        )}
                                                        {hasApprover && !isManualBank && (
                                                            <span className="text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded uppercase tracking-wider" title="Counterparty has internal bank approver contact configured">
                                                                Approver Layer
                                                            </span>
                                                        )}
                                                        {bank.is_cross_entity && (
                                                            <span className="inline-flex items-center gap-1 text-[9px] font-bold bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.5 rounded uppercase tracking-wider" title="Counterparty from another group entity invited for indicative benchmarking">
                                                                🌐 Group Benchmark
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 truncate mt-0.5" title={bank.emails}>
                                                        {isManualBank
                                                            ? (bank.emails ? `${bank.emails} (Emails Air-Gapped)` : 'Offline / Phone Execution Enabled (Emails Air-Gapped)')
                                                            : (bank.emails || 'No contact email configured')}
                                                    </p>
                                                    {analytics?.badges && analytics.badges.length > 0 ? (
                                                        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                                                            {analytics.badges.map((badge, bIdx) => {
                                                                const isNegative = badge.startsWith('⚠️');
                                                                const isSpecialist = badge.startsWith('⭐');
                                                                const isCompetitor = badge.startsWith('🎯');
                                                                const isMega = badge.startsWith('🏛️');

                                                                let colorClasses = "bg-blue-50 text-blue-700 border-blue-200/80";
                                                                if (isNegative) colorClasses = "bg-amber-50 text-amber-800 border-amber-300";
                                                                else if (isSpecialist) colorClasses = "bg-emerald-50 text-emerald-800 border-emerald-300";
                                                                else if (isCompetitor) colorClasses = "bg-indigo-50 text-indigo-800 border-indigo-200";
                                                                else if (isMega) colorClasses = "bg-purple-50 text-purple-800 border-purple-200";

                                                                return (
                                                                    <span
                                                                        key={bIdx}
                                                                        className={`inline-flex items-center gap-1 text-[9px] font-bold border px-2 py-0.5 rounded-full ${colorClasses}`}
                                                                    >
                                                                        {badge}
                                                                    </span>
                                                                );
                                                            })}
                                                        </div>
                                                    ) : rec?.highlight ? (
                                                        <div className="mt-1.5">
                                                            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-full">
                                                                <Sparkles size={10} className="text-blue-500 shrink-0" />
                                                                {rec.highlight}
                                                            </span>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {isSelected && (() => {
                                                    const divergence = getBankDivergence(isSelected);
                                                    if (!divergence.isDivergent) return null;
                                                    return (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleResyncBank(bank.bank_id)}
                                                            title="Re-sync this bank's parameters with main quotation details"
                                                            className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 transition-all flex items-center gap-1 shadow-2xs cursor-pointer animate-fade-in"
                                                        >
                                                            <RotateCcw size={12} className="text-amber-700" />
                                                            <span>Re-Sync</span>
                                                        </button>
                                                    );
                                                })()}
                                                <button
                                                    type="button"
                                                    onClick={() => handleBankToggle(bank)}
                                                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                                                        isSelected ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200' : 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'
                                                    }`}
                                                >
                                                    {isSelected ? 'Remove' : 'Select'}
                                                </button>
                                            </div>
                                        </div>

                                        {isSelected && (() => {
                                            const isMultiPairMode = formData.type === 'FX_SPOT' && pairs.length > 1;
                                            const curTabId = bankActivePairTab[bank.bank_id] || pairs[activePairIndex]?.id || pairs[0]?.id;
                                            const curPair = pairs.find(p => p.id === curTabId) || pairs[activePairIndex] || pairs[0] || {};
                                            const rawPairCfg = (isSelected.customPairTariffs && isSelected.pairConfigs && isSelected.pairConfigs[curTabId])
                                                ? isSelected.pairConfigs[curTabId]
                                                : null;

                                            const effectiveValueDate = rawPairCfg
                                                ? (rawPairCfg._dateCustomized ? rawPairCfg.valueDate : (curPair.valueDate || isSelected.valueDate || formData.valueDate || ''))
                                                : (isSelected._dateCustomized && isSelected.valueDate ? isSelected.valueDate : (curPair.valueDate || isSelected.valueDate || formData.valueDate || ''));

                                            const effectiveAltDate = rawPairCfg
                                                ? (rawPairCfg._altCustomized ? Boolean(rawPairCfg.allowAlternativeValueDate) : Boolean(curPair.allowAlternativeValueDate ?? isSelected.allowAlternativeValueDate ?? false))
                                                : (isSelected._altCustomized ? Boolean(isSelected.allowAlternativeValueDate) : Boolean(curPair.allowAlternativeValueDate ?? isSelected.allowAlternativeValueDate ?? false));

                                            const effectiveBase = isSelected.is_cross_entity
                                                ? 'Indicative'
                                                : (rawPairCfg
                                                    ? (rawPairCfg._baseCustomized && rawPairCfg.quotationBase ? rawPairCfg.quotationBase : (curPair.quotationBase || isSelected.quotationBase || formData.quotationBase || 'Execution'))
                                                    : (isSelected._baseCustomized && isSelected.quotationBase ? isSelected.quotationBase : (curPair.quotationBase || isSelected.quotationBase || formData.quotationBase || 'Execution')));

                                            const effectiveDocVis = isSelected.is_cross_entity
                                                ? false
                                                : (rawPairCfg
                                                    ? (rawPairCfg._docCustomized && rawPairCfg.isDocumentVisible !== undefined ? rawPairCfg.isDocumentVisible : (effectiveBase === 'Execution'))
                                                    : (isSelected._docCustomized && isSelected.isDocumentVisible !== undefined ? isSelected.isDocumentVisible : (effectiveBase === 'Execution')));

                                            const activeCfg = rawPairCfg
                                                ? {
                                                    ...rawPairCfg,
                                                    quotationBase: effectiveBase,
                                                    isDocumentVisible: effectiveDocVis,
                                                    valueDate: effectiveValueDate,
                                                    allowAlternativeValueDate: effectiveAltDate
                                                }
                                                : {
                                                    costMin: isSelected.costMin ?? 0,
                                                    costPercent: isSelected.costPercent ?? 0,
                                                    costMax: isSelected.costMax ?? 0,
                                                    costFlat: isSelected.costFlat ?? 0,
                                                    quotationBase: effectiveBase,
                                                    isDocumentVisible: effectiveDocVis,
                                                    valueDate: effectiveValueDate,
                                                    allowAlternativeValueDate: effectiveAltDate
                                                };

                                            const thisBankConflict = bankConflict && (String(bankConflict.bankId) === String(bank.bank_id) || String(bankConflict.bankId) === String(bank.id));

                                            return (
                                                <div className="animate-fade-in-up space-y-2.5 pt-3 mt-2.5 border-t border-slate-200/80">
                                                    {thisBankConflict && (
                                                        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-800 animate-fade-in">
                                                            <AlertTriangle size={14} className="text-rose-600 shrink-0 mt-0.5" />
                                                            <div>
                                                                <span className="font-bold text-rose-950 block text-xs">Bank Leg Collision Detected</span>
                                                                <p className="text-[11px] text-rose-700 leading-tight mt-0.5">
                                                                    {thisBankConflict.message}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Multi-Pair Scope Switcher */}
                                                    {isMultiPairMode && (
                                                        <div className="space-y-2">
                                                            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-100/90 border border-slate-200 text-xs">
                                                                <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                                                    <SlidersHorizontal size={12} className="text-blue-600" />
                                                                    Tariffs Scope:
                                                                </span>
                                                                <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 shadow-2xs">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => toggleBankPairCustomization(bank.bank_id, false)}
                                                                        className={`px-2.5 py-0.5 rounded text-[10px] font-semibold transition-all ${
                                                                            !isSelected.customPairTariffs ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                                                                        }`}
                                                                    >
                                                                        Same for All
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => toggleBankPairCustomization(bank.bank_id, true)}
                                                                        className={`px-2.5 py-0.5 rounded text-[10px] font-semibold transition-all ${
                                                                            isSelected.customPairTariffs ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                                                                        }`}
                                                                    >
                                                                        Customize per Pair
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            {/* Bank Pair Tabs */}
                                                            {isSelected.customPairTariffs && (
                                                                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                                                                    {pairs.map((p, pIdx) => {
                                                                        const isTabActive = curTabId === p.id;
                                                                        const pCfg = isSelected.pairConfigs?.[p.id];
                                                                        const isLegInvisible = pCfg?._baseCustomized && pCfg?.quotationBase === 'Invisible';
                                                                        return (
                                                                            <button
                                                                                key={p.id}
                                                                                type="button"
                                                                                onClick={() => setBankActivePairTab(prev => ({ ...prev, [bank.bank_id]: p.id }))}
                                                                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all border shrink-0 flex items-center gap-1 ${
                                                                                    isTabActive 
                                                                                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs' 
                                                                                        : isLegInvisible
                                                                                            ? 'bg-slate-50 text-slate-400 border-dashed border-slate-300'
                                                                                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                                                                }`}
                                                                            >
                                                                                <span className={isLegInvisible ? 'line-through opacity-70' : ''}>{p.buyCurrency}/{p.sellCurrency}</span>
                                                                                <span className={`text-[8px] px-1 py-0.2 rounded font-semibold ${
                                                                                    isTabActive 
                                                                                        ? 'bg-slate-700 text-slate-200' 
                                                                                        : isLegInvisible
                                                                                            ? 'bg-slate-200 text-slate-500'
                                                                                            : 'bg-slate-100 text-slate-500'
                                                                                }`}>
                                                                                    {isLegInvisible ? 'Invisible' : `P${pIdx + 1}`}
                                                                                </span>
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}

                                                            {isSelected.customPairTariffs && (() => {
                                                                const divergence = getBankDivergence(isSelected);
                                                                const isCurInvisible = activeCfg.quotationBase === 'Invisible';
                                                                return (
                                                                    <div className={`flex items-center justify-between text-[10px] font-semibold px-2.5 py-1.5 rounded-lg flex-wrap gap-2 ${
                                                                        isCurInvisible
                                                                            ? 'text-slate-600 bg-slate-100/90 border border-slate-200'
                                                                            : 'text-blue-700 bg-blue-50/70 border border-blue-200/60'
                                                                    }`}>
                                                                        <span>
                                                                            Configuring tariffs specifically for <span className="font-bold">{curPair.buyCurrency}/{curPair.sellCurrency}</span>
                                                                            {isCurInvisible && <span className="text-slate-500 font-normal"> (Invisible to this bank)</span>}
                                                                        </span>
                                                                        {divergence.curTabDivergent && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleResyncBankLeg(bank.bank_id, curTabId)}
                                                                                title={`Re-sync ${curPair.buyCurrency}/${curPair.sellCurrency} for this bank with main quote`}
                                                                                className="text-[10px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-2 py-0.5 rounded-md flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                                                            >
                                                                                <RotateCcw size={10} className="text-amber-700" />
                                                                                Re-Sync This Leg
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}
                                                        </div>
                                                    )}

                                                    {/* Bank Tariff Fees Box */}
                                                    {(() => {
                                                        if (activeCfg.quotationBase === 'Invisible') {
                                                            return (
                                                                <div className="py-2 px-3 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-400 italic">
                                                                    Leg is Invisible to this bank (0 fees applied)
                                                                </div>
                                                            );
                                                        }
                                                        const costKey = isSelected.customPairTariffs ? `${bank.bank_id}_${curTabId}` : String(bank.bank_id);
                                                        const hasConfiguredCost = Boolean(
                                                            (activeCfg.costMin && activeCfg.costMin > 0) ||
                                                            (activeCfg.costPercent && activeCfg.costPercent > 0) ||
                                                            (activeCfg.costMax && activeCfg.costMax > 0) ||
                                                            (activeCfg.costFlat && activeCfg.costFlat > 0)
                                                        );
                                                        const isCostVisible = hasConfiguredCost || Boolean(expandedCosts[costKey]);

                                                        if (!isCostVisible) {
                                                            return (
                                                                <div className="flex items-center justify-between py-1.5 px-2.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs">
                                                                    <span className="text-[10px] text-slate-500 font-medium flex items-center gap-1.5">
                                                                        <DollarSign size={11} className="text-slate-400 shrink-0" />
                                                                        No Bank Tariff Fees (0 fees applied)
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setExpandedCosts(prev => ({ ...prev, [costKey]: true }))}
                                                                        className="text-[10px] font-bold text-blue-600 hover:text-blue-800 transition-colors flex items-center gap-1 cursor-pointer bg-white px-2 py-0.5 rounded-md border border-blue-200 hover:border-blue-300 shadow-2xs"
                                                                    >
                                                                        + Add Tariff Fees
                                                                    </button>
                                                                </div>
                                                            );
                                                        }

                                                        return (
                                                            <div className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2 animate-fade-in">
                                                                <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-200/60">
                                                                    <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1">
                                                                        <DollarSign size={11} className="text-blue-600 shrink-0" />
                                                                        Bank Tariff Fees
                                                                    </span>
                                                                    <div className="flex items-center gap-2">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRetrieveLastCosts(bank.bank_id, isSelected.customPairTariffs ? curTabId : null)}
                                                                            className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded-md flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                                                                            title="Retrieve and apply the latest recorded tariff parameters for this bank"
                                                                        >
                                                                            <RotateCcw size={10} className="text-indigo-600" />
                                                                            Retrieve Last Cost
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleClearCosts(bank.bank_id, isSelected.customPairTariffs ? curTabId : null, costKey)}
                                                                            className="text-[10px] font-bold text-rose-600 hover:text-rose-800 hover:underline cursor-pointer"
                                                                            title="Reset costs to 0 and collapse"
                                                                        >
                                                                            Hide / Clear
                                                                        </button>
                                                                    </div>
                                                                </div>

                                                                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                                                                    <div>
                                                                        <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">Min Cost</label>
                                                                        <input
                                                                            type="number"
                                                                            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-slate-900 font-bold text-slate-900 shadow-2xs [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                            value={activeCfg.costMin}
                                                                            onChange={e => {
                                                                                const val = parseFloat(e.target.value) || 0;
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'costMin', val);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'costMin', val);
                                                                                }
                                                                            }}
                                                                        />
                                                                    </div>
                                                                    <div>
                                                                        <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">Cost %</label>
                                                                        <input
                                                                            type="number"
                                                                            step="0.01"
                                                                            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-slate-900 font-bold text-slate-900 shadow-2xs [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                            value={activeCfg.costPercent}
                                                                            onChange={e => {
                                                                                const val = parseFloat(e.target.value) || 0;
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'costPercent', val);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'costPercent', val);
                                                                                }
                                                                            }}
                                                                        />
                                                                    </div>
                                                                    <div>
                                                                        <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate" title="0 or left empty means no ceiling limit">
                                                                            Max Cost
                                                                        </label>
                                                                        <input
                                                                            type="number"
                                                                            placeholder="0 (No Cap)"
                                                                            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-slate-900 font-bold text-slate-900 shadow-2xs [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                            value={activeCfg.costMax}
                                                                            onChange={e => {
                                                                                const val = parseFloat(e.target.value) || 0;
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'costMax', val);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'costMax', val);
                                                                                }
                                                                            }}
                                                                        />
                                                                    </div>
                                                                    <div>
                                                                        <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">Flat Fee</label>
                                                                        <input
                                                                            type="number"
                                                                            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs outline-none focus:border-slate-900 font-bold text-slate-900 shadow-2xs [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                                            value={activeCfg.costFlat}
                                                                            onChange={e => {
                                                                                const val = parseFloat(e.target.value) || 0;
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'costFlat', val);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'costFlat', val);
                                                                                }
                                                                            }}
                                                                        />
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Symmetric Parameters Grid (Matches the 4 columns of the Tariff Fees above) */}
                                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
                                                        <div>
                                                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">Base Type</label>
                                                            {bank.is_cross_entity ? (
                                                                <div className="h-8 flex items-center px-2 bg-purple-50 border border-purple-200 rounded-lg text-[11px] font-bold text-purple-800 shadow-2xs truncate">
                                                                    🌐 Indicative
                                                                </div>
                                                            ) : (
                                                                <BaseTypeDropdown
                                                                    value={activeCfg.quotationBase || formData.quotationBase || 'Execution'}
                                                                    allowInvisible={Boolean(isSelected.customPairTariffs)}
                                                                    onChange={val => {
                                                                        if (isSelected.customPairTariffs) {
                                                                            updateBankPairConfig(bank.bank_id, curTabId, 'quotationBase', val);
                                                                        } else {
                                                                            updateBankCost(bank.bank_id, 'quotationBase', val);
                                                                        }
                                                                    }}
                                                                />
                                                            )}
                                                        </div>

                                                        <div className={activeCfg.quotationBase === 'Invisible' ? 'opacity-40 pointer-events-none' : ''}>
                                                            <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">Documents</label>
                                                            {bank.is_cross_entity ? (
                                                                <div className="h-8 flex items-center px-2 bg-slate-50 border border-slate-200 rounded-lg text-[10px] text-gray-400 italic">
                                                                    Omitted
                                                                </div>
                                                            ) : (
                                                                <label className="flex items-center gap-1.5 h-8 px-2.5 py-1 rounded-lg border border-gray-200 bg-white cursor-pointer text-[11px] text-gray-700 font-medium shadow-2xs select-none hover:bg-slate-50">
                                                                    <input
                                                                        type="checkbox"
                                                                        className="rounded border-gray-300 text-black focus:ring-black"
                                                                        checked={activeCfg.isDocumentVisible !== false}
                                                                        onChange={e => {
                                                                            const val = e.target.checked;
                                                                            if (isSelected.customPairTariffs) {
                                                                                updateBankPairConfig(bank.bank_id, curTabId, 'isDocumentVisible', val);
                                                                            } else {
                                                                                updateBankCost(bank.bank_id, 'isDocumentVisible', val);
                                                                            }
                                                                        }}
                                                                    />
                                                                    <span className="truncate">Visible to Bank</span>
                                                                </label>
                                                            )}
                                                        </div>

                                                        {formData.type === 'FX_SPOT' ? (
                                                            <>
                                                                <div className={activeCfg.quotationBase === 'Invisible' ? 'opacity-40 pointer-events-none' : ''}>
                                                                    <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">
                                                                        Value Date{isSelected.customPairTariffs ? ` (${curPair.buyCurrency}/${curPair.sellCurrency})` : ''}
                                                                    </label>
                                                                    <FormattedDateInput
                                                                        min={windowStartDate || todayStr}
                                                                        className="w-full h-8 bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs outline-none focus:border-black font-semibold text-gray-900 shadow-2xs"
                                                                        value={activeCfg.valueDate || ''}
                                                                        onChange={e => {
                                                                            const val = e.target.value;
                                                                            if (val && windowStartDate && val < windowStartDate) {
                                                                                toast.warn(`Value Date for ${bank.bank?.name || 'bank'} cannot be earlier than quotation window date (${formatDate(windowStartDate)}). Setting to ${formatDate(windowStartDate)}.`);
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'valueDate', windowStartDate);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'valueDate', windowStartDate);
                                                                                }
                                                                            } else {
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'valueDate', val);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'valueDate', val);
                                                                                }
                                                                            }
                                                                        }}
                                                                    />
                                                                </div>

                                                                <div className={activeCfg.quotationBase === 'Invisible' ? 'opacity-40 pointer-events-none' : ''}>
                                                                    <label className="block text-[9px] font-bold text-gray-500 uppercase tracking-wider mb-1 h-3.5 truncate">Settlement Alt</label>
                                                                    <label className="flex items-center gap-1.5 h-8 px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:border-blue-300 cursor-pointer text-[11px] font-medium shadow-2xs select-none transition-colors">
                                                                        <input
                                                                            type="checkbox"
                                                                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-600"
                                                                            checked={activeCfg.allowAlternativeValueDate ?? false}
                                                                            onChange={e => {
                                                                                const val = e.target.checked;
                                                                                if (isSelected.customPairTariffs) {
                                                                                    updateBankPairConfig(bank.bank_id, curTabId, 'allowAlternativeValueDate', val);
                                                                                } else {
                                                                                    updateBankCost(bank.bank_id, 'allowAlternativeValueDate', val);
                                                                                }
                                                                            }}
                                                                        />
                                                                        <span className={`truncate ${activeCfg.allowAlternativeValueDate ? 'text-blue-700 font-semibold' : 'text-gray-600'}`}>
                                                                            Allow Alt Date
                                                                        </span>
                                                                    </label>
                                                                </div>
                                                            </>
                                                        ) : null}
                                                    </div>

                                                    {bank.is_cross_entity && (
                                                        <div className="p-2.5 bg-purple-50/70 border border-purple-200 rounded-xl text-[11px] text-purple-900 leading-snug flex items-start gap-1.5 mt-2">
                                                            <Info size={13} className="text-purple-600 shrink-0 mt-0.5" />
                                                            <span>
                                                                <strong>Group Benchmark Counterparty:</strong> Invited on behalf of Group Treasury for indicative pricing comparison only. Cannot be awarded for execution.
                                                            </span>
                                                        </div>
                                                    )}

                                                    {formData.type === 'FX_SPOT' && activeCfg.valueDate && windowStartDate && activeCfg.valueDate < windowStartDate && (
                                                        <div className="w-full text-[10px] font-semibold text-rose-600 flex items-center gap-1 mt-1">
                                                            <AlertCircle size={11} /> Value Date ({formatDate(activeCfg.valueDate)}) cannot precede Offer Window ({formatDate(windowStartDate)})
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                );
                            })}
                            {banks.length === 0 && (
                                <div className="col-span-full py-12 text-center text-gray-400 italic">
                                    No quotation banks configured for this entity.
                                </div>
                            )}
                        </div>

                        {!isManualDealMode && hasDateDiscrepancy && (
                            <div className="mt-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-3">
                                <AlertCircle size={18} className="text-rose-600 shrink-0" />
                                <div>
                                    <strong className="block font-bold">Timing / Settlement Conflict</strong>
                                    <span>
                                        {hasInvalidWindowDate
                                            ? `Quotation window (${formatDate(windowStartDate)}) cannot be scheduled after Value Date (${formatDate(targetValueDate)}). Quotations must take place on or before settlement.`
                                            : `One or more counterparties has a Value Date earlier than the quotation Offer Window (${formatDate(windowStartDate)}). A transaction cannot settle before the quotation bidding window occurs.`}
                                    </span>
                                </div>
                            </div>
                        )}

                        {!isManualDealMode && bankConflict && (
                            <div className="mt-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-3">
                                <AlertTriangle size={18} className="text-rose-600 shrink-0" />
                                <div>
                                    <strong className="block font-bold">Counterparty Leg Collision</strong>
                                    <span>{bankConflict.message}</span>
                                </div>
                            </div>
                        )}
                            </>
                        )}

                        {/* Mandatory Legal & Execution Acknowledgment Checkbox (for Execution RFQs) */}
                        {hasExecutionBanks && !isManualDealMode && (
                            <div className="mt-6 p-4 sm:p-5 rounded-2xl bg-amber-50/90 border-2 border-amber-300 text-xs text-amber-950 space-y-2 shadow-sm animate-fade-in-up relative z-0">
                                <div className="flex items-start gap-3">
                                    <input
                                        type="checkbox"
                                        id="legalExecutionAcknowledgment"
                                        checked={legalAcknowledged}
                                        onChange={e => setLegalAcknowledged(e.target.checked)}
                                        className="mt-1 h-4 w-4 rounded border-amber-400 text-amber-700 focus:ring-amber-500 cursor-pointer shrink-0"
                                    />
                                    <label htmlFor="legalExecutionAcknowledgment" className="cursor-pointer font-medium leading-relaxed select-none">
                                        <span className="block text-amber-950 font-bold text-xs uppercase tracking-wider mb-1 flex items-center gap-1.5">
                                            <ShieldAlert size={15} className="text-amber-700" />
                                            Mandatory Counterparty Liability & Execution Acknowledgment <span className="text-rose-600">*</span>
                                        </span>
                                        I confirm and authorize this Firm Execution RFQ on behalf of <strong className="text-gray-900 underline font-semibold">{selectedEntityName}</strong>. I acknowledge that selecting invited bank counterparties is solely our responsibility and that the winning quote automatically awarded at window closure constitutes a direct, legally enforceable settlement obligation between our legal entity and the winning bank. I acknowledge that Grow Treasury operates solely as an independent communications and workflow venue (&ldquo;AS IS&rdquo;) and bears no transaction, credit, execution, or settlement liability.
                                    </label>
                                </div>
                            </div>
                        )}

                        <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-center gap-3">
                            <button
                                type="button"
                                onClick={handleReset}
                                title="Reset entire form to initial blank state"
                                className="w-full sm:w-auto px-6 py-3.5 sm:py-5 rounded-2xl sm:rounded-3xl font-semibold text-sm sm:text-base text-gray-700 bg-gray-100 hover:bg-gray-200 hover:text-gray-900 transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer border border-gray-200"
                            >
                                <RotateCcw size={18} />
                                Reset
                            </button>
                            <button
                                type="submit"
                                disabled={
                                    isSubmitting ||
                                    requiresEntitySelection ||
                                    selectedBanks.length === 0 ||
                                    (!isManualDealMode && (hasDateDiscrepancy || Boolean(bankConflict) || (hasExecutionBanks && !legalAcknowledged))) ||
                                    (isManualDealMode && (
                                        selectedBanks.length !== 1 ||
                                        (formData.type === 'FX_SPOT'
                                            ? pairs.some(p => !manualRatesByPair[p.id] || parseFloat(manualRatesByPair[p.id]) <= 0)
                                            : (!manualTbillRate || parseFloat(manualTbillRate) <= 0))
                                    )) ||
                                    (formData.type === 'FX_SPOT' ? pairs.some(p => !p.amount || parseFloat(p.amount) <= 0) : (!formData.amount || parseFloat(formData.amount) <= 0))
                                }
                                className={`w-full flex-1 py-3.5 sm:py-5 rounded-2xl sm:rounded-3xl font-semibold text-sm sm:text-lg flex items-center justify-center gap-2 sm:gap-3 transition-all shadow-xl disabled:opacity-30 disabled:cursor-not-allowed shrink-0 cursor-pointer ${
                                    isManualDealMode
                                        ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-500/20'
                                        : revisionRfqId
                                        ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-500/20'
                                        : retradeRfqId
                                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/20'
                                        : cloneRfqId
                                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20'
                                        : 'bg-black hover:bg-gray-800 text-white shadow-black/10'
                                }`}
                            >
                                {isManualDealMode ? <CheckCircle2 size={18} /> : revisionRfqId ? <Undo2 size={18} /> : retradeRfqId ? <RefreshCw size={18} /> : cloneRfqId ? <Copy size={18} /> : <Send size={18} />}
                                {isSubmitting
                                    ? (isManualDealMode ? 'Recording Manual Deal...' : revisionRfqId ? 'Resubmitting for Approval...' : retradeRfqId ? 'Launching Re-Trade...' : cloneRfqId ? 'Launching Cloned RFQ...' : 'Processing...')
                                    : (isManualDealMode ? 'Record Completed Manual Deal' : revisionRfqId ? 'Resubmit Quotation for Approval' : retradeRfqId ? 'Launch Re-Trade Quotation' : cloneRfqId ? 'Launch Cloned Quotation' : 'Submit Request for Quotation')}
                            </button>
                        </div>
                    </section>
                </div>
            </form>
        </div>
    );
}
