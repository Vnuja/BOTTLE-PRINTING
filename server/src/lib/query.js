export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function pageParams(q, { maxLimit = 200, defLimit = 25 } = {}) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(q.limit, 10) || defLimit));
  return { page, limit, skip: (page - 1) * limit };
}

/** Builds a mongo sort object from ?sort=field&order=asc|desc using a whitelist. */
export function sortParam(q, allowed, [defField, defDir]) {
  const field = allowed.includes(q.sort) ? q.sort : defField;
  const dir = q.order === 'asc' ? 1 : q.order === 'desc' ? -1 : field === defField ? defDir : -1;
  return { [field]: dir, _id: -1 };
}
