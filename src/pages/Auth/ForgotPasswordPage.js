// src/pages/Auth/ForgotPasswordPage.js
import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from 'services/apiService';
import { Mail, Loader2, ArrowLeft, CheckCircle, Clock, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import HoneypotField from '../../components/Security/HoneypotField';
import GrowLogo from '../../components/Common/GrowLogo';

const COOLDOWN_STORAGE_KEY = 'grow_pwd_reset_cooldown_until';
const DEFAULT_COOLDOWN_SECONDS = 60;

function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [cooldown, setCooldown] = useState(() => {
    const savedUntil = sessionStorage.getItem(COOLDOWN_STORAGE_KEY);
    if (savedUntil) {
      const remaining = Math.ceil((parseInt(savedUntil, 10) - Date.now()) / 1000);
      return remaining > 0 ? remaining : 0;
    }
    return 0;
  });

  useEffect(() => {
    if (cooldown <= 0) {
      sessionStorage.removeItem(COOLDOWN_STORAGE_KEY);
      return undefined;
    }
    const timer = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          sessionStorage.removeItem(COOLDOWN_STORAGE_KEY);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const startCooldown = (seconds = DEFAULT_COOLDOWN_SECONDS) => {
    const until = Date.now() + seconds * 1000;
    sessionStorage.setItem(COOLDOWN_STORAGE_KEY, until.toString());
    setCooldown(seconds);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cooldown > 0) return;
    setMessage('');
    setError('');
    setIsLoading(true);

    if (!email) {
      setError('Please enter your email address.');
      setIsLoading(false);
      return;
    }

    try {
      const safeWebsiteUrl = (websiteUrl && email && websiteUrl.trim().toLowerCase() === email.trim().toLowerCase())
        ? ''
        : websiteUrl;

      const response = await fetch(`${API_BASE_URL}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), website_url: safeWebsiteUrl }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const detail = errData.detail || 'Unable to process password reset request. Please try again.';
        if (response.status === 429) {
          const match = detail.match(/(\d+)\s*seconds?/i);
          startCooldown(match ? parseInt(match[1], 10) : DEFAULT_COOLDOWN_SECONDS);
        }
        throw new Error(detail);
      }

      setMessage('If an account with that email exists, a password reset link has been sent to your inbox.');
      startCooldown(DEFAULT_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const inputCls = "block w-full px-4 py-3 bg-white border border-slate-200 text-slate-900 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all placeholder-slate-400";

  return (
    <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-8" style={{ fontFamily: "'Inter', 'Segoe UI', sans-serif", backgroundColor: '#1e2a4a' }}>
      <Helmet>
        <title>Forgot Password — Grow Corporate Treasury Platform</title>
        <meta name="description" content="Reset your Grow account password. Enter your email to receive a password reset link." />
      </Helmet>

      {/* Decorative circles */}
      <div className="absolute top-0 right-0 w-96 h-96 rounded-full opacity-[0.04] bg-white -mr-48 -mt-48 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-72 h-72 rounded-full opacity-[0.04] bg-white -ml-36 -mb-36 pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="text-center mb-6 sm:mb-8">
          <Link to="/" className="inline-flex items-center justify-center mb-2 sm:mb-4 hover:opacity-95 transition-opacity">
            <GrowLogo size="md" />
          </Link>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6">
          <div className="text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center mb-4">
              <Mail className="w-5 h-5 text-blue-600" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Forgot Password?</h2>
            <p className="text-sm text-slate-500 mt-1">
              Enter your email and we'll send you a reset link.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className={inputCls}
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {message && (
              <div className="flex items-start space-x-2 bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-sm">
                <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{message}</span>
              </div>
            )}

            {error && (
              <div className="flex items-start space-x-2 bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full flex items-center justify-center py-3 px-4 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={isLoading || cooldown > 0}
            >
              {isLoading ? (
                <><Loader2 className="animate-spin h-4 w-4 mr-2" /> Sending...</>
              ) : cooldown > 0 ? (
                <><Clock className="h-4 w-4 mr-2" /> Resend available in {cooldown}s</>
              ) : (
                <><Mail className="h-4 w-4 mr-2" /> Send Reset Link</>
              )}
            </button>

            {/* Zero-friction perimeter anti-bot honeypot trap positioned after form fields to prevent autofill heuristic collisions */}
            <HoneypotField name="website_url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} />
          </form>

          <div className="text-center pt-4 border-t border-slate-100">
            <Link to="/login" className="inline-flex items-center text-sm font-medium text-blue-600 hover:text-blue-800 transition-colors">
              <ArrowLeft className="w-3 h-3 mr-1" /> Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ForgotPasswordPage;