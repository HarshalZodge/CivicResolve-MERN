import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { staffService } from '../services/api';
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
  const { user } = useAuth();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [complaints, setComplaints] = useState<Complaint[]>([]);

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
  const [isSubmittingUpdate, setIsSubmittingUpdate] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    loadComplaints();
  }, [user, statusFilter, wardFilter, priorityFilter, sortBy]);

  const loadComplaints = async () => {
    try {
      const data = await staffService.getComplaints({
        ward: wardFilter !== 'All Wards' ? wardFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        priority: priorityFilter !== 'all' ? priorityFilter : undefined,
        sort_by: sortBy
      });
      setComplaints(data);
    } catch (err) {
      console.error('Failed to load staff complaints:', err);
    }
  };

  const handleResolutionPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        alert('Resolution photo exceeds 5MB limit.');
        return;
      }
      try {
        const url = await staffService.uploadResolutionPhoto(file);
        setUploadedResUrl(url);
      } catch {
        alert('Photo upload failed.');
      }
    }
  };

  const handleUpdateStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint) return;

    setIsSubmittingUpdate(true);
    try {
      const updated = await staffService.updateStatus(selectedComplaint.id, {
        status: newStatus,
        message: updateNote,
        resolution_image_url: uploadedResUrl || undefined
      });

      setComplaints(prev => prev.map(c => c.id === updated.id ? updated : c));
      setSelectedComplaint(null);
      setUpdateNote('');
      setUploadedResUrl(null);
    } catch (err: any) {
      alert(err.response?.data?.detail || 'Failed to update status.');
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
    { id: 'new', title: 'New Lodge', color: 'border-sky-500 text-sky-400 bg-sky-500/10' },
    { id: 'assigned', title: 'Assigned', color: 'border-indigo-500 text-indigo-400 bg-indigo-500/10' },
    { id: 'in_progress', title: 'In Progress', color: 'border-amber-500 text-amber-400 bg-amber-500/10' },
    { id: 'resolved', title: 'Resolved', color: 'border-emerald-500 text-emerald-400 bg-emerald-500/10' },
    { id: 'escalated', title: 'Escalated (SLA Overdue)', color: 'border-rose-500 text-rose-400 bg-rose-500/10' }
  ];

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-6">
      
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

      {/* KANBAN BOARD VIEW */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 overflow-x-auto pb-6">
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
                      key={complaint.id}
                      onClick={() => {
                        setSelectedComplaint(complaint);
                        setNewStatus(complaint.status);
                      }}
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
      {viewMode === 'list' && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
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
                        onClick={() => {
                          setSelectedComplaint(c);
                          setNewStatus(c.status);
                        }}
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
                onClick={() => setSelectedComplaint(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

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
                  <option value="new">New</option>
                  <option value="assigned">Assigned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="escalated">Escalated</option>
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
                  onClick={() => setSelectedComplaint(null)}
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
