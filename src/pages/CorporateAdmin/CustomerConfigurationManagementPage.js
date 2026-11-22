import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from 'services/apiService.js';
import { Edit, Save, AlertCircle, AlertTriangle, Mail, Trash2, Globe, Plus, Filter, ChevronDown, ChevronUp, Loader2, Activity, Calendar, User, FileText, CheckCircle, XCircle, X, Shield, ShieldCheck, Layers, Cpu, HardDrive, Settings, Clock, Server, Lock, MessageSquare, FileCheck, Building, LayoutTemplate, Sparkles, Sliders, KeyRound, Check, History, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import QuotationBanksModal from '../../components/Modals/QuotationBanksModal';
import QuotationAutoAcceptConsentModal from '../../components/Modals/QuotationAutoAcceptConsentModal';
import RangeBarController from '../../components/RangeBarController';
import { formatDate as formatDisplayDate } from '../../utils/dateFormat';

// Email Provider Preset Auto-Detector
const detectEmailProvider = (email) => {
  if (!email || !email.includes('@')) return null;
  const domain = email.split('@')[1].toLowerCase();
  
  if (domain === 'yahoo.com' || domain.endsWith('.yahoo.com')) {
    return {
      name: 'Yahoo Mail',
      smtp_host: 'smtp.mail.yahoo.com',
      smtp_port: 465,
      imap_host: 'imap.mail.yahoo.com',
      imap_port: 993,
      imap_use_ssl: true
    };
  }
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return {
      name: 'Google Workspace / Gmail',
      smtp_host: 'smtp.gmail.com',
      smtp_port: 587,
      imap_host: 'imap.gmail.com',
      imap_port: 993,
      imap_use_ssl: true
    };
  }
  if (domain === 'outlook.com' || domain === 'hotmail.com' || domain === 'live.com' || domain === 'office365.com') {
    return {
      name: 'Microsoft 365 / Outlook',
      smtp_host: 'smtp.office365.com',
      smtp_port: 587,
      imap_host: 'outlook.office365.com',
      imap_port: 993,
      imap_use_ssl: true
    };
  }
  if (domain === 'zoho.com') {
    return {
      name: 'Zoho Mail',
      smtp_host: 'smtp.zoho.com',
      smtp_port: 465,
      imap_host: 'imap.zoho.com',
      imap_port: 993,
      imap_use_ssl: true
    };
  }
  if (domain === 'icloud.com' || domain === 'me.com' || domain === 'mac.com') {
    return {
      name: 'Apple iCloud',
      smtp_host: 'smtp.mail.me.com',
      smtp_port: 587,
      imap_host: 'imap.mail.me.com',
      imap_port: 993,
      imap_use_ssl: true
    };
  }
  return null;
};

// --- 7-GROUP MASTER DOMAIN SETTINGS ARCHITECTURE ---
const settingGroups = {
  'Enterprise Cloud Storage & General Settings': { icon: HardDrive },
  'LG Custody Lifecycle & Evidences': { icon: Shield },
  'LG Issuance Lifecycle & Compliance': { icon: FileCheck },
  'Smart Bank Facility Scoring & Recommendation': { icon: Layers },
  'RFQ Quotations Module': { icon: Building },
  'Bank Position Reconciliation': { icon: CheckCircle },
  'Cross-Module Operations & Banking Timers': { icon: Clock }
};

// Helper function to dynamically determine a config's group based on domain architecture and module tags
const getGroupKey = (configOrKey, moduleTags = null) => {
  let key = '';
  let tags = [];

  if (typeof configOrKey === 'object' && configOrKey !== null) {
    key = (configOrKey.global_config_key || '').toUpperCase();
    tags = Array.isArray(configOrKey.global_module_tags) ? configOrKey.global_module_tags : [];
  } else {
    key = (configOrKey || '').toUpperCase();
    tags = Array.isArray(moduleTags) ? moduleTags : [];
  }

  // 1. RFQ Quotations Module
  const normTags = tags.map(t => String(t).toLowerCase());
  if (
    normTags.includes('quotation') ||
    normTags.includes('quotations') ||
    key.includes('QUOTATION') ||
    key.includes('QUOTE') ||
    key.includes('CROSS_ENTITY') ||
    key.startsWith('CBE_')
  ) {
    return 'RFQ Quotations Module';
  }

  // 2. Bank Position Reconciliation
  if (key.includes('RECONCILIATION')) {
    return 'Bank Position Reconciliation';
  }

  // 3. Smart Bank Facility Scoring & Recommendation
  if (
    key.includes('FACILITY_SCORE') ||
    key.includes('FACILITY_UTILIZATION') ||
    key.includes('RESERVATION_TTL') ||
    key.includes('PUBLIC_ISSUANCE_SESSION') ||
    key.includes('FX_DRIFT')
  ) {
    return 'Smart Bank Facility Scoring & Recommendation';
  }

  // 4. LG Custody Lifecycle & Evidences
  if (
    key.includes('AUTO_RENEW') ||
    key.includes('FORCED_RENEW') ||
    key.includes('NUMBER_OF_DAYS_FOR_NEXT_REMINDER') ||
    ((key.startsWith('DOC_MANDATORY_') || key.includes('DOC_')) && tags.length === 1 && tags.includes('custody'))
  ) {
    return 'LG Custody Lifecycle & Evidences';
  }

  // 5. LG Issuance Lifecycle & Compliance
  if (
    key.includes('ISSUANCE_LG_EXPIRY') ||
    key.includes('ISSUED_LG_VERIFICATION') ||
    key.includes('ALLOW_SIMULTANEOUS_MAINTENANCE') ||
    key.includes('INVITE_LINK_EXPIRY') ||
    key.includes('REFERENCE_EXPIRY') ||
    ((key.startsWith('DOC_MANDATORY_') || key.includes('DOC_')) && tags.length === 1 && tags.includes('issuance'))
  ) {
    return 'LG Issuance Lifecycle & Compliance';
  }

  // 6. Enterprise Cloud Storage & General Settings
  if (
    (!tags || tags.length === 0) &&
    key.includes('STORAGE_BUCKET')
  ) {
    return 'Enterprise Cloud Storage & General Settings';
  }

  // 7. Cross-Module Operations & Banking Timers (Cross-module / operational timers)
  return 'Cross-Module Operations & Banking Timers';
};

// --- Toggle Switch Component ---
const ToggleSwitch = ({ checked, onChange, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onChange}
    disabled={disabled}
    className={`
      relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent 
      transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2
      ${checked ? 'bg-blue-600' : 'bg-gray-200'}
      ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
    `}
  >
    <span
      className={`
        pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 
        transition duration-200 ease-in-out
        ${checked ? 'translate-x-5' : 'translate-x-0'}
      `}
    />
  </button>
);

// Usage Progress Bar Component
const UsageProgressBar = ({ current, max, label, icon: Icon }) => {
  const percentage = max > 0 ? Math.min((current / max) * 100, 100) : 0;

  let barColor = "bg-blue-500";
  if (percentage > 90) barColor = "bg-red-500";
  else if (percentage > 75) barColor = "bg-yellow-500";

  return (
    <div className="mb-4">
      <div className="flex justify-between mb-1">
        <span className="text-sm font-medium text-gray-700 flex items-center">
          {Icon && <Icon className="h-4 w-4 mr-2 text-gray-500" />}
          {label}
        </span>
        <span className="text-sm font-medium text-gray-700">
          {current} / {max} ({Math.round(percentage)}%)
        </span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2.5">
        <div
          className={`${barColor} h-2.5 rounded-full transition-all duration-500`}
          style={{ width: `${percentage}%` }}
        ></div>
      </div>
    </div>
  );
};

// Feature Item Component
const FeatureItem = ({ label, isEnabled, icon: Icon }) => (
  <div className="flex items-center justify-between p-2 rounded-md hover:bg-gray-100 transition-colors">
    <div className="flex items-center overflow-hidden">
      <Icon className={`h-4 w-4 mr-2 flex-shrink-0 ${isEnabled ? 'text-blue-600' : 'text-gray-400'}`} />
      <span className={`text-sm font-medium truncate ${isEnabled ? 'text-gray-700' : 'text-gray-400'}`}>{label}</span>
    </div>
    {isEnabled ? (
      <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0 ml-2" />
    ) : (
      <XCircle className="h-4 w-4 text-gray-300 flex-shrink-0 ml-2" />
    )}
  </div>
);

// Grace Period Tooltip Component
const GracePeriodTooltip = ({ children, isGracePeriod }) => {
  if (isGracePeriod) {
    return (
      <div className="relative group inline-block">
        {children}
        <div className="opacity-0 w-max bg-gray-800 text-white text-xs rounded-lg py-2 px-3 absolute z-10 bottom-full left-1/2 -translate-x-1/2 pointer-events-none group-hover:opacity-100 transition-opacity duration-200">
          This action is disabled during your subscription's grace period.
          <svg className="absolute text-gray-800 h-2 w-full left-0 top-full" x="0px" y="0px" viewBox="0 0 255 255">
            <polygon className="fill-current" points="0,0 127.5,127.5 255,0" />
          </svg>
        </div>
      </div>
    );
  }
  return children;
};

// Common input field styling classes
const inputClassNames = "mt-1 block w-full text-base px-3 py-2 rounded-md border border-gray-300 bg-white shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200";
const labelClassNames = "block text-sm font-medium text-gray-700";
const buttonBaseClassNames = "px-3 py-1 text-sm font-medium rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 transition-colors duration-200";

function CustomerConfigurationManagementPage({ onLogout, isGracePeriod, customerId }) {
  const navigate = useNavigate();
  // --- Existing State ---
  const [configurations, setConfigurations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingConfigId, setEditingConfigId] = useState(null);
  const [showQuotationBanksModal, setShowQuotationBanksModal] = useState(false);
  const [editValue, setEditValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savingKey, setSavingKey] = useState(null);
  const [saveError, setSaveError] = useState('');

  // --- Phase 6.4: Quotation Auto-Accept Legal Consent Modal State ---
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [pendingConsentConfig, setPendingConsentConfig] = useState(null);

  // --- CBE Rate History Modal State ---
  const [showCbeHistoryModal, setShowCbeHistoryModal] = useState(false);
  const [cbeHistoryData, setCbeHistoryData] = useState([]);
  const [isCbeHistoryLoading, setIsCbeHistoryLoading] = useState(false);
  const [isCbeSyncing, setIsCbeSyncing] = useState(false);

  // --- Email Settings State ---
  const [showEmailSettingsModal, setShowEmailSettingsModal] = useState(false);
  const [emailSettings, setEmailSettings] = useState(null);
  const [isEmailSettingsLoading, setIsEmailSettingsLoading] = useState(true);
  const [emailSettingsError, setEmailSettingsError] = useState('');
  const [isEmailSettingsSaving, setIsEmailSettingsSaving] = useState(false);
  const [emailSettingsForm, setEmailSettingsForm] = useState({
    smtp_host: '',
    smtp_port: 587,
    smtp_username: '',
    smtp_password: '',
    sender_email: '',
    sender_display_name: '',
    is_active: true,
    imap_host: '',
    imap_port: 993,
    imap_username: '',
    imap_password: '',
    imap_use_ssl: true,
    imap_inbox_folder: 'INBOX',
    imap_is_active: false
  });
  const [isNewSettings, setIsNewSettings] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showImapPassword, setShowImapPassword] = useState(false);
  const [showAdvancedEmailSettings, setShowAdvancedEmailSettings] = useState(false);
  const [useSeparateImapCredentials, setUseSeparateImapCredentials] = useState(false);
  const [useCustomSmtpUsername, setUseCustomSmtpUsername] = useState(false);
  const [isTestingEmailConnection, setIsTestingEmailConnection] = useState(false);
  const [emailConnectionSuccess, setEmailConnectionSuccess] = useState('');
  const [emailConnectionWarning, setEmailConnectionWarning] = useState('');

  // --- Email List Modal State ---
  const [showEmailListModal, setShowEmailListModal] = useState(false);
  const [editEmailList, setEditEmailList] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [emailListError, setEmailListError] = useState('');
  const [currentConfigToEdit, setCurrentConfigToEdit] = useState(null);

  // --- Sort/Filter State ---
  const [sortKey, setSortKey] = useState(null);
  const [sortDirection, setSortDirection] = useState('asc');
  const [filterText, setFilterText] = useState('');
  const [selectedModule, setSelectedModule] = useState('ALL');
  const [selectedGroup, setSelectedGroup] = useState('All Groups');

  // --- Subscription State ---
  const [subscriptionData, setSubscriptionData] = useState(null);
  const [isSubscriptionLoading, setIsSubscriptionLoading] = useState(true);
  const [isSubscriptionExpanded, setIsSubscriptionExpanded] = useState(false);

  // --- Fetch Logic ---
  // UPDATED: Now accepts 'isBackground' to prevent showing the loading spinner on updates
  const fetchConfigurations = async (isBackground = false) => {
    if (!isBackground) setIsLoading(true);
    setError('');
    try {
      const response = await apiRequest('/corporate-admin/customer-configurations/', 'GET');
      const allowedConfigs = (Array.isArray(response) ? response : []).filter((config) => {
        const key = (config.global_config_key || '').toUpperCase();
        if (key.startsWith('CBE_')) return true;
        return !config.global_config_scope || config.global_config_scope === 'CUSTOMER_CONFIGURABLE';
      });
      const groupedConfigurations = allowedConfigs.map(config => ({
        ...config,
        group: getGroupKey(config)
      }));
      setConfigurations(groupedConfigurations);
    } catch (err) {
      console.error('Failed to fetch customer configurations:', err);
      setError(`Failed to load configurations. ${err.message || 'An unexpected error occurred.'}`);
    } finally {
      if (!isBackground) setIsLoading(false);
    }
  };

  const fetchCbeHistory = async () => {
    setIsCbeHistoryLoading(true);
    try {
      const data = await apiRequest('/corporate-admin/cbe-rates-history', 'GET');
      setCbeHistoryData(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error('Failed to load CBE rate history: ' + (err.message || 'Unknown error'));
    } finally {
      setIsCbeHistoryLoading(false);
    }
  };

  const handleManualCbeSync = async () => {
    setIsCbeSyncing(true);
    try {
      await apiRequest('/corporate-admin/cbe-rates-sync', 'POST');
      toast.success('CBE Policy Benchmark Rates successfully synchronized from official sources!');
      await fetchCbeHistory();
      fetchConfigurations(true);
    } catch (err) {
      toast.error('Failed to sync CBE rates: ' + (err.message || 'Network error'));
    } finally {
      setIsCbeSyncing(false);
    }
  };

  const handleOpenCbeHistory = () => {
    setShowCbeHistoryModal(true);
    fetchCbeHistory();
  };

  const fetchEmailSettings = async () => {
    setIsEmailSettingsLoading(true);
    setEmailSettingsError('');
    try {
      const response = await apiRequest('/corporate-admin/email-settings/', 'GET');
      if (response) {
        setEmailSettings(response);
        setEmailSettingsForm({
          smtp_host: response.smtp_host || '',
          smtp_port: response.smtp_port || 587,
          smtp_username: response.smtp_username || '',
          smtp_password: '',
          sender_email: response.sender_email || '',
          sender_display_name: response.sender_display_name || '',
          is_active: response.is_active ?? true,
          imap_host: response.imap_host || '',
          imap_port: response.imap_port || 993,
          imap_username: response.imap_username || '',
          imap_password: '',
          imap_use_ssl: response.imap_use_ssl ?? true,
          imap_inbox_folder: response.imap_inbox_folder || 'INBOX',
          imap_is_active: response.imap_is_active ?? false
        });
        setIsNewSettings(false);
        setShowAdvancedEmailSettings(false); // Collapsed if it has existing details/data
        if (response.smtp_username && response.sender_email && response.smtp_username !== response.sender_email) {
          setUseCustomSmtpUsername(true);
        } else {
          setUseCustomSmtpUsername(false);
        }
        if (response.imap_username && response.imap_username !== response.smtp_username) {
          setUseSeparateImapCredentials(true);
        } else {
          setUseSeparateImapCredentials(false);
        }
      } else {
        setEmailSettings(null);
        setIsNewSettings(true);
        setUseCustomSmtpUsername(false);
        setUseSeparateImapCredentials(false);
        setEmailSettingsForm({
          smtp_host: '',
          smtp_port: 587,
          smtp_username: '',
          smtp_password: '',
          sender_email: '',
          sender_display_name: '',
          is_active: true
        });
        setShowAdvancedEmailSettings(true); // Expanded by default when there are no settings at all
      }
    } catch (err) {
      console.error('Failed to fetch email settings:', err);
      setEmailSettingsError(`Failed to load email settings. ${err.message || 'An unexpected error occurred.'}`);
    } finally {
      setIsEmailSettingsLoading(false);
    }
  };

  const fetchSubscription = async () => {
    setIsSubscriptionLoading(true);
    try {
      const response = await apiRequest('/corporate-admin/my-subscription', 'GET');
      setSubscriptionData(response);
    } catch (err) {
      console.error("Failed to fetch subscription details:", err);
    } finally {
      setIsSubscriptionLoading(false);
    }
  };

  useEffect(() => {
    fetchConfigurations(); // Initial load (shows spinner)
    fetchEmailSettings();
    fetchSubscription();
  }, []);

  // Handle ESC key to dismiss active modals
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showEmailSettingsModal && !isEmailSettingsSaving) {
          setShowEmailSettingsModal(false);
        }
        if (showEmailListModal && !isSaving) {
          setShowEmailListModal(false);
          setEditEmailList([]);
          setNewEmail('');
          setEmailListError('');
          setCurrentConfigToEdit(null);
        }
        if (showQuotationBanksModal) {
          setShowQuotationBanksModal(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showEmailSettingsModal, showEmailListModal, showQuotationBanksModal, isEmailSettingsSaving, isSaving]);


  const handleEditClick = (config) => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    if (config.global_config_key && config.global_config_key.startsWith('CBE_')) {
      toast.info("CBE benchmark policy rates are automatically synchronized from official sources and cannot be manually edited.");
      return;
    }
    if (config.global_config_key === 'COMMON_COMMUNICATION_LIST') {
      setCurrentConfigToEdit(config);
      try {
        const raw = config.effective_value || config.configured_value || config.global_value_default;
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        setEditEmailList(Array.isArray(parsed) ? parsed : []);
      } catch (e) {
        setEditEmailList([]);
      }
      setShowEmailListModal(true);
    } else {
      setEditingConfigId(config.global_config_id);
      let rawVal = config.effective_value;
      if (rawVal == null || rawVal === 'undefined' || rawVal === 'null') {
        rawVal = config.configured_value;
      }
      if (rawVal == null || rawVal === 'undefined' || rawVal === 'null') {
        rawVal = config.global_value_default;
      }
      const activeVal = (rawVal != null && rawVal !== 'undefined' && rawVal !== 'null') ? String(rawVal) : '';
      setEditValue(activeVal);
      setSaveError('');
    }
  };

  const handleCancelEdit = () => {
    setEditingConfigId(null);
    setEditValue('');
    setSaveError('');
    setEditEmailList([]);
  };

  // UPDATED: handleSave now accepts a second argument 'directValue' for toggles
  const handleSave = async (config, directValue = null) => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    setIsSaving(true);
    setSavingKey(config.global_config_key);
    setSaveError('');

    let valueToSave;

    // Logic for direct toggle save (Boolean Switch)
    if (directValue !== null) {
      if (config.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION') {
        valueToSave = directValue ? 'AUTO_ACCEPT' : 'AUTO_REJECT';
      } else {
        valueToSave = String(directValue).toLowerCase();
      }
    }
    // Logic for standard edit mode (Input/Select)
    else if (config.global_config_key === 'COMMON_COMMUNICATION_LIST') {
      if (editEmailList.length === 0) {
        setSaveError('The communication list cannot be empty.');
        setIsSaving(false);
        return;
      }
      valueToSave = JSON.stringify(editEmailList);
    } else {
      valueToSave = editValue;
      if (['days', 'day', 'percentage', 'minutes', 'hours', 'seconds', 'months', 'attempts', 'characters', 'number', 'count'].includes(config.global_unit)) {
        const parsedValue = parseFloat(editValue);
        if (isNaN(parsedValue)) {
          setSaveError('Value must be a valid number.');
          setIsSaving(false);
          return;
        }
        if (config.global_value_min !== null && parsedValue < parseFloat(config.global_value_min)) {
          setSaveError(`Value must be at least ${config.global_value_min} ${config.global_unit}.`);
          setIsSaving(false);
          return;
        }
        if (config.global_value_max !== null && parsedValue > parseFloat(config.global_value_max)) {
          setSaveError(`Value must be at most ${config.global_value_max} ${config.global_unit}.`);
          setIsSaving(false);
          return;
        }
        valueToSave = String(parsedValue);
      } else if (isBooleanConfig(config)) {
        if (config.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION') {
          valueToSave = ['auto_accept', 'true', 'accept'].includes(String(editValue).toLowerCase()) ? 'AUTO_ACCEPT' : 'AUTO_REJECT';
        } else {
          // Fallback validation for standard edits
          if (!['true', 'false'].includes(String(editValue).toLowerCase())) {
            setSaveError('Value must be either "true" or "false".');
            setIsSaving(false);
            return;
          }
          valueToSave = String(editValue).toLowerCase();
        }
      } else {
        valueToSave = String(editValue);
      }
    }

    try {
      const result = await apiRequest(`/corporate-admin/customer-configurations/${config.global_config_key}`, 'PUT', {
        configured_value: valueToSave,
      });

      const readableName = config.global_config_key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

      // Handle dual-control: backend returns { status: "PENDING" } when a second admin must approve
      if (result && result.status === 'PENDING') {
        toast.info(`${readableName} — change submitted for approval by a second administrator.`, { autoClose: 6000 });
      } else {
        const msg = directValue !== null
          ? `${readableName} set to ${valueToSave}!`
          : `${readableName} updated successfully!`;
        toast.success(msg);
      }

      // Cascade optimistic reset: if setting Default Action to AUTO_REJECT, reset AUTO_ACCEPT_SINGLE_QUOTE
      if (config.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION' && valueToSave === 'AUTO_REJECT') {
        setConfigurations(prev => prev.map(c => 
          c.global_config_key === 'AUTO_ACCEPT_SINGLE_QUOTE' 
            ? { ...c, effective_value: 'false', configured_value: 'false' } 
            : c
        ));
      }

      setEditingConfigId(null);
      setEditValue('');
      setEditEmailList([]);

      // UPDATED: Trigger background refresh (keeps scroll position)
      fetchConfigurations(true);
    } catch (err) {
      console.error('Failed to save configuration:', err);
      setSaveError(err.message || 'Failed to save configuration.');
    } finally {
      setIsSaving(false);
      setSavingKey(null);
    }
  };

  // --- Phase 6.4: Quotation Governance Toggle Handlers ---
  const handleToggleClick = (config, newChecked) => {
    const isAcceptanceAction = config.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION';
    const isSingleQuoteAction = config.global_config_key === 'AUTO_ACCEPT_SINGLE_QUOTE';

    if (isAcceptanceAction) {
      if (newChecked) {
        // Turning ON Auto-Accept -> Prompt High-Importance Legal Consent Modal
        setPendingConsentConfig({ config, directValue: true, targetValue: 'AUTO_ACCEPT', key: config.global_config_key });
        setShowConsentModal(true);
        return;
      } else {
        // Turning OFF (switching to Auto-Reject) -> Immediate save
        handleSave(config, false);
        return;
      }
    }

    if (isSingleQuoteAction) {
      const defActCfg = configurations.find(c => c.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION');
      const isDefActionAutoAccept = ['auto_accept', 'true', 'accept'].includes(
        String(defActCfg?.effective_value ?? defActCfg?.global_value_default ?? '').toLowerCase()
      );

      if (!isDefActionAutoAccept) {
        toast.warn("AUTO_ACCEPT_SINGLE_QUOTE cannot be enabled when Quotation Acceptance Default Action is set to Auto-Reject.");
        return;
      }

      if (newChecked) {
        // Turning ON Auto-Accept for Single Quotes -> Prompt High-Importance Legal Consent Modal
        setPendingConsentConfig({ config, directValue: true, targetValue: 'true', key: config.global_config_key });
        setShowConsentModal(true);
        return;
      } else {
        // Turning OFF -> Immediate save
        handleSave(config, false);
        return;
      }
    }

    // Default boolean toggle
    handleSave(config, newChecked);
  };

  const handleConsentConfirm = () => {
    if (pendingConsentConfig) {
      handleSave(pendingConsentConfig.config, pendingConsentConfig.directValue);
      setPendingConsentConfig(null);
    }
    setShowConsentModal(false);
  };

  const handleEmailSettingsChange = (e) => {
    const { name, value, type, checked } = e.target;
    const newVal = type === 'checkbox' ? checked : value;

    setEmailSettingsForm(prev => {
      const next = {
        ...prev,
        [name]: newVal,
      };

      if (name === 'sender_email') {
        const rawEmail = newVal || '';
        const trimmedEmail = rawEmail.trim();

        // If not using a custom login username, keep smtp_username in sync
        if (!useCustomSmtpUsername) {
          next.smtp_username = trimmedEmail;
        }
        // If not using separate IMAP credentials and not custom username, sync IMAP username
        if (!useSeparateImapCredentials && !useCustomSmtpUsername) {
          next.imap_username = trimmedEmail;
        }

        // Auto-detect provider preset if available
        const preset = detectEmailProvider(trimmedEmail);
        if (preset) {
          next.smtp_host = preset.smtp_host;
          next.smtp_port = preset.smtp_port;
          next.imap_host = preset.imap_host;
          next.imap_port = preset.imap_port;
          next.imap_use_ssl = preset.imap_use_ssl;
        }
      }

      if (name === 'smtp_username') {
        if (!useSeparateImapCredentials) {
          next.imap_username = newVal;
        }
      }

      return next;
    });
  };

  const buildEmailSettingsPayload = () => {
    const email = emailSettingsForm.sender_email?.trim() || '';
    const smtpUsername = (useCustomSmtpUsername ? emailSettingsForm.smtp_username?.trim() : '') || email;
    const imapUsername = useSeparateImapCredentials
      ? (emailSettingsForm.imap_username?.trim() || email)
      : smtpUsername;

    const smtpPassword = emailSettingsForm.smtp_password ? emailSettingsForm.smtp_password : null;
    const imapPassword = useSeparateImapCredentials
      ? (emailSettingsForm.imap_password ? emailSettingsForm.imap_password : null)
      : smtpPassword;

    // Auto-fallback hosts if user left them blank
    const preset = detectEmailProvider(email);
    const smtpHost = emailSettingsForm.smtp_host?.trim() || preset?.smtp_host || 'smtp.office365.com';
    const imapHost = emailSettingsForm.imap_host?.trim() || preset?.imap_host || 'outlook.office365.com';

    return {
      ...emailSettingsForm,
      sender_email: email,
      smtp_host: smtpHost,
      smtp_username: smtpUsername,
      smtp_password: smtpPassword,
      imap_host: imapHost,
      imap_username: imapUsername,
      imap_password: imapPassword,
      imap_inbox_folder: emailSettingsForm.imap_inbox_folder?.trim() || 'INBOX',
      smtp_port: parseInt(emailSettingsForm.smtp_port, 10) || preset?.smtp_port || 587,
      imap_port: parseInt(emailSettingsForm.imap_port, 10) || preset?.imap_port || 993,
      allow_fallback_on_unreachable: true,
    };
  };

  const handleTestConnection = async () => {
    setIsTestingEmailConnection(true);
    setEmailSettingsError('');
    setEmailConnectionSuccess('');
    setEmailConnectionWarning('');

    try {
      const payload = buildEmailSettingsPayload();
      const response = await apiRequest('/corporate-admin/email-settings/test', 'POST', payload);
      if (response?.status === 'warning') {
        const msg = response?.message || 'Server unreachable from current network. Fallback to system email is active.';
        setEmailConnectionWarning(msg);
        toast.warn(msg, { autoClose: 7000 });
      } else {
        const msg = response?.message || 'Connection verified successfully! Credentials confirmed.';
        setEmailConnectionSuccess(msg);
        toast.success(msg);
      }
    } catch (err) {
      console.error('Email connection test failed:', err);
      const detail = err.response?.data?.detail || err.message || 'Connection test failed. Please verify your host, port, credentials, and network connectivity.';
      setEmailSettingsError(detail);
      toast.error(`Connection failed: ${detail}`);
    } finally {
      setIsTestingEmailConnection(false);
    }
  };

  const handleSaveEmailSettings = async () => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    setIsEmailSettingsSaving(true);
    setEmailSettingsError('');
    setEmailConnectionSuccess('');
    setEmailConnectionWarning('');

    try {
      const url = emailSettings?.id ? `/corporate-admin/email-settings/${emailSettings.id}` : '/corporate-admin/email-settings/';
      const method = emailSettings?.id ? 'PUT' : 'POST';
      const payload = buildEmailSettingsPayload();

      const response = await apiRequest(url, method, payload);
      if (response && response.status === 'PENDING') {
        toast.info('Email settings change verified and submitted for approval by a second administrator.', { autoClose: 6000 });
      } else {
        toast.success('Email settings saved successfully! Fallback to system email is active if your server is unreachable.');
      }
      setShowEmailSettingsModal(false);
      fetchEmailSettings();
    } catch (err) {
      console.error('Failed to save email settings:', err);
      const detail = err.response?.data?.detail || err.message || 'Failed to save email settings.';
      setEmailSettingsError(detail);
      toast.error(`Cannot save settings: ${detail}`);
    } finally {
      setIsEmailSettingsSaving(false);
    }
  };

  const handleDeleteEmailSettings = async () => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    if (!emailSettings || !window.confirm("Are you sure you want to delete these email settings? The system will revert to using global settings.")) {
      return;
    }
    setIsEmailSettingsSaving(true);
    setEmailSettingsError('');
    try {
      const response = await apiRequest(`/corporate-admin/email-settings/${emailSettings.id}`, 'DELETE');
      if (response && response.status === 'PENDING') {
        toast.info('Email settings deletion submitted for approval by a second administrator.', { autoClose: 6000 });
      } else {
        toast.info('Email settings deleted successfully! The system will now use global settings.');
      }
      setShowEmailSettingsModal(false);
      fetchEmailSettings();
    } catch (err) {
      console.error('Failed to delete email settings:', err);
      setEmailSettingsError(err.message || 'Failed to delete email settings.');
    } finally {
      setIsEmailSettingsSaving(false);
    }
  };

  const handleAddEmail = () => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    const emailRegex = /^\S+@\S+\.\S+$/;
    if (newEmail && emailRegex.test(newEmail) && !editEmailList.includes(newEmail)) {
      setEditEmailList([...editEmailList, newEmail]);
      setNewEmail('');
      setEmailListError('');
    } else if (editEmailList.includes(newEmail)) {
      setEmailListError('Email is already in the list.');
    } else {
      setEmailListError('Please enter a valid email address.');
    }
  };

  const handleRemoveEmail = (emailToRemove) => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    setEditEmailList(editEmailList.filter(email => email !== emailToRemove));
    setEmailListError('');
  };

  const handleSaveEmailList = async () => {
    if (isGracePeriod) {
      toast.warn("This action is disabled during your subscription's grace period.");
      return;
    }
    setIsSaving(true);
    setEmailListError('');

    if (editEmailList.length === 0) {
      setEmailListError('The communication list cannot be empty.');
      setIsSaving(false);
      return;
    }

    try {
      const result = await apiRequest(`/corporate-admin/customer-configurations/${currentConfigToEdit.global_config_key}`, 'PUT', {
        configured_value: JSON.stringify(editEmailList),
      });

      const readableName = currentConfigToEdit.global_config_key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
      if (result && result.status === 'PENDING') {
        toast.info(`${readableName} — change submitted for approval by a second administrator.`, { autoClose: 6000 });
      } else {
        toast.success(`${readableName} updated successfully!`);
      }

      setShowEmailListModal(false);
      setEditEmailList([]);
      setNewEmail('');
      setCurrentConfigToEdit(null);

      // UPDATED: Trigger background refresh (keeps scroll position)
      fetchConfigurations(true);
    } catch (err) {
      console.error('Failed to save configuration:', err);
      setEmailListError(err.message || 'Failed to save configuration.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const handleFilterChange = (e) => {
    setFilterText(e.target.value);
  };

  const getSortIcon = (key) => {
    if (sortKey !== key) {
      return null;
    }
    return sortDirection === 'asc' ? <ChevronUp className="h-4 w-4 ml-1" /> : <ChevronDown className="h-4 w-4 ml-1" />;
  };

  const isBooleanConfig = (config) => {
    if (!config) return false;
    if (config.global_unit === 'boolean' || config.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION') return true;
    if (!config.global_unit) {
      const defVal = String(config.global_value_default ?? '').trim().toLowerCase();
      if (defVal === 'true' || defVal === 'false') return true;
    }
    return false;
  };
  const getEffectiveValue = (config) => {
    if (config.global_config_key === 'COMMON_COMMUNICATION_LIST') {
      try {
        const parsed = JSON.parse(config.effective_value);
        if (Array.isArray(parsed)) {
          return parsed.join(', ');
        }
      } catch (e) {
      }
    }
    if (config.effective_value == null || config.effective_value === 'undefined' || config.effective_value === 'null') {
      return config.global_value_default != null ? String(config.global_value_default) : 'N/A';
    }
    return String(config.effective_value);
  };

  const formatPolicySummary = (val) => {
    if (!val || val === 'N/A') return '-';
    try {
      const p = typeof val === 'string' ? JSON.parse(val) : val;
      if (typeof p !== 'object' || p === null) return String(val);
      const mode = p.enforcement_mode || 'TOLERANCE';
      const days = p.expiry_date_tolerance_days !== undefined ? `±${p.expiry_date_tolerance_days}d` : '±3d';
      const ben = p.beneficiary_match_pct !== undefined ? `${p.beneficiary_match_pct}%` : '90%';
      return `${mode} (${days}, ${ben})`;
    } catch (e) {
      return typeof val === 'string' && val.length > 25 ? val.substring(0, 25) + '...' : String(val);
    }
  };

  const getPlaceholderText = (config) => {
    if (isBooleanConfig(config)) return "true or false";
    if (config.global_unit === 'days' || config.global_unit === 'day') return "e.g., 30";
    if (config.global_unit === 'percentage') return "e.g., 10";
    if (config.global_unit === 'minutes' || config.global_unit === 'seconds') return "e.g., 60";
    if (config.global_unit === 'hours') return "e.g., 24";
    if (config.global_unit === 'months') return "e.g., 12";
    return "";
  };

  // Active module flags based on subscription plan
  const hasCustody = subscriptionData ? Boolean(subscriptionData?.subscription_plan?.has_custody_module) : true;
  const hasIssuance = subscriptionData ? Boolean(subscriptionData?.subscription_plan?.has_issuance_module) : false;
  const hasQuotation = subscriptionData ? Boolean(subscriptionData?.subscription_plan?.has_quotation_module) : false;
  const hasReconciliation = subscriptionData ? Boolean(subscriptionData?.subscription_plan?.has_reconciliation_module) : false;

  // Available modules based on subscription with real-time config count
  const availableModules = useMemo(() => {
    const list = [
      { id: 'ALL', label: 'All Modules', icon: Layers },
      { id: 'general', label: 'Cloud Storage & General', icon: HardDrive },
    ];
    if (hasIssuance) {
      list.push({ id: 'issuance', label: 'LG Issuance', icon: FileCheck });
    }
    if (hasCustody) {
      list.push({ id: 'custody', label: 'LG Custody', icon: Shield });
    }
    if (hasReconciliation || hasIssuance) {
      list.push({ id: 'reconciliation', label: 'Reconciliation', icon: CheckCircle });
    }
    if (hasQuotation) {
      list.push({ id: 'quotation', label: 'RFQ Quotations', icon: Building });
    }

    return list
      .map(mod => {
        if (mod.id === 'ALL') {
          return { ...mod, count: configurations.length };
        }
        const count = configurations.filter(c => {
          const tags = (c.global_module_tags || []).map(t => String(t).toLowerCase());
          const key = (c.global_config_key || '').toUpperCase();
          if (mod.id === 'general') {
            return (!tags || tags.length === 0) && c.group === 'Enterprise Cloud Storage & General Settings';
          }
          if (mod.id === 'issuance') {
            return tags.includes('issuance') || c.group === 'LG Issuance Lifecycle & Compliance' || c.group === 'Smart Bank Facility Scoring & Recommendation';
          }
          if (mod.id === 'custody') {
            return tags.includes('custody') || c.group === 'LG Custody Lifecycle & Evidences';
          }
          if (mod.id === 'quotation') {
            return tags.includes('quotation') || tags.includes('quotations') || c.group === 'RFQ Quotations Module' || key.includes('CROSS_ENTITY') || key.includes('QUOTATION');
          }
          if (mod.id === 'reconciliation') {
            return tags.includes('reconciliation') || c.group === 'Bank Position Reconciliation' || key.includes('RECONCILIATION');
          }
          return false;
        }).length;
        return { ...mod, count };
      })
      .filter(mod => mod.id !== 'general' || mod.count > 0);
  }, [configurations, hasIssuance, hasCustody, hasQuotation, hasReconciliation]);

  // Filter available setting groups based on active subscription modules AND selected module
  const availableGroups = useMemo(() => {
    return Object.keys(settingGroups).filter(groupName => {
      // 1. Subscription plan availability
      if (subscriptionData) {
        if (groupName === 'RFQ Quotations Module' && !hasQuotation) return false;
        if (groupName === 'LG Custody Lifecycle & Evidences' && !hasCustody) return false;
        if (groupName === 'LG Issuance Lifecycle & Compliance' && !hasIssuance) return false;
        if (groupName === 'Smart Bank Facility Scoring & Recommendation' && !hasIssuance) return false;
        if (groupName === 'Bank Position Reconciliation' && !hasReconciliation && !hasIssuance) return false;
        if (groupName === 'Cross-Module Operations & Banking Timers' && !hasCustody && !hasIssuance) return false;
      }

      // 2. Selected module filter
      if (selectedModule === 'general') {
        return groupName === 'Enterprise Cloud Storage & General Settings';
      }
      if (selectedModule === 'issuance') {
        return (
          groupName === 'LG Issuance Lifecycle & Compliance' ||
          groupName === 'Smart Bank Facility Scoring & Recommendation' ||
          groupName === 'Cross-Module Operations & Banking Timers'
        );
      }
      if (selectedModule === 'custody') {
        return (
          groupName === 'LG Custody Lifecycle & Evidences' ||
          groupName === 'Cross-Module Operations & Banking Timers'
        );
      }
      if (selectedModule === 'quotation') {
        return groupName === 'RFQ Quotations Module';
      }
      if (selectedModule === 'reconciliation') {
        return groupName === 'Bank Position Reconciliation';
      }

      return true;
    });
  }, [subscriptionData, selectedModule, hasCustody, hasIssuance, hasQuotation, hasReconciliation]);

  // If active filter group becomes invalid due to subscription or module change, reset to All Groups
  useEffect(() => {
    if (selectedGroup !== 'All Groups' && !availableGroups.includes(selectedGroup)) {
      setSelectedGroup('All Groups');
    }
  }, [availableGroups, selectedGroup]);

  const groupedAndSortedConfigurations = useMemo(() => {
    let filtered = [...configurations]
      .filter(config => {
        // Module-based filtering when subscriptionData is loaded
        if (subscriptionData) {
          const tags = config.global_module_tags;
          if (tags && Array.isArray(tags) && tags.length > 0) {
            const hasAccess = tags.some(rawTag => {
              const tag = String(rawTag).toLowerCase();
              if (tag === 'custody') return hasCustody;
              if (tag === 'issuance') return hasIssuance;
              if (tag === 'quotation' || tag === 'quotations') return hasQuotation;
              if (tag === 'reconciliation') return hasReconciliation || hasIssuance;
              return false;
            });
            if (!hasAccess) return false;
          }
          // If group itself is not available under subscription, filter out
          if (config.group && !availableGroups.includes(config.group)) {
            return false;
          }
        }

        // Active module filter (from tabs/dropdown)
        if (selectedModule !== 'ALL') {
          const tags = (config.global_module_tags || []).map(t => String(t).toLowerCase());
          const key = (config.global_config_key || '').toUpperCase();
          if (selectedModule === 'general') {
            const isGeneral = (!tags || tags.length === 0) && config.group === 'Enterprise Cloud Storage & General Settings';
            if (!isGeneral) return false;
          } else if (selectedModule === 'issuance') {
            const isIssuance = tags.includes('issuance') || config.group === 'LG Issuance Lifecycle & Compliance' || config.group === 'Smart Bank Facility Scoring & Recommendation';
            if (!isIssuance) return false;
          } else if (selectedModule === 'custody') {
            const isCustody = tags.includes('custody') || config.group === 'LG Custody Lifecycle & Evidences';
            if (!isCustody) return false;
          } else if (selectedModule === 'quotation') {
            const isQuotation = tags.includes('quotation') || tags.includes('quotations') || config.group === 'RFQ Quotations Module' || key.includes('CROSS_ENTITY') || key.includes('QUOTATION');
            if (!isQuotation) return false;
          } else if (selectedModule === 'reconciliation') {
            const isReconciliation = tags.includes('reconciliation') || config.group === 'Bank Position Reconciliation' || key.includes('RECONCILIATION');
            if (!isReconciliation) return false;
          }
        }

        // Existing group and text filters
        const search = filterText.toLowerCase();
        const humanizedKey = (config.global_config_key || '').replace(/_/g, ' ').toLowerCase();
        return (
          (selectedGroup === 'All Groups' || config.group === selectedGroup) &&
          (config.global_config_key?.toLowerCase().includes(search) ||
            humanizedKey.includes(search) ||
            (config.global_description && config.global_description.toLowerCase().includes(search)) ||
            (config.effective_value && String(config.effective_value).toLowerCase().includes(search)))
        );
      })
      .sort((a, b) => {
        const aHasUnit = a.global_unit !== null && a.global_unit !== undefined && a.global_unit !== '';
        const bHasUnit = b.global_unit !== null && b.global_unit !== undefined && b.global_unit !== '';

        if (aHasUnit && !bHasUnit) return -1; // 'a' has a unit, so it goes up
        if (!aHasUnit && bHasUnit) return 1;  // 'b' has a unit, so it goes up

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

    // Group the filtered and sorted list preserving domain order
    const grouped = {};
    availableGroups.forEach(groupKey => {
      const configsInGroup = filtered.filter(config => config.group === groupKey);
      if (configsInGroup.length > 0) {
        grouped[groupKey] = configsInGroup;
      }
    });

    return grouped;
  }, [configurations, filterText, sortKey, sortDirection, selectedModule, selectedGroup, subscriptionData, availableGroups, hasCustody, hasIssuance, hasQuotation, hasReconciliation]);

  const formatDate = (dateString) => formatDisplayDate(dateString, 'N/A');

  if (isLoading) {
    return (
      <div className="text-center py-8">
        <Loader2 className="animate-spin h-8 w-8 text-blue-600 mx-auto" />
        <p className="text-gray-600 mt-2">Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">

      {/* --- UPDATED: Subscription & Usage Section (Collapsible) --- */}
      {subscriptionData && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm border-l-4 border-l-blue-500 overflow-hidden transition-all duration-300">
          {/* Header - Clickable to Toggle */}
          <div
            className="p-4 sm:p-5 flex justify-between items-center cursor-pointer hover:bg-slate-50/70 transition-colors"
            onClick={() => setIsSubscriptionExpanded(!isSubscriptionExpanded)}
          >
            <div>
              <h3 className="text-base sm:text-lg font-semibold text-slate-800 flex items-center">
                <Activity className="h-5 w-5 mr-2 text-blue-600" />
                Subscription & Usage
              </h3>
              {!isSubscriptionExpanded && (
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {subscriptionData.subscription_plan.name} • <span className={subscriptionData.status === 'active' ? 'text-emerald-600 font-medium' : 'text-rose-600 font-medium'}>{subscriptionData.status.toUpperCase()}</span>
                </p>
              )}
              {isSubscriptionExpanded && (
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Plan: <span className="font-semibold text-slate-700">{subscriptionData.subscription_plan.name}</span>
                </p>
              )}
            </div>

            <div className="flex items-center space-x-3">
              {isSubscriptionExpanded && (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${subscriptionData.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                  subscriptionData.status === 'grace' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}>
                  {subscriptionData.status.toUpperCase()}
                </span>
              )}
              {isSubscriptionExpanded ? (
                <ChevronUp className="h-5 w-5 text-slate-400" />
              ) : (
                <ChevronDown className="h-5 w-5 text-slate-400" />
              )}
            </div>
          </div>

          {/* Collapsible Content */}
          {isSubscriptionExpanded && (
            <div className="px-4 sm:px-5 pb-5 pt-0 border-t border-slate-100 mt-1">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-4">
                {/* Period Info */}
                <div className="bg-slate-50/80 border border-slate-200/70 p-3.5 rounded-xl">
                  <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2.5 flex items-center">
                    <Calendar className="h-3.5 w-3.5 mr-1.5" /> Current Term
                  </h4>
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Start Date:</span>
                      <span className="font-medium text-slate-900">{formatDate(subscriptionData.start_date)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Renewal Date:</span>
                      <span className={`font-medium ${new Date(subscriptionData.end_date) < new Date() ? 'text-rose-600' : 'text-slate-900'}`}>
                        {formatDate(subscriptionData.end_date)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Usage Limits */}
                <div className="bg-slate-50/80 border border-slate-200/70 p-3.5 rounded-xl">
                  <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2.5 flex items-center">
                    <Activity className="h-3.5 w-3.5 mr-1.5" /> Usage Limits
                  </h4>
                  <UsageProgressBar
                    current={subscriptionData.active_user_count}
                    max={subscriptionData.subscription_plan.max_users}
                    label="Active Users"
                    icon={User}
                  />
                  <UsageProgressBar
                    current={subscriptionData.active_lg_count}
                    max={subscriptionData.subscription_plan.max_records}
                    label="Active LG Records"
                    icon={FileText}
                  />
                </div>

                {/* Plan Features */}
                <div className="bg-slate-50/80 border border-slate-200/70 p-3.5 rounded-xl">
                  <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2.5 flex items-center">
                    <Shield className="h-3.5 w-3.5 mr-1.5" /> Plan Features
                  </h4>
                  <div className="space-y-1.5">
                    <FeatureItem
                      label="Maker-Checker"
                      isEnabled={subscriptionData.subscription_plan.can_maker_checker}
                      icon={Shield}
                    />
                    <FeatureItem
                      label="Multi-Entity"
                      isEnabled={subscriptionData.subscription_plan.can_multi_entity}
                      icon={Layers}
                    />
                    <FeatureItem
                      label="AI Scan"
                      isEnabled={subscriptionData.subscription_plan.can_ai_integration}
                      icon={Cpu}
                    />
                    <FeatureItem
                      label="Doc Storage"
                      isEnabled={subscriptionData.subscription_plan.can_image_storage}
                      icon={HardDrive}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- Configuration Settings Section --- */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-sm">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Module Settings (Customer Configurations)</h2>
          <div className="flex space-x-3">
            <GracePeriodTooltip isGracePeriod={isGracePeriod}>
              <button
                onClick={() => {
                  const hasExistingData = Boolean(emailSettings?.id || emailSettingsForm.sender_email?.trim());
                  setShowAdvancedEmailSettings(!hasExistingData);
                  setShowEmailSettingsModal(true);
                }}
                className="inline-flex items-center px-3.5 py-2 text-sm font-medium rounded-xl shadow-sm text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                disabled={isGracePeriod}
              >
                <Mail className="h-4 w-4 mr-1.5" />
                Manage Email Settings
              </button>
            </GracePeriodTooltip>
          </div>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl relative mb-4 flex items-center text-sm" role="alert">
            <AlertCircle className="h-4 w-4 mr-2 text-rose-500 shrink-0" />
            <span className="block sm:inline">{error}</span>
          </div>
        )}

        {/* Module Filter Pills */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mr-1 flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-slate-400" /> Filter by Module:
          </span>
          {availableModules.map(mod => {
            const isSelected = selectedModule === mod.id;
            const ModIcon = mod.icon || Layers;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  setSelectedModule(mod.id);
                  setSelectedGroup('All Groups');
                }}
                disabled={isGracePeriod}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200/80'
                }`}
              >
                <ModIcon className={`h-3.5 w-3.5 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
                <span>{mod.label}</span>
                {mod.count !== undefined && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                    isSelected ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {mod.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Combined Filters */}
        <div className="mb-4 flex flex-col md:flex-row md:space-x-3 space-y-2.5 md:space-y-0">
          <div className="flex items-center space-x-2 flex-1">
            <Filter className="h-4 w-4 text-slate-400 flex-shrink-0" />
            <input
              type="text"
              placeholder="Filter by setting, description, or value..."
              value={filterText}
              onChange={handleFilterChange}
              className={`${inputClassNames} flex-1`}
              disabled={isGracePeriod}
            />
          </div>

          <div className="flex items-center space-x-2 w-full md:w-auto">
            <Layers className="h-4 w-4 text-slate-400 flex-shrink-0" />
            <select
              value={selectedModule}
              onChange={(e) => {
                setSelectedModule(e.target.value);
                setSelectedGroup('All Groups');
              }}
              className={`${inputClassNames} flex-1 md:w-48`}
              disabled={isGracePeriod}
            >
              {availableModules.map(mod => (
                <option key={mod.id} value={mod.id}>{mod.label} ({mod.count})</option>
              ))}
            </select>
          </div>

          <div className="flex items-center space-x-2 w-full md:w-auto">
            <Settings className="h-4 w-4 text-slate-400 flex-shrink-0" />
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className={`${inputClassNames} flex-1 md:w-64`}
              disabled={isGracePeriod}
            >
              <option value="All Groups">All Setting Groups</option>
              {availableGroups.map(groupName => (
                <option key={groupName} value={groupName}>{groupName}</option>
              ))}
            </select>
          </div>
        </div>

        {Object.keys(groupedAndSortedConfigurations).length === 0 && !isLoading ? (
          <div className="bg-slate-50 p-6 rounded-2xl text-center border border-slate-200/80">
            <p className="text-sm text-slate-500">No configurable settings found matching your filters.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.keys(groupedAndSortedConfigurations).map(groupName => {
              const configs = groupedAndSortedConfigurations[groupName];
              const GroupIcon = settingGroups[groupName]?.icon || Settings;
              return (
                <div key={groupName} className="border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
                  <div className="bg-slate-50/80 px-4 py-2.5 border-b border-slate-200/80 flex items-center justify-between">
                    <div className="flex items-center">
                      <GroupIcon className="h-4 w-4 mr-2 text-slate-600" />
                      <h3 className="text-base font-semibold text-slate-800">{groupName} ({configs.length})</h3>
                    </div>
                    {groupName === 'RFQ Quotations Module' && hasQuotation && (
                      <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                        <button
                          type="button"
                          onClick={() => setShowQuotationBanksModal(true)}
                          className="inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-xl shadow-sm text-white bg-emerald-600 hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          disabled={isGracePeriod}
                          title="Manage banks participating in RFQ Quotations"
                        >
                          <Building className="h-3.5 w-3.5 mr-1.5" />
                          Quotation Banks
                        </button>
                      </GracePeriodTooltip>
                    )}
                  </div>
                                    {(() => {
                    const tableConfigs = configs.filter(c =>
                      // Hide weight configs, verification policy, and CBE corridor rates from table — they're managed by dedicated visual panels below
                      !c.global_config_key.startsWith('FACILITY_SCORE_WEIGHT_') &&
                      c.global_config_key !== 'ISSUED_LG_VERIFICATION_POLICY' &&
                      !c.global_config_key.startsWith('CBE_')
                    );

                    if (tableConfigs.length === 0) return null;

                    return (
                      <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-slate-200" style={{ tableLayout: 'fixed', width: '100%' }}>
                          <colgroup>
                            <col style={{ width: '22%' }} /> {/* Setting */}
                            <col style={{ width: '28%' }} /> {/* Description */}
                            <col style={{ width: '6%' }} />  {/* Min */}
                            <col style={{ width: '6%' }} />  {/* Max */}
                            <col style={{ width: '10%' }} /> {/* Default */}
                            <col style={{ width: '14%' }} /> {/* Current */}
                            <col style={{ width: '6%' }} />  {/* Unit */}
                            <col style={{ width: '8%' }} />  {/* Actions */}
                          </colgroup>
                          <thead className="bg-white">
                            <tr>
                              <th scope="col" className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('global_config_key')}>
                                <div className="flex items-center">
                                  Setting
                                  {getSortIcon('global_config_key')}
                                </div>
                              </th>
                              <th scope="col" className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('global_description')}>
                                <div className="flex items-center">
                                  Description
                                  {getSortIcon('global_description')}
                                </div>
                              </th>
                              <th scope="col" className="px-2 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('global_value_min')}>
                                <div className="flex items-center">
                                  Min
                                  {getSortIcon('global_value_min')}
                                </div>
                              </th>
                              <th scope="col" className="px-2 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('global_value_max')}>
                                <div className="flex items-center">
                                  Max
                                  {getSortIcon('global_value_max')}
                                </div>
                              </th>
                              <th scope="col" className="px-2.5 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('global_value_default')}>
                                <div className="flex items-center">
                                  Default
                                  {getSortIcon('global_value_default')}
                                </div>
                              </th>
                              <th scope="col" className="px-2.5 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('effective_value')}>
                                <div className="flex items-center">
                                  Current
                                  {getSortIcon('effective_value')}
                                </div>
                              </th>
                              <th scope="col" className="px-2 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer" onClick={() => handleSort('global_unit')}>
                                <div className="flex items-center">
                                  Unit
                                  {getSortIcon('global_unit')}
                                </div>
                              </th>
                              {/* CHANGED: 'text-left' to 'text-center' for Actions header */}
                              <th scope="col" className="px-2.5 py-2 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                Actions
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {tableConfigs.map((config) => {
                              // Determine if this config is a boolean and check its state
                              const isAcceptanceAction = config.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION';
                              const isSingleQuoteAction = config.global_config_key === 'AUTO_ACCEPT_SINGLE_QUOTE';
                              const isBoolean = isBooleanConfig(config);

                              // Look up default action to enforce AUTO_ACCEPT_SINGLE_QUOTE invariant
                              const defActCfg = configurations.find(c => c.global_config_key === 'QUOTATION_ACCEPTANCE_DEFAULT_ACTION');
                              const isDefActionAutoAccept = ['auto_accept', 'true', 'accept'].includes(
                                String(defActCfg?.effective_value ?? defActCfg?.global_value_default ?? '').toLowerCase()
                              );
                              const isSingleQuoteLocked = isSingleQuoteAction && !isDefActionAutoAccept;

                              const isChecked = isAcceptanceAction
                                ? ['auto_accept', 'true', 'accept'].includes(String(config.effective_value ?? config.global_value_default ?? '').toLowerCase())
                                : isSingleQuoteLocked
                                ? false
                                : ['true', '1'].includes(String(config.effective_value ?? config.global_value_default ?? '').trim().toLowerCase());

                              return (
                                <tr key={config.global_config_id} className="hover:bg-gray-50">
                                  <td className="px-3 py-2 text-sm font-medium text-gray-900 break-words">
                                    {config.global_config_key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
                                  </td>
                                  <td className="px-3 py-2 text-sm text-gray-500 break-words" title={config.global_description}>
                                    {config.global_description || 'N/A'}
                                  </td>
                                  <td className="px-3 py-2 text-sm text-gray-500 text-center">
                                    {config.global_unit === 'json' ? '-' : (config.global_value_min !== null ? config.global_value_min : (isBoolean && !isAcceptanceAction ? 'False' : '-'))}
                                  </td>
                                  <td className="px-3 py-2 text-sm text-gray-500 text-center">
                                    {config.global_unit === 'json' ? '-' : (config.global_value_max !== null ? config.global_value_max : (isBoolean && !isAcceptanceAction ? 'True' : '-'))}
                                  </td>
                                  <td className="px-3 py-2 text-sm text-gray-500 text-center overflow-hidden">
                                    {config.global_unit === 'json' || (typeof config.global_value_default === 'string' && config.global_value_default.startsWith('{')) ? (
                                      <span 
                                        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 cursor-help"
                                        title={config.global_value_default}
                                      >
                                        JSON Policy
                                      </span>
                                    ) : isAcceptanceAction ? (
                                      <span 
                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                          String(config.global_value_default).toUpperCase().includes('ACCEPT') 
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                                        }`}
                                      >
                                        {String(config.global_value_default).toUpperCase().includes('ACCEPT') ? 'Auto Accept' : 'Auto Reject'}
                                      </span>
                                    ) : isBoolean ? (
                                      ['true', '1'].includes(String(config.global_value_default ?? '').trim().toLowerCase()) ? 'True' : 'False'
                                    ) : (config.global_value_default !== null ? config.global_value_default : '-')}
                                  </td>

                                  {/* --- Current Value Column (Always Text / Input) --- */}
                                  <td className="px-3 py-2 text-sm text-gray-900 text-center">
                                    {config.global_unit === 'json' || (typeof config.effective_value === 'string' && config.effective_value.startsWith('{')) ? (
                                      <span 
                                        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 cursor-help"
                                        title={typeof config.effective_value === 'string' ? config.effective_value : JSON.stringify(config.effective_value, null, 2)}
                                      >
                                        {formatPolicySummary(config.effective_value)}
                                      </span>
                                    ) : editingConfigId === config.global_config_id && config.global_config_key !== 'COMMON_COMMUNICATION_LIST' && !isBoolean ? (
                                      /* EDIT MODE (TEXT INPUT / SLIDER) - Only for non-boolean */
                                      <div className="flex flex-col items-center gap-1.5">
                                        <input
                                          type="text"
                                          value={editValue}
                                          onChange={(e) => setEditValue(e.target.value)}
                                          className={`${inputClassNames} w-24 text-center`}
                                          placeholder={getPlaceholderText(config)}
                                          autoFocus
                                          disabled={isGracePeriod}
                                        />
                                        {config.global_value_min !== null && config.global_value_max !== null && !isNaN(parseFloat(config.global_value_min)) && !isNaN(parseFloat(config.global_value_max)) && (
                                          <RangeBarController
                                            min={config.global_value_min}
                                            max={config.global_value_max}
                                            defaultVal={config.global_value_default}
                                            value={editValue}
                                            onChange={(v) => setEditValue(String(v))}
                                            unit={config.global_unit || ''}
                                            compact={true}
                                            disabled={isGracePeriod}
                                          />
                                        )}
                                      </div>
                                    ) : (
                                      /* VIEW MODE (TEXT) - For ALL types, including boolean */
                                      <div className="flex flex-col items-center gap-1">
                                        {isAcceptanceAction ? (
                                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold tracking-wide shadow-2xs ${
                                            isChecked 
                                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                                              : 'bg-rose-100 text-rose-800 border border-rose-300'
                                          }`}>
                                            {isChecked ? '✓ Auto Accept' : '✕ Auto Reject'}
                                          </span>
                                        ) : isSingleQuoteAction ? (
                                          isSingleQuoteLocked ? (
                                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200">
                                              Disabled (Auto-Reject Active)
                                            </span>
                                          ) : (
                                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                                              isChecked ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-slate-100 text-slate-600 border border-slate-200'
                                            }`}>
                                              {isChecked ? '⚠️ Single Quote Auto-Accept' : 'Halted (Manual Approval)'}
                                            </span>
                                          )
                                        ) : (
                                          <span className={`font-semibold ${isBoolean ? (isChecked ? 'text-green-600' : 'text-red-600') : ''}`}>
                                            {isBoolean ? (isChecked ? 'True' : 'False') : getEffectiveValue(config)}
                                          </span>
                                        )}
                                        {!isBoolean && config.global_value_min !== null && config.global_value_max !== null && !isNaN(parseFloat(config.global_value_min)) && !isNaN(parseFloat(config.global_value_max)) && (
                                          <RangeBarController
                                            min={config.global_value_min}
                                            max={config.global_value_max}
                                            defaultVal={config.global_value_default}
                                            value={config.effective_value}
                                            unit={config.global_unit || ''}
                                            compact={true}
                                            disabled={true}
                                          />
                                        )}
                                      </div>
                                    )}
                                  </td>

                                  <td className="px-3 py-2 text-sm text-gray-500 text-center">
                                    {isAcceptanceAction ? 'action' : (config.global_unit || (isBoolean ? 'boolean' : 'N/A'))}
                                  </td>

                                  {/* --- Actions Column (Edit Btn OR Toggle) --- */}
                                  <td className="px-3 py-2 text-center text-sm font-medium">
                                    {editingConfigId === config.global_config_id && config.global_config_key !== 'COMMON_COMMUNICATION_LIST' ? (
                                      /* SAVE/CANCEL Buttons (Only for non-booleans in edit mode) */
                                      <div className="flex items-center justify-center space-x-1">
                                        <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                          <button
                                            type="button"
                                            onClick={() => handleSave(config)}
                                            className={`${buttonBaseClassNames} bg-green-600 text-white hover:bg-green-700 ${isSaving || isGracePeriod ? 'opacity-50 cursor-not-allowed' : ''}`}
                                            disabled={isSaving || isGracePeriod}
                                          >
                                            {isSaving ? <Loader2 className="animate-spin h-4 w-4" /> : <Save className="h-4 w-4" />}
                                          </button>
                                        </GracePeriodTooltip>
                                        <button
                                          type="button"
                                          onClick={handleCancelEdit}
                                          className={`${buttonBaseClassNames} bg-gray-200 text-gray-700 hover:bg-gray-300 ${isSaving ? 'opacity-50 cursor-not-allowed' : ''}`}
                                          disabled={isSaving}
                                        >
                                          <XCircle className="h-4 w-4" />
                                        </button>
                                      </div>
                                    ) : isBoolean ? (
                                      /* TOGGLE SWITCH - For Boolean types (Replaces Edit Button) */
                                      <div className="flex flex-col items-center justify-center">
                                        <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                          <div title={
                                            isSingleQuoteLocked
                                              ? 'Locked: Cannot be enabled when Quotation Acceptance Default Action is set to Auto-Reject'
                                              : isAcceptanceAction 
                                              ? (isChecked ? 'Current: Auto Accept (Click to switch to Auto Reject)' : 'Current: Auto Reject (Click to switch to Auto Accept)') 
                                              : (isChecked ? 'Click to disable' : 'Click to enable')
                                          }>
                                            <ToggleSwitch
                                              checked={isChecked}
                                              onChange={() => handleToggleClick(config, !isChecked)}
                                              disabled={isGracePeriod || savingKey === config.global_config_key || isSingleQuoteLocked}
                                            />
                                          </div>
                                        </GracePeriodTooltip>
                                        {isAcceptanceAction && (
                                          <span className={`text-[10px] font-semibold mt-0.5 ${isChecked ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            {isChecked ? 'Accept' : 'Reject'}
                                          </span>
                                        )}
                                        {isSingleQuoteAction && (
                                          <span className={`text-[10px] font-semibold mt-0.5 ${
                                            isSingleQuoteLocked ? 'text-slate-400' : isChecked ? 'text-amber-600 font-bold' : 'text-slate-500'
                                          }`}>
                                            {isSingleQuoteLocked ? 'Locked' : isChecked ? 'Enabled' : 'Halted'}
                                          </span>
                                        )}
                                      </div>
                                    ) : config.global_unit === 'json' || config.global_config_key === 'ISSUED_LG_VERIFICATION_POLICY' ? (
                                      /* DEDICATED CONFIGURE BUTTON - Navigates to friendly Form Settings page */
                                      <button
                                        type="button"
                                        onClick={() => navigate('/corporate-admin/issuance/form-config')}
                                        className="inline-flex items-center px-2.5 py-1 border border-blue-200 text-xs font-medium rounded-md shadow-sm text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
                                        title="Manage verification rules in Issuance Form Settings"
                                      >
                                        Configure
                                      </button>
                                    ) : (
                                      /* EDIT BUTTON - For Non-Boolean types */
                                      <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                                        <button
                                          type="button"
                                          onClick={() => handleEditClick(config)}
                                          className="inline-flex items-center justify-center p-1.5 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                                          disabled={isGracePeriod}
                                          title="Edit configuration value"
                                        >
                                          <Edit className="h-4 w-4" />
                                        </button>
                                      </GracePeriodTooltip>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}

                  {/* Linked Weight Editor — for Smart Bank Facility Scoring & Recommendation group */}
                  {(groupName === 'Smart Bank Facility Scoring & Recommendation' || groupName === 'Issuance & Facilities') && (() => {
                    const WEIGHT_DEFS = [
                      { label: 'Cost', shortLabel: 'Cost', color: '#3b82f6', key: 'FACILITY_SCORE_WEIGHT_COST', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_COST', desc: 'Commission & fees' },
                      { label: 'Margin', shortLabel: 'Marg', color: '#8b5cf6', key: 'FACILITY_SCORE_WEIGHT_MARGIN', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_MARGIN', desc: 'Cash margin impact' },
                      { label: 'SLA', shortLabel: 'SLA', color: '#f59e0b', key: 'FACILITY_SCORE_WEIGHT_SLA', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_SLA', desc: 'Bank turnaround' },
                      { label: 'Capacity', shortLabel: 'Cap', color: '#10b981', key: 'FACILITY_SCORE_WEIGHT_CAPACITY', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_CAPACITY', desc: 'Available headroom' },
                      { label: 'Currency', shortLabel: 'Curr', color: '#ec4899', key: 'FACILITY_SCORE_WEIGHT_CURRENCY_MATCH', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_CURRENCY_MATCH', desc: 'FX match bonus' },
                      { label: 'Rarity', shortLabel: 'Rare', color: '#06b6d4', key: 'FACILITY_SCORE_WEIGHT_RARITY', urgentKey: 'FACILITY_SCORE_WEIGHT_URGENT_RARITY', desc: 'Save rare lines' },
                    ];

                    const getVal = (cfgKey) => {
                      const c = configs.find(x => x.global_config_key === cfgKey);
                      return c ? parseFloat(c.effective_value ?? c.global_value_default ?? 0) : 0;
                    };

                    // Render a weight editor panel for one weight set (Normal or Urgent)
                    const WeightPanel = ({ title, keyProp }) => {
                      const [editing, setEditing] = React.useState(false);
                      const [saving, setSaving] = React.useState(false);
                      const [weights, setWeights] = React.useState(() =>
                        WEIGHT_DEFS.map(w => ({ ...w, val: getVal(w[keyProp]) }))
                      );

                      // Sync from configs when not editing
                      React.useEffect(() => {
                        if (!editing) {
                          setWeights(WEIGHT_DEFS.map(w => ({ ...w, val: getVal(w[keyProp]) })));
                        }
                      }, [configs, editing]);

                      const total = weights.reduce((s, w) => s + w.val, 0);
                      const isBalanced = total === 100;

                      // Simple: set one value (snapped to nearest 5), no redistribution
                      const snap5 = (v) => Math.round(v / 5) * 5;
                      const handleChange = (idx, newVal) => {
                        newVal = Math.max(0, Math.min(100, snap5(newVal || 0)));
                        setWeights(prev => prev.map((w, i) => i === idx ? { ...w, val: newVal } : w));
                      };

                      // Balance: proportionally scale all values to sum to 100 (in steps of 5)
                      const handleBalance = () => {
                        if (total === 0) {
                          const equalDefaults = [25, 15, 15, 15, 15, 15];
                          setWeights(prev => prev.map((w, idx) => ({ ...w, val: equalDefaults[idx] ?? 15 })));
                          return;
                        }
                        const scale = 100 / total;
                        const updated = weights.map(w => ({ ...w, val: snap5(w.val * scale) }));
                        // Fix rounding error on the largest weight
                        const newTotal = updated.reduce((s, w) => s + w.val, 0);
                        if (newTotal !== 100) {
                          const largest = updated.reduce((best, w, i) => w.val > updated[best].val ? i : best, 0);
                          updated[largest].val += (100 - newTotal);
                        }
                        setWeights(updated);
                      };

                      const handleSave = async () => {
                        if (!isBalanced) {
                          toast.warn('Weights must sum to exactly 100% before saving. Use the Balance button.');
                          return;
                        }
                        setSaving(true);
                        try {
                          let hasPending = false;
                          for (const w of weights) {
                            const result = await apiRequest(`/corporate-admin/customer-configurations/${w[keyProp]}`, 'PUT', {
                              configured_value: String(w.val),
                            });
                            if (result && result.status === 'PENDING') hasPending = true;
                          }
                          if (hasPending) {
                            toast.info(`${title.replace(/[⚖️🚨]/g, '').trim()} — changes submitted for approval by a second administrator.`, { autoClose: 6000 });
                          } else {
                            toast.success(`${title.replace(/[⚖️🚨]/g, '').trim()} weights saved!`);
                          }
                          setEditing(false);
                          fetchConfigurations(true);
                        } catch (err) {
                          toast.error(`Failed to save weights: ${err.message}`);
                        } finally {
                          setSaving(false);
                        }
                      };

                      const handleCancel = () => {
                        setWeights(WEIGHT_DEFS.map(w => ({ ...w, val: getVal(w[keyProp]) })));
                        setEditing(false);
                      };

                      const totalColor = isBalanced
                        ? 'bg-green-100 text-green-700 border-green-300'
                        : total > 90 && total < 110
                        ? 'bg-yellow-100 text-yellow-700 border-yellow-300'
                        : 'bg-red-100 text-red-700 border-red-300';

                      return (
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-semibold text-gray-700">{title}</span>
                            {!editing ? (
                              <button
                                onClick={() => {
                                  setWeights(WEIGHT_DEFS.map(w => ({ ...w, val: getVal(w[keyProp]) })));
                                  setEditing(true);
                                }}
                                disabled={isGracePeriod}
                                className="text-xs px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 font-medium"
                              >
                                <Edit className="h-3 w-3 inline mr-1" />Edit Weights
                              </button>
                            ) : (
                              <div className="flex gap-2 items-center">
                                <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${totalColor}`}>
                                  {total}%
                                </span>
                                {!isBalanced && (
                                  <button onClick={handleBalance} className="text-xs px-2 py-1 bg-amber-500 text-white rounded-md hover:bg-amber-600 font-medium">
                                    Balance to 100%
                                  </button>
                                )}
                                <button
                                  onClick={handleSave}
                                  disabled={saving || !isBalanced}
                                  className="text-xs px-3 py-1 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 font-medium"
                                  title={!isBalanced ? 'Balance to 100% first' : ''}
                                >
                                  {saving ? <Loader2 className="h-3 w-3 inline animate-spin mr-1" /> : <Save className="h-3 w-3 inline mr-1" />}
                                  Save
                                </button>
                                <button onClick={handleCancel} disabled={saving} className="text-xs px-2 py-1 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 font-medium">
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Color distribution bar — always visible */}
                          <div className={`flex h-6 rounded-lg overflow-hidden bg-gray-100 shadow-inner ${editing ? 'mb-2' : 'mb-1'}`}>
                            {weights.map((seg, i) => {
                              const pct = total > 0 ? (seg.val / total) * 100 : 100 / weights.length;
                              return (
                                <div
                                  key={i}
                                  style={{ width: `${pct}%`, backgroundColor: seg.color }}
                                  className="flex items-center justify-center min-w-0 overflow-hidden transition-all duration-200"
                                  title={`${seg.label}: ${seg.val}%`}
                                >
                                  {pct >= 5 && <span className="text-[10px] font-bold text-white drop-shadow leading-none">{seg.val}%</span>}
                                </div>
                              );
                            })}
                          </div>

                          {/* Edit mode: number inputs per weight */}
                          {editing ? (
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                              {weights.map((w, i) => (
                                <div key={i} className="text-center">
                                  <div className="flex items-center justify-center gap-1 mb-1">
                                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: w.color }} />
                                    <span className="text-[11px] font-semibold text-gray-700">{w.label}</span>
                                  </div>
                                  <input
                                    type="number"
                                    min="0" max="100" step="5"
                                    value={w.val}
                                    onChange={e => handleChange(i, parseInt(e.target.value, 10))}
                                    className="w-full text-sm text-center border border-gray-300 rounded-md px-1 py-1.5 font-bold focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                                  />
                                  <span className="text-[9px] text-gray-400">{w.desc}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            /* Read-only labels aligned directly under each color segment */
                            <div>
                              <div className="flex w-full">
                                {weights.map((seg, i) => {
                                  if (total > 0 && seg.val <= 0) return null;
                                  const pct = total > 0 ? (seg.val / total) * 100 : 100 / weights.length;
                                  return (
                                    <div
                                      key={i}
                                      style={{ width: `${pct}%` }}
                                      className="flex flex-col items-center min-w-0 px-px transition-all duration-200"
                                      title={`${seg.label}: ${seg.val}%`}
                                    >
                                      <div className="w-0.5 h-1.5 rounded-full opacity-60 mb-0.5" style={{ backgroundColor: seg.color }} />
                                      <span className="text-[10px] font-medium text-gray-600 tracking-tight leading-tight truncate max-w-full text-center">
                                        {pct < 10 ? seg.shortLabel : seg.label}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                              {total > 0 && weights.some(w => w.val <= 0) && (
                                <div className="flex flex-wrap items-center gap-2 mt-1.5 pt-1 border-t border-gray-200/60">
                                  <span className="text-[9px] text-gray-400">0%:</span>
                                  {weights.filter(w => w.val <= 0).map((seg, i) => (
                                    <span key={i} className="inline-flex items-center gap-1 text-[9px] text-gray-400">
                                      <span className="w-1.5 h-1.5 rounded-full opacity-60" style={{ backgroundColor: seg.color }} />
                                      {seg.label}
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
                      <div className="px-4 py-4 bg-gray-50 border-t border-gray-200 rounded-b-lg">
                        <div className="flex flex-col lg:flex-row gap-8">
                          <WeightPanel title="⚖️ Normal Requests" keyProp="key" />
                          <WeightPanel title="🚨 Urgent Requests" keyProp="urgentKey" />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Dedicated Verification & Compliance Policy Widget — for LG Issuance Lifecycle & Compliance group */}
                  {(groupName === 'LG Issuance Lifecycle & Compliance' || groupName === 'Document Compliance & Mandatory Evidence Policies' || groupName === 'Document Compliance & Requirements') && (() => {
                    const policyConfig = configurations.find(x => x.global_config_key === 'ISSUED_LG_VERIFICATION_POLICY') || configs.find(x => x.global_config_key === 'ISSUED_LG_VERIFICATION_POLICY');
                    const rawPolicy = policyConfig?.effective_value || policyConfig?.configured_value || policyConfig?.global_value_default;
                    const rawMin = policyConfig?.global_value_min;
                    const rawMax = policyConfig?.global_value_max;
                    const rawDef = policyConfig?.global_value_default;

                    const fallbackPolicy = {
                      enforcement_mode: 'TOLERANCE',
                      expiry_date_tolerance_days: 3,
                      beneficiary_match_pct: 90,
                      issuer_match_pct: 90,
                      verify_issuing_bank: true,
                      verify_issuer_name: true,
                      block_issuance_without_scan: false,
                    };
                    const fallbackMin = {
                      expiry_date_tolerance_days: 0,
                      beneficiary_match_pct: 70,
                      issuer_match_pct: 70,
                    };
                    const fallbackMax = {
                      expiry_date_tolerance_days: 15,
                      beneficiary_match_pct: 100,
                      issuer_match_pct: 100,
                    };

                    const safeParseObj = (val, fb) => {
                      if (!val) return fb;
                      try {
                        const p = typeof val === 'string' ? JSON.parse(val) : val;
                        if (typeof p === 'object' && p !== null) return { ...fb, ...p };
                      } catch (e) {}
                      return fb;
                    };

                    const boundsMin = safeParseObj(rawMin, fallbackMin);
                    const boundsMax = safeParseObj(rawMax, fallbackMax);
                    const defPolicy = safeParseObj(rawDef, fallbackPolicy);
                    const activePolicy = safeParseObj(rawPolicy, fallbackPolicy);

                    const PolicyPanel = () => {
                      const [policy, setPolicy] = React.useState(activePolicy);
                      const [isEditing, setIsEditing] = React.useState(false);
                      const [isSaving, setIsSaving] = React.useState(false);

                      // Ensure state is updated when data loads from server
                      React.useEffect(() => {
                        if (!isEditing) {
                          setPolicy(safeParseObj(rawPolicy, fallbackPolicy));
                        }
                      }, [rawPolicy, isEditing]);

                      const handleStartEdit = () => {
                        // Always read freshest data from policyConfig when entering edit mode
                        const currentRaw = policyConfig?.effective_value || policyConfig?.configured_value || policyConfig?.global_value_default;
                        setPolicy(safeParseObj(currentRaw, fallbackPolicy));
                        setIsEditing(true);
                      };

                      const handleSavePolicy = async () => {
                        const expDays = parseInt(policy.expiry_date_tolerance_days, 10) || 0;
                        const benPct = parseInt(policy.beneficiary_match_pct, 10) || 0;
                        const issPct = parseInt(policy.issuer_match_pct, 10) || 0;

                        // Validate Option A bounds set by System Owner
                        if (expDays < boundsMin.expiry_date_tolerance_days || expDays > boundsMax.expiry_date_tolerance_days) {
                          toast.warn(`Expiry Date Tolerance (${expDays} days) must be between ${boundsMin.expiry_date_tolerance_days} and ${boundsMax.expiry_date_tolerance_days} days.`);
                          return;
                        }
                        if (benPct < boundsMin.beneficiary_match_pct || benPct > boundsMax.beneficiary_match_pct) {
                          toast.warn(`Beneficiary Match (${benPct}%) must be between ${boundsMin.beneficiary_match_pct}% and ${boundsMax.beneficiary_match_pct}%.`);
                          return;
                        }
                        if (issPct < boundsMin.issuer_match_pct || issPct > boundsMax.issuer_match_pct) {
                          toast.warn(`Issuer Match (${issPct}%) must be between ${boundsMin.issuer_match_pct}% and ${boundsMax.issuer_match_pct}%.`);
                          return;
                        }

                        setIsSaving(true);
                        try {
                          const payload = JSON.stringify({
                            ...policy,
                            expiry_date_tolerance_days: expDays,
                            beneficiary_match_pct: benPct,
                            issuer_match_pct: issPct,
                          });
                          const result = await apiRequest(`/corporate-admin/customer-configurations/ISSUED_LG_VERIFICATION_POLICY`, 'PUT', {
                            configured_value: payload,
                          });
                          if (result && result.status === 'PENDING') {
                            toast.info('Verification Policy — change submitted for approval by a second administrator.', { autoClose: 6000 });
                          } else {
                            toast.success('Verification policy updated successfully!');
                          }
                          setIsEditing(false);
                          fetchConfigurations(true);
                        } catch (err) {
                          toast.error(`Failed to save policy: ${err.message || 'Error saving configuration'}`);
                        } finally {
                          setIsSaving(false);
                        }
                      };

                      const handleCancel = () => {
                        setPolicy(safeParseObj(rawPolicy, fallbackPolicy));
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
                                  Custom company tolerances enforced during bank-issued scan verification (bounded by System Owner platform rules).
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 self-start sm:self-auto">
                              {!isEditing ? (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={handleStartEdit}
                                    disabled={isGracePeriod}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors"
                                  >
                                    <Edit className="h-3.5 w-3.5" /> Edit Policy
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => navigate('/corporate-admin/issuance/form-config')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                                    title="Go to detailed form settings"
                                  >
                                    Form Settings
                                  </button>
                                </div>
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
                                    ±{policy.expiry_date_tolerance_days ?? 3} <span className="text-xs font-normal text-slate-500">days</span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Allowed Range: [{boundsMin.expiry_date_tolerance_days} – {boundsMax.expiry_date_tolerance_days} days]
                                  </p>
                                </div>
                                <div className="pt-2 mt-2 border-t border-slate-100">
                                  <RangeBarController
                                    min={boundsMin.expiry_date_tolerance_days}
                                    max={boundsMax.expiry_date_tolerance_days}
                                    defaultVal={defPolicy.expiry_date_tolerance_days}
                                    value={policy.expiry_date_tolerance_days}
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
                                    {policy.beneficiary_match_pct ?? 90}% <span className="text-xs font-normal text-slate-500">similarity</span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Allowed Range: [{boundsMin.beneficiary_match_pct}% – {boundsMax.beneficiary_match_pct}%]
                                  </p>
                                </div>
                                <div className="pt-2 mt-2 border-t border-slate-100">
                                  <RangeBarController
                                    min={boundsMin.beneficiary_match_pct}
                                    max={boundsMax.beneficiary_match_pct}
                                    defaultVal={defPolicy.beneficiary_match_pct}
                                    value={policy.beneficiary_match_pct}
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
                                    {policy.issuer_match_pct ?? 90}% <span className="text-xs font-normal text-slate-500">similarity</span>
                                  </div>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Allowed Range: [{boundsMin.issuer_match_pct}% – {boundsMax.issuer_match_pct}%]
                                  </p>
                                </div>
                                <div className="pt-2 mt-2 border-t border-slate-100">
                                  <RangeBarController
                                    min={boundsMin.issuer_match_pct}
                                    max={boundsMax.issuer_match_pct}
                                    defaultVal={defPolicy.issuer_match_pct}
                                    value={policy.issuer_match_pct}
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
                                  <span className="inline-block w-2 h-2 rounded-full bg-blue-500" />
                                  Company Policy Active
                                </div>
                              </div>
                            </div>
                          ) : (
                            /* Edit Mode: Interactive Controls with Option A bounds & RangeBarController */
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

                              {/* Interactive Scalar Tolerances with RangeBarController */}
                              <div className="space-y-4">
                                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
                                  <span>Policy Tolerances (Adjust within Platform Bounds)</span>
                                  <span className="text-[11px] font-normal text-slate-500 lowercase">
                                    Platform rules constrain values between Min and Max
                                  </span>
                                </div>

                                {/* Metric 1: Expiry Date Tolerance */}
                                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                  <div className="flex items-center justify-between mb-2">
                                    <div>
                                      <label className="text-xs font-semibold text-slate-800 block">Expiry Date Tolerance (Days)</label>
                                      <span className="text-[11px] text-slate-500">
                                        Allowed: {boundsMin.expiry_date_tolerance_days} to {boundsMax.expiry_date_tolerance_days} days
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-semibold text-slate-500">±</span>
                                      <input
                                        type="number"
                                        min={boundsMin.expiry_date_tolerance_days}
                                        max={boundsMax.expiry_date_tolerance_days}
                                        value={policy.expiry_date_tolerance_days ?? 3}
                                        onChange={e => {
                                          const val = parseInt(e.target.value || 0, 10);
                                          setPolicy({ ...policy, expiry_date_tolerance_days: val });
                                        }}
                                        className="w-20 text-xs font-bold border border-blue-300 rounded px-2 py-1 text-center bg-white focus:ring-1 focus:ring-blue-500"
                                      />
                                      <span className="text-xs text-slate-500">days</span>
                                    </div>
                                  </div>
                                  <RangeBarController
                                    min={boundsMin.expiry_date_tolerance_days}
                                    max={boundsMax.expiry_date_tolerance_days}
                                    defaultVal={defPolicy.expiry_date_tolerance_days}
                                    value={policy.expiry_date_tolerance_days ?? 3}
                                    onChange={v => setPolicy({ ...policy, expiry_date_tolerance_days: v })}
                                    unit="days"
                                    showLabels={true}
                                  />
                                </div>

                                {/* Metric 2: Beneficiary Match % */}
                                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                  <div className="flex items-center justify-between mb-2">
                                    <div>
                                      <label className="text-xs font-semibold text-slate-800 block">Beneficiary Match Threshold (%)</label>
                                      <span className="text-[11px] text-slate-500">
                                        Allowed: {boundsMin.beneficiary_match_pct}% to {boundsMax.beneficiary_match_pct}%
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="number"
                                        min={boundsMin.beneficiary_match_pct}
                                        max={boundsMax.beneficiary_match_pct}
                                        value={policy.beneficiary_match_pct ?? 90}
                                        onChange={e => {
                                          const val = parseInt(e.target.value || 0, 10);
                                          setPolicy({ ...policy, beneficiary_match_pct: val });
                                        }}
                                        className="w-20 text-xs font-bold border border-blue-300 rounded px-2 py-1 text-center bg-white focus:ring-1 focus:ring-blue-500"
                                      />
                                      <span className="text-xs text-slate-500">% similarity</span>
                                    </div>
                                  </div>
                                  <RangeBarController
                                    min={boundsMin.beneficiary_match_pct}
                                    max={boundsMax.beneficiary_match_pct}
                                    defaultVal={defPolicy.beneficiary_match_pct}
                                    value={policy.beneficiary_match_pct ?? 90}
                                    onChange={v => setPolicy({ ...policy, beneficiary_match_pct: v })}
                                    unit="%"
                                    showLabels={true}
                                  />
                                </div>

                                {/* Metric 3: Issuer Match % */}
                                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                                  <div className="flex items-center justify-between mb-2">
                                    <div>
                                      <label className="text-xs font-semibold text-slate-800 block">Issuer / Applicant Match Threshold (%)</label>
                                      <span className="text-[11px] text-slate-500">
                                        Allowed: {boundsMin.issuer_match_pct}% to {boundsMax.issuer_match_pct}%
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="number"
                                        min={boundsMin.issuer_match_pct}
                                        max={boundsMax.issuer_match_pct}
                                        value={policy.issuer_match_pct ?? 90}
                                        onChange={e => {
                                          const val = parseInt(e.target.value || 0, 10);
                                          setPolicy({ ...policy, issuer_match_pct: val });
                                        }}
                                        className="w-20 text-xs font-bold border border-blue-300 rounded px-2 py-1 text-center bg-white focus:ring-1 focus:ring-blue-500"
                                      />
                                      <span className="text-xs text-slate-500">% similarity</span>
                                    </div>
                                  </div>
                                  <RangeBarController
                                    min={boundsMin.issuer_match_pct}
                                    max={boundsMax.issuer_match_pct}
                                    defaultVal={defPolicy.issuer_match_pct}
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

                    return <PolicyPanel />;
                  })()}

                  {/* Central Bank of Egypt (CBE) Sovereign Policy Corridor — Dedicated Unified Benchmark Panel */}
                  {(groupName === 'RFQ Quotations Module' || configs.some(c => c.global_config_key && c.global_config_key.startsWith('CBE_'))) && (() => {
                    const lendingCfg = configurations.find(c => c.global_config_key === 'CBE_OVERNIGHT_LENDING_RATE') || configs.find(c => c.global_config_key === 'CBE_OVERNIGHT_LENDING_RATE');
                    const depositCfg = configurations.find(c => c.global_config_key === 'CBE_OVERNIGHT_DEPOSIT_RATE') || configs.find(c => c.global_config_key === 'CBE_OVERNIGHT_DEPOSIT_RATE');
                    const midCfg = configurations.find(c => c.global_config_key === 'CBE_MID_CORRIDOR_RATE') || configs.find(c => c.global_config_key === 'CBE_MID_CORRIDOR_RATE');

                    const lendingNum = parseFloat(lendingCfg?.effective_value || lendingCfg?.global_value_default || 21.0);
                    const depositNum = parseFloat(depositCfg?.effective_value || depositCfg?.global_value_default || 20.0);
                    const midNum = parseFloat(midCfg?.effective_value || midCfg?.global_value_default || 20.5);
                    const spreadBps = Math.round((lendingNum - depositNum) * 100);

                    return (
                      <div className="px-5 py-5 bg-gradient-to-br from-slate-50 via-blue-50/20 to-slate-100/60 border-t border-slate-200 rounded-b-lg space-y-4">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200/80 gap-3">
                          <div className="flex items-start sm:items-center gap-3">
                            <div className="p-2.5 bg-blue-100/80 text-blue-700 rounded-xl shadow-xs border border-blue-200/60 shrink-0">
                              <Building className="h-5 w-5" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-bold text-slate-800 tracking-tight">
                                  Central Bank of Egypt (CBE) Policy Corridor
                                </h4>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                  Auto-Synced Weekly
                                </span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                  <Clock className="h-3 w-3 text-slate-400" />
                                  Thu 9:00 PM
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Official sovereign benchmark interest rates automatically synchronized from CBE monetary policy announcements.
                              </p>
                            </div>
                          </div>

                          {/* Unified Header Buttons */}
                          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                            <button
                              type="button"
                              onClick={handleOpenCbeHistory}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-blue-600 transition-colors shadow-2xs cursor-pointer"
                              title="View complete historical timeseries of CBE rate adjustments"
                            >
                              <History className="h-3.5 w-3.5 text-blue-600" />
                              <span>Rate History</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleManualCbeSync}
                              disabled={isCbeSyncing}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg shadow-xs text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
                              title="Perform an immediate live fetch from the CBE official portal"
                            >
                              {isCbeSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                              <span>{isCbeSyncing ? 'Syncing...' : 'Sync Rates Now'}</span>
                            </button>
                          </div>
                        </div>

                        {/* 3 Related Rates Displayed Together Side-by-Side */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                          {/* Floor: Overnight Deposit Rate */}
                          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-xs hover:border-emerald-300 transition-all flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                                  Overnight Deposit
                                </span>
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Floor
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 leading-tight">
                                Standing deposit facility rate (corridor lower boundary)
                              </p>
                            </div>
                            <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-2.5">
                              <span className="text-2xl font-black text-emerald-700 tracking-tight font-mono">
                                {depositNum.toFixed(2)}%
                              </span>
                              <span className="text-[11px] font-mono text-slate-400">
                                Min Return
                              </span>
                            </div>
                          </div>

                          {/* Main Anchor: Mid-Corridor Rate */}
                          <div className="bg-gradient-to-b from-blue-50/70 to-white p-4 rounded-xl border-2 border-blue-500 shadow-sm relative flex flex-col justify-between">
                            <div className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-600 text-white shadow-xs">
                                Evaluation Benchmark
                              </span>
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1 pt-0.5">
                                <span className="text-xs font-bold text-blue-950 uppercase tracking-wider">
                                  Mid-Corridor Rate
                                </span>
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-200">
                                  (L + D) / 2
                                </span>
                              </div>
                              <p className="text-[11px] text-blue-900/70 leading-tight">
                                Central benchmark anchor for RFQ Quotations alternative value date evaluation
                              </p>
                            </div>
                            <div className="mt-3 flex items-baseline justify-between border-t border-blue-100 pt-2.5">
                              <span className="text-2xl font-black text-blue-700 tracking-tight font-mono">
                                {midNum.toFixed(2)}%
                              </span>
                              <span className="text-[11px] font-semibold text-blue-600">
                                Policy Anchor
                              </span>
                            </div>
                          </div>

                          {/* Ceiling: Overnight Lending Rate */}
                          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-xs hover:border-rose-300 transition-all flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                                  Overnight Lending
                                </span>
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                                  Ceiling
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 leading-tight">
                                Standing lending facility rate (corridor upper boundary)
                              </p>
                            </div>
                            <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-2.5">
                              <span className="text-2xl font-black text-rose-700 tracking-tight font-mono">
                                {lendingNum.toFixed(2)}%
                              </span>
                              <span className="text-[11px] font-mono text-slate-400">
                                Max Cap
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Visual Corridor Bar showing mathematical connection */}
                        <div className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs space-y-2">
                          <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500" />
                              <strong>Deposit Floor:</strong> {depositNum.toFixed(2)}%
                            </span>
                            <span className="text-[11px] font-bold text-slate-600 px-2 py-0.5 bg-slate-100 rounded-md border border-slate-200">
                              Corridor Width: {spreadBps} bps ({(lendingNum - depositNum).toFixed(2)}%)
                            </span>
                            <span className="flex items-center gap-1.5">
                              <strong>Lending Ceiling:</strong> {lendingNum.toFixed(2)}%
                              <span className="w-2 h-2 rounded-full bg-rose-500" />
                            </span>
                          </div>

                          <div className="relative w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                            <div className="absolute inset-y-0 left-0 right-0 bg-gradient-to-r from-emerald-400 via-blue-500 to-rose-400 opacity-80" />
                            <div 
                              className="absolute top-0 bottom-0 w-1.5 bg-white shadow-md -translate-x-1/2 border border-slate-500"
                              style={{ left: '50%' }}
                              title={`Mid-Corridor Policy Benchmark: ${midNum.toFixed(2)}%`}
                            />
                          </div>
                          <div className="flex justify-between items-center text-[10px] text-slate-400 px-0.5">
                            <span>Corridor Floor: {depositNum.toFixed(2)}%</span>
                            <span className="font-bold text-blue-600 font-mono">Mid Benchmark: {midNum.toFixed(2)}%</span>
                            <span>Corridor Ceiling: {lendingNum.toFixed(2)}%</span>
                          </div>
                        </div>

                        {/* Footer Info Notice */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between text-[11px] text-slate-500 pt-1 px-1 gap-2">
                          <div className="flex items-center gap-1.5">
                            <Shield className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>Rates are official Central Bank of Egypt benchmarks. Read-only and maintained by scheduled sync.</span>
                          </div>
                          <div>
                            Quotation discount formula: <code className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-mono font-semibold">R_eval = CBE_MID + Margin</code>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      {
        showQuotationBanksModal && (
          <QuotationBanksModal
            onClose={() => setShowQuotationBanksModal(false)}
          />
        )
      }
      {
        showEmailListModal && (
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 md:p-6 z-50 animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isSaving) {
                setShowEmailListModal(false);
                setEditEmailList([]);
                setNewEmail('');
                setEmailListError('');
                setCurrentConfigToEdit(null);
              }
            }}
          >
            <div className="relative bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">
                      Edit {currentConfigToEdit?.global_config_key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-1">{currentConfigToEdit?.global_description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowEmailListModal(false);
                    setEditEmailList([]);
                    setNewEmail('');
                    setEmailListError('');
                    setCurrentConfigToEdit(null);
                  }}
                  disabled={isSaving}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors focus:outline-none"
                  title="Close (Esc)"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {emailListError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs flex items-center gap-2" role="alert">
                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                    <span>{emailListError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Configured Email Recipients</label>
                  <div className={`min-h-[60px] max-h-48 overflow-y-auto border border-slate-200 bg-slate-50/50 rounded-xl p-3 flex flex-wrap gap-2 ${isGracePeriod ? 'opacity-50' : ''}`}>
                    {editEmailList.length === 0 ? (
                      <span className="text-xs text-slate-400 italic py-2">No email recipients added yet.</span>
                    ) : (
                      editEmailList.map((email, index) => (
                        <span key={index} className="inline-flex items-center text-xs font-semibold bg-blue-100/80 text-blue-900 rounded-lg py-1 pl-2.5 pr-1.5 border border-blue-200/60">
                          {email}
                          <button 
                            type="button" 
                            onClick={() => handleRemoveEmail(email)} 
                            className="ml-1.5 p-0.5 text-blue-500 hover:text-rose-600 hover:bg-blue-200/50 rounded transition-colors" 
                            disabled={isGracePeriod}
                            title="Remove recipient"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className={`space-y-1.5 ${isGracePeriod ? 'opacity-50' : ''}`}>
                  <label className="text-xs font-bold text-slate-700">Add New Recipient</label>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddEmail();
                        }
                      }}
                      className={`${inputClassNames} flex-1`}
                      placeholder="e.g. treasury.team@company.com"
                      disabled={isGracePeriod}
                    />
                    <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                      <button
                        type="button"
                        onClick={handleAddEmail}
                        className="inline-flex items-center px-4 py-2 text-xs font-bold rounded-xl text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={isGracePeriod}
                      >
                        <Plus className="h-4 w-4 mr-1" />
                        <span>Add</span>
                      </button>
                    </GracePeriodTooltip>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/90 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowEmailListModal(false);
                    setEditEmailList([]);
                    setNewEmail('');
                    setEmailListError('');
                    setCurrentConfigToEdit(null);
                  }}
                  className="px-4 py-2 text-xs font-bold rounded-xl text-slate-700 bg-slate-200 hover:bg-slate-300 transition-colors disabled:opacity-50"
                  disabled={isSaving}
                >
                  Cancel (Esc)
                </button>
                <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                  <button
                    type="button"
                    onClick={handleSaveEmailList}
                    className="px-5 py-2 text-xs font-bold rounded-xl text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-200 flex items-center gap-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={isSaving || isGracePeriod}
                  >
                    {isSaving ? <Loader2 className="animate-spin h-4 w-4" /> : <Save className="h-4 w-4" />}
                    <span>Save List</span>
                  </button>
                </GracePeriodTooltip>
              </div>
            </div>
          </div>
        )
      }

      {
        showEmailSettingsModal && (
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 md:p-6 z-50 animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isEmailSettingsSaving) {
                setShowEmailSettingsModal(false);
              }
            }}
          >
            <div className="relative bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
              
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 tracking-tight">Company Mailbox & Smart Inbox</h3>
                    <p className="text-xs text-slate-500">Connect your corporate email for notifications and smart inbound processing</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEmailSettingsModal(false)}
                  disabled={isEmailSettingsSaving}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors focus:outline-none"
                  title="Close (Esc)"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Modal Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {isEmailSettingsLoading ? (
                  <div className="text-center py-12">
                    <Loader2 className="animate-spin h-8 w-8 text-indigo-600 mx-auto" />
                    <p className="text-xs font-semibold text-slate-500 mt-2">Loading email configurations...</p>
                  </div>
                ) : (
                  <form className={`space-y-5 ${isGracePeriod ? 'opacity-50 pointer-events-none' : ''}`}>
                    {emailSettingsError && (
                      <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs flex items-center gap-2 animate-fadeIn" role="alert">
                        <AlertCircle className="h-4 w-4 flex-shrink-0" />
                        <span>{emailSettingsError}</span>
                      </div>
                    )}

                    {emailConnectionWarning && (
                      <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-xl text-xs flex items-start gap-2 animate-fadeIn" role="alert">
                        <AlertTriangle className="h-4 w-4 flex-shrink-0 text-amber-600 mt-0.5" />
                        <span>{emailConnectionWarning}</span>
                      </div>
                    )}

                    {emailConnectionSuccess && (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-xs flex items-center gap-2 animate-fadeIn" role="status">
                        <CheckCircle className="h-4 w-4 flex-shrink-0 text-emerald-600" />
                        <span>{emailConnectionSuccess}</span>
                      </div>
                    )}

                    {/* Account Lockout Safety Notice */}
                    <div className="bg-blue-50/70 border border-blue-100 px-3 py-2 rounded-lg text-[11px] text-blue-700 flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
                      <span><strong>Active Directory Protection:</strong> Max 3 failed authentication attempts before a 15-min cooldown to protect corporate accounts from locking. Delivery automatically falls back to generic system email if your server is unreachable.</span>
                    </div>

                    {/* MAIN SECTION: 3 CORE INPUTS */}
                    <div className="space-y-4">
                      {/* Row 1: Email Address & Sender Name */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label htmlFor="sender_email" className={labelClassNames}>Company Email Address</label>
                            {(() => {
                              const preset = detectEmailProvider(emailSettingsForm.sender_email);
                              return preset ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 rounded-full">
                                  <Sparkles className="h-2.5 w-2.5" />
                                  {preset.name}
                                </span>
                              ) : null;
                            })()}
                          </div>
                          <input
                            type="email"
                            id="sender_email"
                            name="sender_email"
                            value={emailSettingsForm.sender_email}
                            onChange={handleEmailSettingsChange}
                            placeholder="e.g. treasury@company.com"
                            className={inputClassNames}
                            required
                            disabled={isGracePeriod}
                          />
                          <p className="text-[11px] text-slate-400 mt-1">Used as your default sender & inbox address</p>
                        </div>

                        <div>
                          <label htmlFor="sender_display_name" className={`${labelClassNames} mb-1`}>Sender Display Name (Optional)</label>
                          <input
                            type="text"
                            id="sender_display_name"
                            name="sender_display_name"
                            value={emailSettingsForm.sender_display_name}
                            onChange={handleEmailSettingsChange}
                            placeholder="e.g. Grow Business Treasury"
                            className={inputClassNames}
                            disabled={isGracePeriod}
                          />
                          <p className="text-[11px] text-slate-400 mt-1">Name visible to recipients in email headers</p>
                        </div>
                      </div>

                      {/* Domain / Username configuration for on-premise AD / Exchange */}
                      <div className="pt-0.5">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={useCustomSmtpUsername}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setUseCustomSmtpUsername(checked);
                              if (!checked) {
                                const trimmed = emailSettingsForm.sender_email?.trim() || '';
                                setEmailSettingsForm(prev => ({
                                  ...prev,
                                  smtp_username: trimmed,
                                  ...(!useSeparateImapCredentials ? { imap_username: trimmed } : {})
                                }));
                              }
                            }}
                            className="h-3.5 w-3.5 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                            disabled={isGracePeriod}
                          />
                          <span className="text-[11px] font-bold text-slate-700">
                            Login account is different from email address (e.g. DOMAIN\username)
                          </span>
                        </label>

                        {useCustomSmtpUsername && (
                          <div className="mt-2 p-3 bg-indigo-50/60 rounded-xl border border-indigo-100 animate-fadeIn">
                            <label htmlFor="smtp_username" className="block text-[11px] font-bold text-slate-700 mb-1">
                              Authentication Account / Username
                            </label>
                            <input
                              type="text"
                              id="smtp_username"
                              name="smtp_username"
                              value={emailSettingsForm.smtp_username}
                              onChange={handleEmailSettingsChange}
                              placeholder="e.g. DOMAIN\username or svc_treasury"
                              className={inputClassNames}
                              required={useCustomSmtpUsername}
                              disabled={isGracePeriod}
                            />
                            <p className="text-[11px] text-slate-500 mt-1">
                              Used for server authentication (Windows Domain / Active Directory / Exchange / LDAP), while outgoing emails will still show as <strong>{emailSettingsForm.sender_email || 'your email'}</strong>.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Row 2: Mailbox Password / App Password */}
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label htmlFor="smtp_password" className={labelClassNames}>
                            Mailbox / App Password {isNewSettings ? '' : '(Leave blank to keep existing)'}
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                            disabled={isGracePeriod}
                          >
                            {showPassword ? 'Hide' : 'Show'}
                          </button>
                        </div>
                        <input
                          type={showPassword ? "text" : "password"}
                          id="smtp_password"
                          name="smtp_password"
                          autoComplete="new-password"
                          value={emailSettingsForm.smtp_password}
                          onChange={handleEmailSettingsChange}
                          placeholder={isNewSettings ? "Enter password or App Password" : "••••••••••••••••"}
                          className={inputClassNames}
                          {...(isNewSettings ? { required: true } : {})}
                          disabled={isGracePeriod}
                        />
                        <p className="text-[11px] text-slate-400 mt-1">
                          For Gmail/Yahoo/Outlook 2FA accounts, generate an <strong>App Password</strong> in your provider's security settings.
                        </p>
                      </div>

                      {/* Row 3: Active Service Switches */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        {/* Outbound SMTP Toggle Card */}
                        <div 
                          onClick={() => {
                            if (!isGracePeriod) {
                              setEmailSettingsForm(prev => ({ ...prev, is_active: !prev.is_active }));
                            }
                          }}
                          className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none flex items-start justify-between gap-3 ${
                            emailSettingsForm.is_active 
                              ? 'bg-indigo-50/40 border-indigo-200' 
                              : 'bg-slate-50 border-slate-200 opacity-60'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-black text-slate-900">Outbound Emails</span>
                              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${emailSettingsForm.is_active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-600'}`}>
                                SMTP
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">Send alerts & reminders from this email</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={emailSettingsForm.is_active}
                            onChange={(e) => {
                              e.stopPropagation();
                              setEmailSettingsForm(prev => ({ ...prev, is_active: e.target.checked }));
                            }}
                            className="h-4 w-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 mt-0.5"
                            disabled={isGracePeriod}
                          />
                        </div>

                        {/* Inbound IMAP Toggle Card */}
                        <div 
                          onClick={() => {
                            if (!isGracePeriod) {
                              setEmailSettingsForm(prev => ({ ...prev, imap_is_active: !prev.imap_is_active }));
                            }
                          }}
                          className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none flex items-start justify-between gap-3 ${
                            emailSettingsForm.imap_is_active 
                              ? 'bg-indigo-50/40 border-indigo-200' 
                              : 'bg-slate-50 border-slate-200 opacity-60'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-black text-slate-900">Smart Inbox Polling</span>
                              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${emailSettingsForm.imap_is_active ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-600'}`}>
                                IMAP
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">Auto-parse incoming guarantee emails</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={emailSettingsForm.imap_is_active}
                            onChange={(e) => {
                              e.stopPropagation();
                              setEmailSettingsForm(prev => ({ ...prev, imap_is_active: e.target.checked }));
                            }}
                            className="h-4 w-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 mt-0.5"
                            disabled={isGracePeriod}
                          />
                        </div>
                      </div>
                    </div>

                    {/* SECTION 4: ADVANCED SERVER SETTINGS ACCORDION (COLLAPSED BY DEFAULT) */}
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedEmailSettings(!showAdvancedEmailSettings)}
                        className="w-full flex items-center justify-between py-2 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors focus:outline-none"
                      >
                        <span className="flex items-center gap-1.5">
                          <Sliders className="h-3.5 w-3.5 text-slate-500" />
                          Advanced Server Settings (Hosts, Custom Ports & Separate Logins)
                        </span>
                        {showAdvancedEmailSettings ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                      </button>

                      {showAdvancedEmailSettings && (
                        <div className="mt-3 p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4 animate-fadeIn">
                          {/* SMTP Server Details */}
                          <div className="space-y-2">
                            <h5 className="text-[11px] font-black uppercase tracking-wider text-slate-600">Outbound SMTP Server</h5>
                            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                              <div className="sm:col-span-2">
                                <label htmlFor="smtp_host" className="block text-[11px] font-semibold text-slate-600 mb-0.5">SMTP Host</label>
                                <input
                                  type="text"
                                  id="smtp_host"
                                  name="smtp_host"
                                  value={emailSettingsForm.smtp_host}
                                  onChange={handleEmailSettingsChange}
                                  placeholder="e.g. smtp.mail.yahoo.com"
                                  className={inputClassNames}
                                  disabled={isGracePeriod}
                                />
                              </div>
                              <div className="sm:col-span-1">
                                <label htmlFor="smtp_port" className="block text-[11px] font-semibold text-slate-600 mb-0.5">SMTP Port</label>
                                <input
                                  type="number"
                                  id="smtp_port"
                                  name="smtp_port"
                                  value={emailSettingsForm.smtp_port}
                                  onChange={handleEmailSettingsChange}
                                  placeholder="587 or 465"
                                  className={inputClassNames}
                                  disabled={isGracePeriod}
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label htmlFor="adv_smtp_username" className="block text-[11px] font-semibold text-slate-600 mb-0.5">SMTP Login Account</label>
                                <input
                                  type="text"
                                  id="adv_smtp_username"
                                  name="smtp_username"
                                  value={emailSettingsForm.smtp_username}
                                  onChange={handleEmailSettingsChange}
                                  placeholder="e.g. DOMAIN\username or email"
                                  className={inputClassNames}
                                  disabled={isGracePeriod}
                                />
                              </div>
                            </div>
                          </div>

                          {/* IMAP Server Details */}
                          <div className="space-y-2 pt-2 border-t border-slate-200/60">
                            <h5 className="text-[11px] font-black uppercase tracking-wider text-slate-600">Inbound IMAP Server</h5>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="sm:col-span-2">
                                <label htmlFor="imap_host" className="block text-[11px] font-semibold text-slate-600 mb-0.5">IMAP Host</label>
                                <input
                                  type="text"
                                  id="imap_host"
                                  name="imap_host"
                                  value={emailSettingsForm.imap_host}
                                  onChange={handleEmailSettingsChange}
                                  placeholder="e.g. imap.mail.yahoo.com"
                                  className={inputClassNames}
                                  disabled={isGracePeriod}
                                />
                              </div>
                              <div>
                                <label htmlFor="imap_port" className="block text-[11px] font-semibold text-slate-600 mb-0.5">IMAP Port</label>
                                <input
                                  type="number"
                                  id="imap_port"
                                  name="imap_port"
                                  value={emailSettingsForm.imap_port}
                                  onChange={handleEmailSettingsChange}
                                  placeholder="993"
                                  className={inputClassNames}
                                  disabled={isGracePeriod}
                                />
                              </div>
                            </div>
                          </div>

                          {/* Separate Credentials Toggle */}
                          <div className="pt-2 border-t border-slate-200/60">
                            <label className="flex items-center gap-2 cursor-pointer select-none mb-2">
                              <input
                                type="checkbox"
                                checked={useSeparateImapCredentials}
                                onChange={(e) => setUseSeparateImapCredentials(e.target.checked)}
                                className="h-3.5 w-3.5 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500"
                                disabled={isGracePeriod}
                              />
                              <span className="text-[11px] font-bold text-slate-700">Use separate username/password for Inbound IMAP</span>
                            </label>

                            {useSeparateImapCredentials && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-white rounded-lg border border-slate-200 mt-2">
                                <div>
                                  <label htmlFor="imap_username" className="block text-[11px] font-semibold text-slate-600 mb-0.5">IMAP Username</label>
                                  <input
                                    type="text"
                                    id="imap_username"
                                    name="imap_username"
                                    value={emailSettingsForm.imap_username}
                                    onChange={handleEmailSettingsChange}
                                    placeholder="e.g. inbox@company.com"
                                    className={inputClassNames}
                                    disabled={isGracePeriod}
                                  />
                                </div>
                                <div>
                                  <label htmlFor="imap_password" className="block text-[11px] font-semibold text-slate-600 mb-0.5">IMAP Password</label>
                                  <input
                                    type="password"
                                    id="imap_password"
                                    name="imap_password"
                                    autoComplete="new-password"
                                    value={emailSettingsForm.imap_password}
                                    onChange={handleEmailSettingsChange}
                                    placeholder="Separate IMAP password"
                                    className={inputClassNames}
                                    disabled={isGracePeriod}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </form>
                )}
              </div>

              {/* Modal Pinned Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/90 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => setShowEmailSettingsModal(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl text-slate-700 bg-slate-200 hover:bg-slate-300 transition-colors disabled:opacity-50"
                  disabled={isEmailSettingsSaving}
                >
                  Cancel (Esc)
                </button>

                <div className="flex items-center gap-2">
                  {emailSettings && (
                    <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                      <button
                        type="button"
                        onClick={handleDeleteEmailSettings}
                        className="px-3.5 py-2 text-xs font-bold rounded-xl text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={isEmailSettingsSaving || isTestingEmailConnection || isGracePeriod}
                        title="Delete Custom Email Settings"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Delete</span>
                      </button>
                    </GracePeriodTooltip>
                  )}

                  <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      className="px-4 py-2 text-xs font-bold rounded-xl text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={isTestingEmailConnection || isEmailSettingsSaving || isGracePeriod}
                      title="Verify SMTP and IMAP connection without saving"
                    >
                      {isTestingEmailConnection ? (
                        <>
                          <Loader2 className="animate-spin h-3.5 w-3.5 text-indigo-600" />
                          <span>Testing...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                          <span>Test Connection</span>
                        </>
                      )}
                    </button>
                  </GracePeriodTooltip>

                  <GracePeriodTooltip isGracePeriod={isGracePeriod}>
                    <button
                      type="button"
                      onClick={handleSaveEmailSettings}
                      className="px-5 py-2 text-xs font-bold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-200 flex items-center gap-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      disabled={isEmailSettingsSaving || isTestingEmailConnection || isGracePeriod}
                    >
                      {isEmailSettingsSaving ? (
                        <>
                          <Loader2 className="animate-spin h-4 w-4" />
                          <span>Verifying & Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="h-4 w-4" />
                          <span>Save Email Settings</span>
                        </>
                      )}
                    </button>
                  </GracePeriodTooltip>
                </div>
              </div>

            </div>
          </div>
        )
      }

      {/* CBE Rate History Modal */}
      {showCbeHistoryModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-scale-up">
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center shadow-xs">
                  <Building size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    Central Bank of Egypt (CBE) Rate History
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Official benchmark policy rates logged for quotation alternative value date evaluation.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCbeHistoryModal(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
              {/* Schedule Info Banner & Manual Sync Trigger */}
              <div className="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Clock size={16} className="text-blue-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-blue-900 leading-relaxed">
                    <strong>Automated Schedule:</strong> Synchronized weekly on <strong>Thursdays at 9:00 PM (Cairo Time)</strong> following Monetary Policy Committee meetings.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleManualCbeSync}
                  disabled={isCbeSyncing}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                  title="Run an immediate live sync from CBE official website"
                >
                  {isCbeSyncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {isCbeSyncing ? 'Syncing...' : 'Sync Rates Now'}
                </button>
              </div>

              {/* Rate History Table */}
              {isCbeHistoryLoading ? (
                <div className="p-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 size={24} className="animate-spin text-blue-600" />
                  <span>Loading CBE rate audit timeseries...</span>
                </div>
              ) : cbeHistoryData.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-slate-100">
                  No historical rate entries logged yet. Click "Sync Rates Now" to record the current corridor.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-2xs">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[10px] border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5">Effective Date</th>
                        <th className="px-4 py-2.5 text-right">Lending Rate</th>
                        <th className="px-4 py-2.5 text-right">Deposit Rate</th>
                        <th className="px-4 py-2.5 text-right">Mid-Corridor</th>
                        <th className="px-4 py-2.5 text-center">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {cbeHistoryData.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-2.5 font-bold text-slate-900 font-sans">
                            {formatDisplayDate(item.rate_date)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-rose-700 font-bold">
                            {item.lending_rate ? `${item.lending_rate.toFixed(2)}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right text-emerald-700 font-bold">
                            {item.deposit_rate ? `${item.deposit_rate.toFixed(2)}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-black text-blue-900 bg-blue-50/40">
                            {item.mid_corridor_rate ? `${item.mid_corridor_rate.toFixed(2)}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-center font-sans">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                              {item.source || 'CBE_PORTAL_SYNC'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCbeHistoryModal(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl text-slate-700 bg-slate-200 hover:bg-slate-300 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase 6.4: Quotation Auto-Accept Institutional Legal Consent Modal */}
      <QuotationAutoAcceptConsentModal
        isOpen={showConsentModal}
        configKey={pendingConsentConfig?.key}
        companyName={subscriptionData?.customer?.name || 'Corporate Treasury'}
        onConfirm={handleConsentConfirm}
        onClose={() => {
          setShowConsentModal(false);
          setPendingConsentConfig(null);
        }}
      />
    </div >
  );
}

export default CustomerConfigurationManagementPage;