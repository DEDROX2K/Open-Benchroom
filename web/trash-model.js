// Trash (user, 2027-01-02): a deleted file is only marked, and kept 30 days. Drive can't put a file of the app's own
// folder in its bin, so the mark is ours: appProperties.trashed, the moment it was deleted. No DOM here.

export const KEEP_DAYS = 30;
const DAY = 86400000;

export const trashedAt = f => Number(f?.appProperties?.trashed) || 0;
export const isTrashed = f => trashedAt(f) > 0;
/** Whole days before it goes for good; 0 means today. */
export const daysLeft = (f, now = Date.now()) => Math.max(0, Math.ceil((trashedAt(f) + KEEP_DAYS * DAY - now) / DAY));
export const expired = (f, now = Date.now()) => isTrashed(f) && now - trashedAt(f) >= KEEP_DAYS * DAY;
