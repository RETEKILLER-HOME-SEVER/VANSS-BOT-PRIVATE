import { handleMabarRequest } from '../server/services/zangWebBackend.ts';

interface ReqLike {
  method?: string;
  body?: unknown;
}
interface ResLike {
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
}

export default async function handler(req: ReqLike, res: ResLike) {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const out = handleMabarRequest(req.method || 'GET', body);
  res.status(out.status).json(out.body);
}
