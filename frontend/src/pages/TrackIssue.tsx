import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { complaintService, getApiErrorMessage, getAssetUrl } from '../services/api';
import type { Complaint } from '../types';
import { useI18n } from '../context/i18nContext';
import { Search, MapPin, Building, Calendar, Clock, User } from 'lucide-react';

export const TrackIssue: React.FC = () => {
  const { t } = useI18n();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [trackingIdInput, setTrackingIdInput] = useState('');
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryId = searchParams.get('id');
  const navToken = (location.state as { trackingToken?: string } | null)?.trackingToken;

  const fetchComplaint = useCallback(async (id: string, token?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await complaintService.track(id, token);
      setComplaint(data);
    } catch (err: any) {
      setError(getApiErrorMessage(err, `No complaint found for tracking ID '${id}'`));
      setComplaint(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (queryId) {
      setTrackingIdInput(queryId);
      fetchComplaint(queryId, navToken);
    }
  }, [queryId, navToken, fetchComplaint]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (trackingIdInput.trim()) {
      setSearchParams({ id: trackingIdInput.trim() });
      fetchComplaint(trackingIdInput.trim());
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'new':
        return <span className="px-3 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30">NEW</span>;
      case 'assigned':
        return <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">ASSIGNED</span>;
      case 'in_progress':
        return <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">IN PROGRESS</span>;
      case 'resolved':
        return <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">RESOLVED</span>;
      case 'escalated':
        return <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">ESCALATED (OVERDUE)</span>;
      default:
        return <span className="px-3 py-1 rounded-full text-xs font-bold bg-slate-800 text-slate-300">{status}</span>;
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      
      {/* Search Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-4 shadow-xl">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Search className="w-6 h-6 text-sky-400" />
          <span>{t('track_issue')}</span>
        </h1>
        <p className="text-xs text-slate-400">Enter your municipal tracking number to view real-time status and staff resolution timeline.</p>

        <form onSubmit={handleSearch} className="flex gap-3">
          <input
            type="text"
            value={trackingIdInput}
            onChange={(e) => setTrackingIdInput(e.target.value)}
            placeholder="e.g. CR-2026-1001"
            className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? 'Searching...' : 'Track'}
          </button>
        </form>

        {error && (
          <div className="p-4 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Complaint Detail & Timeline View */}
      {complaint && (
        <div className="space-y-6">
          
          {/* Card Overview */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-2xl font-black text-teal-400 font-mono">#{complaint.tracking_id}</span>
                  {getStatusBadge(complaint.status)}
                </div>
                <h2 className="text-xl font-bold text-white">{complaint.title}</h2>
              </div>
              
              <div className="text-right sm:text-right">
                <span className="text-[11px] text-slate-400 uppercase tracking-wider block">Priority</span>
                <span className={`text-sm font-bold uppercase ${
                  complaint.priority === 'critical' ? 'text-rose-400' :
                  complaint.priority === 'high' ? 'text-amber-400' : 'text-slate-300'
                }`}>
                  {complaint.priority} ({complaint.report_count} Report{complaint.report_count > 1 ? 's' : ''})
                </span>
              </div>
            </div>

            {/* Grid Attributes */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="bg-slate-950 border border-slate-800 p-4 rounded-2xl space-y-1">
                <span className="text-slate-400 flex items-center gap-1.5 font-semibold">
                  <Building className="w-3.5 h-3.5 text-teal-400" /> Assigned Department
                </span>
                <p className="text-slate-200 font-bold text-sm">{complaint.department_name || 'Roads Department'}</p>
              </div>

              <div className="bg-slate-950 border border-slate-800 p-4 rounded-2xl space-y-1">
                <span className="text-slate-400 flex items-center gap-1.5 font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-sky-400" /> Ward & Location
                </span>
                <p className="text-slate-200 font-bold">{complaint.ward}</p>
                <p className="text-slate-400 text-[11px] truncate">{complaint.location_address || 'Address registered'}</p>
              </div>

              <div className="bg-slate-950 border border-slate-800 p-4 rounded-2xl space-y-1">
                <span className="text-slate-400 flex items-center gap-1.5 font-semibold">
                  <Clock className="w-3.5 h-3.5 text-indigo-400" /> Target SLA Deadline
                </span>
                <p className="text-slate-200 font-bold">
                  {new Date(complaint.sla_deadline).toLocaleString()}
                </p>
              </div>
            </div>

            {/* Description & Justification */}
            <div className="space-y-3 pt-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Citizen Description</span>
              <p className="text-sm text-slate-300 bg-slate-950 border border-slate-800 p-4 rounded-2xl leading-relaxed">
                "{complaint.description}"
              </p>
            </div>

            {complaint.ai_justification && (
              <div className="bg-teal-950/30 border border-teal-500/20 rounded-2xl p-4 space-y-1 text-xs">
                <span className="text-teal-400 font-bold uppercase tracking-wider block">AI Classification Reasoning</span>
                <p className="text-slate-300">{complaint.ai_justification}</p>
              </div>
            )}

            {(complaint.image_url || complaint.resolution_image_url) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {complaint.image_url && getAssetUrl(complaint.image_url) && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Evidence Photo</span>
                    <img
                      src={getAssetUrl(complaint.image_url)!}
                      alt="Complaint evidence"
                      className="max-h-56 rounded-2xl border border-slate-800 object-cover"
                    />
                  </div>
                )}
                {complaint.resolution_image_url && getAssetUrl(complaint.resolution_image_url) && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider block">Resolution Photo</span>
                    <img
                      src={getAssetUrl(complaint.resolution_image_url)!}
                      alt="Resolution verification"
                      className="max-h-56 rounded-2xl border border-emerald-500/30 object-cover"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Vertical Visual Timeline Stepper */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-teal-400" />
              <span>Resolution Audit Log Timeline</span>
            </h3>

            <div className="relative pl-6 space-y-8 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-800">
              {complaint.updates.map((update,i) => (
                <div key={update.id} style={{animationDelay: Math.min(i,8)*70+"ms"}} className="cr-step relative flex items-start gap-4 group">
                  <div className={`absolute -left-6 top-1 w-5 h-5 rounded-full border-2 bg-slate-900 flex items-center justify-center ${
                    update.new_status === 'resolved' ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400' :
                    update.new_status === 'escalated' ? 'border-rose-500 bg-rose-500/20 text-rose-400' :
                    update.new_status === 'in_progress' ? 'border-amber-500 bg-amber-500/20 text-amber-400' :
                    'border-teal-500 bg-teal-500/20 text-teal-400'
                  }`}>
                    <div className="w-1.5 h-1.5 rounded-full bg-current" />
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 w-full space-y-2">
                    <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-200 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-teal-400" />
                        {update.actor_name}
                      </span>
                      <span className="text-slate-500 font-mono">
                        {new Date(update.timestamp).toLocaleString()}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {update.message}
                    </p>

                    {update.image_url && getAssetUrl(update.image_url) && (
                      <div className="pt-2">
                        <span className="text-[11px] text-slate-400 font-semibold block mb-1">Attached Photo:</span>
                        <img src={getAssetUrl(update.image_url)!} alt="Resolution" className="max-h-40 rounded-xl border border-slate-800 object-cover" />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}

    </div>
  );
};
