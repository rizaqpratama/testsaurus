export const REVIEW_PAGE_SIZE = 100;

export interface ReviewListQuery {
  page: number;
  q: string;
}

/** Keep shared review links within the backend's supported query bounds. */
export function readReviewQuery(params: Pick<URLSearchParams, 'get'>): ReviewListQuery {
  const rawPage = params.get('page') ?? '1';
  const page = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  return {
    page: Number.isSafeInteger(page) && page >= 1 && page <= 1000000 ? page : 1,
    q: (params.get('q') ?? '').trim().slice(0, 200),
  };
}

/** Preserve unrelated parameters (notably historical execution selection). */
export function reviewQueryString(current: string, query: ReviewListQuery): string {
  const params = new URLSearchParams(current);
  for (const key of ['q', 'page', 'limit']) params.delete(key);
  if (query.q) params.set('q', query.q);
  if (query.page !== 1) params.set('page', String(query.page));
  const value = params.toString();
  return value ? `?${value}` : '';
}
