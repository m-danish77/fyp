export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Computes Prisma `skip` and `take` offsets for 1-based pagination. */
export function getPaginationBounds(page: number, limit: number) {
  return {
    skip: (page - 1) * limit,
    take: limit,
  };
}

/** Builds a standardized pagination metadata object for API responses. */
export function buildPagination(
  page: number,
  limit: number,
  total: number
): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
