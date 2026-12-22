const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Requests per client IP (spec §4.6). Each route keeps its own counter. */
export const THROTTLE = {
  default: { limit: 300, ttl: HOUR },
  cvParse: { limit: 20, ttl: HOUR },
  review: { limit: 10, ttl: HOUR },
  chat: { limit: 60, ttl: HOUR },
  adminLogin: { limit: 5, ttl: 15 * MINUTE },
};
