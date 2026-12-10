export interface ApiErrorPayload {
  error?: string;
  code?: string;
}

/**
 * Helper gọi API dùng chung cho toàn bộ Frontend RunROOE:
 * tự đính kèm cookie phiên (`credentials: 'include'`), parse JSON an toàn
 * và chuẩn hóa thông báo lỗi từ `{ error, code }`.
 */
export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((init?.headers as Record<string, string> | undefined) || {}),
  };

  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & ApiErrorPayload;
  if (!res.ok) {
    throw new Error(data.error || `Yêu cầu thất bại (${res.status}).`);
  }
  return data;
}
