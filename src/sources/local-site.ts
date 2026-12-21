// A job site read only on this computer. It lives in src/sources/local/, which git ignores;
// `npm install` puts empty files there, so the app runs without one.

export type LocalSite = {
  /** Its name on the screens. */
  label: string;
  /** How often it's read while the app runs. */
  everyMs: number;
  /** Whether a new search asks it for technologies rather than job titles. */
  byTechnology: boolean;
};
