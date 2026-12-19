export const ALLOWED_NEXT_STATUSES: Record<string, Array<{ value: string; label: string }>> = {
  new: [
    { value: 'new', label: 'New (Keep Current)' },
    { value: 'assigned', label: 'Assigned' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'resolved', label: 'Resolved' },
    { value: 'escalated', label: 'Escalated' },
  ],
  assigned: [
    { value: 'assigned', label: 'Assigned (Keep Current)' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'resolved', label: 'Resolved' },
    { value: 'escalated', label: 'Escalated' },
  ],
  in_progress: [
    { value: 'in_progress', label: 'In Progress (Keep Current)' },
    { value: 'assigned', label: 'Assigned' },
    { value: 'resolved', label: 'Resolved' },
    { value: 'escalated', label: 'Escalated' },
  ],
  escalated: [
    { value: 'escalated', label: 'Escalated (Keep Current)' },
    { value: 'assigned', label: 'Assigned' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'resolved', label: 'Resolved' },
  ],
  resolved: [{ value: 'resolved', label: 'Resolved (Closed)' }],
};

export function resolveApiBaseUrl(
  envBaseUrl?: string,
  windowOrigin?: string
): string {
  if (envBaseUrl && envBaseUrl.trim()) {
    return envBaseUrl.trim().replace(/\/+$/, '');
  }
  if (windowOrigin) {
    return `${windowOrigin.replace(/\/+$/, '')}/api`;
  }
  return 'http://localhost:8000/api';
}

export function resolveAssetUrl(
  pathOrUrl: string | null | undefined,
  apiBaseUrl: string
): string | null {
  if (!pathOrUrl) return null;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const serverOrigin = apiBaseUrl.replace(/\/api\/?$/, '');
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${serverOrigin}${normalizedPath}`;
}

export function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const responseData = (err as { response?: { data?: { detail?: unknown; error?: unknown } } })
      .response?.data;
    if (typeof responseData?.detail === 'string' && responseData.detail.trim()) {
      return responseData.detail;
    }
    if (typeof responseData?.error === 'string' && responseData.error.trim()) {
      return responseData.error;
    }
  }
  return fallback;
}
