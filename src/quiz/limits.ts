// The limits on the one-box quiz (/quiz), shared by the page and the Worker so
// the two can never disagree. The page stops a visitor at each limit; the
// Worker refuses a request that goes past any of them.

/** What the visitor types in the box. */
export const MAX_TEXT = 800;
/** Follow-up questions before the Worker always finishes. */
export const MAX_FOLLOW_UPS = 3;
/** Calls to /api/quiz in one quiz: the first, plus one per follow-up. */
export const MAX_TURNS = MAX_FOLLOW_UPS + 1;
/** A follow-up answer, including what is typed under "Other". */
export const MAX_ANSWER = 200;
/** A follow-up question, as the model writes it. */
export const MAX_QUESTION = 120;
/** One tap option under a follow-up question. */
export const MAX_OPTION = 60;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 5;
/** The visitor's need in plain words. */
export const MAX_SUMMARY = 300;
/** The one-line reason beside each recommended product. */
export const MAX_REASON = 140;
export const MAX_RECOMMENDATIONS = 3;
/** The request body, in bytes. Room for the longest legal request with JSON escaping. */
/** What a result says where a price would be: nothing on a result is priced (owner, 9 December 2026). */
export const QUOTED_ONCE_SCOPED = 'Quoted once scoped';

export const MAX_BODY = 12_288;
