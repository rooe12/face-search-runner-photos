import { Env } from '../types';
import { getWebhookSecret } from './auth';
import { fetchWithTimeout, getPineconeConfig } from './pinecone';

export interface TriggerIndexParams {
  albumId: number;
  sourceId: number;
  albumName: string;
  sourceLabel: string;
  autoResolveName: boolean;
  autoResolveSourceLabel: boolean;
  enableBibOcr: boolean;
  driveFolderId: string;
  skipFileIds: string[];
  callbackUrl: string;
}

export type TriggerIndexResult =
  | { ok: true }
  | { ok: false; error: string };

const MODAL_TRIGGER_TIMEOUT_MS = 20_000;

/**
 * Gửi lệnh kích hoạt job quét nền tới Modal Indexer và cập nhật trạng thái lỗi vào D1 nếu thất bại.
 */
export async function triggerModalIndexSource(
  env: Env,
  modalWebhookUrl: string,
  params: TriggerIndexParams
): Promise<TriggerIndexResult> {
  const { host: pineconeHost, apiKey: pineconeApiKey } = getPineconeConfig(env);
  const webhookSecret = getWebhookSecret(env);

  try {
    const triggerRes = await fetchWithTimeout(
      modalWebhookUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Secret': webhookSecret,
        },
        body: JSON.stringify({
          album_id: params.albumId,
          source_id: params.sourceId,
          album_name: params.albumName,
          source_label: params.sourceLabel,
          auto_resolve_name: params.autoResolveName,
          auto_resolve_source_label: params.autoResolveSourceLabel,
          enable_bib_ocr: params.enableBibOcr,
          drive_folder_id: params.driveFolderId,
          skip_file_ids: params.skipFileIds,
          pinecone_host: pineconeHost,
          pinecone_api_key: pineconeApiKey,
          google_drive_api_key: env.GOOGLE_DRIVE_API_KEY?.trim() || '',
          callback_url: params.callbackUrl,
        }),
      },
      MODAL_TRIGGER_TIMEOUT_MS
    );

    if (!triggerRes.ok) {
      const errText = await triggerRes.text().catch(() => '');
      const msg = `Modal lỗi ${triggerRes.status}: ${errText.slice(0, 180)}`;
      await env.ADMIN_DB!.prepare(
        `UPDATE album_sources SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
      )
        .bind(msg, params.sourceId)
        .run();
      return { ok: false, error: msg };
    }

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi kết nối Modal Indexer.';
    await env.ADMIN_DB!.prepare(
      `UPDATE album_sources SET status = 'error', error_message = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(msg, params.sourceId)
      .run();
    return { ok: false, error: msg };
  }
}
