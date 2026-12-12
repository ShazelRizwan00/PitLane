import type { LiveSession } from '@shared/schemas';

/**
 * Pick the session the page should open with.
 *
 * OpenF1's session index contains future weekends, so "first row" is not
 * "most recent". Prefer a live session, then the most recently finished one.
 */
export function pickDefaultSession(sessions: LiveSession[]): LiveSession | undefined {
  const now = Date.now();
  const live = sessions.find((session) => session.isLive);
  if (live) return live;

  const finished = sessions
    .filter((session) => new Date(session.dateEnd).getTime() < now)
    .sort((a, b) => b.dateEnd.localeCompare(a.dateEnd));
  if (finished[0]) return finished[0];

  return [...sessions].sort((a, b) => a.dateStart.localeCompare(b.dateStart))[0];
}

export function isSessionFinished(session: LiveSession): boolean {
  return new Date(session.dateEnd).getTime() < Date.now();
}
