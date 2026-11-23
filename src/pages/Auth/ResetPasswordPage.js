// src/pages/Auth/ResetPasswordPage.js
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { API_BASE_URL } from 'services/apiService';
import { Lock, Loader2, ArrowLeft, CheckCircle, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import { toast } from 'react-toastify';
import GrowLogo from '../../components/Common/GrowLogo';

function ResetPasswordPage() {
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [token, setToken] = useState(null);
  const [isActivation, setIsActivation] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [policy, setPolicy] = useState({
    min_length: 8,
    require_uppercase: true,
    require_lowercase: true,
    require_digit: true,
  });

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const queryParams = new URLSearchParams(location.search);
    const tokenFromUrl = queryParams.get('token');
    const mode = queryParams.get('mode');
    if (mode === 'activation') {
      setIsActivation(true);
    }
    if (tokenFromUrl) {
      setToken(tokenFromUrl);
    } else {
      setError(mode === 'activation' ? 'Activation token is missing from the link.' : 'Password reset token is missing from the URL.');
    }

    let active = true;
    const policyUrl = `${API_BASE_URL}/password-policy${tokenFromUrl ? `?reset_token=${encodeURIComponent(tokenFromUrl)}` : ''}`;
    fetch(policyUrl)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data === 'object') {
          setPolicy({
            min_length: Number(data.min_length) || 8,
            require_uppercase: data.require_uppercase !== false,
            require_lowercase: data.require_lowercase !== false,
            require_digit: data.require_digit !== false,
          });
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [location]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setIsLoading(true);

    if (!token) { setError('Missing password reset token.'); setIsLoading(false); return; }
    if (newPassword !== confirmNewPassword) { setError('Passwords do not match.'); setIsLoading(false); return; }
    if (newPassword.length < policy.min_length) { setError(`Password must be at least ${policy.min_length} characters.`); setIsLoading(false); return; }
    if (policy.require_uppercase && !/[A-Z]/.test(newPassword)) { setError('Must contain at least one uppercase letter.'); setIsLoading(false); return; }
    if (policy.require_lowercase && !/[a-z]/.test(newPassword)) { setError('Must contain at least one lowercase letter.'); setIsLoading(false); return; }
    if (policy.require_digit && !/\d/.test(newPassword)) { setError('Must contain at least one digit.'); setIsLoading(false); return; }

    try {
      const response = await fetch(`${API_BASE_URL}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, new_password: newPassword, confirm_new_password: confirmNewPassword }),
      });

      const data = await response.json();

      if (response.ok) {
        toast.success(isActivation ? 'Account activated successfully!' : 'Password reset successfully!', { autoClose: 5000 });
        setMessage(isActivation ? 'Your account has been activated and confidential password saved. Redirecting to login...' : 'Your password has been reset. Redirecting to login...');
        setTimeout(() => navigate('/login'), 3000);
      } else {
        setError(data.detail || (isActivation ? 'Activation failed. The link might be invalid or expired.' : 'Reset failed. The token might be invalid or expired.'));
      }
    } catch (err) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setIsLoading(false);
    }
  };

  const inputCls = "block w-full px-4 py-3 bg-white border border-slate-200 text-slate-900 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all placeholder-slate-400";

  return (
    <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-8" style={{ fontFamily: "'Inter', 'Segoe UI', sans-serif", backgroundColor: '#1e2a4a' }}>
      <Helmet>
        <title>{isActivation ? 'Activate Corporate Account' : 'Reset Password'} — Grow Treasury</title>
        <meta name="description" content="Set your confidential password for Grow Treasury." />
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
            <div className={`mx-auto w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${isActivation ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-blue-600'}`}>
              {isActivation ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-5 h-5" />}
            </div>
            <h2 className="text-xl font-bold text-slate-900">{isActivation ? 'Activate Your Corporate Account' : 'Reset Password'}</h2>
            <p className="text-sm text-slate-500 mt-1">
              {isActivation ? 'Welcome to Grow Treasury. Set your confidential account password.' : 'Choose a strong new password for your account.'}
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {!token && (
              <div className="flex items-start space-x-2 bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{error || 'No reset token found. Please use the link from your email.'}</span>
              </div>
            )}

            <div>
              <label htmlFor="newPassword" className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                New Password
              </label>
              <input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                className={inputCls}
                placeholder="Enter your new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={policy.min_length}
              />
            </div>

            <div>
              <label htmlFor="confirmNewPassword" className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                Confirm New Password
              </label>
              <input
                id="confirmNewPassword"
                name="confirmNewPassword"
                type="password"
                autoComplete="new-password"
                required
                className={inputCls}
                placeholder="Confirm your new password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                minLength={policy.min_length}
              />
            </div>

            {/* Password requirements hint */}
            <div className="text-xs text-slate-400 space-y-0.5">
              <p>Password must contain:</p>
              <ul className="list-disc list-inside ml-1 space-y-0.5">
                <li>At least {policy.min_length} characters</li>
                {policy.require_uppercase && <li>At least one uppercase letter</li>}
                {policy.require_lowercase && <li>At least one lowercase letter</li>}
                {policy.require_digit && <li>At least one digit</li>}
              </ul>
            </div>

            {message && (
              <div className="flex items-start space-x-2 bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-xl text-sm">
                <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{message}</span>
              </div>
            )}

            {error && token && (
              <div className="flex items-start space-x-2 bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className={`w-full flex items-center justify-center py-3 px-4 text-sm font-semibold text-white rounded-xl transition-colors shadow-md disabled:opacity-50 ${isActivation ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'}`}
              disabled={isLoading || !token}
            >
              {isLoading ? (
                <><Loader2 className="animate-spin h-4 w-4 mr-2" /> {isActivation ? 'Activating Account...' : 'Resetting...'}</>
              ) : (
                <>{isActivation ? <ShieldCheck className="h-4 w-4 mr-2" /> : <Lock className="h-4 w-4 mr-2" />} {isActivation ? 'Activate Account & Sign In' : 'Reset Password'}</>
              )}
            </button>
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

export default ResetPasswordPage;