/** Returns a check that allows each user `limit` actions per time window. */
export function createRateLimiter(limit: number, windowMs: number) {
  const counts = new Map<number, number>();
  setInterval(() => counts.clear(), windowMs).unref();

  return (userId: number): boolean => {
    const count = (counts.get(userId) ?? 0) + 1;
    counts.set(userId, count);
    return count <= limit;
  };
}
