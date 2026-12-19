import {District} from '../District'
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authService, getApiErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/i18nContext';
import { Building2, LogIn, Lock, Mail } from 'lucide-react';

export const Login: React.FC = () => {
  const { t } = useI18n();
  const { login: setAuthUser } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await authService.login(email, password);
      setAuthUser(data.access_token, data.user);
      if (data.user.role === 'staff' || data.user.role === 'admin') {
        navigate('/staff');
      } else {
        navigate('/report');
      }
    } catch (err: any) {
      setError(getApiErrorMessage(err, 'Login failed. Please check your credentials.'));
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('');
    setError(null);
  };

  return (
    <div className="cr-auth"><aside><District/><h2>{t("app_name")}</h2><p>{t("tagline")}</p></aside><div className="max-w-md mx-auto py-12 px-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 space-y-6 shadow-2xl">
        
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/20 text-teal-400 mx-auto flex items-center justify-center font-bold">
            <Building2 className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-bold text-white">{t('login')}</h2>
          <p className="text-xs text-slate-400">Access Citizen Portal or Department Staff Management Dashboard</p>
        </div>

        {error && (
          <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@civicresolve.gov"
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-500" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-teal-600 hover:bg-teal-500 text-slate-950 font-bold rounded-xl text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" />
            <span>{loading ? 'Authenticating...' : t('login')}</span>
          </button>
        </form>

        {/* Demo Quick Logins */}
        <div className="border-t border-slate-800 pt-4 space-y-2 text-center">
          <span className="text-[11px] text-slate-500 uppercase tracking-wider font-semibold block">
            Demo Quick Login Fill (Email Only):
          </span>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => handleQuickLogin('staff@civicresolve.gov')}
              className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-semibold rounded-lg"
            >
              Roads Staff
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('waste.staff@civicresolve.gov')}
              className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-teal-400 text-xs font-semibold rounded-lg"
            >
              Waste Staff
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('admin@civicresolve.gov')}
              className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-rose-400 text-xs font-semibold rounded-lg"
            >
              City Admin
            </button>
            <button
              type="button"
              onClick={() => handleQuickLogin('citizen@civicresolve.gov')}
              className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-sky-400 text-xs font-semibold rounded-lg"
            >
              Citizen
            </button>
          </div>
          <p className="text-[10px] text-slate-500">Enter the account password above after selecting an email.</p>
        </div>

        <div className="text-center text-xs text-slate-400">
          Don't have an account? <Link to="/register" className="text-teal-400 hover:underline">{t('register')}</Link>
        </div>

      </div>
    </div></div>
  );
};
