// A fixture component: the table, version 1.0.0.

import { evaluated } from "./evaluations.ts";

evaluated("table@1.0.0");

/** The mount function of the table. */
export const mountTable = (): string => "table 1.0.0";

/** A second component of the same module. */
export const mountList = (): string => "list 1.0.0";

/** An export that is not a function. */
export const title = "table";
