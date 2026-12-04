import { handleSettingsAppPassword } from '../../server/services/zangWebBackend.ts';

interface ReqLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface ResLike {
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
}

export default async function handler(req: ReqLike, res: ResLike) {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const out = await handleSettingsAppPassword(req.method || 'GET', req.headers || {}, body);
  res.status(out.status).json(out.body);
}
