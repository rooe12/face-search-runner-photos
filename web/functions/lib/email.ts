import { Env } from '../types';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isEmailServiceConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim());
}

/**
 * Gửi email đặt lại mật khẩu qua Resend HTTP API (miễn phí 3.000 email/tháng, chạy 0đ trên Cloudflare Workers).
 */
export async function sendPasswordResetEmail(
  env: Env,
  params: {
    to: string;
    displayName: string;
    username: string;
    resetUrl: string;
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'Hệ thống chưa cấu hình RESEND_API_KEY để gửi email tự động.',
    };
  }

  const from = env.EMAIL_FROM?.trim() || 'RunROOE Admin <noreply@1a.com.vn>';
  const safeName = escapeHtml(params.displayName || params.username);
  const safeUser = escapeHtml(params.username);
  const safeUrl = escapeHtml(params.resetUrl);

  const html = `
<!DOCTYPE html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#F8F7F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111418;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #E8E6DF;border-radius:16px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#E94E24;">RunROOE • photo.1a.com.vn</p>
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:800;color:#111418;">Đặt lại mật khẩu tài khoản quản trị</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#5A6270;">
      Xin chào <strong>${safeName}</strong> (<code>@${safeUser}</code>),<br/>
      Chúng tôi vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn trên <strong>RunROOE Admin</strong>.
    </p>
    <p style="margin:0 0 20px;text-align:center;">
      <a href="${safeUrl}" style="display:inline-block;background:#E94E24;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:12px;">
        Đặt lại mật khẩu ngay
      </a>
    </p>
    <p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#5A6270;">
      Đường dẫn này chỉ có hiệu lực trong <strong>15 phút</strong> và chỉ sử dụng được <strong>1 lần duy nhất</strong>.
      Nếu nút bấm không hoạt động, bạn có thể sao chép link sau dán vào trình duyệt:
    </p>
    <p style="margin:0 0 16px;padding:10px 12px;background:#FAF9F6;border:1px solid #E8E6DF;border-radius:10px;font-size:11px;word-break:break-all;font-family:monospace;color:#111418;">
      ${safeUrl}
    </p>
    <p style="margin:0;font-size:12px;color:#8A92A0;">
      Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này — mật khẩu cũ của bạn vẫn an toàn.
    </p>
  </div>
</body>
</html>`.trim();

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: '[RunROOE] Đặt lại mật khẩu tài khoản quản trị',
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        error: `Gửi email thất bại (HTTP ${res.status}): ${errText.slice(0, 120)}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Lỗi kết nối dịch vụ gửi email.',
    };
  }
}
