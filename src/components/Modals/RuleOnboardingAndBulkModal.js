import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import {
  X, Sparkles, Upload, Download, FileSpreadsheet, FileJson,
  CheckCircle2, AlertTriangle, RefreshCw, Layers, ShieldCheck
} from 'lucide-react';
import { apiRequest, API_BASE_URL } from '../../services/apiService';

export default function RuleOnboardingAndBulkModal({
  isOpen,
  onClose,
  initialMode = 'historical', // 'historical' | 'bulk'
  onSuccessRefresh = null,
}) {
  const [mode, setMode] = useState(initialMode);
  const [banks, setBanks] = useState([]);

  // Historical File Training State
  const [histFile, setHistFile] = useState(null);
  const [histBankId, setHistBankId] = useState('');
  const [minHitsAutoConfirm, setMinHitsAutoConfirm] = useState(2);
  const [autoCreateTaxonomy, setAutoCreateTaxonomy] = useState(true);
  const [histPreview, setHistPreview] = useState(null);
  const [selectedSigs, setSelectedSigs] = useState({});
  const [isAnalyzingHist, setIsAnalyzingHist] = useState(false);
  const [isCommittingHist, setIsCommittingHist] = useState(false);
  const [isMiningLedger, setIsMiningLedger] = useState(false);

  // Bulk Import / Export State
  const [bulkFile, setBulkFile] = useState(null);
  const [dupStrategy, setDupStrategy] = useState('UPDATE');
  const [bulkPreview, setBulkPreview] = useState(null);
  const [isValidatingBulk, setIsValidatingBulk] = useState(false);
  const [isCommittingBulk, setIsCommittingBulk] = useState(false);
  const [downloadingTag, setDownloadingTag] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode || 'historical');
      apiRequest('/reconciliation/banks', 'GET')
        .then((res) => setBanks(Array.isArray(res) ? res : []))
        .catch(() => setBanks([]));
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const downloadAuthBlob = async (relUrl, fallbackFilename, tag) => {
    setDownloadingTag(tag);
    try {
      const token = localStorage.getItem('jwt_token') || localStorage.getItem('token');
      const res = await fetch(`${API_BASE_URL}${relUrl}`, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fallbackFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${fallbackFilename}`);
    } catch (err) {
      toast.error(err?.message || 'Failed to download file');
    } finally {
      setDownloadingTag('');
    }
  };

  // ==================== HISTORICAL TRAINING HANDLERS ====================
  const handlePreviewHistorical = async () => {
    if (!histFile) {
      toast.warning('Please choose a pre-classified Excel or CSV sheet first.');
      return;
    }
    setIsAnalyzingHist(true);
    try {
      const fd = new FormData();
      fd.append('file', histFile);
      fd.append('dry_run', 'true');
      fd.append('auto_promote_min_hits', String(minHitsAutoConfirm));
      fd.append('auto_create_taxonomy', String(autoCreateTaxonomy));
      if (histBankId) fd.append('bank_id', String(histBankId));

      const res = await apiRequest('/reconciliation/rules/train-from-file', 'POST', fd);
      setHistPreview(res);
      const initSel = {};
      (res?.rules_preview || []).forEach((r) => {
        initSel[r.signature_hash] = true;
      });
      setSelectedSigs(initSel);
    } catch (err) {
      toast.error(err?.message || 'Failed to analyze historical file');
    } finally {
      setIsAnalyzingHist(false);
    }
  };

  const handleCommitHistorical = async () => {
    if (!histFile) return;
    const chosen = Object.keys(selectedSigs).filter((k) => selectedSigs[k]);
    setIsCommittingHist(true);
    try {
      const fd = new FormData();
      fd.append('file', histFile);
      fd.append('dry_run', 'false');
      fd.append('auto_promote_min_hits', String(minHitsAutoConfirm));
      fd.append('auto_create_taxonomy', String(autoCreateTaxonomy));
      fd.append('selected_signatures_json', JSON.stringify(chosen));
      if (histBankId) fd.append('bank_id', String(histBankId));

      const res = await apiRequest('/reconciliation/rules/train-from-file', 'POST', fd);
      toast.success(res?.status || 'Historical rules & counterparties learned!');
      setHistPreview(null);
      setHistFile(null);
      if (onSuccessRefresh) onSuccessRefresh();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Failed to commit learned rules');
    } finally {
      setIsCommittingHist(false);
    }
  };

  const handleMineExistingLedger = async () => {
    setIsMiningLedger(true);
    try {
      const res = await apiRequest('/reconciliation/learn-from-history?limit=2000', 'POST', {});
      toast.success(res?.status || 'Mined rules from classified ledger statements.');
      if (onSuccessRefresh) onSuccessRefresh();
    } catch (err) {
      toast.error(err?.message || 'Failed to mine existing ledger history');
    } finally {
      setIsMiningLedger(false);
    }
  };

  // ==================== BULK RULEBOOK IMPORT HANDLERS ====================
  const handleValidateBulk = async () => {
    if (!bulkFile) {
      toast.warning('Please select an .xlsx, .csv, or .json rulebook file first.');
      return;
    }
    setIsValidatingBulk(true);
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      fd.append('dry_run', 'true');
      fd.append('duplicate_strategy', dupStrategy);
      const res = await apiRequest('/reconciliation/rules/bulk-import', 'POST', fd);
      setBulkPreview(res);
    } catch (err) {
      toast.error(err?.message || 'Bulk validation failed');
    } finally {
      setIsValidatingBulk(false);
    }
  };

  const handleCommitBulk = async () => {
    if (!bulkFile) return;
    setIsCommittingBulk(true);
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      fd.append('dry_run', 'false');
      fd.append('duplicate_strategy', dupStrategy);
      const res = await apiRequest('/reconciliation/rules/bulk-import', 'POST', fd);
      toast.success(res?.status || 'Bulk rules imported successfully!');
      setBulkPreview(null);
      setBulkFile(null);
      if (onSuccessRefresh) onSuccessRefresh();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Failed to commit bulk import');
    } finally {
      setIsCommittingBulk(false);
    }
  };

  const selectedRuleCount = Object.values(selectedSigs).filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400" />
              <span>Day-1 Intelligence Onboarding &amp; Bulk Rulebook Center</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Train AI rules from past classified sheets (without polluting live balances) or bulk-load rules, counterparties &amp; taxonomy
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/10 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode('historical')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  mode === 'historical' ? 'bg-cyan-400 text-slate-950 shadow-xs' : 'text-slate-200 hover:text-white'
                }`}
              >
                1. Train from Historical Statements
              </button>
              <button
                type="button"
                onClick={() => setMode('bulk')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  mode === 'bulk' ? 'bg-cyan-400 text-slate-950 shadow-xs' : 'text-slate-200 hover:text-white'
                }`}
              >
                2. Bulk Import / Export Rules
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {mode === 'historical' ? (
            <div className="space-y-5">
              {/* Option A: Train-Only Historical File Upload */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-indigo-600" />
                      <span>Upload Historical Classified Sheet (Train-Only — Zero Live Ledger Pollution)</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Upload any past Excel/CSV containing <strong>Description</strong> + <strong>Category</strong> or <strong>GL Account</strong> (plus optional Debit/Credit/Amount &amp; Counterparty). Grow extracts reusable rules, counterparties, and taxonomy without adding old rows to your active workspace or cash balances.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      Historical Excel / CSV File *
                    </label>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.xlsb,.csv"
                      onChange={(e) => {
                        setHistFile(e.target.files?.[0] || null);
                        setHistPreview(null);
                      }}
                      className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      Bank Scope (Optional)
                    </label>
                    <select
                      value={histBankId}
                      onChange={(e) => setHistBankId(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 font-semibold"
                    >
                      <option value="">Universal (All Banks)</option>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      Auto-Confirm Threshold
                    </label>
                    <select
                      value={minHitsAutoConfirm}
                      onChange={(e) => setMinHitsAutoConfirm(Number(e.target.value))}
                      className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 font-semibold"
                    >
                      <option value={1}>≥ 1 occurrence (Immediate Auto-Confirm)</option>
                      <option value={2}>≥ 2 occurrences &amp; ≥ 85% precision (Recommended)</option>
                      <option value={3}>≥ 3 occurrences (Conservative)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCreateTaxonomy}
                      onChange={(e) => setAutoCreateTaxonomy(e.target.checked)}
                      className="rounded text-indigo-600"
                    />
                    <span>Auto-create missing Taxonomy categories from historical labels</span>
                  </label>

                  <button
                    type="button"
                    disabled={!histFile || isAnalyzingHist}
                    onClick={handlePreviewHistorical}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzingHist ? 'animate-spin' : ''}`} />
                    <span>{isAnalyzingHist ? 'Analyzing Sheet...' : 'Analyze & Preview Learned Rules'}</span>
                  </button>
                </div>
              </div>

              {/* Historical Dry-Run Preview Results */}
              {histPreview && (
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white space-y-3 p-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[10px] font-bold uppercase text-slate-500">Labeled Rows</p>
                      <p className="text-base font-extrabold text-slate-900">{histPreview.labeled_rows_found}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
                      <p className="text-[10px] font-bold uppercase text-indigo-700">Rules Induced</p>
                      <p className="text-base font-extrabold text-indigo-950">{histPreview.rules_count}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                      <p className="text-[10px] font-bold uppercase text-emerald-700">Auto-Confirmed</p>
                      <p className="text-base font-extrabold text-emerald-900">{histPreview.auto_confirmed_count}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-200">
                      <p className="text-[10px] font-bold uppercase text-purple-700">Counterparties</p>
                      <p className="text-base font-extrabold text-purple-900">{histPreview.counterparties_count}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200">
                      <p className="text-[10px] font-bold uppercase text-teal-700">New Categories</p>
                      <p className="text-base font-extrabold text-teal-900">{histPreview.new_taxonomy_count}</p>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg">
                    <table className="min-w-full text-xs divide-y divide-slate-200">
                      <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-left">Use</th>
                          <th className="px-3 py-2 text-left">Extracted Signature Keywords</th>
                          <th className="px-3 py-2 text-left">Dir</th>
                          <th className="px-3 py-2 text-left">Target GL &amp; Category</th>
                          <th className="px-3 py-2 text-center">Hits / Precision</th>
                          <th className="px-3 py-2 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(histPreview.rules_preview || []).map((r) => (
                          <tr key={r.signature_hash} className="hover:bg-slate-50">
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedSigs[r.signature_hash])}
                                onChange={(e) =>
                                  setSelectedSigs((prev) => ({ ...prev, [r.signature_hash]: e.target.checked }))
                                }
                                className="rounded text-indigo-600"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-mono font-bold text-slate-900">{(r.tokens || []).join(' + ')}</div>
                              {r.sample_narrative && (
                                <div className="text-[10px] text-slate-400 truncate max-w-xs" title={r.sample_narrative}>
                                  e.g. &ldquo;{r.sample_narrative}&rdquo;
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-bold text-[10px]">{r.direction}</td>
                            <td className="px-3 py-2">
                              <div className="font-bold text-blue-700">{r.assigned_gl_account}</div>
                              {r.assigned_category !== r.assigned_gl_account && (
                                <div className="text-[10px] text-slate-500">{r.assigned_category}</div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center font-mono">
                              <strong>{r.occurrences}x</strong> ({r.empirical_precision}%)
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  r.lifecycle_state === 'AUTO_CONFIRMED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {r.lifecycle_state === 'AUTO_CONFIRMED' ? 'Auto-Confirmed' : 'Suggested'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={isCommittingHist || selectedRuleCount === 0}
                      onClick={handleCommitHistorical}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {isCommittingHist
                          ? 'Saving Knowledge...'
                          : `Save ${selectedRuleCount} Learned Rule(s) & ${histPreview.counterparties_count} Counterparty(ies)`}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Option B: 1-Click Mine Already-Uploaded Statements */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-purple-600" />
                    <span>Already Uploaded &amp; Classified Statements Inside Grow?</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Scan up to 2,000 previously classified ledger transactions in your database to reinforce rules, counterparties, and account purity profiles.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isMiningLedger}
                  onClick={handleMineExistingLedger}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 text-cyan-400 ${isMiningLedger ? 'animate-spin' : ''}`} />
                  <span>{isMiningLedger ? 'Mining Ledger...' : 'Mine Classified Ledger Now'}</span>
                </button>
              </div>
            </div>
          ) : (
            /* ==================== TAB 2: BULK IMPORT / EXPORT RULEBOOK ==================== */
            <div className="space-y-5">
              {/* Template & Export Bar */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900">
                    Step 1 — Download Bulk Excel Template or Export Existing Rulebook
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    The 3-sheet Excel template lets you bulk-load <strong>Custom Rules</strong> (AND / OR / Exclude keywords + Amount bounds), <strong>Counterparties</strong>, and <strong>Taxonomy</strong> in one file.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(downloadingTag)}
                    onClick={() =>
                      downloadAuthBlob(
                        '/reconciliation/rules/bulk-template',
                        'Grow_Bulk_Rules_And_Knowledge_Template.xlsx',
                        'tpl'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-2xs disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Excel Template</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(downloadingTag)}
                    onClick={() =>
                      downloadAuthBlob(
                        '/reconciliation/rules/export?format=XLSX',
                        'Grow_Rulebook_Export.xlsx',
                        'xlsx'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Export Rulebook (.xlsx)</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(downloadingTag)}
                    onClick={() =>
                      downloadAuthBlob(
                        '/reconciliation/rules/export?format=JSON',
                        'Grow_Rulebook_Export.json',
                        'json'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold disabled:opacity-50"
                  >
                    <FileJson className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Export JSON</span>
                  </button>
                </div>
              </div>

              {/* Bulk File Upload & Strategy */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-4 bg-white">
                <h3 className="text-xs font-extrabold text-slate-900">
                  Step 2 — Upload Completed Excel (.xlsx), CSV, or Rulebook JSON
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      Rulebook File (.xlsx / .csv / .json) *
                    </label>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.json"
                      onChange={(e) => {
                        setBulkFile(e.target.files?.[0] || null);
                        setBulkPreview(null);
                      }}
                      className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                      If Rule Name Exists
                    </label>
                    <select
                      value={dupStrategy}
                      onChange={(e) => {
                        setDupStrategy(e.target.value);
                        setBulkPreview(null);
                      }}
                      className="w-full text-xs bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 font-semibold"
                    >
                      <option value="UPDATE">Update Existing Rule</option>
                      <option value="SKIP">Skip Duplicate Name</option>
                      <option value="APPEND">Append as Separate Rule</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!bulkFile || isValidatingBulk}
                    onClick={handleValidateBulk}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{isValidatingBulk ? 'Validating...' : 'Validate & Preview Bulk Import'}</span>
                  </button>
                </div>
              </div>

              {/* Bulk Dry-Run Preview */}
              {bulkPreview && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                    <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                      <p className="text-[10px] font-bold uppercase text-blue-700">Valid Rules</p>
                      <p className="text-base font-extrabold text-blue-950">{bulkPreview.valid_rules_count}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-200">
                      <p className="text-[10px] font-bold uppercase text-purple-700">Counterparties</p>
                      <p className="text-base font-extrabold text-purple-950">{bulkPreview.valid_counterparties_count}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200">
                      <p className="text-[10px] font-bold uppercase text-teal-700">Taxonomy Nodes</p>
                      <p className="text-base font-extrabold text-teal-950">{bulkPreview.valid_taxonomy_count}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                      <p className="text-[10px] font-bold uppercase text-amber-700">Row Warnings</p>
                      <p className="text-base font-extrabold text-amber-950">{bulkPreview.errors_count}</p>
                    </div>
                  </div>

                  {(bulkPreview.row_errors || []).length > 0 && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1 max-h-28 overflow-y-auto">
                      <p className="font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Validation Issues (skipped rows):</span>
                      </p>
                      {bulkPreview.row_errors.map((err, i) => (
                        <div key={i} className="font-mono text-[11px]">{err}</div>
                      ))}
                    </div>
                  )}

                  {(bulkPreview.rules_preview || []).length > 0 && (
                    <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg">
                      <table className="min-w-full text-xs divide-y divide-slate-200">
                        <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 sticky top-0">
                          <tr>
                            <th className="px-3 py-2 text-left">Rule Name</th>
                            <th className="px-3 py-2 text-center">Priority</th>
                            <th className="px-3 py-2 text-left">Assigned GL</th>
                            <th className="px-3 py-2 text-left">Category</th>
                            <th className="px-3 py-2 text-center">Conditions</th>
                            <th className="px-3 py-2 text-left">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {bulkPreview.rules_preview.map((r, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-bold text-slate-900">{r.rule_name}</td>
                              <td className="px-3 py-2 text-center font-mono">P{r.priority}</td>
                              <td className="px-3 py-2 font-semibold text-blue-700">{r.assigned_gl_account}</td>
                              <td className="px-3 py-2 text-slate-600">{r.assigned_category}</td>
                              <td className="px-3 py-2 text-center font-mono">{r.conditions_count}</td>
                              <td className="px-3 py-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    r.is_duplicate
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {r.is_duplicate ? `${dupStrategy} EXISTING` : 'CREATE NEW'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={
                        isCommittingBulk ||
                        (bulkPreview.valid_rules_count === 0 &&
                          bulkPreview.valid_counterparties_count === 0 &&
                          bulkPreview.valid_taxonomy_count === 0)
                      }
                      onClick={handleCommitBulk}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isCommittingBulk ? 'Importing...' : 'Commit Bulk Import Now'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
