import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { formatDate } from '../utils/dateFormat';
import {
  Sparkles,
  Send,
  X,
  Bot,
  AlertCircle,
  FileText,
  Loader2,
  ShieldCheck,
  Cpu,
  HelpCircle,
  Clock,
  UserCheck,
  ExternalLink,
  ArrowRight,
  Copy,
  Check,
  Download,
  Mic,
  MicOff,
  Sun,
  MessageSquare,
  ThumbsUp,
  ThumbsDown
} from 'lucide-react';
import { sendAIQuery } from '../services/aiQueryService';
import apiClient from '../services/apiClient';

const getPageCuriosityChips = (pathname = '') => {
  const p = (pathname || '').toLowerCase();
  if (p.includes('/issuance')) {
    return [
      {
        label: '🏦 Why 0% vs 10% Margin Ranks #1',
        query:
          'How does Grow score and rank bank credit facilities (0% vs 10% cash margin lockup, commission rates, SLA speed, and rare sub-limit preservation)?',
      },
      {
        label: '🛡️ How Wording Trap Detection Works',
        query:
          'How does the LG Wording Risk Scanner detect claim traps like open-ended expiry or unconditional advance clauses under URDG 758?',
      },
      {
        label: '🇪🇬 إزاي السيستم بيوفر الغطاء النقدي؟',
        query: 'اشرحلي إزاي السيستم بيختار أفضل تسهيل بنكي ويوفر الغطاء النقدي والعمولات؟',
      },
    ];
  }
  if (p.includes('/reconciliation')) {
    return [
      {
        label: '🧠 Sweep, Fee & Bounced-Wire Logic',
        query:
          'What hidden accounting controls run during Bank Statement Reconciliation (cross-bank sweeps, fee tolerance, bounced-wire protection, and self-learning GL rules)?',
      },
      {
        label: '🔐 Zero-Knowledge PII & AES-256',
        query:
          'How does Grow tokenize company names and IBANs and encrypt uploaded bank statements with a per-company AES-256 key?',
      },
      {
        label: '🇪🇬 إزاي التسوية الذكية بتحمي الفواتير؟',
        query:
          'إزاي التسوية الذكية لكشوف الحسابات بتكتشف التحويلات المرتدة وبتتعلم القيود المحاسبية كل شهر؟',
      },
    ];
  }
  if (p.includes('/quotation')) {
    return [
      {
        label: '🔒 Sealed Bids, TVM Math & Firewall',
        query:
          'What hidden controls protect FX & T-Bill Quotations (sealed bids until 00:00, TVM value-date math, indicative benchmarks, and winner-only document firewalls)?',
      },
      {
        label: '📊 How All-In Rate Ranking Works',
        query:
          'How does Grow calculate net all-in FX and T-Bill rankings when banks quote different value dates or fees?',
      },
      {
        label: '🇪🇬 إزاي التسعير المغلق بيضمن أفضل سعر؟',
        query:
          'إزاي نظام عروض الأسعار المغلقة للعملات وأذون الخزانة بيضمن الشفافية وأفضل سعر تنفيذ؟',
      },
    ];
  }
  if (p.includes('/lg-records') || p.includes('/expiring-lgs') || p.includes('/action-center')) {
    return [
      {
        label: '🛡️ LIFO Rollback & QR Anti-Tamper',
        query:
          'What hidden controls run behind LG Custody (Maker-Checker segregation, LIFO cancellation rollbacks, per-bank uniqueness, and QR/PIN anti-tamper bank letters)?',
      },
      {
        label: '📄 How AI Verifies Bank Replies',
        query:
          'How does Grow verify incoming bank reply PDFs and flag date or amount discrepancies?',
      },
      {
        label: '🇪🇬 إزاي السيستم بيحمينا من مخاطر التسييل؟',
        query:
          'إزاي السيستم بيحمي الشركة من مخاطر تسييل خطابات الضمان أو فوات مواعيد التجديد؟',
      },
    ];
  }
  return [
    {
      label: '⚡ Top Hidden Controls Across All 4 Modules',
      query:
        'Give me a concise executive tour of the smartest hidden controls, audit protections, and decision engines across Grow’s 4 treasury modules.',
    },
    {
      label: '🔐 Encryption, Isolation & Approvals',
      query:
        'How does Grow enforce per-company AES-256 encryption, tenant isolation, and Maker-Checker approvals in live production?',
    },
    {
      label: '🇪🇬 إيه أهم المميزات الذكية في الخلفية؟',
      query:
        'إيه أهم القواعد الرقابية والذكاء اللي بيشتغل في الخلفية في منصة Grow لمساعدة إدارة الخزانة؟',
    },
  ];
};

const getPageContextLabel = (pathname = '') => {
  const p = (pathname || '').toLowerCase();
  if (p.includes('/issuance/reconciliation')) return 'LG Position Reconciliation';
  if (p.includes('/issuance/facilities') || p.endsWith('/facilities')) return 'Bank Credit Facilities';
  if (p.includes('/issuance/issued-lgs')) return 'Issued LGs';
  if (p.includes('/issuance/requests/new') || p.includes('/issuance/request-new')) return 'New Issuance Request';
  if (p.includes('/issuance')) return 'LG Issuance';
  if (p.includes('/quotation')) return 'FX & T-Bill Quotations';
  if (p.includes('/reconciliation')) return 'Bank Reconciliation';
  if (p.includes('/lg-records/new')) return 'Record New LG';
  if (/\/lg-records\/\d+/.test(p)) return 'LG Custody Details';
  if (p.includes('/lg-records') || p.includes('/expiring-lgs')) return 'LG Custody';
  if (p.includes('/action-center')) return 'Action Center';
  if (p.includes('/approval-requests') || p.includes('/pending-approvals') || p.includes('/approval-inbox')) return 'Approval Center';
  if (p.includes('/module-configs') || p.includes('/global-configurations')) return 'Settings';
  if (p.includes('/audit-logs') || p.includes('/activity')) return 'Audit & Activity';
  if (p.includes('/inbox')) return 'Smart Inbox';
  return 'Workspace Overview';
};

const AIQueryAssistantModal = ({
  isOpen,
  onClose,
  userRole,
  isTrial = false,
  initialPrompt = '',
  onConsumeInitialPrompt = null,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const currentPathname =
    location?.pathname || (typeof window !== 'undefined' ? window.location.pathname : '');
  const currentSearch =
    location?.search || (typeof window !== 'undefined' ? window.location.search : '');
  const currentPageContext = `${currentPathname}${currentSearch}`.slice(0, 200);
  const pageContextLabel = getPageContextLabel(currentPathname);
  const [messages, setMessages] = useState(() => [
    {
      sender: 'assistant',
      text: `Hello! I am your **Grow Treasury & Platform AI Assistant** (supports **English & العربية**).\n\nI am aware of your current screen, role permissions, and live portfolio. Ask me about:\n- **Workflows & Rule Logic**: *"Why was this LG wording flagged?"*, *"How does bank facility scoring work?"*, *"ازاي أعمل تسوية لكشف الحساب؟"*\n- **Portfolio & Facilities**: *"Show LGs expiring soon"*, *"What is our available facility headroom?"*\n- **Recent Activity & Permissions**: *"What did I do recently?"*, *"What are my permissions?"*\n- **Security & Governance**: *"How are my uploaded files encrypted?"*, ${isTrial ? '*"How do I delete my test data?"*' : '*"How does Maker-Checker audit logging work?"*'}`,
      level: 4,
      sourceAwareness: 'SYSTEM_KNOWLEDGE'
    }
  ]);
  const [voiceLang, setVoiceLang] = useState('en-US');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [ratedMessages, setRatedMessages] = useState({});

  const [activeFeedbackIdx, setActiveFeedbackIdx] = useState(null);
  const [feedbackReason, setFeedbackReason] = useState('Inaccurate info');
  const [feedbackNotes, setFeedbackNotes] = useState('');
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState(null);

  const showToast = (msg) => {
    setFeedbackToast(msg);
    setTimeout(() => setFeedbackToast(null), 3500);
  };

  const getAssociatedQuestion = (msg, idx) => {
    if (msg.userQuestion && msg.userQuestion.trim()) {
      return msg.userQuestion;
    }
    // Fallback: search backwards for the nearest user message
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i] && messages[i].sender === 'user' && messages[i].text) {
        return messages[i].text;
      }
    }
    return 'General / Unspecified Question';
  };

  const handleThumbsUp = async (msg, idx) => {
    if (ratedMessages[idx]) return;
    setRatedMessages(prev => ({ ...prev, [idx]: 'up' }));
    
    const capturedQuestion = getAssociatedQuestion(msg, idx);
    const capturedAnswer = msg.text || '';

    try {
      const payload = {
        message: `USER QUESTION:\n"${capturedQuestion}"\n\nAI ASSISTANT ANSWER:\n"${capturedAnswer}"\n\nEVALUATION:\nUser rated this answer as accurate and helpful (👍).`,
        feedback_type: 'GENERAL_FEEDBACK',
        sentiment: 'POSITIVE',
        ai_summary: `AI Rating 👍: "${capturedQuestion.slice(0, 60)}"`
      };
      await apiClient.post('/feedback/', payload);
      showToast('✅ Thank you! Positive evaluation recorded.');
    } catch (err) {
      console.error('Failed to submit positive rating:', err);
      showToast('✅ Marked as helpful.');
    }
  };

  const handleThumbsDownClick = (idx) => {
    if (ratedMessages[idx]) return;
    if (activeFeedbackIdx === idx) {
      setActiveFeedbackIdx(null);
    } else {
      setActiveFeedbackIdx(idx);
      setFeedbackReason('Inaccurate info');
      setFeedbackNotes('');
    }
  };

  const handleSubmitNegativeFeedback = async (msg, idx) => {
    setIsSubmittingFeedback(true);
    const capturedQuestion = getAssociatedQuestion(msg, idx);
    const capturedAnswer = msg.text || '';

    try {
      const payload = {
        message: `USER QUESTION:\n"${capturedQuestion}"\n\nAI ASSISTANT ANSWER:\n"${capturedAnswer}"\n\nISSUE REPORTED: ${feedbackReason}\nUSER CLARIFICATION NOTES:\n${feedbackNotes.trim() || 'No additional notes provided.'}`,
        feedback_type: 'USABILITY_PAIN_POINT',
        sentiment: 'NEGATIVE',
        ai_summary: `AI Rating 👎 (${feedbackReason}): "${capturedQuestion.slice(0, 60)}"`
      };
      await apiClient.post('/feedback/', payload);
      setRatedMessages(prev => ({ ...prev, [idx]: 'down' }));
      setActiveFeedbackIdx(null);
      showToast('📋 Feedback & answer report submitted to System Owner dashboard!');
    } catch (err) {
      console.error('Failed to submit negative feedback:', err);
      setRatedMessages(prev => ({ ...prev, [idx]: 'down' }));
      setActiveFeedbackIdx(null);
      showToast('📋 Feedback recorded.');
    } finally {
      setIsSubmittingFeedback(false);
    }
  };
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const chatBodyRef = useRef(null);
  const latestAssistantTopRef = useRef(null);
  const prevMsgCountRef = useRef(messages.length);
  const wasOpenRef = useRef(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const handleCopy = (msgText, idx) => {
    navigator.clipboard.writeText(msgText);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleExportCSV = (msgText, idx) => {
    const lines = msgText.split('\n');
    const records = [];
    
    lines.forEach(line => {
      const trimmed = line.trim();
      if (trimmed.startsWith('- **') || trimmed.startsWith('1.') || trimmed.startsWith('2.') || trimmed.startsWith('3.') || trimmed.startsWith('4.') || trimmed.startsWith('5.')) {
        const clean = trimmed.replace(/^[-*0-9.]+\s*/, '').replace(/\*\*/g, '').replace(/\*/g, '');
        records.push([clean]);
      }
    });

    if (records.length === 0) {
      records.push([msgText.replace(/\*\*/g, '')]);
    }

    const csvContent = "data:text/csv;charset=utf-8," 
      + "Record / Metric Description\n"
      + records.map(r => `"${r[0].replace(/"/g, '""')}"`).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Grow_AI_Insight_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const toggleListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice input is supported in Google Chrome and Microsoft Edge.");
      return;
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = /[\u0600-\u06FF]/.test(question) ? 'ar-EG' : voiceLang;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map(result => result[0])
          .map(result => result.transcript)
          .join('');
        setQuestion(transcript);
      };

      recognition.onerror = (event) => {
        console.error("Speech recognition error:", event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error("Failed to start speech recognition:", err);
      setIsListening(false);
    }
  };

  const getRolePrefix = () => {
    if (userRole === 'corporate_admin') return 'corporate-admin';
    if (userRole === 'end_user') return 'end-user';
    if (userRole === 'checker') return 'checker';
    if (userRole === 'system_owner') return 'system-owner';
    
    // Fallback from URL pathname
    const path = window.location.pathname;
    if (path.includes('corporate-admin')) return 'corporate-admin';
    if (path.includes('end-user')) return 'end-user';
    if (path.includes('checker')) return 'checker';
    if (path.includes('system-owner')) return 'system-owner';
    return 'corporate-admin';
  };

  const handleNavigateRecord = (ref) => {
    const prefix = getRolePrefix();
    if (ref.lg_id) {
      navigate(`/${prefix}/lg-records/${ref.lg_id}`);
      if (onClose) onClose();
    } else if (ref.url) {
      navigate(ref.url);
      if (onClose) onClose();
    } else if (ref.lg_number) {
      navigate(`/${prefix}/lg-records?search=${encodeURIComponent(ref.lg_number)}`);
      if (onClose) onClose();
    }
  };

  const handleDirectLink = (url) => {
    if (!url) return;
    if (url.startsWith('http://') || url.startsWith('https://')) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      navigate(url);
      if (onClose) onClose();
    }
  };

  // Smart scroll:
  // - While waiting for AI (`loading === true`) -> scroll down to show user prompt + loading indicator
  // - When AI replies -> scroll strictly to the TOP (beginning) of the new AI answer so user never has to scroll back up
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return undefined;
    }
    if (!chatBodyRef.current) return undefined;

    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;

    const countChanged = messages.length !== prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (!justOpened && !countChanged && !loading) return undefined;

    const lastMsg = messages[messages.length - 1];
    const rafId = window.requestAnimationFrame(() => {
      const container = chatBodyRef.current;
      if (!container) return;

      if (loading) {
        container.scrollTo({
          top: container.scrollHeight,
          behavior: 'smooth',
        });
        return;
      }

      if (messages.length <= 1) {
        container.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      if (lastMsg?.sender === 'assistant' && latestAssistantTopRef.current) {
        const cRect = container.getBoundingClientRect();
        const tRect = latestAssistantTopRef.current.getBoundingClientRect();
        const targetScrollTop = container.scrollTop + (tRect.top - cRect.top) - 12;
        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: justOpened ? 'auto' : 'smooth',
        });
      } else {
        container.scrollTo({
          top: container.scrollHeight,
          behavior: justOpened ? 'auto' : 'smooth',
        });
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (isOpen && initialPrompt && initialPrompt.trim() && !loading) {
      const promptToRun = initialPrompt.trim();
      if (onConsumeInitialPrompt) {
        onConsumeInitialPrompt();
      }
      handleSend(promptToRun);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialPrompt]);

  if (!isOpen) return null;

  const pageCuriosityChips = getPageCuriosityChips(currentPathname);

  const handleChipClick = (chip) => {
    if (!chip) return;
    const query = chip.query || '';

    // Check if the chip is a prompt/template prefix intended for user input
    const isPrefill = (
      query.endsWith(': ') ||
      query.endsWith(':') ||
      chip.action === 'prefill' ||
      query.toLowerCase().startsWith('feature request:') ||
      query.toLowerCase().startsWith('found an issue with:') ||
      query.toLowerCase().startsWith('i find it difficult to:') ||
      query.toLowerCase().startsWith('feedback:')
    );

    if (isPrefill) {
      setQuestion(query);
      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          const len = query.length;
          inputRef.current.setSelectionRange(len, len);
        }
      }, 50);
      return;
    }

    // Direct execute for complete queries
    handleSend(query);
  };

  const handleSend = async (overrideText = null, cardId = null) => {
    const queryText = overrideText || question;
    if (!queryText.trim() && !cardId) return;

    // Capture short recent conversation history before appending current turn
    const recentHistory = messages
      .slice(-6)
      .filter((m) => m && m.text)
      .map((m) => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: String(m.text).slice(0, 450),
      }));

    // Append User Message (if free text)
    if (queryText.trim()) {
      setMessages((prev) => [...prev, { sender: 'user', text: queryText }]);
    }
    setQuestion('');
    setLoading(true);

    try {
      const res = await sendAIQuery({
        question: queryText,
        cardId,
        pageContext: currentPageContext || null,
        history: recentHistory,
      });

      if (res && res.success) {
        setMessages((prev) => [
          ...prev,
          {
            sender: 'assistant',
            text: res.answer,
            level: res.level,
            sourceAwareness: res.source_awareness,
            references: res.references || [],
            suggestedChips: res.suggested_chips || [],
            visualMetadata: res.visual_metadata,
            userQuestion: queryText || 'Interactive Inquiry'
          }
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            sender: 'assistant',
            text: res?.error || 'Unable to process query at this time.',
            isError: true,
            level: -1,
            references: []
          }
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'assistant',
          text: 'A network or server communication error occurred. Please retry.',
          isError: true,
          level: -1,
          references: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const getLevelBadge = (level) => {
    switch (level) {
      case 0:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
            <Cpu className="w-3 h-3 text-slate-500" />
            L0 SYSTEM CACHE
          </span>
        );
      case 1:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <Cpu className="w-3 h-3 text-blue-500" />
            L1 SIMPLE AI + SYSTEM
          </span>
        );
      case 2:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
            <ShieldCheck className="w-3 h-3 text-purple-500" />
            L2 PRIVACY TOKENIZED
          </span>
        );
      case 3:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <Sparkles className="w-3 h-3 text-emerald-500" />
            L3 TREASURY EXPERT
          </span>
        );
      case 4:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <HelpCircle className="w-3 h-3 text-amber-500" />
            L4 SYSTEM GUIDE
          </span>
        );
      default:
        return null;
    }
  };

  // Helper to parse basic markdown elements (code blocks, bold, links, inline code, bullets, numbered lists)
  const renderFormattedText = (rawText) => {
    if (!rawText) return null;

    // 1. Extract multi-line code blocks ```lang ... ```
    const segments = [];
    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let lastSegIdx = 0;
    let codeMatch;

    while ((codeMatch = codeBlockRegex.exec(rawText)) !== null) {
      if (codeMatch.index > lastSegIdx) {
        segments.push({
          type: 'text',
          content: rawText.substring(lastSegIdx, codeMatch.index)
        });
      }
      segments.push({
        type: 'code',
        language: codeMatch[1] || 'text',
        code: codeMatch[2].trim()
      });
      lastSegIdx = codeBlockRegex.lastIndex;
    }

    if (lastSegIdx < rawText.length) {
      segments.push({
        type: 'text',
        content: rawText.substring(lastSegIdx)
      });
    }

    const parseInline = (textStr, keyPrefix) => {
      const parts = [];
      let lastIndex = 0;
      // Matches **bold**, `code`, [title](url), *italic*
      const regex = /(\*\*.*?\*\*|`[^`\n]+`|\[.*?\]\(.*?\)|(?<!\*)\*[^*\n]+\*(?!\*))/g;
      let match;

      while ((match = regex.exec(textStr)) !== null) {
        if (match.index > lastIndex) {
          parts.push(textStr.substring(lastIndex, match.index));
        }

        const token = match[0];
        if (token.startsWith('**') && token.endsWith('**')) {
          parts.push(
            <strong key={`${keyPrefix}-${match.index}`} className="font-bold text-slate-900 dark:text-white">
              {token.slice(2, -2)}
            </strong>
          );
        } else if (token.startsWith('`') && token.endsWith('`')) {
          parts.push(
            <code key={`${keyPrefix}-${match.index}`} className="bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-xs font-mono text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700">
              {token.slice(1, -1)}
            </code>
          );
        } else if (token.startsWith('[') && token.includes('](')) {
          const title = token.substring(1, token.indexOf(']('));
          const url = token.substring(token.indexOf('](') + 2, token.length - 1);
          parts.push(
            <button
              key={`${keyPrefix}-${match.index}`}
              onClick={() => handleDirectLink(url)}
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 underline decoration-indigo-300 underline-offset-2 mx-1 cursor-pointer"
            >
              <span>{title}</span>
              <ExternalLink className="w-3 h-3 inline" />
            </button>
          );
        } else if (token.startsWith('*') && token.endsWith('*')) {
          parts.push(
            <em key={`${keyPrefix}-${match.index}`} className="italic text-slate-700 dark:text-slate-300">
              {token.slice(1, -1)}
            </em>
          );
        }

        lastIndex = regex.lastIndex;
      }

      if (lastIndex < textStr.length) {
        parts.push(textStr.substring(lastIndex));
      }

      return parts;
    };

    return segments.map((seg, sIdx) => {
      if (seg.type === 'code') {
        return (
          <div key={`code-${sIdx}`} className="my-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-3 py-1.5 bg-slate-800 text-slate-400 text-xs border-b border-slate-700 font-mono">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">{seg.language || 'code'}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(seg.code);
                  showToast('Copied to clipboard!');
                }}
                className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer text-[11px]"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            </div>
            <pre className="p-3 text-xs font-mono overflow-x-auto text-emerald-400 select-all leading-relaxed">
              <code>{seg.code}</code>
            </pre>
          </div>
        );
      }

      const lines = seg.content.replace(/\$\\to\$/g, '→').split('\n');
      return lines.map((line, lIdx) => {
        const trimmed = line.trim();
        const lineKey = `${sIdx}-${lIdx}`;

        if (!trimmed) {
          return <div key={lineKey} className="h-1.5" />;
        }

        // Horizontal rule ("---" or "***")
        if (/^([-*_]){3,}$/.test(trimmed)) {
          return <hr key={lineKey} className="my-2.5 border-slate-200 dark:border-slate-700" />;
        }

        // Markdown headings ("# ", "## ", "### ", "#### ")
        const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
        if (headingMatch) {
          return (
            <div
              key={lineKey}
              className="font-bold text-slate-900 dark:text-white mt-2.5 mb-1 text-[13.5px] leading-snug"
            >
              {parseInline(headingMatch[2], lineKey)}
            </div>
          );
        }

        // Ordered list item (e.g. "1. ", "2. ")
        const numMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
        if (numMatch) {
          const indent = numMatch[1].length > 0 ? 'pl-5' : 'pl-1';
          const num = numMatch[2];
          const rest = numMatch[3];
          return (
            <div key={lineKey} className={`flex items-start space-x-2 my-1 ${indent}`}>
              <span className="font-bold text-indigo-600 dark:text-indigo-400 text-xs mt-0.5 select-none min-w-[1.25rem]">{num}.</span>
              <div className="flex-1 leading-relaxed text-slate-800 dark:text-slate-200">{parseInline(rest, lineKey)}</div>
            </div>
          );
        }

        // Bullet list item (e.g. "- ", "* ", "• ")
        const bulletMatch = line.match(/^(\s*)([-*•])\s+(.*)$/);
        if (bulletMatch) {
          const indent = bulletMatch[1].length > 0 ? 'pl-5' : 'pl-1';
          const rest = bulletMatch[3];
          return (
            <div key={lineKey} className={`flex items-start space-x-2 my-1 ${indent}`}>
              <span className="text-indigo-500 font-bold leading-tight select-none mt-0.5">•</span>
              <div className="flex-1 leading-relaxed text-slate-800 dark:text-slate-200">{parseInline(rest, lineKey)}</div>
            </div>
          );
        }

        return (
          <div key={lineKey} className="leading-relaxed my-0.5 text-slate-800 dark:text-slate-200">
            {parseInline(line, lineKey)}
          </div>
        );
      });
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 w-full max-w-4xl rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col h-[700px] max-h-[90vh] overflow-hidden">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 via-indigo-700 to-purple-700 p-4 text-white flex items-center justify-between shadow-md flex-shrink-0">
          <div className="flex items-center space-x-3">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-md">
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-base leading-tight">Treasury & System AI Assistant</h3>
                <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-full">
                  ACTIVE
                </span>
              </div>
              <p className="text-xs text-indigo-100 opacity-90">
                User-Aware Copilot, Audit Log Explorer & Treasury Guide
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Action Badges */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 flex-wrap flex-shrink-0">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
            Quick Actions:
          </span>
          <button
            onClick={() => handleSend(null, 'my_recent_activity')}
            disabled={loading}
            className="text-xs bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Clock className="w-3 h-3 text-indigo-500" />
            <span>Recent Activity</span>
          </button>
          <button
            onClick={() => handleSend(null, 'my_profile_permissions')}
            disabled={loading}
            className="text-xs bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <UserCheck className="w-3 h-3 text-purple-500" />
            <span>My Permissions</span>
          </button>
          <button
            onClick={() => handleSend(null, 'system_capabilities_guide')}
            disabled={loading}
            className="text-xs bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <HelpCircle className="w-3 h-3 text-emerald-500" />
            <span>System Guide</span>
          </button>
          <button
            onClick={() => handleSend(null, 'pending_approvals_check')}
            disabled={loading}
            className="text-xs bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <span className="text-amber-500">⚡</span>
            <span>Pending Approvals</span>
          </button>
          <button
            onClick={() => handleSend(null, 'daily_pulse')}
            disabled={loading}
            className="text-xs bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer font-medium"
          >
            <Sun className="w-3 h-3 text-amber-500" />
            <span>Daily Pulse</span>
          </button>
          <button
            onClick={() => handleSend(null, 'portfolio_summary')}
            disabled={loading}
            className="text-xs bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <span className="text-indigo-500">📊</span>
            <span>Portfolio</span>
          </button>
          <button
            onClick={() => handleSend("i want to give feedback")}
            disabled={loading}
            className="text-xs bg-white dark:bg-slate-800 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 px-2.5 py-1 rounded-full flex items-center space-x-1 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <MessageSquare className="w-3 h-3 text-purple-500" />
            <span>Share Feedback</span>
          </button>
        </div>

        {/* Page-Aware "Under the Hood" Curiosity Chips (Trial Sandbox evaluation showcase ONLY) */}
        {isTrial && (
          <div className="px-3 py-2 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-slate-800 flex items-center gap-1.5 flex-wrap flex-shrink-0">
            <span
              title={`Page-aware context active: ${currentPathname || '/'}`}
              className="text-[10px] font-bold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 px-2 py-0.5 rounded-md mr-1"
            >
              📍 {pageContextLabel}
            </span>
            <span className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider mr-1 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" />
              <span>Under the Hood:</span>
            </span>
            {pageCuriosityChips.map((chip, cIdx) => (
              <button
                key={cIdx}
                type="button"
                onClick={() => handleSend(chip.query)}
                disabled={loading}
                dir="auto"
                className="text-xs bg-white dark:bg-slate-800 hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-600 text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 px-2.5 py-1 rounded-full inline-flex items-center gap-1 transition-all shadow-2xs active:scale-95 cursor-pointer font-medium"
              >
                <span>{chip.label}</span>
                <ArrowRight className="w-3 h-3 opacity-70" />
              </button>
            ))}
          </div>
        )}

        {/* Chat Messages Body */}
        <div
          ref={chatBodyRef}
          className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50/50 dark:bg-slate-900/50"
        >
          {messages.map((msg, idx) => (
            <div
              key={idx}
              ref={
                idx === messages.length - 1 && msg.sender === 'assistant'
                  ? latestAssistantTopRef
                  : null
              }
              className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl p-4 shadow-sm ${
                  msg.sender === 'user'
                    ? 'bg-indigo-600 text-white rounded-br-none'
                    : msg.isError
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-900 rounded-bl-none'
                    : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-bl-none'
                }`}
              >
                {msg.sender === 'assistant' && (
                  <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-100 dark:border-slate-700/50">
                    <div className="flex items-center space-x-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      <Bot className="w-3.5 h-3.5" />
                      <span>Grow Assistant</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {getLevelBadge(msg.level)}
                      <button
                        onClick={() => handleCopy(msg.text, idx)}
                        title="Copy answer to clipboard"
                        className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors"
                      >
                        {copiedIndex === idx ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500 animate-scale-in" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => handleExportCSV(msg.text, idx)}
                        title="Export insights to CSV spreadsheet"
                        className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-700 rounded transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-px h-3 bg-slate-200 dark:bg-slate-700 mx-0.5" />
                      <button
                        onClick={() => handleThumbsUp(msg, idx)}
                        title={ratedMessages[idx] === 'up' ? "Rated as Helpful" : "Mark answer as helpful"}
                        className={`p-1 rounded transition-colors ${
                          ratedMessages[idx] === 'up'
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/80 font-bold ring-1 ring-emerald-500'
                            : 'text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleThumbsDownClick(idx)}
                        title={ratedMessages[idx] === 'down' ? "Reported as unhelpful" : "Report inaccurate or unhelpful answer"}
                        className={`p-1 rounded transition-colors ${
                          ratedMessages[idx] === 'down'
                            ? 'text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-950/80 font-bold ring-1 ring-rose-500'
                            : activeFeedbackIdx === idx
                            ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/50'
                            : 'text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
                
                {msg.isError && (
                  <div className="flex items-center space-x-1.5 mb-1 text-xs font-semibold text-rose-600">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Query Restricted / Error</span>
                  </div>
                )}

                <div className="text-sm leading-relaxed" dir="auto">
                  {renderFormattedText(msg.text)}
                </div>

                {/* Inline Clarification & Evaluation Form */}
                {activeFeedbackIdx === idx && (
                  <div className="mt-3 p-3 bg-rose-50/90 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl space-y-2.5 animate-fadeIn text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                        How can this answer be improved?
                      </span>
                      <button
                        onClick={() => setActiveFeedbackIdx(null)}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Inaccurate info',
                        'Missing details',
                        'Too verbose',
                        'Wrong page / link',
                        'Confusing wording',
                        'Other'
                      ].map(tag => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setFeedbackReason(tag)}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-all ${
                            feedbackReason === tag
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-rose-200/80 dark:border-rose-900/60 hover:border-rose-400'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={2}
                      value={feedbackNotes}
                      onChange={(e) => setFeedbackNotes(e.target.value)}
                      placeholder="Add specific clarification or correction (optional)..."
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs"
                    />

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setActiveFeedbackIdx(null)}
                        className="px-2.5 py-1 text-slate-600 dark:text-slate-400 hover:text-slate-800 text-xs font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSubmittingFeedback}
                        onClick={() => handleSubmitNegativeFeedback(msg, idx)}
                        className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg shadow-sm flex items-center gap-1 transition-colors"
                      >
                        {isSubmittingFeedback ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                        Submit Feedback
                      </button>
                    </div>
                  </div>
                )}

                {/* Visual Summary Card */}
                {msg.visualMetadata && (
                  <div className="mt-3 p-3 bg-indigo-50/70 dark:bg-slate-950/60 border border-indigo-100 dark:border-slate-800 rounded-xl space-y-2">
                    {msg.visualMetadata.type === 'portfolio_summary' && (
                      <div>
                        <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-2">
                          <span>Portfolio Financial Breakdown</span>
                          <span className="bg-indigo-600 text-white px-2 py-0.5 rounded-full text-[10px]">
                            {msg.visualMetadata.total_count} LG Records
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {Object.entries(msg.visualMetadata.currencies || {}).map(([curr, amt]) => (
                            <div key={curr} className="bg-white dark:bg-slate-800 p-2 rounded-lg border border-slate-200 dark:border-slate-700">
                              <span className="text-[10px] text-slate-400 font-bold uppercase block">{curr} Exposure</span>
                              <span className="font-extrabold text-indigo-600 dark:text-indigo-400 text-sm">
                                {Number(amt).toLocaleString(undefined, { maximumFractionDigits: 0 })} {curr}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.visualMetadata.type === 'facility_analytics' && (
                      <div>
                        <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-2">
                          <span>Bank Credit Facilities Overview</span>
                          <span className="bg-indigo-600 text-white px-2 py-0.5 rounded-full text-[10px]">
                            {msg.visualMetadata.total_facilities} Active Credit Lines
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {Object.entries(msg.visualMetadata.bank_limits || {}).map(([bank, currs]) => (
                            <div key={bank} className="bg-white dark:bg-slate-800 p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs flex justify-between items-center">
                              <span className="font-bold text-slate-700 dark:text-slate-200">{bank}</span>
                              <div className="flex gap-2 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                {Object.entries(currs).map(([c, val]) => (
                                  <span key={c}>{Number(val).toLocaleString()} {c}</span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Referenced LG Badges / Clickable Action Links */}
                {msg.references && msg.references.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/60">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <FileText className="w-3 h-3 text-indigo-500" />
                        Referenced Records ({msg.references.length})
                      </span>
                      <span className="text-[10px] text-slate-400 italic">Click to view details</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {msg.references.map((ref, rIdx) => (
                        <button
                          key={rIdx}
                          onClick={() => handleNavigateRecord(ref)}
                          title={`Navigate to details for ${ref.lg_number}`}
                          className="group bg-indigo-50/90 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/80 text-indigo-700 dark:text-indigo-200 border border-indigo-200/80 dark:border-indigo-800 hover:border-indigo-400 px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1.5 transition-all shadow-sm hover:shadow active:scale-95 cursor-pointer text-left"
                        >
                          <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 group-hover:scale-110 transition-transform" />
                          <span className="font-bold underline decoration-indigo-300 underline-offset-2">
                            {ref.lg_number}
                          </span>
                          {ref.expiry_date && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                              (Exp: {formatDate(ref.expiry_date)})
                            </span>
                          )}
                          <ExternalLink className="w-3 h-3 text-indigo-500 ml-0.5 opacity-70 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Interactive In-Chat Clarification Chips */}
                {msg.suggestedChips && msg.suggestedChips.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-700/50 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
                      Quick Follow-ups:
                    </span>
                    {msg.suggestedChips.map((chip, chipIdx) => (
                      <button
                        key={chipIdx}
                        onClick={() => handleChipClick(chip)}
                        disabled={loading}
                        className="text-xs bg-indigo-50/90 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/80 text-indigo-700 dark:text-indigo-300 font-medium px-2.5 py-1 rounded-full border border-indigo-200/80 dark:border-indigo-800 hover:border-indigo-400 transition-all hover:scale-105 active:scale-95 flex items-center space-x-1 cursor-pointer shadow-2xs"
                      >
                        <span>{chip.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-bl-none p-4 flex items-center space-x-2 text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span className="text-xs font-medium">Evaluating policy rules & executing query...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2 flex-shrink-0">
          <div className="flex items-center space-x-2">
            <input
              ref={inputRef}
              type="text"
              dir="auto"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ask in English or العربية about your LGs, workflows, rules, or permissions..."
              disabled={loading}
              className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white placeholder-slate-400"
            />
            <button
              type="button"
              onClick={() => setVoiceLang((prev) => (prev === 'ar-EG' ? 'en-US' : 'ar-EG'))}
              title="Toggle voice recognition language (English / العربية)"
              className="px-2.5 py-2.5 rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer shrink-0"
            >
              {voiceLang === 'ar-EG' ? 'عربي' : 'EN'}
            </button>
            <button
              onClick={toggleListening}
              type="button"
              title={isListening ? "Listening... Click to stop" : "Voice input (Speak your query)"}
              className={`p-2.5 rounded-xl transition-all flex items-center justify-center cursor-pointer active:scale-95 ${
                isListening 
                  ? "bg-rose-500 hover:bg-rose-600 text-white animate-pulse shadow-md shadow-rose-200 dark:shadow-rose-950" 
                  : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              onClick={() => handleSend()}
              disabled={!question.trim() || loading}
              className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white p-2.5 rounded-xl transition-colors flex items-center justify-center cursor-pointer active:scale-95 shadow-sm"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <div className="text-[10px] text-slate-400 dark:text-slate-500 text-center flex items-center justify-center gap-1">
            <ShieldCheck className="w-3 h-3 text-indigo-400" />
            <span>Conversations are saved to secure cloud storage for analytical quality review & enhancements.</span>
          </div>
        </div>

        {/* Feedback Toast Notification */}
        {feedbackToast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 px-4 py-2 bg-slate-900/90 text-white text-xs font-medium rounded-full shadow-lg border border-slate-700 flex items-center gap-2 animate-bounce z-50">
            <span>{feedbackToast}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default AIQueryAssistantModal;
