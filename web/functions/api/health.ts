import { Env, jsonResponse } from '../types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;

  const configured = {
    pineconeIndexHost: Boolean(env.PINECONE_INDEX_HOST?.trim()),
    pineconeApiKey: Boolean(env.PINECONE_API_KEY?.trim()),
    aiEmbedApiUrl: Boolean(env.AI_EMBED_API_URL?.trim()),
  };

  const ready =
    configured.pineconeIndexHost &&
    configured.pineconeApiKey &&
    configured.aiEmbedApiUrl;

  return jsonResponse({
    ok: true,
    provider: 'pinecone',
    ready,
    configured,
  });
};
