// Two fixture components with a defect. Each one has a node in its root when it throws.

import type { Mount, ViewInput } from "../../src/runtime/contract.ts";

/** A component whose update throws when its props tell so. */
export const mountFaulty: Mount<{ readonly bad?: boolean }> = (root) => {
  const text = document.createElement("strong");
  root.append(text);
  const draw = ({ props }: Pick<ViewInput<{ readonly bad?: boolean }>, "props">): void => {
    text.textContent = "a part of a drawing";
    if (props.bad === true) throw new TypeError("the component has a defect");
    text.textContent = "a good drawing";
  };
  return { update: draw, unmount: () => undefined };
};

/** A component whose mount throws. */
export const mountBroken: Mount = (root) => {
  root.append(document.createElement("strong"));
  throw new TypeError("the component has a defect");
};
