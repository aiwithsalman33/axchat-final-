/** Why a website form refused a request (form_rejections.reason). Browser-safe. */
export const REJECTION_REASONS = ['origin_not_allowed', 'bad_secret', 'paused', 'spam', 'rate_limited', 'too_large', 'invalid_body'] as const
export type RejectionReason = (typeof REJECTION_REASONS)[number]
export type RejectionMethod = 'script' | 'webhook'
