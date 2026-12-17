// The count of evaluations of each fixture module. A module that the page loads two times counts two times.

/** The evaluations, by the name and the version of the module. */
export const EVALUATIONS: Map<string, number> = new Map<string, number>();

/** A fixture module calls this function one time, when it runs. */
export function evaluated(name: string): void {
  EVALUATIONS.set(name, (EVALUATIONS.get(name) ?? 0) + 1);
}
