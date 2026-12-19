import axios from 'axios';
import type {
  User,
  Complaint,
  ComplaintAnalyzeResponse,
  AnalyticsSummary
} from '../types';
import {
  resolveApiBaseUrl,
  resolveAssetUrl,
  extractApiErrorMessage,
} from '../utils/apiHelpers';

// In production, fallback to relative '/api' or window.location.origin + '/api'
const getBaseUrl = () => {
  return resolveApiBaseUrl(
    import.meta.env.VITE_API_BASE_URL,
    typeof window !== 'undefined' ? window.location.origin : undefined
  );
};

export const getAssetUrl = (pathOrUrl?: string | null): string | null => {
  return resolveAssetUrl(pathOrUrl, getBaseUrl());
};

export const getApiErrorMessage = (err: unknown, fallback: string): string => {
  return extractApiErrorMessage(err, fallback);
};

const api = axios.create({
  baseURL: getBaseUrl(),
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('civic_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || '');
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');

    if (status === 401 && !isAuthAttempt && typeof window !== 'undefined') {
      localStorage.removeItem('civic_token');
      localStorage.removeItem('civic_user');
      window.dispatchEvent(new CustomEvent('civic:unauthorized'));
    }

    return Promise.reject(error);
  }
);

export const authService = {
  async register(data: any) {
    const res = await api.post('/auth/register', data);
    if (res.data.access_token) {
      localStorage.setItem('civic_token', res.data.access_token);
      localStorage.setItem('civic_user', JSON.stringify(res.data.user));
    }
    return res.data;
  },

  async login(email: string, password: string) {
    const res = await api.post('/auth/login', { email, password });
    if (res.data.access_token) {
      localStorage.setItem('civic_token', res.data.access_token);
      localStorage.setItem('civic_user', JSON.stringify(res.data.user));
    }
    return res.data;
  },

  async getMe(): Promise<User> {
    const res = await api.get('/auth/me');
    return res.data;
  },

  logout() {
    localStorage.removeItem('civic_token');
    localStorage.removeItem('civic_user');
  }
};

export const complaintService = {
  async uploadPhoto(file: File): Promise<string> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/complaints/upload-photo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return res.data.image_url;
  },

  async analyze(data: {
    description: string;
    ward?: string;
    location_lat?: number;
    location_lng?: number;
    location_address?: string;
    image_url?: string;
  }): Promise<ComplaintAnalyzeResponse> {
    const res = await api.post('/complaints/analyze', data);
    return res.data;
  },

  async submit(data: {
    description: string;
    category: string;
    department_id: number;
    priority: string;
    ward: string;
    location_lat?: number;
    location_lng?: number;
    location_address?: string;
    image_url?: string;
    ai_justification?: string;
    photo_analysis?: string;
    link_as_duplicate_id?: number;
  }): Promise<Complaint> {
    const res = await api.post('/complaints/submit', data);
    return res.data;
  },

  async track(trackingId: string, trackingToken?: string): Promise<Complaint> {
    const headers = trackingToken ? { 'X-Tracking-Token': trackingToken } : undefined;
    const res = await api.get(`/complaints/track/${encodeURIComponent(trackingId.trim())}`, {
      headers,
    });
    return res.data;
  }
};

export const staffService = {
  async getComplaints(params?: {
    department_id?: number;
    ward?: string;
    status?: string;
    priority?: string;
    sort_by?: string;
  }): Promise<Complaint[]> {
    const res = await api.get('/staff/complaints', { params });
    return res.data;
  },

  async updateStatus(
    id: number,
    data: { status: string; message: string; resolution_image_url?: string }
  ): Promise<Complaint> {
    const res = await api.patch(`/staff/complaints/${id}/status`, data);
    return res.data;
  },

  async uploadResolutionPhoto(file: File): Promise<string> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post('/staff/upload-resolution-photo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return res.data.resolution_image_url;
  }
};

export const analyticsService = {
  async getSummary(): Promise<AnalyticsSummary> {
    const res = await api.get('/analytics/summary');
    return res.data;
  }
};
