import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const uuid = z.uuid();
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, result.error.issues.map(x => `${x.path.join('.')}: ${x.message}`).join('; '));
  }
  return result.data;
}

export function handler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function sendPage(res, rows, page, limit) {
  res.json({ items: rows, page, limit, hasMore: rows.length === limit });
}
