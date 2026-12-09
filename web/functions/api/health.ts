import { Env, jsonResponse } from '../types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;

  const configured = {
    qdrantUrl: Boolean(env.QDRANT_URL?.trim()),
    qdrantApiKey: Boolean(env.QDRANT_API_KEY?.trim()),
    qdrantCollection: env.QDRANT_COLLECTION?.trim() || 'runner_faces',
    aiEmbedApiUrl: Boolean(env.AI_EMBED_API_URL?.trim()),
  };

  const ready =
    configured.qdrantUrl && configured.qdrantApiKey && configured.aiEmbedApiUrl;

  return jsonResponse({
    ok: true,
    ready,
    configured,
  });
};
