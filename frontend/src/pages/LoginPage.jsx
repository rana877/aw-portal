import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Lock, User as UserIcon, AlertCircle } from 'lucide-react';
import { toast } from 'react-hot-toast';

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const from = location.state?.from?.pathname || '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username || !password) {
      setError('Please fill in all credentials.');
      return;
    }

    setError('');
    setSubmitting(true);
    const loadingToast = toast.loading('Verifying credentials...');

    try {
      await login(username, password);
      toast.success('Access granted! Welcome back.', { id: loadingToast });
      navigate(from, { replace: true });
    } catch (err) {
      console.error(err);
      const detail = err.response?.data?.detail || 'Authentication failed. Please check credentials.';
      setError(typeof detail === 'string' ? detail : 'Incorrect username or password');
      toast.error('Access denied.', { id: loadingToast });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8">
        
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white font-bold text-2xl shadow-md mb-4">
            AW
          </div>
          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 font-heading">
            AW Client Report Portal
          </h2>
          <p className="mt-2 text-sm text-slate-500 font-medium">
            Wealth advisory report generator & chart compiler
          </p>
        </div>

        {/* Login Card */}
        <div className="glass-card rounded-2xl p-8 shadow-xl bg-white border border-slate-200">
          
          <form className="space-y-6" onSubmit={handleSubmit}>
            {error && (
              <div className="flex items-center space-x-2 rounded-lg bg-red-50 p-4 text-xs font-semibold text-red-700 border border-red-100">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-4">
              {/* Username field */}
              <div>
                <label htmlFor="username" className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Team Member Username
                </label>
                <div className="relative mt-1.5 rounded-lg shadow-sm">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <UserIcon className="h-4.5 w-4.5" />
                  </div>
                  <input
                    id="username"
                    name="username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="block w-full rounded-lg border border-slate-350 py-2.5 pl-10 pr-3 text-sm text-slate-950 placeholder-slate-450 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-premium"
                    placeholder="Enter team username"
                  />
                </div>
              </div>

              {/* Password field */}
              <div>
                <label htmlFor="password" className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Password
                </label>
                <div className="relative mt-1.5 rounded-lg shadow-sm">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <Lock className="h-4.5 w-4.5" />
                  </div>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="block w-full rounded-lg border border-slate-350 py-2.5 pl-10 pr-3 text-sm text-slate-950 placeholder-slate-450 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-premium"
                    placeholder="••••••••••••"
                  />
                </div>
              </div>
            </div>

            {/* Submit button */}
            <div>
              <button
                type="submit"
                disabled={submitting}
                className="group relative flex w-full justify-center rounded-lg bg-primary py-2.5 px-4 text-sm font-bold text-white shadow-sm transition-premium hover:bg-blue-brand-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:bg-slate-300 disabled:cursor-not-allowed"
              >
                {submitting ? 'Authenticating...' : 'Sign In to Portal'}
              </button>
            </div>
          </form>
          
        </div>
        
        {/* Footer info */}
        <div className="text-center text-xs text-slate-400">
          AW Client Report Portal — Protected Session. Authorized Team Access Only.
        </div>
        
      </div>
    </div>
  );
};

export default LoginPage;
