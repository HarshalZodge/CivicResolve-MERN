import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { staffService, getApiErrorMessage } from '../services/api';
import { ALLOWED_NEXT_STATUSES } from '../utils/apiHelpers';
import type { Complaint } from '../types';
import {
  LayoutDashboard,
  Filter,
  Columns,
  List as ListIcon,
  Clock,
  MapPin,
  X
} from 'lucide-react';

const WARDS = ['All Wards', 'Ward 1 (Central)', 'Ward 2 (North)', 'Ward 3 (East)', 'Ward 4 (South)', 'Ward 5 (West)'];

export const StaffDashboard: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter] = useState('all');
  const [wardFilter, setWardFilter] = useState('All Wards');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority');

  // Selected complaint modal
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [newStatus, setNewStatus] = useState('in_progress');
  const [updateNote, setUpdateNote] = useState('');
  const [uploadedResUrl, setUploadedResUrl] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmittingUpdate, setIsSubmittingUpdate] = useState(false);

  const openComplaintModal = (complaint: Complaint) => {
    setSelectedComplaint(complaint);
    setNewStatus(complaint.status);
    setUpdateNote('');
    setUploadedResUrl(null);
    setModalError(null);
  };

  const closeComplaintModal = () => {
    setSelectedComplaint(null);
    setUpdateNote('');
    setUploadedResUrl(null);
    setModalError(null);
  };

  const isAuthorizedStaff = user?.role === 'staff' || user?.role === 'admin';

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await staffService.getComplaints({
        ward: wardFilter !== 'All Wards' ? wardFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        priority: priorityFilter !== 'all' ? priorityFilter : undefined,
        sort_by: sortBy
      });
      setComplaints(data);
    } catch (err: any) {
      setError(getApiErrorMessage(err, 'Failed to load staff complaints.'));
    } finally {
      setLoading(false);
    }
  }, [wardFilter, statusFilter, priorityFilter, sortBy]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/login');
      return;
    }
    if (!isAuthorizedStaff) return;
    loadComplaints();
  }, [authLoading, user, isAuthorizedStaff, navigate, loadComplaints]);

  const handleResolutionPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setModalError(null);
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        setModalError('Resolution photo exceeds 5MB limit.');
        return;
      }
      if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
        setModalError('Only JPG and PNG format images are allowed.');
        return;
      }
      try {
        const url = await staffService.uploadResolutionPhoto(file);
        setUploadedResUrl(url);
      } catch (err: any) {
        setUploadedResUrl(null);
        setModalError(getApiErrorMessage(err, 'Photo upload failed.'));
      }
    }
  };

  const handleUpdateStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint) return;

    setModalError(null);
    setIsSubmittingUpdate(true);
    try {
      const updated = await staffService.updateStatus(selectedComplaint.id, {
        status: newStatus,
        message: updateNote,
        resolution_image_url: uploadedResUrl || undefined
      });

      setComplaints(prev => prev.map(c => c.id === updated.id ? updated : c));
      closeComplaintModal();
    } catch (err: any) {
      setModalError(getApiErrorMessage(err, 'Failed to update status.'));
    } finally {
      setIsSubmittingUpdate(false);
    }
  };

  const getPriorityBadge = (p: string) => {
    switch (p) {
      case 'critical':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-500/20 text-rose-400 border border-rose-500/30">CRITICAL</span>;
      case 'high':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">HIGH</span>;
      case 'medium':
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-sky-500/20 text-sky-400 border border-sky-500/30">MEDIUM</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-400">LOW</span>;
    }
  };

  // Group complaints by status for Kanban Board
  const kanbanColumns = [
    { id: 'new', title: 'New complaints', color: 'border-sky-500 text-sky-400 bg-sky-500/10' },
    { id: 'assigned', title: 'Assigned', color: 'border-indigo-500 text-indigo-400 bg-indigo-500/10' },
    { id: 'in_progress', title: 'In Progress', color: 'border-amber-500 text-amber-400 bg-amber-500/10' },
    { id: 'resolved', title: 'Resolved', color: 'border-emerald-500 text-emerald-400 bg-emerald-500/10' },
    { id: 'escalated', title: 'Escalated', color: 'border-rose-500 text-rose-400 bg-rose-500/10' }
  ];

  if (authLoading) {
    return (
      <div className="max-w-7xl mx-auto py-16 text-center text-slate-400">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        Verifying Staff Access...
      </div>
    );
  }

  if (user && !isAuthorizedStaff) {
    return (
      <div className="max-w-2xl mx-auto py-16 px-4">
        <div className="bg-slate-900 border border-rose-500/40 rounded-3xl p-8 text-center space-y-4 shadow-2xl">
          <h2 className="text-xl font-bold text-white">Staff or Administrator Access Required</h2>
          <p className="text-xs text-slate-400">
            Your account ({user.email}) has role <strong className="text-teal-400 uppercase">{user.role}</strong>. Please sign in with a municipal staff or administrator account to manage grievances.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              onClick={() => navigate('/report')}
              className="px-5 py-2.5 bg-teal-600 hover:bg-teal-500 text-slate-950 font-bold text-xs rounded-xl transition-colors"
            >
              Report an Issue
            </button>
            <button
              onClick={() => navigate('/login')}
              className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs rounded-xl transition-colors"
            >
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cr-board max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <LayoutDashboard className="w-6 h-6 text-amber-400" />
            <h1 className="text-2xl font-bold text-white">Department Staff Portal</h1>
            <span className="px-2.5 py-0.5 text-xs font-extrabold bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-full">
              {user?.role.toUpperCase()}
            </span>
          </div>
          <p className="text-xs text-slate-400">Manage assigned grievances, monitor SLA deadlines, and upload field resolution evidence.</p>
        </div>

        {/* View Mode Toggle */}
        <div className="flex items-center gap-2 bg-slate-950 p-1.5 rounded-2xl border border-slate-800 self-start md:self-auto">
          <button
            onClick={() => setViewMode('kanban')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'kanban' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Columns className="w-3.5 h-3.5" />
            <span>Kanban Board</span>
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'list' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListIcon className="w-3.5 h-3.5" />
            <span>Table View</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
            <Filter className="w-4 h-4 text-teal-400" />
            <span>Filters:</span>
          </div>

          <select
            value={wardFilter}
            onChange={(e) => setWardFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-teal-500"
          >
            {WARDS.map(w => <option key={w} value={w}>{w}</option>)}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-teal-500"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-400 font-semibold">Sort By:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-teal-500"
          >
            <option value="priority">Priority & SLA Urgency</option>
            <option value="sla_deadline">SLA Deadline (Earliest)</option>
            <option value="created_at">Date Lapsed (Newest)</option>
          </select>
        </div>
      </div>

      <div className="cr-stats" aria-label="Filtered complaints">
 <div><small>In view</small><b>{complaints.length}</b></div>
 <div><small>Resolved</small><b>{complaints.filter(c=>c.status==='resolved').length}</b></div>
 <div><small>In progress</small><b>{complaints.filter(c=>c.status==='in_progress').length}</b></div>
 <div><small>Escalated</small><b>{complaints.filter(c=>c.status==='escalated').length}</b></div></div>{/* KANBAN BOARD VIEW */}
      {error && (
        <div className="p-4 bg-rose-950/60 border border-rose-500/40 rounded-2xl text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={loadComplaints}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {loading && (
        <div className="text-center py-8 text-xs text-slate-400">
          Loading assigned complaints...
        </div>
      )}

      {!loading && viewMode === 'kanban' && (
        <div className="cr-columns">
          {kanbanColumns.map(col => {
            const colComplaints = complaints.filter(c => c.status === col.id);
            return (
              <div key={col.id} className="bg-slate-900/90 border border-slate-800 rounded-3xl p-4 flex flex-col space-y-3 min-w-[250px]">
                <div className={`p-3 rounded-2xl border ${col.color} flex items-center justify-between font-bold text-xs`}>
                  <span>{col.title}</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-950/60 text-white font-mono text-[11px]">
                    {colComplaints.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1 overflow-y-auto max-h-[70vh] pr-1">
                  {colComplaints.map(complaint => (
                    <div
                      key={complaint.id} tabIndex={0} role="button" onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click()}}}
                      onClick={() => openComplaintModal(complaint)}
                      className="bg-slate-950 border border-slate-800 hover:border-teal-500/50 rounded-2xl p-4 space-y-3 cursor-pointer transition-all hover:scale-[1.01] shadow-lg"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-teal-400">#{complaint.tracking_id}</span>
                        {getPriorityBadge(complaint.priority)}
                      </div>

                      <h4 className="text-xs font-bold text-white line-clamp-2">{complaint.title}</h4>

                      <div className="text-[11px] text-slate-400 space-y-1">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-sky-400" />
                          <span className="truncate">{complaint.ward}</span>
                        </div>
                        <div className="flex items-center gap-1 font-mono text-[10px] text-slate-500">
                          <Clock className="w-3 h-3 text-indigo-400" />
                          <span>SLA: {new Date(complaint.sla_deadline).toLocaleDateString()}</span>
                        </div>
                      </div>

                      {complaint.report_count > 1 && (
                        <div className="px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-400 font-semibold">
                          🔥 {complaint.report_count} Co-Reporters Linked
                        </div>
                      )}
                    </div>
                  ))}

                  {colComplaints.length === 0 && (
                    <div className="text-center py-8 text-slate-600 text-xs font-medium">
                      No complaints in column
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TABLE VIEW */}
      {!loading && viewMode === 'list' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
          {complaints.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No complaints match the selected filters.
            </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800">
                <tr>
                  <th className="p-4">Tracking ID</th>
                  <th className="p-4">Title & Category</th>
                  <th className="p-4">Ward</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Priority</th>
                  <th className="p-4">SLA Deadline</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {complaints.map(c => (
                  <tr key={c.id} className="hover:bg-slate-800/50 transition-colors">
                    <td className="p-4 font-mono font-bold text-teal-400">#{c.tracking_id}</td>
                    <td className="p-4 max-w-xs">
                      <div className="font-bold text-white">{c.title}</div>
                      <div className="text-[11px] text-slate-500 capitalize">{c.category}</div>
                    </td>
                    <td className="p-4">{c.ward}</td>
                    <td className="p-4 uppercase font-semibold text-[11px]">{c.status}</td>
                    <td className="p-4">{getPriorityBadge(c.priority)}</td>
                    <td className="p-4 font-mono">{new Date(c.sla_deadline).toLocaleString()}</td>
                    <td className="p-4 text-right">
                      <button
                        onClick={() => openComplaintModal(c)}
                        className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-400 border border-amber-500/30 rounded-xl font-bold transition-colors"
                      >
                        Update Status
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {/* STATUS UPDATE ACTION MODAL */}
      {selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full p-6 sm:p-8 space-y-6 shadow-2xl overflow-y-auto max-h-[90vh]">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <span className="text-xs text-slate-400 font-mono font-bold">#{selectedComplaint.tracking_id}</span>
                <h3 className="text-lg font-bold text-white">{selectedComplaint.title}</h3>
              </div>
              <button
                onClick={closeComplaintModal}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-300">
                {modalError}
              </div>
            )}

            <form onSubmit={handleUpdateStatusSubmit} className="space-y-4">
              
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                  Update Status Stage
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-teal-500"
                >
                  {(ALLOWED_NEXT_STATUSES[selectedComplaint.status] || []).map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                  Staff Response & Resolution Notes
                </label>
                <textarea
                  rows={3}
                  value={updateNote}
                  onChange={(e) => setUpdateNote(e.target.value)}
                  placeholder="Describe field crew actions taken or resolution inspection results..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500"
                />
              </div>

              {/* Photo Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                  Attach Resolution Photo (Optional, Max 5MB JPG/PNG)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/jpg"
                  onChange={handleResolutionPhotoUpload}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2 text-xs text-slate-300"
                />
                {uploadedResUrl && (
                  <p className="text-xs text-emerald-400 mt-1">✓ Photo uploaded: {uploadedResUrl}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={closeComplaintModal}
                  className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-xs font-semibold hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingUpdate}
                  className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg transition-colors"
                >
                  {isSubmittingUpdate ? 'Saving...' : 'Confirm Status Update'}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

    </div>
  );
};
