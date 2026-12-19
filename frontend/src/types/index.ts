export interface User {
  id: number;
  email: string;
  name: string;
  role: 'citizen' | 'staff' | 'admin';
  ward?: string;
  department_id?: number;
  created_at: string;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  contact_email: string;
  sla_hours_by_category: Record<string, number>;
}

export interface ComplaintUpdate {
  id: number;
  actor_name: string;
  actor_role: string;
  old_status?: string;
  new_status: string;
  message: string;
  image_url?: string;
  timestamp: string;
}

export interface Complaint {
  id: number;
  tracking_id: string;
  tracking_token?: string;
  user_id?: number;
  title: string;
  description: string;
  category: string;
  department_id: number;
  department_name?: string;
  ward: string;
  location_lat?: number;
  location_lng?: number;
  location_address?: string;
  image_url?: string;
  resolution_image_url?: string;
  status: 'new' | 'assigned' | 'in_progress' | 'resolved' | 'escalated';
  priority: 'low' | 'medium' | 'high' | 'critical';
  report_count: number;
  sla_deadline: string;
  ai_justification?: string;
  photo_analysis?: string;
  created_at: string;
  updated_at: string;
  updates: ComplaintUpdate[];
}

export interface ComplaintAnalyzeResponse {
  predicted_category: string;
  predicted_department_id: number;
  predicted_department_name: string;
  predicted_priority: 'low' | 'medium' | 'high' | 'critical';
  extracted_location?: string;
  photo_analysis_summary?: string;
  ai_justification: string;
  is_duplicate: boolean;
  existing_complaint_id?: number;
  existing_tracking_id?: string;
  similarity_score?: number;
}

export interface AnalyticsSummary {
  total_complaints: number;
  resolved_count: number;
  in_progress_count: number;
  escalated_count: number;
  new_count: number;
  sla_breach_rate: number;
  avg_resolution_hours: number;
  by_category: Record<string, number>;
  by_ward: Record<string, number>;
  by_department: Record<string, number>;
  by_status: Record<string, number>;
}
