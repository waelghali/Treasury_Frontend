import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from 'services/apiService.js';
import { toast } from 'react-toastify';
import { 
  PlusCircle, Edit, RotateCcw, Search, Filter, Settings, Save, Loader2,
  ChevronUp, ChevronDown, Lock, Clock, MessageSquare, FileCheck, Layers, Calendar, Shield,
  AlertTriangle, KeyRound, X
} from 'lucide-react';
import RangeBarController from 'components/RangeBarController.js';

const SCOPE_META = {
  CUSTOMER_CONFIGURABLE: {
    label: 'Customer Configurable',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  SYSTEM_CUSTOMER_OVERRIDE: {
    label: 'SO Only (Per-Customer)',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  PLATFORM_GLOBAL: {
    label: 'Platform Global',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

const getScopeMeta = (scope) => SCOPE_META[scope || 'CUSTOMER_CONFIGURABLE'] || SCOPE_META.CUSTOMER_CONFIGURABLE;

// --- Configuration Groupings Mapping ---
const settingGroups = {
    'Security & Authentication': { icon: Lock },
    'System Limits & Timers': { icon: Clock },
    'Communication & Alerts': { icon: MessageSquare },
    'Document Compliance & Requirements': { icon: FileCheck },
    'Issuance & Facilities': { icon: Layers },
    'General': { icon: Settings }
};

// Helper function to dynamically determine a config's group based on keywords
const getGroupKey = (configKey) => {
    const key = configKey ? configKey.toUpperCase() : '';
    
    if (key.includes('PASSWORD') || key.includes('AUTH') || key.includes('LOCKOUT') || key.includes('LOGIN') || key.includes('ENFORCE') || key.includes('ACCOUNT_LOCKOUT') || key.includes('SESSION') || key.includes('OTP')) {
        return 'Security & Authentication';
    }
    if (key.includes('TIMEOUT') || key.includes('IDLE') || key.includes('EXPIRY') || key.includes('DURATION') || key.includes('FREQUENCY') || key.includes('RETENTION') || key.includes('MAX') || key.includes('LIMIT') || key.includes('COUNT')) {
        return 'System Limits & Timers';
    }
    if (key.includes('EMAIL') || key.includes('COMMUNICATION') || key.includes('NOTIFICATION') || key.includes('SENDER') || key.includes('SMS')) {
        return 'Communication & Alerts';
    }
    if (key.includes('REQUIRED') || key.includes('MANDATORY') || key.includes('OPTIONAL') || key.includes('DOC') || key.includes('ATTACHMENT') || key.includes('FILE') || key.includes('VERIFICATION') || key.includes('POLICY')) {
        return 'Document Compliance & Requirements';
    }
    if (key.includes('FACILITY_SCORE') || key.includes('RESERVATION_TTL') || key.includes('ISSUANCE_LG') || key.includes('ISSUED_LG')) {
        return 'Issuance & Facilities';
    }
    return 'General';
};

function GlobalConfigurationList({ onLogout }) {
  const [configs, setConfigs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null); 
  const navigate = useNavigate();

  // --- Sort/Filter/Group State ---
  const [sortKey, setSortKey] = useState(null);
  const [sortDirection, setSortDirection] = useState('asc');
  const [filterText, setFilterText] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('All Groups');
  const [selectedScope, setSelectedScope] = useState('ALL');

  // --- Emergency Force Password Change (Global) State ---
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyReason, setEmergencyReason] = useState('');
  const [isForcingPasswordReset, setIsForcingPasswordReset] = useState(false);

  const handleGlobalForcePasswordChange = async () => {
    setIsForcingPasswordReset(true);
    try {
      const res = await apiRequest('/system-owner/security/force-password-change', 'POST', {
        customer_id: null,
        reason: emergencyReason.trim() || null,
      });
      toast.success(res?.message || 'Forced password change applied across all customers.');
      setShowEmergencyModal(false);
      setEmergencyReason('');
    } catch (err) {
      toast.error(`Failed to enforce password change: ${err.message || 'Unknown error'}`);
    } finally {
      setIsForcingPasswordReset(false);
    }
  };

  // Function to fetch global configurations from the backend
  const fetchGlobalConfigurations = async () => {
    setIsLoading(true);
    setError('');
    try {
      const response = await apiRequest('/system-owner/global-configurations', 'GET');
      
      // Assign group to each config immediately upon fetch
      const groupedResponse = response.map(config => ({
        ...config,
        group: getGroupKey(config.key)
      }));
      
      setConfigs(groupedResponse);
    } catch (err) {
      console.error('Failed to fetch global configurations:', err);
      setError('Failed to load global configurations. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGlobalConfigurations();
  }, []);

  // Handle Edit action
  const handleEdit = (configId) => {
    navigate(`/system-owner/global-configurations/edit/${configId}`);
  };

  // Helper to check if a config is boolean
  const isBooleanConfig = (config) => {
    if (config.data_type === 'BOOLEAN' || config.unit === 'boolean' || config.key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION') return true;
    const val = String(config.value_default).toLowerCase();
    return val === 'true' || val === 'false';
  };

  // Handle Inline Toggle for Boolean values
  const handleToggleUpdate = async (config) => {
    setUpdatingId(config.id);
    try {
      const isAcceptanceAction = config.key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION';
      const currentValString = String(config.value_default).trim().toLowerCase();
      const isCurrentlyTrue = isAcceptanceAction
        ? ['auto_accept', 'true'].includes(currentValString)
        : ['true', '1'].includes(currentValString);
      
      const newValue = isAcceptanceAction
        ? (isCurrentlyTrue ? 'AUTO_REJECT' : 'AUTO_ACCEPT')
        : (typeof config.value_default === 'boolean' 
            ? !config.value_default 
            : (isCurrentlyTrue ? 'false' : 'true'));

      // Optimistic update
      const updatedConfigs = configs.map(c => 
        c.id === config.id ? { ...c, value_default: newValue } : c
      );
      setConfigs(updatedConfigs);

      await apiRequest(`/system-owner/global-configurations/${config.id}`, 'PUT', {
        ...config,
        value_default: newValue
      });
      
    } catch (err) {
      console.error('Failed to update toggle:', err);
      setError(`Failed to update ${config.key}.`);
      fetchGlobalConfigurations(); 
    } finally {
      setUpdatingId(null);
    }
  };

  // Handle Restore action
  const handleRestore = async (configId, configKey) => {
    if (window.confirm(`Are you sure you want to restore the configuration "${configKey}"?`)) {
      try {
        setIsLoading(true);
        await apiRequest(`/system-owner/global-configurations/${configId}/restore`, 'POST');
        fetchGlobalConfigurations(); 
        alert(`Global configuration "${configKey}" restored successfully.`);
      } catch (err) {
        console.error('Failed to restore global configuration:', err);
        setError(`Failed to restore configuration "${configKey}". ${err.message || ''}`);
        setIsLoading(false);
      }
    }
  };

  // --- Sorting & Filtering Logic ---
  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const getSortIcon = (key) => {
    if (sortKey !== key) return null;
    return sortDirection === 'asc' ? <ChevronUp className="h-4 w-4 ml-1" /> : <ChevronDown className="h-4 w-4 ml-1" />;
  };

  const groupedAndSortedConfigurations = useMemo(() => {
    let filtered = [...configs]
        .filter(config => 
            (selectedGroup === 'All Groups' || config.group === selectedGroup) &&
            (selectedScope === 'ALL' || (config.config_scope || 'CUSTOMER_CONFIGURABLE') === selectedScope) &&
            (
             (config.key && config.key.toLowerCase().includes(filterText.toLowerCase())) ||
             (config.description && config.description.toLowerCase().includes(filterText.toLowerCase())) ||
             (config.value_default && String(config.value_default).toLowerCase().includes(filterText.toLowerCase()))
            )
        )
        .sort((a, b) => {
            if (!sortKey) return 0;
            const aValue = a[sortKey];
            const bValue = b[sortKey];
            
            if (aValue === null || aValue === undefined) return sortDirection === 'asc' ? 1 : -1;
            if (bValue === null || bValue === undefined) return sortDirection === 'asc' ? -1 : 1;
            
            if (typeof aValue === 'string' && typeof bValue === 'string') {
                return sortDirection === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
            }
            return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
        });

    const grouped = {};
    const groupKeys = Object.keys(settingGroups); 
    
    groupKeys.forEach(groupKey => {
        const configsInGroup = filtered.filter(config => config.group === groupKey);
        if (configsInGroup.length > 0) {
            grouped[groupKey] = configsInGroup;
        }
    });
    
    // Catch-all
    const remainingConfigs = filtered.filter(config => !groupKeys.includes(config.group));
    if (remainingConfigs.length > 0) {
        if (grouped['General']) {
            grouped['General'] = [...grouped['General'], ...remainingConfigs];
        } else {
            grouped['General'] = remainingConfigs;
        }
    }

    return grouped;
  }, [configs, filterText, sortKey, sortDirection, selectedGroup, selectedScope]);


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3 bg-white px-5 py-3.5 rounded-2xl border border-slate-200/80 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Global Ranges Configurations</h2>
          <p className="text-xs text-slate-500 mt-0.5">Manage platform-wide security, limit, compliance, and issuance defaults.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => navigate('/system-owner/global-configurations/holidays')}
            className="inline-flex items-center px-3.5 py-2 border border-slate-200 text-sm font-semibold rounded-xl shadow-xs text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
          >
            <Calendar className="h-4 w-4 mr-2 text-indigo-600" /> Banking Calendar &amp; Holidays
          </button>
          <button
            onClick={() => navigate('/system-owner/global-configurations/new')}
            className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-semibold rounded-xl shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
          >
            <PlusCircle className="h-4 w-4 mr-2" /> Add New Configuration
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-medium" role="alert">
          <span className="block sm:inline">{error}</span>
        </div>
      )}

      {/* --- Filter & Group Controls --- */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-3 rounded-2xl shadow-sm border border-slate-200/80">
        <div className="relative w-full flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Filter by key, description, or value..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="w-full !pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
            />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="h-4 w-4 text-slate-400 shrink-0" />
            <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="w-full sm:min-w-[200px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
            >
            <option value="All Groups">All Groups</option>
            {Object.keys(settingGroups).map(groupName => (
                <option key={groupName} value={groupName}>{groupName}</option>
            ))}
            </select>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
            <Shield className="h-4 w-4 text-slate-400 shrink-0" />
            <select
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="w-full sm:min-w-[220px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
            >
            <option value="ALL">All Ownership Scopes</option>
            <option value="CUSTOMER_CONFIGURABLE">Customer Configurable</option>
            <option value="SYSTEM_CUSTOMER_OVERRIDE">SO Only (Per-Customer)</option>
            <option value="PLATFORM_GLOBAL">Platform Global Only</option>
            </select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-16">
          <Loader2 className="animate-spin h-8 w-8 text-indigo-600" />
          <p className="text-sm text-slate-500 mt-3">Loading global configurations...</p>
        </div>
      ) : Object.keys(groupedAndSortedConfigurations).length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200/80 shadow-sm text-center">
          <p className="text-sm text-slate-500">No global configurations found matching your criteria.</p>
        </div>
      ) : (
        <div className="space-y-4">
            {Object.keys(groupedAndSortedConfigurations).map(groupName => {
                const configsInGroup = groupedAndSortedConfigurations[groupName];
                const GroupIcon = settingGroups[groupName]?.icon || Settings;

                return (
                    <div key={groupName} className="border border-slate-200/80 rounded-2xl shadow-sm bg-white overflow-hidden">
                        {/* Group Header */}
                        <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center">
                                <GroupIcon className="h-4 w-4 mr-2 text-indigo-600" />
                                <h3 className="text-sm font-bold text-slate-800">{groupName} ({configsInGroup.length})</h3>
                            </div>
                            {groupName === 'Security & Authentication' && (
                              <button
                                type="button"
                                onClick={() => setShowEmergencyModal(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl shadow-xs text-white bg-rose-600 hover:bg-rose-700 transition-colors"
                                title="Require all active customer users across the platform to change their password on next login/action"
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span>Emergency: Force Password Change (All Customers)</span>
                              </button>
                            )}
                        </div>

                        {/* Group Table */}
                        <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-slate-200">
                                <thead className="bg-slate-50/60">
                                <tr>
                                    <th
                                        scope="col"
                                        className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:bg-slate-100 whitespace-nowrap"
                                        onClick={() => handleSort('key')}
                                    >
                                        <div className="flex items-center">
                                            Key {getSortIcon('key')}
                                        </div>
                                    </th>
                                    <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                        Scope
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:bg-slate-100"
                                        onClick={() => handleSort('description')}
                                    >
                                        <div className="flex items-center">
                                            Description {getSortIcon('description')}
                                        </div>
                                    </th>
                                    <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                        Min
                                    </th>
                                    <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                        Max
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider cursor-pointer hover:bg-slate-100 whitespace-nowrap"
                                        onClick={() => handleSort('value_default')}
                                    >
                                        <div className="flex items-center">
                                            Default {getSortIcon('value_default')}
                                        </div>
                                    </th>
                                    <th scope="col" className="px-3 py-2.5 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                        Unit
                                    </th>
                                    <th scope="col" className="px-3 py-2.5 text-center text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                        Actions
                                    </th>
                                </tr>
                                </thead>
                                <tbody className="bg-white divide-y divide-slate-100">
                                {configsInGroup.filter(c => !c.key?.startsWith('FACILITY_SCORE_WEIGHT_') && c.key !== 'ISSUED_LG_VERIFICATION_POLICY').map((config) => {
                                    const isBool = isBooleanConfig(config);
                                    const valStr = String(config.value_default).trim().toLowerCase();
                                    const isOn = config.key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION'
                                        ? ['auto_accept', 'true'].includes(valStr)
                                        : ['true', '1'].includes(valStr);

                                    let valueTextColor = "text-slate-900";
                                    if (isBool) {
                                        valueTextColor = isOn ? "text-emerald-600" : "text-rose-600";
                                    }

                                    return (
                                    <tr key={config.id} className={`hover:bg-slate-50/70 transition-colors ${config.is_deleted ? 'bg-slate-50 opacity-60' : ''}`}>
                                        <td className="px-3 py-2.5 text-xs font-semibold font-mono text-slate-900 whitespace-nowrap">
                                            {config.key}
                                        </td>
                                        <td className="px-3 py-2.5 whitespace-nowrap text-xs">
                                            {(() => {
                                                const meta = getScopeMeta(config.config_scope);
                                                return (
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full font-semibold border ${meta.badgeClass}`}>
                                                        {meta.label}
                                                    </span>
                                                );
                                            })()}
                                        </td>
                                        <td className="px-3 py-2.5 text-xs text-slate-600 max-w-xs">{config.description || 'N/A'}</td>
                                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-500">{config.value_min || '-'}</td>
                                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-500">{config.value_max || '-'}</td>
                                        <td className="px-3 py-2.5 text-sm">
                                            {isBool ? (
                                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${isOn ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                                                    {isOn ? 'True' : 'False'}
                                                </span>
                                            ) : (config.unit === 'json' || (typeof config.value_default === 'string' && config.value_default.startsWith('{'))) ? (
                                                <div className="max-w-[200px] truncate font-mono text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded-lg border border-slate-200" title={config.value_default}>
                                                    {config.value_default}
                                                </div>
                                            ) : (
                                                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                                    <span className={`whitespace-nowrap text-xs font-semibold ${valueTextColor}`}>
                                                        {config.value_default || 'N/A'}
                                                    </span>
                                                    {config.value_min !== null && config.value_max !== null && !isNaN(parseFloat(config.value_min)) && !isNaN(parseFloat(config.value_max)) && (
                                                        <RangeBarController
                                                            min={config.value_min}
                                                            max={config.value_max}
                                                            defaultVal={config.value_default}
                                                            value={config.value_default}
                                                            unit={config.unit || ''}
                                                            compact={true}
                                                            disabled={true}
                                                        />
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 whitespace-nowrap text-xs text-slate-500">{config.unit || (isBool ? 'boolean' : 'N/A')}</td>
                                        <td className="px-3 py-2.5 whitespace-nowrap text-center text-sm font-medium">
                                            {config.is_deleted ? (
                                                <button
                                                    onClick={() => handleRestore(config.id, config.key)}
                                                    className="text-emerald-600 hover:text-emerald-900 p-1.5 rounded-lg hover:bg-emerald-50 transition-colors"
                                                    title="Restore Configuration"
                                                >
                                                    <RotateCcw className="h-4 w-4" />
                                                </button>
                                            ) : (
                                                <>
                                                    {isBool ? (
                                                        <div className="flex items-center justify-center gap-2">
                                                            <button
                                                                onClick={() => handleToggleUpdate(config)}
                                                                disabled={updatingId === config.id}
                                                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 ${isOn ? 'bg-indigo-600' : 'bg-slate-300'} ${updatingId === config.id ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                                title="Toggle On/Off"
                                                            >
                                                                <span className="sr-only">Toggle setting</span>
                                                                <span
                                                                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition duration-200 ease-in-out ${isOn ? 'translate-x-4.5' : 'translate-x-1'}`}
                                                                />
                                                            </button>
                                                            <button
                                                                onClick={() => handleEdit(config.id)}
                                                                className="text-indigo-600 hover:text-indigo-900 p-1.5 rounded-lg hover:bg-indigo-50 transition-colors"
                                                                title="Edit Scope / Description"
                                                            >
                                                                <Edit className="h-4 w-4" />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            onClick={() => handleEdit(config.id)}
                                                            className="text-indigo-600 hover:text-indigo-900 p-1.5 rounded-lg hover:bg-indigo-50 transition-colors"
                                                            title="Edit Configuration"
                                                        >
                                                            <Edit className="h-4 w-4" />
                                                        </button>
                                                    )}
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                )})}
                                </tbody>
                            </table>
                        </div>

                        {/* System Owner Weight Editor — for Issuance & Facilities group */}
                        {groupName === 'Issuance & Facilities' && (() => {
                          const WEIGHT_DEFS = [
                            { label: 'Cost', shortLabel: 'Cost', color: '#3b82f6', key: 'FACILITY_SCORE_WEIGHT_COST', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_COST' },
                            { label: 'Margin', shortLabel: 'Marg', color: '#8b5cf6', key: 'FACILITY_SCORE_WEIGHT_MARGIN', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_MARGIN' },
                            { label: 'SLA', shortLabel: 'SLA', color: '#f59e0b', key: 'FACILITY_SCORE_WEIGHT_SLA', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_SLA' },
                            { label: 'Capacity', shortLabel: 'Cap', color: '#10b981', key: 'FACILITY_SCORE_WEIGHT_CAPACITY', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_CAPACITY' },
                            { label: 'Currency', shortLabel: 'Curr', color: '#ec4899', key: 'FACILITY_SCORE_WEIGHT_CURRENCY_MATCH', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_CURRENCY_MATCH' },
                            { label: 'Rarity', shortLabel: 'Rare', color: '#06b6d4', key: 'FACILITY_SCORE_WEIGHT_RARITY', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_RARITY' },
                          ];

                          const getConfig = (cfgKey) => configsInGroup.find(x => x.key === cfgKey);

                          const SysWeightPanel = ({ title, keyProp }) => {
                            const [editing, setEditing] = React.useState(false);
                            const [saving, setSaving] = React.useState(false);
                            const [rows, setRows] = React.useState(() =>
                              WEIGHT_DEFS.map(w => {
                                const c = getConfig(w[keyProp]);
                                return {
                                  ...w,
                                  configId: c?.id,
                                  configKey: w[keyProp],
                                  min: c ? parseInt(c.value_min ?? 0, 10) : 0,
                                  max: c ? parseInt(c.value_max ?? 100, 10) : 100,
                                  def: c ? parseInt(c.value_default ?? 0, 10) : 0,
                                };
                              })
                            );

                            React.useEffect(() => {
                              if (!editing) {
                                setRows(WEIGHT_DEFS.map(w => {
                                  const c = getConfig(w[keyProp]);
                                  return {
                                    ...w,
                                    configId: c?.id,
                                    configKey: w[keyProp],
                                    min: c ? parseInt(c.value_min ?? 0, 10) : 0,
                                    max: c ? parseInt(c.value_max ?? 100, 10) : 100,
                                    def: c ? parseInt(c.value_default ?? 0, 10) : 0,
                                  };
                                }));
                              }
                            }, [configs, editing]);

                            const snap5 = (v) => Math.round(v / 5) * 5;
                            const defaultTotal = rows.reduce((s, r) => s + r.def, 0);
                            const isBalanced = defaultTotal === 100;

                            const handleFieldChange = (idx, field, val) => {
                              val = Math.max(0, Math.min(100, snap5(val || 0)));
                              setRows(prev => prev.map((r, i) => i === idx ? { ...r, [field]: val } : r));
                            };

                            const handleBalance = () => {
                              if (defaultTotal === 0) {
                                const equalDefaults = [25, 15, 15, 15, 15, 15];
                                setRows(prev => prev.map((r, idx) => ({ ...r, def: equalDefaults[idx] ?? 15 })));
                                return;
                              }
                              const scale = 100 / defaultTotal;
                              const updated = rows.map(r => ({ ...r, def: snap5(r.def * scale) }));
                              const newTotal = updated.reduce((s, r) => s + r.def, 0);
                              if (newTotal !== 100) {
                                const largest = updated.reduce((best, r, i) => r.def > updated[best].def ? i : best, 0);
                                updated[largest].def += (100 - newTotal);
                              }
                              setRows(updated);
                            };

                            const handleSave = async () => {
                              if (!isBalanced) {
                                toast.warn('Default weights must sum to 100%. Use the Balance button.');
                                return;
                              }
                              // Validate min <= default <= max per weight
                              for (const r of rows) {
                                if (r.min > r.def) {
                                  toast.warn(`${r.label}: Minimum (${r.min}) cannot exceed Default (${r.def}).`);
                                  return;
                                }
                                if (r.def > r.max) {
                                  toast.warn(`${r.label}: Default (${r.def}) cannot exceed Maximum (${r.max}).`);
                                  return;
                                }
                              }
                              setSaving(true);
                              try {
                                for (const r of rows) {
                                  if (!r.configId) continue;
                                  await apiRequest(`/system-owner/global-configurations/${r.configId}`, 'PUT', {
                                    key: r.configKey,
                                    value_min: String(r.min),
                                    value_max: String(r.max),
                                    value_default: String(r.def),
                                    unit: 'percentage',
                                    description: getConfig(r.configKey)?.description || '',
                                  });
                                }
                                toast.success(`${title} saved!`);
                                setEditing(false);
                                fetchGlobalConfigurations();
                              } catch (err) {
                                toast.error(`Save failed: ${err.message}`);
                              } finally {
                                setSaving(false);
                              }
                            };

                            const handleStartEdit = () => {
                              setRows(WEIGHT_DEFS.map(w => {
                                const c = getConfig(w[keyProp]);
                                return {
                                  ...w,
                                  configId: c?.id,
                                  configKey: w[keyProp],
                                  min: c ? parseInt(c.value_min ?? 0, 10) : 0,
                                  max: c ? parseInt(c.value_max ?? 100, 10) : 100,
                                  def: c ? parseInt(c.value_default ?? 0, 10) : 0,
                                };
                              }));
                              setEditing(true);
                            };

                            const handleCancel = () => {
                              setRows(WEIGHT_DEFS.map(w => {
                                const c = getConfig(w[keyProp]);
                                return { ...w, configId: c?.id, configKey: w[keyProp], min: c ? parseInt(c.value_min ?? 0, 10) : 0, max: c ? parseInt(c.value_max ?? 100, 10) : 100, def: c ? parseInt(c.value_default ?? 0, 10) : 0 };
                              }));
                              setEditing(false);
                            };

                            const totalColor = isBalanced
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : defaultTotal > 90 && defaultTotal < 110
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200';

                            return (
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">{title}</span>
                                  {!editing ? (
                                    <button onClick={handleStartEdit} className="text-xs px-3 py-1.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 font-semibold shadow-xs transition-colors">
                                      <Edit className="h-3 w-3 inline mr-1" />Edit Ranges
                                    </button>
                                  ) : (
                                    <div className="flex gap-1.5 items-center flex-wrap">
                                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${totalColor}`}>
                                        Defaults: {defaultTotal}%
                                      </span>
                                      {!isBalanced && (
                                        <button onClick={handleBalance} className="text-xs px-2.5 py-1 bg-amber-500 text-white rounded-xl hover:bg-amber-600 font-semibold transition-colors">
                                          Balance to 100%
                                        </button>
                                      )}
                                      <button onClick={handleSave} disabled={saving || !isBalanced} className="text-xs px-3 py-1 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50 font-semibold transition-colors">
                                        {saving ? <Loader2 className="h-3 w-3 inline animate-spin mr-1" /> : <Save className="h-3 w-3 inline mr-1" />}Save
                                      </button>
                                      <button onClick={handleCancel} disabled={saving} className="text-xs px-2.5 py-1 bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 font-semibold transition-colors">
                                        Cancel
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {/* Color bar */}
                                <div className={`flex h-6 rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80 ${editing ? 'mb-2' : 'mb-1'}`}>
                                  {rows.map((seg, i) => {
                                    const pct = defaultTotal > 0 ? (seg.def / defaultTotal) * 100 : 100 / rows.length;
                                    return (
                                      <div key={i} style={{ width: `${pct}%`, backgroundColor: seg.color }} className="flex items-center justify-center min-w-0 overflow-hidden transition-all duration-200" title={`${seg.label}: ${seg.def}% (Min ${seg.min}% – Max ${seg.max}%)`}>
                                        {pct >= 5 && <span className="text-[10px] font-bold text-white drop-shadow leading-none">{seg.def}%</span>}
                                      </div>
                                    );
                                  })}
                                </div>

                                {editing ? (
                                  <div>
                                    {/* Header row */}
                                    <div className="grid grid-cols-[auto_1fr_1fr_1fr] gap-2 mb-1">
                                      <div className="w-20" />
                                      <span className="text-[10px] font-semibold text-slate-500 text-center uppercase">Min</span>
                                      <span className="text-[10px] font-semibold text-slate-500 text-center uppercase">Default</span>
                                      <span className="text-[10px] font-semibold text-slate-500 text-center uppercase">Max</span>
                                    </div>
                                    {rows.map((w, i) => (
                                      <div key={i} className="grid grid-cols-[auto_1fr_1fr_1fr] gap-2 items-center mb-1">
                                        <div className="flex items-center gap-1 w-20">
                                          <div className="w-2 h-2 rounded-full" style={{ backgroundColor: w.color }} />
                                          <span className="text-[11px] font-semibold text-slate-700">{w.label}</span>
                                        </div>
                                        <input type="number" min="0" max="100" step="5" value={w.min}
                                          onChange={e => handleFieldChange(i, 'min', parseInt(e.target.value, 10))}
                                          className="w-full text-xs text-center border border-slate-300 rounded-lg px-1 py-1 focus:ring-1 focus:ring-indigo-500" />
                                        <input type="number" min="0" max="100" step="5" value={w.def}
                                          onChange={e => handleFieldChange(i, 'def', parseInt(e.target.value, 10))}
                                          className="w-full text-xs text-center border border-indigo-300 rounded-lg px-1 py-1 font-bold bg-indigo-50 focus:ring-1 focus:ring-indigo-500" />
                                        <input type="number" min="0" max="100" step="5" value={w.max}
                                          onChange={e => handleFieldChange(i, 'max', parseInt(e.target.value, 10))}
                                          className="w-full text-xs text-center border border-slate-300 rounded-lg px-1 py-1 focus:ring-1 focus:ring-indigo-500" />
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div>
                                    <div className="flex w-full">
                                      {rows.map((seg, i) => {
                                        if (defaultTotal > 0 && seg.def <= 0) return null;
                                        const pct = defaultTotal > 0 ? (seg.def / defaultTotal) * 100 : 100 / rows.length;
                                        return (
                                          <div
                                            key={i}
                                            style={{ width: `${pct}%` }}
                                            className="flex flex-col items-center min-w-0 px-px transition-all duration-200"
                                            title={`${seg.label}: Default ${seg.def}% (Min ${seg.min}% – Max ${seg.max}%)`}
                                          >
                                            <div className="w-0.5 h-1.5 rounded-full opacity-60 mb-0.5" style={{ backgroundColor: seg.color }} />
                                            <span className="text-[10px] font-medium text-slate-600 tracking-tight leading-tight truncate max-w-full text-center">
                                              {pct < 10 ? seg.shortLabel : seg.label}
                                            </span>
                                            <span className="text-[9px] text-slate-400 leading-tight truncate max-w-full text-center">
                                              {seg.min}–{seg.max}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                    {defaultTotal > 0 && rows.some(r => r.def <= 0) && (
                                      <div className="flex flex-wrap items-center gap-2 mt-1.5 pt-1 border-t border-slate-200/70">
                                        <span className="text-[9px] text-slate-400">0%:</span>
                                        {rows.filter(r => r.def <= 0).map((seg, i) => (
                                          <span key={i} className="inline-flex items-center gap-1 text-[9px] text-slate-400">
                                            <span className="w-1.5 h-1.5 rounded-full opacity-60" style={{ backgroundColor: seg.color }} />
                                            {seg.label} ({seg.min}–{seg.max})
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          };

                          return (
                            <div className="px-4 py-4 bg-slate-50/70 border-t border-slate-200">
                              <div className="flex flex-col lg:flex-row gap-6">
                                <SysWeightPanel title="⚖️ Normal Requests" keyProp="key" />
                                <SysWeightPanel title="🚨 Urgent Requests" keyProp="urgentKey" />
                              </div>
                            </div>
                          );
                        })()}

                        {/* Dedicated Verification & Compliance Policy Widget — for Document Compliance group */}
                        {groupName === 'Document Compliance & Requirements' && (() => {
                          const policyConfig = configs.find(x => x.key === 'ISSUED_LG_VERIFICATION_POLICY');
                          const rawPolicy = policyConfig?.value_default;
                          const rawMin = policyConfig?.value_min;
                          const rawMax = policyConfig?.value_max;

                          let initialPolicy = {
                            enforcement_mode: 'TOLERANCE',
                            expiry_date_tolerance_days: 3,
                            beneficiary_match_pct: 90,
                            issuer_match_pct: 90,
                            verify_issuing_bank: true,
                            verify_issuer_name: true,
                            block_issuance_without_scan: false,
                          };
                          let initialMin = {
                            expiry_date_tolerance_days: 0,
                            beneficiary_match_pct: 70,
                            issuer_match_pct: 70,
                          };
                          let initialMax = {
                            expiry_date_tolerance_days: 15,
                            beneficiary_match_pct: 100,
                            issuer_match_pct: 100,
                          };

                          try {
                            if (rawPolicy) {
                              const parsed = typeof rawPolicy === 'string' ? JSON.parse(rawPolicy) : rawPolicy;
                              if (typeof parsed === 'object' && parsed !== null) {
                                initialPolicy = { ...initialPolicy, ...parsed };
                              }
                            }
                            if (rawMin) {
                              const parsedMin = typeof rawMin === 'string' ? JSON.parse(rawMin) : rawMin;
                              if (typeof parsedMin === 'object' && parsedMin !== null) {
                                initialMin = { ...initialMin, ...parsedMin };
                              }
                            }
                            if (rawMax) {
                              const parsedMax = typeof rawMax === 'string' ? JSON.parse(rawMax) : rawMax;
                              if (typeof parsedMax === 'object' && parsedMax !== null) {
                                initialMax = { ...initialMax, ...parsedMax };
                              }
                            }
                          } catch (e) {}

                          const SysPolicyPanel = () => {
                            const [policy, setPolicy] = useState(initialPolicy);
                            const [policyMin, setPolicyMin] = useState(initialMin);
                            const [policyMax, setPolicyMax] = useState(initialMax);
                            const [isEditing, setIsEditing] = useState(false);
                            const [isSaving, setIsSaving] = useState(false);

                            useEffect(() => {
                              if (!isEditing) {
                                if (rawPolicy) {
                                  try {
                                    const parsed = typeof rawPolicy === 'string' ? JSON.parse(rawPolicy) : rawPolicy;
                                    if (typeof parsed === 'object' && parsed !== null) setPolicy(prev => ({ ...prev, ...parsed }));
                                  } catch (e) {}
                                }
                                if (rawMin) {
                                  try {
                                    const parsedMin = typeof rawMin === 'string' ? JSON.parse(rawMin) : rawMin;
                                    if (typeof parsedMin === 'object' && parsedMin !== null) setPolicyMin(prev => ({ ...prev, ...parsedMin }));
                                  } catch (e) {}
                                }
                                if (rawMax) {
                                  try {
                                    const parsedMax = typeof rawMax === 'string' ? JSON.parse(rawMax) : rawMax;
                                    if (typeof parsedMax === 'object' && parsedMax !== null) setPolicyMax(prev => ({ ...prev, ...parsedMax }));
                                  } catch (e) {}
                                }
                              }
                            }, [rawPolicy, rawMin, rawMax, isEditing]);

                            const handleSavePolicy = async () => {
                              if (!policyConfig) {
                                toast.error('Configuration record not found.');
                                return;
                              }
                              // Validate min <= default <= max
                              if (policyMin.expiry_date_tolerance_days > policy.expiry_date_tolerance_days || policy.expiry_date_tolerance_days > policyMax.expiry_date_tolerance_days) {
                                toast.warn(`Expiry Date Tolerance: Min (${policyMin.expiry_date_tolerance_days}) cannot exceed Default (${policy.expiry_date_tolerance_days}), and Default cannot exceed Max (${policyMax.expiry_date_tolerance_days}).`);
                                return;
                              }
                              if (policyMin.beneficiary_match_pct > policy.beneficiary_match_pct || policy.beneficiary_match_pct > policyMax.beneficiary_match_pct) {
                                toast.warn(`Beneficiary Match: Min (${policyMin.beneficiary_match_pct}%) cannot exceed Default (${policy.beneficiary_match_pct}%), and Default cannot exceed Max (${policyMax.beneficiary_match_pct}%).`);
                                return;
                              }
                              if (policyMin.issuer_match_pct > policy.issuer_match_pct || policy.issuer_match_pct > policyMax.issuer_match_pct) {
                                toast.warn(`Issuer Match: Min (${policyMin.issuer_match_pct}%) cannot exceed Default (${policy.issuer_match_pct}%), and Default cannot exceed Max (${policyMax.issuer_match_pct}%).`);
                                return;
                              }

                              setIsSaving(true);
                              try {
                                await apiRequest(`/system-owner/global-configurations/${policyConfig.id}`, 'PUT', {
                                  ...policyConfig,
                                  value_default: JSON.stringify(policy),
                                  value_min: JSON.stringify(policyMin),
                                  value_max: JSON.stringify(policyMax),
                                });
                                toast.success('Global verification policy & corporate bounds updated successfully!');
                                setIsEditing(false);
                                fetchGlobalConfigurations();
                              } catch (err) {
                                toast.error(`Failed to save policy: ${err.message || 'Error updating configuration'}`);
                              } finally {
                                setIsSaving(false);
                              }
                            };

                            const handleStartEdit = () => {
                              const curPolicy = policyConfig?.value_default;
                              const curMin = policyConfig?.value_min;
                              const curMax = policyConfig?.value_max;
                              if (curPolicy) {
                                try {
                                  const parsed = typeof curPolicy === 'string' ? JSON.parse(curPolicy) : curPolicy;
                                  if (typeof parsed === 'object' && parsed !== null) setPolicy(prev => ({ ...prev, ...parsed }));
                                } catch (e) {}
                              }
                              if (curMin) {
                                try {
                                  const parsedMin = typeof curMin === 'string' ? JSON.parse(curMin) : curMin;
                                  if (typeof parsedMin === 'object' && parsedMin !== null) setPolicyMin(prev => ({ ...prev, ...parsedMin }));
                                } catch (e) {}
                              }
                              if (curMax) {
                                try {
                                  const parsedMax = typeof curMax === 'string' ? JSON.parse(curMax) : curMax;
                                  if (typeof parsedMax === 'object' && parsedMax !== null) setPolicyMax(prev => ({ ...prev, ...parsedMax }));
                                } catch (e) {}
                              }
                              setIsEditing(true);
                            };

                            const handleCancel = () => {
                              const curPolicy = policyConfig?.value_default;
                              const curMin = policyConfig?.value_min;
                              const curMax = policyConfig?.value_max;
                              if (curPolicy) {
                                try {
                                  const parsed = typeof curPolicy === 'string' ? JSON.parse(curPolicy) : curPolicy;
                                  if (typeof parsed === 'object' && parsed !== null) setPolicy(prev => ({ ...prev, ...parsed }));
                                } catch (e) {}
                              }
                              if (curMin) {
                                try {
                                  const parsedMin = typeof curMin === 'string' ? JSON.parse(curMin) : curMin;
                                  if (typeof parsedMin === 'object' && parsedMin !== null) setPolicyMin(prev => ({ ...prev, ...parsedMin }));
                                } catch (e) {}
                              }
                              if (curMax) {
                                try {
                                  const parsedMax = typeof curMax === 'string' ? JSON.parse(curMax) : curMax;
                                  if (typeof parsedMax === 'object' && parsedMax !== null) setPolicyMax(prev => ({ ...prev, ...parsedMax }));
                                } catch (e) {}
                              }
                              setIsEditing(false);
                            };

                            const modeBadgeColor = policy.enforcement_mode === 'STRICT' 
                              ? 'bg-amber-100 text-amber-800 border-amber-300' 
                              : policy.enforcement_mode === 'ADVISORY'
                              ? 'bg-blue-100 text-blue-800 border-blue-300'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-300';

                            return (
                              <div className="px-4 py-4 bg-slate-50 border-t border-slate-200 rounded-b-lg">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-3 border-b border-slate-200 gap-2">
                                  <div className="flex items-center gap-2">
                                    <Shield className="h-5 w-5 text-indigo-600 flex-shrink-0" />
                                    <div>
                                      <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                        Bank-Issued LG Copy Verification & Compliance Policy
                                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${modeBadgeColor}`}>
                                          {policy.enforcement_mode || 'TOLERANCE'}
                                        </span>
                                      </h4>
                                      <p className="text-xs text-slate-500">
                                        System-wide platform default multi-factor criteria and allowed corporate adjustment bounds for bank-issued LG scan verification.
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 self-start sm:self-auto">
                                    {!isEditing ? (
                                      <button
                                        type="button"
                                        onClick={handleStartEdit}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 transition-colors"
                                      >
                                        <Edit className="h-3.5 w-3.5" /> Edit Policy & Bounds
                                      </button>
                                    ) : (
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={handleSavePolicy}
                                          disabled={isSaving}
                                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md shadow-sm text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                                        >
                                          {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save Policy
                                        </button>
                                        <button
                                          type="button"
                                          onClick={handleCancel}
                                          disabled={isSaving}
                                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {!isEditing ? (
                                  /* Visual Metric Badges with RangeBarController */
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                    <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-xs flex flex-col justify-between">
                                      <div>
                                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Maturity Date Tolerance</span>
                                        <div className="text-lg font-bold text-slate-800 flex items-baseline gap-1">
                                          ±{policy.expiry_date_tolerance_days ?? 3} <span className="text-xs font-normal text-slate-500">days (Default)</span>
                                        </div>
                                        <p className="text-[11px] text-slate-400 mt-0.5">
                                          Corporate Range: [{policyMin.expiry_date_tolerance_days ?? 0} – {policyMax.expiry_date_tolerance_days ?? 15} days]
                                        </p>
                                      </div>
                                      <div className="pt-2 mt-2 border-t border-slate-100">
                                        <RangeBarController
                                          min={policyMin.expiry_date_tolerance_days ?? 0}
                                          max={policyMax.expiry_date_tolerance_days ?? 15}
                                          defaultVal={policy.expiry_date_tolerance_days ?? 3}
                                          value={policy.expiry_date_tolerance_days ?? 3}
                                          unit="days"
                                          compact={false}
                                          showLabels={true}
                                          disabled={true}
                                        />
                                      </div>
                                    </div>

                                    <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-xs flex flex-col justify-between">
                                      <div>
                                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Beneficiary Match</span>
                                        <div className="text-lg font-bold text-slate-800 flex items-baseline gap-1">
                                          {policy.beneficiary_match_pct ?? 90}% <span className="text-xs font-normal text-slate-500">similarity (Default)</span>
                                        </div>
                                        <p className="text-[11px] text-slate-400 mt-0.5">
                                          Corporate Range: [{policyMin.beneficiary_match_pct ?? 70}% – {policyMax.beneficiary_match_pct ?? 100}%]
                                        </p>
                                      </div>
                                      <div className="pt-2 mt-2 border-t border-slate-100">
                                        <RangeBarController
                                          min={policyMin.beneficiary_match_pct ?? 70}
                                          max={policyMax.beneficiary_match_pct ?? 100}
                                          defaultVal={policy.beneficiary_match_pct ?? 90}
                                          value={policy.beneficiary_match_pct ?? 90}
                                          unit="%"
                                          compact={false}
                                          showLabels={true}
                                          disabled={true}
                                        />
                                      </div>
                                    </div>

                                    <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-xs flex flex-col justify-between">
                                      <div>
                                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Issuer / Applicant Match</span>
                                        <div className="text-lg font-bold text-slate-800 flex items-baseline gap-1">
                                          {policy.issuer_match_pct ?? 90}% <span className="text-xs font-normal text-slate-500">similarity (Default)</span>
                                        </div>
                                        <p className="text-[11px] text-slate-400 mt-0.5">
                                          Corporate Range: [{policyMin.issuer_match_pct ?? 70}% – {policyMax.issuer_match_pct ?? 100}%]
                                        </p>
                                      </div>
                                      <div className="pt-2 mt-2 border-t border-slate-100">
                                        <RangeBarController
                                          min={policyMin.issuer_match_pct ?? 70}
                                          max={policyMax.issuer_match_pct ?? 100}
                                          defaultVal={policy.issuer_match_pct ?? 90}
                                          value={policy.issuer_match_pct ?? 90}
                                          unit="%"
                                          compact={false}
                                          showLabels={true}
                                          disabled={true}
                                        />
                                      </div>
                                    </div>

                                    <div className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-xs flex flex-col justify-between">
                                      <div>
                                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Active Checkpoints</span>
                                        <div className="space-y-1.5 mt-2">
                                          <div className="flex items-center justify-between text-xs text-slate-700">
                                            <span>Issuing Bank:</span>
                                            <span className={`font-semibold ${policy.verify_issuing_bank !== false ? 'text-emerald-600' : 'text-slate-400'}`}>
                                              {policy.verify_issuing_bank !== false ? '✓ Verified' : 'Skipped'}
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between text-xs text-slate-700">
                                            <span>Applicant Entity:</span>
                                            <span className={`font-semibold ${policy.verify_issuer_name !== false ? 'text-emerald-600' : 'text-slate-400'}`}>
                                              {policy.verify_issuer_name !== false ? '✓ Verified' : 'Skipped'}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                      <div className="pt-2 mt-2 border-t border-slate-100 text-[11px] text-slate-400 flex items-center gap-1">
                                        <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
                                        Platform Default Active
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  /* Edit Mode: Interactive Controls with Min, Default, and Max Bounds */
                                  <div className="bg-white p-4 rounded-lg border border-slate-300 shadow-xs space-y-4">
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-3 border-b border-slate-100">
                                      <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">Enforcement Mode</label>
                                        <select
                                          value={policy.enforcement_mode || 'TOLERANCE'}
                                          onChange={e => setPolicy({ ...policy, enforcement_mode: e.target.value })}
                                          className="w-full text-xs border border-slate-300 rounded-md p-2 bg-white focus:ring-1 focus:ring-blue-500"
                                        >
                                          <option value="TOLERANCE">TOLERANCE (Pass with minor variances within threshold)</option>
                                          <option value="STRICT">STRICT (Strict exact match required across all fields)</option>
                                          <option value="ADVISORY">ADVISORY (Log warnings without blocking confirmation)</option>
                                        </select>
                                      </div>
                                      <div className="flex flex-col justify-end">
                                        <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 pb-2">
                                          <input
                                            type="checkbox"
                                            checked={policy.verify_issuing_bank !== false}
                                            onChange={e => setPolicy({ ...policy, verify_issuing_bank: e.target.checked })}
                                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
                                          />
                                          Verify Bank matches selected facility
                                        </label>
                                      </div>
                                      <div className="flex flex-col justify-end">
                                        <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 pb-2">
                                          <input
                                            type="checkbox"
                                            checked={policy.verify_issuer_name !== false}
                                            onChange={e => setPolicy({ ...policy, verify_issuer_name: e.target.checked })}
                                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 h-4 w-4"
                                          />
                                          Verify Applicant matches company entity name
                                        </label>
                                      </div>
                                    </div>

                                    {/* Scalar Parameters: Option A Min / Default / Max Range Controls */}
                                    <div className="space-y-4">
                                      <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
                                        <span>Scalar Policy Tolerances (Option A: Min Bound – Default – Max Bound)</span>
                                        <span className="text-[11px] font-normal text-slate-500 lowercase">Corporate Admins can adjust within Min and Max</span>
                                      </div>

                                      {/* Metric 1: Expiry Date Tolerance */}
                                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center mb-2">
                                          <div>
                                            <label className="block text-[11px] font-semibold text-gray-500 uppercase">Min Allowed (Days)</label>
                                            <input
                                              type="number"
                                              min="0"
                                              max="30"
                                              value={policyMin.expiry_date_tolerance_days ?? 0}
                                              onChange={e => setPolicyMin({ ...policyMin, expiry_date_tolerance_days: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] font-semibold text-blue-700 uppercase">Platform Default (Days)</label>
                                            <input
                                              type="number"
                                              min={policyMin.expiry_date_tolerance_days ?? 0}
                                              max={policyMax.expiry_date_tolerance_days ?? 15}
                                              value={policy.expiry_date_tolerance_days ?? 3}
                                              onChange={e => setPolicy({ ...policy, expiry_date_tolerance_days: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs font-bold border border-blue-300 bg-blue-50/50 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] font-semibold text-gray-500 uppercase">Max Allowed (Days)</label>
                                            <input
                                              type="number"
                                              min="1"
                                              max="60"
                                              value={policyMax.expiry_date_tolerance_days ?? 15}
                                              onChange={e => setPolicyMax({ ...policyMax, expiry_date_tolerance_days: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                        </div>
                                        <RangeBarController
                                          label="Expiry Date Tolerance"
                                          min={policyMin.expiry_date_tolerance_days ?? 0}
                                          max={policyMax.expiry_date_tolerance_days ?? 15}
                                          defaultVal={policy.expiry_date_tolerance_days ?? 3}
                                          value={policy.expiry_date_tolerance_days ?? 3}
                                          onChange={v => setPolicy({ ...policy, expiry_date_tolerance_days: v })}
                                          unit="days"
                                          showLabels={true}
                                        />
                                      </div>

                                      {/* Metric 2: Beneficiary Match % */}
                                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center mb-2">
                                          <div>
                                            <label className="block text-[11px] font-semibold text-gray-500 uppercase">Min Allowed (%)</label>
                                            <input
                                              type="number"
                                              min="50"
                                              max="100"
                                              value={policyMin.beneficiary_match_pct ?? 70}
                                              onChange={e => setPolicyMin({ ...policyMin, beneficiary_match_pct: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] font-semibold text-blue-700 uppercase">Platform Default (%)</label>
                                            <input
                                              type="number"
                                              min={policyMin.beneficiary_match_pct ?? 70}
                                              max={policyMax.beneficiary_match_pct ?? 100}
                                              value={policy.beneficiary_match_pct ?? 90}
                                              onChange={e => setPolicy({ ...policy, beneficiary_match_pct: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs font-bold border border-blue-300 bg-blue-50/50 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] font-semibold text-gray-500 uppercase">Max Allowed (%)</label>
                                            <input
                                              type="number"
                                              min="50"
                                              max="100"
                                              value={policyMax.beneficiary_match_pct ?? 100}
                                              onChange={e => setPolicyMax({ ...policyMax, beneficiary_match_pct: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                        </div>
                                        <RangeBarController
                                          label="Beneficiary Similarity Threshold"
                                          min={policyMin.beneficiary_match_pct ?? 70}
                                          max={policyMax.beneficiary_match_pct ?? 100}
                                          defaultVal={policy.beneficiary_match_pct ?? 90}
                                          value={policy.beneficiary_match_pct ?? 90}
                                          onChange={v => setPolicy({ ...policy, beneficiary_match_pct: v })}
                                          unit="%"
                                          showLabels={true}
                                        />
                                      </div>

                                      {/* Metric 3: Issuer / Applicant Match % */}
                                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center mb-2">
                                          <div>
                                            <label className="block text-[11px] font-semibold text-gray-500 uppercase">Min Allowed (%)</label>
                                            <input
                                              type="number"
                                              min="50"
                                              max="100"
                                              value={policyMin.issuer_match_pct ?? 70}
                                              onChange={e => setPolicyMin({ ...policyMin, issuer_match_pct: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] font-semibold text-blue-700 uppercase">Platform Default (%)</label>
                                            <input
                                              type="number"
                                              min={policyMin.issuer_match_pct ?? 70}
                                              max={policyMax.issuer_match_pct ?? 100}
                                              value={policy.issuer_match_pct ?? 90}
                                              onChange={e => setPolicy({ ...policy, issuer_match_pct: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs font-bold border border-blue-300 bg-blue-50/50 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] font-semibold text-gray-500 uppercase">Max Allowed (%)</label>
                                            <input
                                              type="number"
                                              min="50"
                                              max="100"
                                              value={policyMax.issuer_match_pct ?? 100}
                                              onChange={e => setPolicyMax({ ...policyMax, issuer_match_pct: parseInt(e.target.value || 0, 10) })}
                                              className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:ring-1 focus:ring-blue-500"
                                            />
                                          </div>
                                        </div>
                                        <RangeBarController
                                          label="Issuer / Applicant Similarity Threshold"
                                          min={policyMin.issuer_match_pct ?? 70}
                                          max={policyMax.issuer_match_pct ?? 100}
                                          defaultVal={policy.issuer_match_pct ?? 90}
                                          value={policy.issuer_match_pct ?? 90}
                                          onChange={v => setPolicy({ ...policy, issuer_match_pct: v })}
                                          unit="%"
                                          showLabels={true}
                                        />
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          };

                          return <SysPolicyPanel />;
                        })()}
                    </div>
                );
            })}
        </div>
      )}

      {showEmergencyModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 bg-rose-50/90 border-b border-rose-200">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="h-5 w-5 text-rose-600" />
                <h3 className="text-base font-bold">Emergency: Force Password Change</h3>
              </div>
              <button
                type="button"
                onClick={() => !isForcingPasswordReset && setShowEmergencyModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-rose-100/70 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Normal policy updates apply only when users create or reset passwords. Triggering this emergency action will flag <strong>all active customer users across the entire platform</strong> to change their password immediately on their next action or login.
              </p>
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                System Owner accounts are excluded so you will not be locked out.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Reason / Audit Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={emergencyReason}
                  onChange={(e) => setEmergencyReason(e.target.value)}
                  placeholder="e.g., Enforcing upgraded 12-character policy or security incident rotation"
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
                  disabled={isForcingPasswordReset}
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowEmergencyModal(false)}
                disabled={isForcingPasswordReset}
                className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGlobalForcePasswordChange}
                disabled={isForcingPasswordReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 shadow-sm transition-colors"
              >
                {isForcingPasswordReset ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                <span>Force Change for All Customers</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default GlobalConfigurationList;