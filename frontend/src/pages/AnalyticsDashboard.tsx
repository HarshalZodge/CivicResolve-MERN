import React, { useCallback, useEffect, useState } from 'react';
import { analyticsService, getApiErrorMessage } from '../services/api';
import type { AnalyticsSummary } from '../types';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie
} from 'recharts';
import { BarChart3, ShieldAlert, CheckCircle2, Clock, MapPin, Building, Flame } from 'lucide-react';

const COLORS = ['#0284C7', '#6366F1', '#F59E0B', '#10B981', '#F43F5E', '#8B5CF6'];

export const AnalyticsDashboard: React.FC = () => {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(() => {
    setLoading(true);
    setError(null);
    analyticsService.getSummary()
      .then((data) => setSummary(data))
      .catch((err) => setError(getApiErrorMessage(err, 'Failed to load analytics summary.')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto py-16 text-center text-slate-400">
        <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        Loading City Analytics Engine...
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-4">
        <div className="bg-rose-950/60 border border-rose-500/40 rounded-3xl p-8 text-center space-y-4">
          <p className="text-sm text-rose-200">{error || 'Analytics data is currently unavailable.'}</p>
          <button
            onClick={loadSummary}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-xl transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (summary.total_complaints === 0) {
    return (
      <div className="max-w-4xl mx-auto py-16 px-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-2 shadow-xl">
          <BarChart3 className="w-8 h-8 text-indigo-400 mx-auto" />
          <h2 className="text-xl font-bold text-white">No Grievances Recorded Yet</h2>
          <p className="text-xs text-slate-400">Analytics and hotspot charts will populate once civic grievances are submitted.</p>
        </div>
      </div>
    );
  }

  const resolvedRate =
    summary.total_complaints > 0
      ? ((summary.resolved_count / summary.total_complaints) * 100).toFixed(1)
      : '0.0';

  // Transform dicts to Recharts format
  const categoryData = Object.entries(summary.by_category).map(([name, count]) => ({
    name: name.toUpperCase(),
    count
  }));

  const statusData = Object.entries(summary.by_status).map(([name, count]) => ({
    name: name.toUpperCase(),
    value: count
  }));

  const wardData = Object.entries(summary.by_ward).map(([name, count]) => ({
    name,
    count
  }));

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-8">
      
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-2 shadow-xl">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-indigo-400" />
          <h1 className="text-2xl font-bold text-white">City Grievance Analytics & Hotspots</h1>
        </div>
        <p className="text-xs text-slate-400">Aggregate municipal intelligence, category distributions, ward heatmaps, and SLA performance metrics.</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Lodge Volume</span>
            <Building className="w-5 h-5 text-sky-400" />
          </div>
          <div className="text-3xl font-black text-white">{summary.total_complaints}</div>
          <div className="text-xs text-slate-500 mt-1">Across 5 City Wards</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">SLA Breach Rate</span>
            <ShieldAlert className="w-5 h-5 text-rose-400" />
          </div>
          <div className="text-3xl font-black text-rose-400">{summary.sla_breach_rate}%</div>
          <div className="text-xs text-slate-500 mt-1">{summary.escalated_count} Overdue Complaints Escalated</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Avg Resolution Time</span>
            <Clock className="w-5 h-5 text-indigo-400" />
          </div>
          <div className="text-3xl font-black text-indigo-400">{summary.avg_resolution_hours} hrs</div>
          <div className="text-xs text-slate-500 mt-1">Target SLA Average</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Resolved Rate</span>
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="text-3xl font-black text-emerald-400">{resolvedRate}%</div>
          <div className="text-xs text-slate-500 mt-1">{summary.resolved_count} Closed & Verified</div>
        </div>

      </div>

      {/* Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Bar Chart: Complaints by Category */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-xl">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400" />
            <span>Grievances by Category</span>
          </h3>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData}>
                <XAxis dataKey="name" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={10} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#090D16', borderColor: '#1E293B', color: '#FFF', borderRadius: '12px' }}
                />
                <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                  {categoryData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pie Chart: Status Breakdown */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-xl">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Lifecycle Status Breakdown</span>
          </h3>

          <div className="h-64 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, percent }) => `${name} ${((percent || 0) * 100).toFixed(0)}%`}
                >
                  {statusData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#090D16', borderColor: '#1E293B', color: '#FFF', borderRadius: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>

      {/* Ward Distribution List */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-xl">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <MapPin className="w-4 h-4 text-sky-400" />
          <span>Ward Hotspot Concentrations</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {wardData.map(ward => (
            <div key={ward.name} className="bg-slate-950 border border-slate-800 p-4 rounded-2xl space-y-1">
              <span className="text-xs text-slate-400 font-semibold">{ward.name}</span>
              <div className="text-xl font-bold text-teal-400">{ward.count} Issues</div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};
