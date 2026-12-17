// The fixture of the table view: one table for each part of the data, with one column for each field.

import type { Mount, ViewInput } from "../../src/runtime/contract.ts";

type Rows = readonly Readonly<Record<string, string | number>>[];

const CSS = `
table { border-collapse: collapse; color: var(--ink); background: var(--bg); font-family: var(--font-body); }
`;

/** The mount function of the table view. */
export const mountTable: Mount<unknown, Readonly<Record<string, Rows>>> = (root, input) => {
  input.addStyle(CSS);
  const draw = ({ data = {} }: Pick<ViewInput<unknown, Readonly<Record<string, Rows>>>, "data">): void => {
    root.replaceChildren(
      ...Object.entries(data).map(([part, rows]) => {
        const table = document.createElement("table");
        table.createCaption().textContent = part;
        const names = [...new Set(rows.flatMap((row) => Object.keys(row)))];
        const head = table.createTHead().insertRow();
        for (const name of names) {
          const cell = document.createElement("th");
          cell.textContent = name;
          head.append(cell);
        }
        const body = table.createTBody();
        for (const row of rows) {
          const line = body.insertRow();
          for (const name of names) line.insertCell().textContent = String(row[name] ?? "");
        }
        return table;
      }),
    );
  };
  draw(input);
  return { update: draw, unmount: () => undefined };
};
