import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/i18nContext';
import type { Language } from '../context/i18nContext';
import { Building2, AlertCircle, Search, LayoutDashboard, BarChart3, LogIn, LogOut, User as UserIcon, Globe } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const { lang, setLang, t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path;

  return (
    <header className="sticky top-0 z-50 bg-slate-900/95 backdrop-blur border-b border-slate-800 text-slate-100 shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand Logo */}
        <Link to="/" className="flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-teal-500 to-sky-500 flex items-center justify-center text-slate-950 font-bold shadow-lg shadow-teal-500/20 group-hover:scale-105 transition-transform">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xl tracking-tight text-white">{t('app_name')}</span>
              <span className="px-2 py-0.5 text-[10px] font-semibold bg-teal-500/20 text-teal-400 border border-teal-500/30 rounded-full">AI 2.0</span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">{t('tagline')}</p>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav className="hidden md:flex items-center gap-1">
          <Link
            to="/report"
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
              isActive('/report')
                ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <AlertCircle className="w-4 h-4 text-teal-400" />
            {t('report_issue')}
          </Link>

          <Link
            to="/track"
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
              isActive('/track')
                ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Search className="w-4 h-4 text-sky-400" />
            {t('track_issue')}
          </Link>

          <Link
            to="/staff"
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
              isActive('/staff')
                ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 text-amber-400" />
            {t('staff_portal')}
          </Link>

          <Link
            to="/analytics"
            className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
              isActive('/analytics')
                ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            {t('analytics')}
          </Link>
        </nav>

        {/* Right Controls: i18n + Auth */}
        <div className="flex items-center gap-3">
          
          {/* Language Selector */}
          <div className="relative flex items-center bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs">
            <Globe className="w-3.5 h-3.5 text-slate-400 mr-1.5" />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as Language)}
              className="bg-transparent text-slate-200 font-medium focus:outline-none cursor-pointer pr-1"
            >
              <option value="en" className="bg-slate-900 text-white">EN (English)</option>
              <option value="es" className="bg-slate-900 text-white">ES (Español)</option>
              <option value="hi" className="bg-slate-900 text-white">HI (हिंदी)</option>
            </select>
          </div>

          {/* User Auth Info */}
          {user ? (
            <div className="flex items-center gap-2">
              <div className="text-right hidden lg:block">
                <div className="text-xs font-semibold text-slate-200">{user.name}</div>
                <div className="text-[10px] text-teal-400 uppercase tracking-wider font-bold">
                  {user.role} {user.ward ? `• ${user.ward}` : ''}
                </div>
              </div>
              <button
                onClick={() => {
                  logout();
                  navigate('/login');
                }}
                className="p-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 hover:text-rose-400 text-slate-400 transition-colors"
                title={t('logout')}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center gap-1"
              >
                <LogIn className="w-3.5 h-3.5 text-teal-400" />
                {t('login')}
              </Link>
              <Link
                to="/register"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-slate-950 transition-colors hidden sm:flex items-center gap-1"
              >
                <UserIcon className="w-3.5 h-3.5" />
                {t('register')}
              </Link>
            </div>
          )}
        </div>

      </div>
    </header>
  );
};
