import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../context/i18nContext';
import { analyticsService } from '../services/api';
import type { AnalyticsSummary } from '../types';
import { AlertCircle, Search, CheckCircle2, Clock, ShieldAlert, Sparkles, ArrowRight } from 'lucide-react';

export const Home: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [stats, setStats] = useState<AnalyticsSummary | null>(null);
  const [trackingInput, setTrackingInput] = useState('');

  useEffect(() => {
    analyticsService.getSummary()
      .then((data) => setStats(data))
      .catch((err) => console.error('Failed to load stats:', err));
  }, []);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (trackingInput.trim()) {
      navigate(`/track?id=${encodeURIComponent(trackingInput.trim())}`);
    }
  };

  return (
    <div className="min-h-[85vh] flex flex-col justify-between py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-12">
      
      {/* Hero Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 border border-slate-800 p-8 sm:p-12 shadow-2xl">
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-12 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="max-w-3xl space-y-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/30 text-teal-400 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Google Gemini 2.0 Grievance Agent</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-tight">
            {t('hero_title')}
          </h1>

          <p className="text-base sm:text-lg text-slate-300 font-normal leading-relaxed">
            {t('hero_subtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              to="/report"
              className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-teal-500 to-sky-500 text-slate-950 font-bold text-sm shadow-lg shadow-teal-500/25 hover:scale-[1.02] transition-transform flex items-center gap-2"
            >
              <AlertCircle className="w-5 h-5" />
              {t('report_issue')}
              <ArrowRight className="w-4 h-4 ml-1" />
            </Link>

            <Link
              to="/track"
              className="px-6 py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-sm transition-colors flex items-center gap-2"
            >
              <Search className="w-4 h-4 text-sky-400" />
              {t('track_issue')}
            </Link>
          </div>
        </div>
      </div>

      {/* Quick Tracking Search Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <form onSubmit={handleTrackSubmit} className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-4 top-3.5 w-5 h-5 text-slate-400" />
            <input
              type="text"
              value={trackingInput}
              onChange={(e) => setTrackingInput(e.target.value)}
              placeholder={t('search_placeholder')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-12 pr-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500 transition-colors"
            />
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto px-6 py-3 bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <Search className="w-4 h-4" />
            <span>Search Grievance</span>
          </button>
        </form>
      </div>

      {/* Live Impact Analytics Counters */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            {t('live_stats')}
          </h2>
          <span className="text-xs text-slate-400">Updated in real-time</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider">{t('total_reported')}</span>
              <AlertCircle className="w-5 h-5 text-teal-400" />
            </div>
            <div className="text-3xl font-black text-white">
              {stats ? stats.total_complaints : '18'}
            </div>
            <div className="text-xs text-slate-500 mt-1">Across 5 City Wards</div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider">{t('total_resolved')}</span>
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="text-3xl font-black text-emerald-400">
              {stats ? stats.resolved_count : '6'}
            </div>
            <div className="text-xs text-slate-500 mt-1">Verified by supervisors</div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider">{t('sla_rate')}</span>
              <Clock className="w-5 h-5 text-sky-400" />
            </div>
            <div className="text-3xl font-black text-sky-400">
              {stats ? `${100 - stats.sla_breach_rate}%` : '87.5%'}
            </div>
            <div className="text-xs text-slate-500 mt-1">Within target deadline</div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between text-slate-400 mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider">Escalated Overdue</span>
              <ShieldAlert className="w-5 h-5 text-rose-400" />
            </div>
            <div className="text-3xl font-black text-rose-400">
              {stats ? stats.escalated_count : '2'}
            </div>
            <div className="text-xs text-slate-500 mt-1">Supervisor Memos Issued</div>
          </div>
        </div>
      </div>

    </div>
  );
};
