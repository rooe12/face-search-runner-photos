import { Env, jsonResponse, normalizeBaseUrl } from '../types';

function resolveHealthEndpoint(rawUrl: string): string {
  const cleaned = normalizeBaseUrl(rawUrl);
  if (cleaned.endsWith('/embed')) {
    return `${cleaned.slice(0, -'/embed'.length)}/health`;
  }
  if (cleaned.endsWith('/health')) {
    return cleaned;
  }
  return `${cleaned}/health`;
}

/**
 * GET /api/warmup
 * Gửi ping siêu nhẹ đánh thức dịch vụ AI Modal.com từ chế độ ngủ (scale-to-zero)
 * ngay khi VĐV vừa mở trang hoặc chọn ảnh, giúp giảm thời gian chờ tìm ảnh thực tế.
 * Có Cache-Control 30 giây ở Edge để tránh gọi lặp lại quá dày.
 */
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const aiUrl = env.AI_EMBED_API_URL?.trim();
  if (!aiUrl) {
    return jsonResponse({ ok: true, warmed: false }, 200, {
      'Cache-Control': 'public, max-age=30',
    });
  }

  const endpoint = resolveHealthEndpoint(aiUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  let warmed = false;

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
    });
    warmed = res.ok;
  } catch {
    // Modal đang khởi động lạnh — bản thân request đã kích hoạt warm-up container
    warmed = false;
  } finally {
    clearTimeout(timeoutId);
  }

  return jsonResponse({ ok: true, warmed }, 200, {
    'Cache-Control': 'public, max-age=30',
  });
};
