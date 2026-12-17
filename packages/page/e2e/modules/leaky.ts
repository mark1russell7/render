// A fixture component that breaks the contract: it adds a node outside its root, and its unmount leaves that node.

import type { Mount } from "../../src/runtime/contract.ts";

/** The mount function of the leaky component. */
export const mountLeaky: Mount = () => {
  document.body.append(document.createElement("aside"));
  return { update: () => undefined, unmount: () => undefined };
};
