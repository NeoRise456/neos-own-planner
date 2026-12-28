/** A list's rows by section, and only their ids in the same shape. */
export type RowGroups<K extends string, R> = Record<K, R[]>;
export type RowPlaces<K extends string> = Record<K, string[]>;

export const placesOf = <K extends string, R>(groups: RowGroups<K, R>, idOf: (row: R) => string) =>
  Object.fromEntries(Object.entries<R[]>(groups).map(([key, rows]) => [key, rows.map(idOf)])) as RowPlaces<K>;

/**
 * The rows as they are now, in the places they had: a ticked task shows its tick without leaving
 * for Done yet. Null when a row came or went: then it's another list, and holding it would lie.
 */
export function inPlaces<K extends string, R>(groups: RowGroups<K, R>, places: RowPlaces<K>, idOf: (row: R) => string): RowGroups<K, R> | null {
  const now = new Map(Object.values<R[]>(groups).flatMap((rows) => rows.map((row) => [idOf(row), row] as const)));
  const sections = Object.entries<string[]>(places);
  if (sections.reduce((n, [, ids]) => n + ids.length, 0) !== now.size) return null;
  if (sections.some(([, ids]) => ids.some((id) => !now.has(id)))) return null;
  return Object.fromEntries(sections.map(([key, ids]) => [key, ids.map((id) => now.get(id)!)])) as RowGroups<K, R>;
}
