// The fixture component: a level with a label and a text box. It keeps to the mount contract.

import type { Mount } from "../../src/runtime/contract.ts";
import { counts } from "../counts.ts";

interface GaugeProps {
  readonly label: string;
  readonly level: number;
}

const CSS = `
output { color: var(--ink); background: var(--bg); font-family: var(--font-body); }
p { text-decoration: underline; }
`;

/** The mount function of the gauge. */
export const mountGauge: Mount<GaugeProps> = (root, input) => {
  counts().mounts += 1;
  input.addStyle(CSS);
  const label = document.createElement("p");
  const level = document.createElement("output");
  const note = document.createElement("input");
  // The check of the axe gate: this input has no label for one run.
  const pick = document.createElement("button");
  pick.textContent = "Pick";
  let { props } = input;
  const draw = (): void => {
    label.textContent = props.label;
    level.textContent = String(props.level);
  };
  pick.addEventListener("click", () => input.emit("pick", { level: props.level }));
  draw();
  root.append(label, level, note, pick);
  return {
    update(next) {
      counts().updates.push(next.theme.scheme);
      ({ props } = next);
      draw();
    },
    unmount() {
      counts().unmounts += 1;
    },
  };
};
