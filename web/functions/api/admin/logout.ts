import { Env, jsonResponse } from '../../types';
import { buildLogoutCookieHeader } from '../../lib/auth';

export const onRequestPost: PagesFunction<Env> = async ({ request }) => {
  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': buildLogoutCookieHeader(request) }
  );
};
