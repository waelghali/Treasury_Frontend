import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  TrendingUp, Landmark, ArrowLeft, RefreshCw, FileText, FileSpreadsheet,
  ShieldCheck, AlertTriangle, CheckCircle2, Clock, Percent, Activity, Wallet,
  Sparkles, ArrowUpRight, Link2
} from 'lucide-react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine
} from 'recharts';
import { apiRequest, API_BASE_URL } from '../../../services/apiService';

const fmtMoney = (val, ccy = '') => {
  const num = Number(val || 0);
  if (Number.isNaN(num)) return String(val ?? '0.00');
  const txt = num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return ccy ? `${ccy} ${txt}` : txt;
};

const fmtCompact = (val) => {
  const num = Number(val || 0);
  const abs = Math.abs(num);
  if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(num / 1_000).toFixed(0)}K`;
  return num.toFixed(0);
};

const BASIS_BADGES = {
  LEARNED_COUNTERPARTY_LAG: { label: 'Learned Lag AI', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  ERP_DUE_DATE: { label: 'ERP Due Date', cls: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
  OVERDUE_AT_RISK: { label: 'Overdue (50% Haircut)', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  OVERDUE_ERP_DUE_DATE: { label: 'Past Due Date', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  AGED_PAYABLE_IMMINENT: { label: 'Imminent Clearing', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  STANDARD_CLEARING_WINDOW: { label: 'Standard Window', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

const GRADE_STYLES = {
  A: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  B: 'bg-cyan-100 text-cyan-800 border-cyan-300',
  C: 'bg-amber-100 text-amber-800 border-amber-300',
  D: 'bg-rose-100 text-rose-800 border-rose-300',
};

const BRIDGE_STATUS_STYLES = {
  TARIFF_COMPLIANT: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  CASH_MARGIN_RELEASED: 'bg-cyan-100 text-cyan-800 border-cyan-200',
  CUSTODY_VERIFIED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  SETTLED_VERIFIED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  COMMISSION_OVERCHARGE_CLAIM: 'bg-rose-100 text-rose-800 border-rose-300',
  EXCESS_CASH_MARGIN_HELD: 'bg-amber-100 text-amber-900 border-amber-300',
  SETTLED_RATE_OR_FEE_DISCREPANCY: 'bg-rose-100 text-rose-800 border-rose-300',
  OVERDUE_UNSETTLED_DEAL: 'bg-rose-100 text-rose-800 border-rose-300',
  SETTLED_VALUE_DATE_DELAY: 'bg-amber-100 text-amber-800 border-amber-200',
  AWAITING_STATEMENT_OR_VALUE_DATE: 'bg-slate-100 text-slate-700 border-slate-200',
  NO_TARIFF_BENCHMARK: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function CashIntelligenceDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const isEndUser = location.pathname.startsWith('/end-user');
  const basePrefix = isEndUser ? '/end-user' : '/corporate-admin';

  const [activeTab, setActiveTab] = useState('cashflow'); // 'cashflow' | 'forecast' | 'scorecard' | 'bridge'
  const [banks, setBanks] = useState([]);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState('');
  const [bufferInput, setBufferInput] = useState('0');
  const [appliedBuffer, setAppliedBuffer] = useState(0);
  const [benchmarkRate, setBenchmarkRate] = useState(20);

  const [report, setReport] = useState(null);
  const [bridgeReport, setBridgeReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingFmt, setDownloadingFmt] = useState('');
  const [queueFilter, setQueueFilter] = useState('receivables');

  useEffect(() => {
    apiRequest('/reconciliation/banks', 'GET')
      .then((res) => setBanks(Array.isArray(res) ? res : []))
      .catch(() => setBanks([]));
  }, []);

  const fetchIntelligence = useCallback(async (isSilent = false) => {
    if (isSilent) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedCurrency) params.append('currency', selectedCurrency);
      if (selectedBankId) params.append('bank_id', selectedBankId);
      if (appliedBuffer > 0) params.append('minimum_cash_buffer', String(appliedBuffer));
      if (benchmarkRate > 0) params.append('benchmark_annual_rate_pct', String(benchmarkRate));

      const [resCash, resBridge] = await Promise.all([
        apiRequest(`/reconciliation/cash-intelligence?${params.toString()}`, 'GET'),
        apiRequest(`/reconciliation/treasury-bridge?${params.toString()}`, 'GET'),
      ]);
      setReport(resCash);
      setBridgeReport(resBridge);
      if (!selectedCurrency && resCash?.selected_currency) {
        setSelectedCurrency(resCash.selected_currency);
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to load CFO Cash Intelligence');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedCurrency, selectedBankId, appliedBuffer, benchmarkRate]);

  useEffect(() => {
    fetchIntelligence(false);
  }, [fetchIntelligence]);

  const handleExport = async (fmt, endpointBase = 'cash-intelligence', filePrefix = 'CFO_Cash_Intelligence') => {
    const tag = `${endpointBase}_${fmt}`;
    setDownloadingFmt(tag);
    try {
      const params = new URLSearchParams({ format: fmt });
      const ccy = report?.selected_currency || selectedCurrency || 'EGP';
      if (ccy) params.append('currency', ccy);
      if (selectedBankId) params.append('bank_id', selectedBankId);
      if (appliedBuffer > 0) params.append('minimum_cash_buffer', String(appliedBuffer));
      if (benchmarkRate > 0) params.append('benchmark_annual_rate_pct', String(benchmarkRate));

      const token = localStorage.getItem('jwt_token') || localStorage.getItem('token');
      const res = await fetch(`${API_BASE_URL}/reconciliation/${endpointBase}/export?${params.toString()}`, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filePrefix}_${ccy}.${fmt.toLowerCase()}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filePrefix} (${fmt})`);
    } catch (err) {
      toast.error(err?.message || `Failed to export ${fmt}`);
    } finally {
      setDownloadingFmt('');
    }
  };

  const handleLaunchIdleCashRfq = (opp) => {
    if (!opp) return;
    if (isEndUser) {
      navigate(`/end-user/quotations/new?${opp.prefill_url_query}`);
    } else {
      navigate('/corporate-admin/quotations');
      toast.info(
        `Recommended T-Bill Tranche: ${fmtMoney(opp.recommended_rfq_tranche, opp.currency)} (Est. 91d yield: +${fmtMoney(opp.estimated_91d_interest_gain, opp.currency)}). Maker can launch 1-click from End-User view.`
      );
    }
  };

  if (loading && !report) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-[60vh] text-slate-500 gap-3">
        <RefreshCw className="w-7 h-7 animate-spin text-cyan-600" />
        <p className="text-sm font-semibold">Synthesizing Direct Cash Flow, 30-Day Forecast &amp; Closed-Loop Treasury Audit...</p>
      </div>
    );
  }

  const ccy = report?.selected_currency || 'EGP';
  const cf = report?.direct_cash_flow || {};
  const lf = report?.liquidity_forecast || {};
  const bs = report?.bank_scorecard || {};
  const h7 = lf?.horizons?.['7d'] || {};
  const h14 = lf?.horizons?.['14d'] || {};
  const h30 = lf?.horizons?.['30d'] || {};
  const strip = report?.multi_currency_cash_strip || [];

  const bk = bridgeReport?.summary_kpis || {};
  const bridgeAlertsCount =
    (bk.lg_tariff_or_margin_breaches || 0) +
    (bk.shadow_unregistered_lgs_count || 0) +
    (bk.rfq_settlement_exceptions || 0);
  const idleOpp = (bridgeReport?.idle_cash_opportunities || [])[0] || null;

  const statusBadge = (() => {
    const st = lf?.liquidity_status || 'HEALTHY';
    if (st === 'CRITICAL_CASH_DEFICIT') {
      return { text: 'Cash Deficit Alert', cls: 'bg-rose-500/20 text-rose-200 border-rose-400/40' };
    }
    if (st === 'BUFFER_BREACH_WARNING') {
      return { text: 'Minimum Buffer Breach', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/40' };
    }
    if (st === 'STRESS_BUFFER_WATCH') {
      return { text: 'Stress Buffer Watch', cls: 'bg-amber-500/15 text-amber-200 border-amber-400/30' };
    }
    return { text: 'Healthy 30d Runway', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' };
  })();

  return (
    <div className="p-4 sm:p-6 max-w-[1600px] mx-auto space-y-5">
      {/* ==================== 1. EXECUTIVE HERO & CONTROLS ==================== */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-cyan-950 to-slate-900 text-white p-5 sm:p-6 shadow-lg border border-slate-800">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate(`${basePrefix}/reconciliation`)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Overview</span>
              </button>
              <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold uppercase tracking-wider ${statusBadge.cls}`}>
                {statusBadge.text}
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight mt-2 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-cyan-400" />
              <span>CFO Cash Flow, Rolling Liquidity &amp; Closed-Loop Treasury Audit</span>
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              IAS 7 direct cash flows, behavioral 30-day liquidity forecasting, bank fee/float benchmarking, and LG/RFQ closed-loop verification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/10 p-1 border border-white/15">
              {(report?.available_currencies || ['EGP']).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedCurrency(c)}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-all ${
                    ccy === c ? 'bg-cyan-400 text-slate-950 shadow-xs' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <select
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 border border-white/20 text-xs font-semibold text-white"
            >
              <option value="">All Banks Consolidated</option>
              {banks.map((b) => (
                <option key={b.id} value={b.id}>{b.short_name || b.name}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => fetchIntelligence(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              disabled={Boolean(downloadingFmt)}
              onClick={() => handleExport('PDF', 'cash-intelligence', 'CFO_Cash_Intelligence')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold text-white disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5 text-cyan-300" />
              <span>{downloadingFmt === 'cash-intelligence_PDF' ? 'Rendering...' : 'CFO PDF Brief'}</span>
            </button>

            <button
              type="button"
              disabled={Boolean(downloadingFmt)}
              onClick={() => handleExport('XLSX', 'cash-intelligence', 'CFO_Cash_Intelligence')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-sm disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{downloadingFmt === 'cash-intelligence_XLSX' ? 'Exporting...' : '4-Sheet Excel'}</span>
            </button>
          </div>
        </div>

        {strip.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px]">
              Verified Multi-Currency Cash Posture:
            </span>
            {strip.map((item) => (
              <button
                key={item.currency}
                type="button"
                onClick={() => setSelectedCurrency(item.currency)}
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border transition-all ${
                  item.currency === ccy
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-white'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-mono font-extrabold">{fmtMoney(item.verified_cash_balance, item.currency)}</span>
                <span className="text-[10px] text-slate-400">({item.accounts_count} acct)</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ==================== 2. FOUR EXECUTIVE TREASURY KPIS ==================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-cyan-500" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Verified Starting Cash</p>
              <p className="text-xl font-extrabold font-mono text-slate-900 mt-1.5">
                {fmtMoney(lf.verified_starting_cash, ccy)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-cyan-50 text-cyan-600">
              <Landmark className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
            <span>Anchor: <strong>{lf.anchor_date || '—'}</strong></span>
            <span><strong>{(lf.account_cash_positions || []).length}</strong> Active Account(s)</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 relative overflow-hidden">
          <div className={`absolute inset-x-0 top-0 h-1 ${(cf.net_operating_cash_flow || 0) >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`} />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Net Operating Cash Flow</p>
              <p className={`text-xl font-extrabold font-mono mt-1.5 ${(cf.net_operating_cash_flow || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {fmtMoney(cf.net_operating_cash_flow, ccy)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
              <Activity className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
            <span>OCF Margin: <strong>{cf.operating_cash_margin_pct || 0}%</strong></span>
            <span>Sweeps Isolated: <strong>{cf.isolated_sweeps_count || 0}</strong></span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 relative overflow-hidden">
          <div className={`absolute inset-x-0 top-0 h-1 ${(h30.projected_ending_cash || 0) >= appliedBuffer ? 'bg-indigo-500' : 'bg-amber-500'}`} />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">+30d Projected Cash</p>
              <p className="text-xl font-extrabold font-mono text-slate-900 mt-1.5">
                {fmtMoney(h30.projected_ending_cash, ccy)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
            <span>Stress Case: <strong className="font-mono">{fmtMoney(h30.stress_ending_cash)}</strong></span>
            <span>Open Items: <strong>{(lf.open_receivables_total_count || 0) + (lf.open_payables_total_count || 0)}</strong></span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Bank Drag &amp; Claimables</p>
              <p className="text-xl font-extrabold font-mono text-amber-800 mt-1.5">
                {fmtMoney((bs.total_economic_bank_drag || 0) + (bk.total_claimable_bank_recovery || 0), ccy)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
              <Percent className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
            <span>Fee/Float: <strong>{fmtMoney(bs.total_economic_bank_drag)}</strong></span>
            <span className={(bk.total_claimable_bank_recovery || 0) > 0 ? 'text-rose-700 font-bold' : ''}>
              Claimable: {fmtMoney(bk.total_claimable_bank_recovery)}
            </span>
          </div>
        </div>
      </div>

      {/* ==================== 3. PILLAR NAVIGATION TABS ==================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 inline-flex flex-wrap gap-1.5 shadow-2xs">
        {[
          { key: 'cashflow', label: '1. Direct Cash Flow (IAS 7)', badge: 0 },
          { key: 'forecast', label: '2. 7 / 14 / 30-Day Liquidity Forecast', badge: 0 },
          { key: 'scorecard', label: '3. Bank Fee & Float Scorecard', badge: 0 },
          { key: 'bridge', label: '4. Closed-Loop LG & RFQ Deal Audit', badge: bridgeAlertsCount },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all inline-flex items-center gap-2 ${
              activeTab === tab.key
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <span>{tab.label}</span>
            {tab.badge > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-extrabold">
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ==================== TAB 1: IAS 7 DIRECT CASH FLOW ==================== */}
      {activeTab === 'cashflow' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>IAS 7 Direct-Method Hygiene Active:</strong> Cross-bank liquidity sweeps (
                <strong>{cf.isolated_sweeps_count || 0}</strong> lines, Net {fmtMoney(cf.net_interbank_sweeps, ccy)}) and same-day paired error reversals (
                <strong>{cf.excluded_paired_reversals_count || 0}</strong> lines, Gross {fmtMoney(cf.excluded_paired_reversals_gross, ccy)}) are automatically isolated so operating cash flow reflects 100% genuine commercial cash movement.
              </span>
            </div>
            <div className="font-mono font-bold text-emerald-800 shrink-0">
              Daily Avg: +{fmtMoney(cf.avg_daily_operating_inflow)} / -{fmtMoney(cf.avg_daily_operating_outflow)} {ccy}
            </div>
          </div>

          {(cf.period_series || []).length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-extrabold text-slate-900 mb-4">
                Actual Operating Cash Inflows vs. Outflows &amp; Net Cash Generation ({ccy})
              </h3>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={cf.period_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={fmtCompact} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => fmtMoney(v, ccy)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="operating_inflow" name="Operating Inflows" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="operating_outflow" name="Operating Outflows" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                    <Line type="monotone" dataKey="net_operating_cf" name="Net Operating CF" stroke="#0f172a" strokeWidth={2.5} dot={{ r: 4 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-emerald-950 text-white flex justify-between items-center text-xs font-extrabold">
                <span>Operating Cash Inflows (Receipts)</span>
                <span className="font-mono">+{fmtMoney(cf.operating_inflows_total, ccy)}</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(cf.operating_inflow_breakdown || []).length === 0 ? (
                  <div className="p-6 text-center text-slate-400 italic">No operating inflows in selected period.</div>
                ) : (
                  (cf.operating_inflow_breakdown || []).map((r, i) => (
                    <div key={i} className="p-3.5 space-y-1.5">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-semibold text-slate-800">{r.label} <span className="text-slate-400">({r.count})</span></span>
                        <span className="font-mono font-bold text-emerald-700">+{fmtMoney(r.amount)} ({r.share_pct}%)</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, r.share_pct)}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-rose-950 text-white flex justify-between items-center text-xs font-extrabold">
                <span>Operating Cash Outflows (Disbursements)</span>
                <span className="font-mono">-{fmtMoney(cf.operating_outflows_total, ccy)}</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(cf.operating_outflow_breakdown || []).length === 0 ? (
                  <div className="p-6 text-center text-slate-400 italic">No operating outflows in selected period.</div>
                ) : (
                  (cf.operating_outflow_breakdown || []).map((r, i) => (
                    <div key={i} className="p-3.5 space-y-1.5">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-semibold text-slate-800">{r.label} <span className="text-slate-400">({r.count})</span></span>
                        <span className="font-mono font-bold text-rose-700">-{fmtMoney(r.amount)} ({r.share_pct}%)</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-rose-500 rounded-full" style={{ width: `${Math.min(100, r.share_pct)}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold uppercase text-slate-500">Investing Activities (CapEx / Deposits)</p>
              <p className="text-base font-extrabold font-mono text-slate-900 mt-1">{fmtMoney(cf.net_investing_cash_flow, ccy)}</p>
              <p className="text-[11px] text-slate-500 mt-1">Free Cash Flow Proxy: <strong>{fmtMoney(cf.free_cash_flow_proxy, ccy)}</strong></p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold uppercase text-slate-500">Financing Activities (Debt / Equity)</p>
              <p className="text-base font-extrabold font-mono text-slate-900 mt-1">{fmtMoney(cf.net_financing_cash_flow, ccy)}</p>
              <p className="text-[11px] text-slate-500 mt-1">{(cf.financing_breakdown || []).length} financing line category(ies)</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-bold uppercase text-slate-500">Isolated Inter-Bank Sweeps</p>
              <p className="text-base font-extrabold font-mono text-indigo-700 mt-1">{fmtMoney(cf.net_interbank_sweeps, ccy)}</p>
              <p className="text-[11px] text-slate-500 mt-1">In: +{fmtMoney(cf.isolated_sweeps_in)} · Out: -{fmtMoney(cf.isolated_sweeps_out)}</p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: 7 / 14 / 30-DAY LIQUIDITY FORECAST ==================== */}
      {activeTab === 'forecast' && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-extrabold text-slate-700">Minimum Treasury Cash Buffer ({ccy}):</span>
              <input
                type="number"
                min="0"
                step="10000"
                value={bufferInput}
                onChange={(e) => setBufferInput(e.target.value)}
                className="w-40 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold"
              />
              <button
                type="button"
                onClick={() => setAppliedBuffer(Math.max(0, Number(bufferInput || 0)))}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                Apply Policy Threshold
              </button>
            </div>
            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
              <span>
                Lowest 30d Stress Cash: <strong className="font-mono text-slate-900">{fmtMoney(lf.lowest_stress_cash, ccy)}</strong> ({lf.lowest_stress_date})
              </span>
              {idleOpp && (
                <button
                  type="button"
                  onClick={() => handleLaunchIdleCashRfq(idleOpp)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-2xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Deploy {fmtMoney(idleOpp.recommended_rfq_tranche, ccy)} via T-Bill RFQ</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { label: '7-Day Tactical Horizon', data: h7 },
              { label: '14-Day Bi-Weekly Horizon', data: h14 },
              { label: '30-Day Monthly Horizon', data: h30 },
            ].map(({ label, data }) => (
              <div key={label} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-extrabold text-slate-900">{label}</span>
                  <span className="text-[11px] font-mono text-slate-500">{data.target_date || '—'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div className="p-2 rounded-lg bg-emerald-50/70">
                    <p className="text-[10px] text-emerald-700 font-bold uppercase">Expected Inflows</p>
                    <p className="font-mono font-bold text-emerald-900 mt-0.5">+{fmtMoney(data.expected_inflows)}</p>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-50/70">
                    <p className="text-[10px] text-rose-700 font-bold uppercase">Committed Outflows</p>
                    <p className="font-mono font-bold text-rose-900 mt-0.5">-{fmtMoney(data.committed_outflows)}</p>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-600">Baseline Ending Cash:</span>
                  <span className="font-mono font-extrabold text-slate-900">{fmtMoney(data.projected_ending_cash, ccy)}</span>
                </div>
                <div className="flex justify-between items-center text-[11px] text-slate-500">
                  <span>Conservative Stress Case:</span>
                  <span className="font-mono font-bold">{fmtMoney(data.stress_ending_cash, ccy)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <h3 className="text-sm font-extrabold text-slate-900 mb-4">
              30-Day Rolling Cash Runway — Baseline vs. Stress Test ({ccy})
            </h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={lf.daily_projection || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={20} />
                  <YAxis tickFormatter={fmtCompact} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => fmtMoney(v, ccy)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {appliedBuffer > 0 && (
                    <ReferenceLine y={appliedBuffer} stroke="#f59e0b" strokeDasharray="6 4" label={{ value: 'Min Buffer', fontSize: 10, fill: '#b45309' }} />
                  )}
                  <Area type="monotone" dataKey="baseline_cash" name="Baseline Cash Position" stroke="#0891b2" fill="#cffafe" strokeWidth={2.5} />
                  <Area type="monotone" dataKey="stress_cash" name="Conservative Stress Cash" stroke="#6366f1" fill="#e0e7ff" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-slate-900 text-white text-xs font-extrabold">
                Starting Cash Provenance by Bank Account ({ccy})
              </div>
              <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                {(lf.account_cash_positions || []).length === 0 ? (
                  <div className="p-6 text-center text-slate-400 italic">No verified statement or inbox snapshot balances in {ccy}.</div>
                ) : (
                  (lf.account_cash_positions || []).map((a, idx) => (
                    <div key={idx} className="px-4 py-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{a.bank_name} · <span className="font-mono">{a.account_number}</span></p>
                        <p className="text-[11px] text-slate-500">
                          As of {a.as_of_date} · Source: {a.source} {a.is_brs_signed ? '· ✓ BRS Signed' : ''}
                        </p>
                      </div>
                      <span className="font-mono font-extrabold text-slate-900">{fmtMoney(a.balance, ccy)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 bg-indigo-950 text-white text-xs font-extrabold">
                Learned Counterparty Clearing Lag Intelligence (Historical Matches)
              </div>
              <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                {(lf.counterparty_lag_profiles || []).length === 0 ? (
                  <div className="p-6 text-center text-slate-400 italic">
                    Match ERP invoices/bills against bank lines to automatically learn counterparty clearing lags.
                  </div>
                ) : (
                  (lf.counterparty_lag_profiles || []).map((cp, idx) => (
                    <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{cp.entity_name}</p>
                        <p className="text-[11px] text-slate-500">
                          Observed across {cp.historical_matches} cleared match(es) · Range: {cp.min_lag_days}d–{cp.max_lag_days}d
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-mono font-bold text-[11px]">
                          Avg +{cp.avg_clearing_lag_days}d lag
                        </span>
                        <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">{cp.reliability_score_pct}% predictability</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-slate-200/70 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setQueueFilter('receivables')}
                  className={`px-3 py-1 rounded-md ${queueFilter === 'receivables' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}
                >
                  Open Expected Inflows ({lf.open_receivables_total_count || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter('payables')}
                  className={`px-3 py-1 rounded-md ${queueFilter === 'payables' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}
                >
                  Open Committed Outflows ({lf.open_payables_total_count || 0})
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Predicted clearing dates combine explicit ERP due dates + learned counterparty settlement behavior
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto overflow-x-auto">
              {(() => {
                const items = queueFilter === 'receivables' ? (lf.upcoming_receivables || []) : (lf.upcoming_payables || []);
                if (items.length === 0) {
                  return <div className="p-8 text-center text-xs text-slate-400 italic">Zero open items in this queue.</div>;
                }
                return (
                  <table className="min-w-full text-xs divide-y divide-slate-200">
                    <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500">
                      <tr>
                        <th className="px-3 py-2 text-left">ERP Ref</th>
                        <th className="px-3 py-2 text-left">Counterparty</th>
                        <th className="px-3 py-2 text-left">Doc Date</th>
                        <th className="px-3 py-2 text-left">Expected Clearing</th>
                        <th className="px-3 py-2 text-left">Forecast Basis</th>
                        <th className="px-3 py-2 text-right">Amount ({ccy})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((it) => {
                        const badge = BASIS_BADGES[it.prediction_basis] || BASIS_BADGES.STANDARD_CLEARING_WINDOW;
                        return (
                          <tr key={it.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-mono font-bold text-slate-800">{it.reference_number}</td>
                            <td className="px-3 py-2 font-semibold text-slate-800">{it.entity_name}</td>
                            <td className="px-3 py-2 text-slate-500">{it.record_date} ({it.age_days}d ago)</td>
                            <td className="px-3 py-2 font-mono font-bold text-slate-900">
                              {it.expected_clearing_date} <span className="text-slate-400 font-normal">(+{it.days_from_now}d)</span>
                            </td>
                            <td className="px-3 py-2">
                              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-extrabold text-slate-900">
                              {fmtMoney(it.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: BANK FEE & CLEARING FLOAT SCORECARD ==================== */}
      {activeTab === 'scorecard' && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-extrabold text-slate-900">
                Bank Tariff Leakage &amp; Value-Date Float Benchmarking
              </h3>
              <p className="text-[11px] text-slate-500">
                Captures both explicit statement fee lines AND hidden fees deducted inside wire/sweep settlements, plus value-date clearing float cost.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600">Imputed Opportunity Rate (% p.a.):</span>
              <input
                type="number"
                min="1"
                max="50"
                step="0.5"
                value={benchmarkRate}
                onChange={(e) => setBenchmarkRate(Number(e.target.value || 20))}
                className="w-20 px-2.5 py-1 border border-slate-300 rounded-lg font-mono font-bold text-right"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              {(bs.banks || []).length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400 italic">
                  No bank transactions found in {ccy} to compute bank fee &amp; float scorecard.
                </div>
              ) : (
                <table className="min-w-full text-xs divide-y divide-slate-200">
                  <thead className="bg-slate-900 text-white text-[10px] uppercase font-extrabold">
                    <tr>
                      <th className="px-4 py-3 text-left">Bank</th>
                      <th className="px-3 py-3 text-right">Gross Volume ({ccy})</th>
                      <th className="px-3 py-3 text-right">Direct Charges</th>
                      <th className="px-3 py-3 text-right">Hidden Wire/Match Ded.</th>
                      <th className="px-3 py-3 text-right">Effective Fee (bps)</th>
                      <th className="px-3 py-3 text-center">Avg Inflow Float</th>
                      <th className="px-3 py-3 text-right">Imputed Float Cost</th>
                      <th className="px-3 py-3 text-right">Total Economic Drag</th>
                      <th className="px-4 py-3 text-center">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(bs.banks || []).map((b) => (
                      <tr key={b.bank_id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-extrabold text-slate-900">
                          {b.bank_name}
                          <span className="block text-[10px] font-normal text-slate-400">{b.transactions_count} txns</span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-700">{fmtMoney(b.gross_volume)}</td>
                        <td className="px-3 py-3 text-right font-mono text-rose-700">
                          {fmtMoney(b.direct_fees_amount)}
                          <span className="block text-[10px] text-slate-400">{b.direct_fees_count} items</span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-amber-800">
                          {fmtMoney(b.embedded_fees_amount)}
                          <span className="block text-[10px] text-slate-400">{b.embedded_fees_count} deductions</span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-slate-900">{b.effective_fee_bps.toFixed(2)} bps</td>
                        <td className="px-3 py-3 text-center font-mono">
                          {b.avg_inflow_float_days.toFixed(2)}d
                          {b.max_float_days > 0 && (
                            <span className="block text-[10px] text-amber-700">Max {b.max_float_days}d</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-indigo-700">{fmtMoney(b.imputed_float_cost)}</td>
                        <td className="px-3 py-3 text-right font-mono font-extrabold text-slate-900">
                          {fmtMoney(b.total_economic_drag)}
                          <span className="block text-[10px] text-slate-400">{b.all_in_drag_bps.toFixed(2)} bps all-in</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-extrabold ${GRADE_STYLES[b.efficiency_grade] || GRADE_STYLES.B}`}>
                            {b.efficiency_grade === 'A' ? <CheckCircle2 className="w-3 h-3" /> : b.efficiency_grade === 'D' ? <AlertTriangle className="w-3 h-3" /> : null}
                            <span>{b.efficiency_grade} ({b.efficiency_score})</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: CLOSED-LOOP LG FACILITY & RFQ DEAL AUDIT ==================== */}
      {activeTab === 'bridge' && (
        <div className="space-y-5">
          {/* Closed-Loop Export & Bank Claim Action Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                <Link2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Closed-Loop Cross-Module Treasury Audit (LG Facilities + RFQ Deals)
                </h3>
                <p className="text-xs text-slate-500">
                  Automatically cross-audits bank statement lines against Grow&apos;s LG Facility Pricing Agreements and Awarded FX / T-Bill Quotations.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(downloadingFmt)}
                onClick={() => handleExport('PDF', 'treasury-bridge', 'Treasury_Bridge_Claim_Pack')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400" />
                <span>{downloadingFmt === 'treasury-bridge_PDF' ? 'Rendering...' : 'Download Bank Claim PDF'}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(downloadingFmt)}
                onClick={() => handleExport('XLSX', 'treasury-bridge', 'Treasury_Bridge_Claim_Pack')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{downloadingFmt === 'treasury-bridge_XLSX' ? 'Exporting...' : '3-Sheet Audit Excel'}</span>
              </button>
            </div>
          </div>

          {/* 1-Click Idle Cash -> T-Bill RFQ Opportunity Card */}
          {idleOpp && (
            <div className="rounded-2xl bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 text-white p-5 border border-emerald-700/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 text-[10px] font-extrabold uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" />
                  <span>Closed-Loop Yield Opportunity</span>
                </span>
                <h4 className="text-base font-extrabold">
                  {fmtMoney(idleOpp.recommended_rfq_tranche, idleOpp.currency)} Stress-Tested Excess Cash Available for 91-Day T-Bill / Deposit
                </h4>
                <p className="text-xs text-emerald-100/90">
                  Projected Yield at {idleOpp.benchmark_yield_rate_pct}% p.a.:{' '}
                  <strong className="font-mono">+{fmtMoney(idleOpp.estimated_30d_interest_gain, idleOpp.currency)}</strong> (30d) ·{' '}
                  <strong className="font-mono">+{fmtMoney(idleOpp.estimated_91d_interest_gain, idleOpp.currency)}</strong> (91d)
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleLaunchIdleCashRfq(idleOpp)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold shadow-md shrink-0"
              >
                <span>Launch Pre-Filled T-Bill RFQ</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Shadow / Unregistered LG Alerts */}
          {(bridgeReport?.shadow_lgs || []).length > 0 && (
            <div className="bg-rose-50/70 rounded-2xl border border-rose-200 overflow-hidden">
              <div className="px-4 py-3 bg-rose-900 text-white flex items-center justify-between text-xs font-extrabold">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-300" />
                  <span>Shadow / Unregistered LG Debits Detected on Bank Statements ({bridgeReport.shadow_lgs.length})</span>
                </span>
                <span>Governance Alert</span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs divide-y divide-rose-200/70">
                  <thead className="bg-rose-100/60 text-[10px] uppercase font-bold text-rose-900">
                    <tr>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Bank &amp; Account</th>
                      <th className="px-3 py-2 text-left">Suspected LG Ref</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2 text-left">Statement Narrative</th>
                      <th className="px-3 py-2 text-left">Recommended Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100 bg-white">
                    {bridgeReport.shadow_lgs.map((r) => (
                      <tr key={r.txn_id}>
                        <td className="px-3 py-2 whitespace-nowrap">{r.booking_date}</td>
                        <td className="px-3 py-2 font-semibold">{r.bank_name} ({r.account_number})</td>
                        <td className="px-3 py-2 font-mono font-extrabold text-rose-800">{r.suspected_lg_ref}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-rose-900">{fmtMoney(r.amount, r.currency)}</td>
                        <td className="px-3 py-2 max-w-xs truncate" title={r.raw_description}>{r.raw_description}</td>
                        <td className="px-3 py-2 text-rose-800 font-medium">{r.recommended_action}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Engine 1 Table: LG Facility Commission & Cash Margin Audit */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex justify-between items-center text-xs font-extrabold">
              <span>1. LG Facility Commission &amp; Cash-Margin Tariff Audit ({(bridgeReport?.lg_facility_audit || []).length})</span>
              <span>Breaches: {bk.lg_tariff_or_margin_breaches || 0}</span>
            </div>
            <div className="overflow-x-auto">
              {(bridgeReport?.lg_facility_audit || []).length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 italic">
                  No LG commission or cash-margin lines detected in current statement scope.
                </div>
              ) : (
                <table className="min-w-full text-xs divide-y divide-slate-200">
                  <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Bank &amp; Facility</th>
                      <th className="px-3 py-2 text-left">LG Ref</th>
                      <th className="px-3 py-2 text-left">Event</th>
                      <th className="px-3 py-2 text-right">Bank Amount</th>
                      <th className="px-3 py-2 text-right">Contractual Expected</th>
                      <th className="px-3 py-2 text-right">Claimable Variance</th>
                      <th className="px-3 py-2 text-left">Audit Finding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bridgeReport.lg_facility_audit.map((r) => (
                      <tr key={r.txn_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 whitespace-nowrap">{r.booking_date}</td>
                        <td className="px-3 py-2.5">
                          <span className="font-bold text-slate-900">{r.bank_name}</span>
                          <span className="block text-[10px] text-slate-500">{r.facility_name}</span>
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-indigo-800">{r.lg_ref_number}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-700">{r.event_type.replace(/_/g, ' ')}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">{fmtMoney(r.bank_amount, r.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-600">{fmtMoney(r.contractual_expected_amount, r.currency)}</td>
                        <td className={`px-3 py-2.5 text-right font-mono font-extrabold ${r.claimable_variance > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                          {r.claimable_variance > 0 ? `+${fmtMoney(r.claimable_variance, r.currency)}` : '0.00'}
                        </td>
                        <td className="px-3 py-2.5 max-w-sm">
                          <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${BRIDGE_STATUS_STYLES[r.audit_status] || ''}`}>
                            {r.audit_status.replace(/_/g, ' ')}
                          </span>
                          <p className="text-[11px] text-slate-500 mt-0.5">{r.audit_note}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Engine 2 Table: Awarded RFQ Quotation Deal Settlement Verification */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-indigo-950 text-white flex justify-between items-center text-xs font-extrabold">
              <span>2. Awarded FX &amp; T-Bill Quotation Settlement Verification ({(bridgeReport?.quotation_settlement_audit || []).length})</span>
              <span>Exceptions: {bk.rfq_settlement_exceptions || 0}</span>
            </div>
            <div className="overflow-x-auto">
              {(bridgeReport?.quotation_settlement_audit || []).length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 italic">
                  No awarded Execution-mode FX or T-Bill deals found for this company.
                </div>
              ) : (
                <table className="min-w-full text-xs divide-y divide-slate-200">
                  <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">RFQ Ref</th>
                      <th className="px-3 py-2 text-left">Deal Type</th>
                      <th className="px-3 py-2 text-left">Winning Bank</th>
                      <th className="px-3 py-2 text-left">Agreed / Actual Date</th>
                      <th className="px-3 py-2 text-right">Expected Settlement</th>
                      <th className="px-3 py-2 text-right">Actual Bank Line</th>
                      <th className="px-3 py-2 text-right">Slippage Claim</th>
                      <th className="px-3 py-2 text-left">Verification Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bridgeReport.quotation_settlement_audit.map((r, idx) => (
                      <tr key={`${r.rfq_id}_${idx}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-extrabold text-slate-900">{r.ref_no}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-700">{r.trade_type}</td>
                        <td className="px-3 py-2.5 font-bold text-slate-900">{r.winner_bank_name}</td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">
                          {r.agreed_value_date} → <strong>{r.actual_settlement_date}</strong>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{fmtMoney(r.expected_settlement_amount, r.currency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">
                          {r.actual_bank_amount > 0 ? fmtMoney(r.actual_bank_amount, r.currency) : '—'}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono font-extrabold ${r.slippage_or_discrepancy > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                          {r.slippage_or_discrepancy > 0 ? `+${fmtMoney(r.slippage_or_discrepancy, r.currency)}` : '0.00'}
                        </td>
                        <td className="px-3 py-2.5 max-w-sm">
                          <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${BRIDGE_STATUS_STYLES[r.settlement_status] || ''}`}>
                            {r.settlement_status.replace(/_/g, ' ')}
                          </span>
                          <p className="text-[11px] text-slate-500 mt-0.5">{r.audit_note}</p>
                        </td>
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
  );
}
