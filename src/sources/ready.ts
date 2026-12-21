import "server-only";

import { KEY_NAMES, SEARCHABLE, type Searchable } from "./labels";

/** Whether a source can be read: most always, some only with a key in .env.local. */
export function sourceReady(source: Searchable): boolean {
  const key = KEY_NAMES[source];
  return !key || Boolean(process.env[key]);
}

export const lockedSources = (): Searchable[] => SEARCHABLE.filter((source) => !sourceReady(source));
