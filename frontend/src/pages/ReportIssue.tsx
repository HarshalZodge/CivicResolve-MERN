import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { complaintService, getApiErrorMessage } from '../services/api';
import type { ComplaintAnalyzeResponse, Complaint } from '../types';
import { useI18n } from '../context/i18nContext';
import {
  Sparkles,
  MapPin,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  FileText,
  Copy,
  Check
} from 'lucide-react';

const WARDS = [
  'Ward 1 (Central)',
  'Ward 2 (North)',
  'Ward 3 (East)',
  'Ward 4 (South)',
  'Ward 5 (West)'
];

const CATEGORIES = [
  { value: 'pothole', label: 'Pothole / Road Damage', deptId: 1, deptName: 'Roads & Infrastructure Department' },
  { value: 'garbage', label: 'Waste & Garbage Spill', deptId: 2, deptName: 'Waste Management Department' },
  { value: 'water', label: 'Water Leakage / Pipe Burst', deptId: 3, deptName: 'Water & Sanitation Department' },
  { value: 'electricity', label: 'Electrical Hazard / Outage', deptId: 4, deptName: 'Electrical & Power Department' },
  { value: 'sanitation', label: 'Drainage & Sewage Sanitation', deptId: 5, deptName: 'Health & Public Hygiene Department' },
  { value: 'streetlight', label: 'Streetlight Blackout', deptId: 4, deptName: 'Electrical & Power Department' },
  { value: 'other', label: 'Other Civic Infrastructure', deptId: 1, deptName: 'Roads & Infrastructure Department' }
];

export const ReportIssue: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();

  const [step, setStep] = useState<number>(1);
  const [description, setDescription] = useState('');
  const [ward, setWard] = useState('Ward 1 (Central)');
  const [locationAddress, setLocationAddress] = useState('');
  const [locationLat, setLocationLat] = useState<number | undefined>(undefined);
  const [locationLng, setLocationLng] = useState<number | undefined>(undefined);

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<ComplaintAnalyzeResponse | null>(null);

  // Manual override options
  const [overrideCategory, setOverrideCategory] = useState<string>('');
  const [overrideDeptId, setOverrideDeptId] = useState<number>(1);
  const [overridePriority, setOverridePriority] = useState<string>('medium');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submittedComplaint, setSubmittedComplaint] = useState<Complaint | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  // Geolocation trigger
  const handleDetectLocation = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocationLat(pos.coords.latitude);
          setLocationLng(pos.coords.longitude);
          setLocationAddress(`GPS: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`);
        },
        () => {
          alert('Could not access browser location. Please enter address manually.');
        }
      );
    }
  };

  // Photo Select & Validation
  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        setUploadError('File size exceeds 5MB limit. Please upload a smaller image.');
        return;
      }
      if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
        setUploadError('Only JPG and PNG format images are allowed.');
        return;
      }
      setPhotoPreview(URL.createObjectURL(file));

      try {
        const url = await complaintService.uploadPhoto(file);
        setUploadedImageUrl(url);
      } catch (err: any) {
        setUploadedImageUrl(null);
        setUploadError(getApiErrorMessage(err, 'Failed to upload photo.'));
      }
    }
  };

  // Run Gemini AI Analysis
  const handleRunAiAnalysis = async () => {
    setActionError(null);
    if (!description.trim() || description.length < 10) {
      setActionError('Please provide a detailed description (at least 10 characters).');
      return;
    }

    setIsAnalyzing(true);
    try {
      const result = await complaintService.analyze({
        description,
        ward,
        location_lat: locationLat,
        location_lng: locationLng,
        location_address: locationAddress,
        image_url: uploadedImageUrl || undefined
      });

      setAnalysisResult(result);
      setOverrideCategory(result.predicted_category);
      setOverrideDeptId(result.predicted_department_id);
      setOverridePriority(result.predicted_priority);
      setStep(3);
    } catch (err: any) {
      setActionError(getApiErrorMessage(err, 'AI analysis failed. Please try again.'));
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Final Submit or Co-Reporter merge
  const handleFinalSubmit = async (linkAsDuplicate = false) => {
    setActionError(null);
    setIsSubmitting(true);
    try {
      const res = await complaintService.submit({
        description,
        category: overrideCategory,
        department_id: overrideDeptId,
        priority: overridePriority,
        ward,
        location_lat: locationLat,
        location_lng: locationLng,
        location_address: locationAddress,
        image_url: uploadedImageUrl || undefined,
        ai_justification: analysisResult?.ai_justification,
        photo_analysis: analysisResult?.photo_analysis_summary,
        link_as_duplicate_id: linkAsDuplicate ? analysisResult?.existing_complaint_id : undefined
      });

      setSubmittedComplaint(res);
      setStep(4);
    } catch (err: any) {
      setActionError(getApiErrorMessage(err, 'Submission failed.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyTrackingId = () => {
    if (submittedComplaint) {
      navigator.clipboard.writeText(submittedComplaint.tracking_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6">
      
      {/* Wizard Progress Stepper */}
      <div className="mb-8">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-3">
          <span className={step >= 1 ? 'text-teal-400 font-bold' : ''}>{t('step_description')}</span>
          <span className={step >= 2 ? 'text-teal-400 font-bold' : ''}>{t('step_location')}</span>
          <span className={step >= 3 ? 'text-teal-400 font-bold' : ''}>{t('step_ai_reveal')}</span>
          <span className={step >= 4 ? 'text-teal-400 font-bold' : ''}>{t('step_confirm')}</span>
        </div>
        <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden flex">
          <div className={`h-full bg-teal-500 transition-all duration-300 ${
            step === 1 ? 'w-1/4' : step === 2 ? 'w-2/4' : step === 3 ? 'w-3/4' : 'w-full'
          }`} />
        </div>
      </div>

      {/* STEP 1: Description & Ward */}
      {step === 1 && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Describe the Civic Grievance</h2>
              <p className="text-xs text-slate-400">Describe what is broken, where it is located, and how long it has been present.</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                Detailed Description *
              </label>
              <textarea
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Example: Huge deep pothole on Main Street near central metro entrance. Car tires are getting damaged and traffic is swerving dangerously."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-4 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                City Ward / Zone *
              </label>
              <select
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-sm text-white focus:outline-none focus:border-teal-500"
              >
                {WARDS.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
            </div>
          </div>

          {actionError && (
            <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-300">
              {actionError}
            </div>
          )}

          <div className="flex justify-end pt-4 border-t border-slate-800">
            <button
              onClick={() => {
                if (description.trim().length < 10) {
                  setActionError('Please enter at least 10 characters for the description.');
                  return;
                }
                setActionError(null);
                setStep(2);
              }}
              className="px-6 py-3 bg-teal-600 hover:bg-teal-500 text-slate-950 font-bold rounded-xl text-sm transition-colors flex items-center gap-2"
            >
              <span>Next: Location & Photo</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Location & Photo Upload */}
      {step === 2 && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Location & Photo Evidence</h2>
                <p className="text-xs text-slate-400">Optional: Add precise location and photo to help AI score severity.</p>
              </div>
            </div>
            <button
              onClick={() => setStep(1)}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          </div>

          {/* Location details */}
          <div className="space-y-3 bg-slate-950 border border-slate-800 p-4 rounded-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Street Address / Landmark</span>
              <button
                onClick={handleDetectLocation}
                type="button"
                className="text-xs text-sky-400 hover:underline flex items-center gap-1"
              >
                <MapPin className="w-3.5 h-3.5" /> Auto-Detect GPS
              </button>
            </div>
            <input
              type="text"
              value={locationAddress}
              onChange={(e) => setLocationAddress(e.target.value)}
              placeholder="e.g. 742 Main Street, near Bus Stand"
              className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Photo upload with validation */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Upload Photo Evidence (JPG/PNG, Max 5MB)
            </label>
            <div className="border-2 border-dashed border-slate-800 hover:border-teal-500/50 rounded-2xl p-6 text-center bg-slate-950 transition-colors">
              {photoPreview ? (
                <div className="space-y-3">
                  <img src={photoPreview} alt="Preview" className="max-h-48 mx-auto rounded-xl border border-slate-800 object-cover" />
                  <button
                    onClick={() => {
                      setPhotoPreview(null);
                      setUploadedImageUrl(null);
                    }}
                    className="text-xs text-rose-400 hover:underline"
                  >
                    Remove Photo
                  </button>
                </div>
              ) : (
                <label className="cursor-pointer space-y-2 block">
                  <Upload className="w-8 h-8 text-teal-400 mx-auto" />
                  <div className="text-xs text-slate-300 font-medium">Click to select photo or drag and drop</div>
                  <div className="text-[11px] text-slate-500">Supports JPG, PNG up to 5MB</div>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/jpg"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                </label>
              )}
            </div>
            {uploadError && (
              <div className="text-xs text-rose-400 flex items-center gap-1.5 mt-1">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          {actionError && (
            <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-300">
              {actionError}
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <button
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-sm hover:bg-slate-800"
            >
              Back
            </button>
            <button
              onClick={handleRunAiAnalysis}
              disabled={isAnalyzing}
              className="px-6 py-3 bg-gradient-to-r from-teal-500 to-sky-500 text-slate-950 font-bold rounded-xl text-sm transition-all shadow-lg shadow-teal-500/20 flex items-center gap-2 disabled:opacity-50"
            >
              {isAnalyzing ? (
                <>
                  <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  <span>Analyzing with Gemini AI...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Analyze Report with Gemini</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: AI Reveal & Manual Override */}
      {step === 3 && analysisResult && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
          
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/20 text-teal-400 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">{t('ai_detected')}</h2>
              <p className="text-xs text-slate-400">Gemini 2.0 has classified your grievance and assigned department routing.</p>
            </div>
          </div>

          {/* AI Justification Box */}
          <div className="bg-gradient-to-r from-teal-950/40 via-slate-900 to-sky-950/40 border border-teal-500/30 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-teal-400 font-bold uppercase tracking-wider">
              <span>{t('justification')}</span>
              <span>Gemini 2.0 Engine</span>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed font-medium">
              "{analysisResult.ai_justification}"
            </p>
            {analysisResult.photo_analysis_summary && (
              <div className="text-xs text-slate-400 border-t border-slate-800/80 pt-2 mt-2">
                <span className="font-semibold text-slate-300">Photo Vision Analysis: </span>
                {analysisResult.photo_analysis_summary}
              </div>
            )}
          </div>

          {/* Duplicate Warning Box */}
          {analysisResult.is_duplicate && (
            <div className="bg-amber-950/60 border border-amber-500/40 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>{t('duplicate_warning')}</span>
              </div>
              <p className="text-xs text-amber-200">
                {t('co_reporter_msg')} Existing tracking ID: <strong className="text-white">#{analysisResult.existing_tracking_id}</strong> (Similarity match: {(analysisResult.similarity_score! * 100).toFixed(0)}%).
              </p>
              <div className="pt-2 flex gap-3">
                <button
                  onClick={() => handleFinalSubmit(true)}
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition-colors"
                >
                  Join as Co-Reporter (# {analysisResult.existing_tracking_id})
                </button>
              </div>
            </div>
          )}

          {/* Editable Classification Fields (Manual Override) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Category (Override)
              </label>
              <select
                value={overrideCategory}
                onChange={(e) => {
                  setOverrideCategory(e.target.value);
                  const matched = CATEGORIES.find(c => c.value === e.target.value);
                  if (matched) setOverrideDeptId(matched.deptId);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-teal-500"
              >
                {CATEGORIES.map(c => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Department
              </label>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-semibold text-teal-300">
                {CATEGORIES.find(c => c.value === overrideCategory)?.deptName || analysisResult.predicted_department_name}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Priority Score
              </label>
              <select
                value={overridePriority}
                onChange={(e) => setOverridePriority(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white uppercase focus:outline-none focus:border-teal-500"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          {actionError && (
            <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-300">
              {actionError}
            </div>
          )}

          <div className="flex items-center justify-between pt-6 border-t border-slate-800">
            <button
              onClick={() => setStep(2)}
              className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-300 text-sm hover:bg-slate-800"
            >
              Back
            </button>
            <button
              onClick={() => handleFinalSubmit(false)}
              disabled={isSubmitting}
              className="px-6 py-3 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold rounded-xl text-sm transition-all shadow-lg shadow-teal-500/25 flex items-center gap-2 disabled:opacity-50"
            >
              {isSubmitting ? (
                <span>Lodging Grievance...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('submit_btn')}</span>
                </>
              )}
            </button>
          </div>

        </div>
      )}

      {/* STEP 4: Final Confirmation */}
      {step === 4 && submittedComplaint && (
        <div className="bg-slate-900 border border-teal-500/40 rounded-3xl p-8 text-center space-y-6 shadow-2xl animate-fade-in">
          
          <div className="w-16 h-16 rounded-full bg-teal-500/20 text-teal-400 mx-auto flex items-center justify-center border border-teal-500/30">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-black text-white">Grievance Successfully Registered!</h2>
            <p className="text-sm text-slate-300">Your complaint has been assigned and SLA deadline tracking is active.</p>
          </div>

          {/* Tracking ID Box */}
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-6 max-w-md mx-auto space-y-3">
            <span className="text-xs text-slate-400 uppercase tracking-widest font-semibold">{t('tracking_id_lbl')}</span>
            <div className="text-3xl font-mono font-black text-teal-400 tracking-wider">
              {submittedComplaint.tracking_id}
            </div>
            <button
              onClick={copyTrackingId}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied to Clipboard!' : 'Copy Tracking Number'}
            </button>
          </div>

          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <button
              onClick={() =>
                navigate(`/track?id=${encodeURIComponent(submittedComplaint.tracking_id)}`, {
                  state: submittedComplaint.tracking_token
                    ? { trackingToken: submittedComplaint.tracking_token }
                    : undefined,
                })
              }
              className="px-6 py-3 bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm rounded-xl transition-colors"
            >
              View Live Timeline & SLA Countdown
            </button>
            <button
              onClick={() => {
                setStep(1);
                setDescription('');
                setLocationAddress('');
                setLocationLat(undefined);
                setLocationLng(undefined);
                setPhotoPreview(null);
                setUploadedImageUrl(null);
                setUploadError(null);
                setActionError(null);
                setAnalysisResult(null);
                setSubmittedComplaint(null);
              }}
              className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-sm rounded-xl transition-colors"
            >
              Report Another Issue
            </button>
          </div>

        </div>
      )}

    </div>
  );
};
