// The fixture of a defect of accessibility: a button with no name. The axe check of the browser tests must find it.

import type { Mount } from "../../src/runtime/contract.ts";

/** The mount function of a component whose one control has no label. */
export const mountUnlabeled: Mount = (root, input) => {
  const button = document.createElement("button");
  button.type = "button";
  // A shape with no text: an eye sees an icon, and a screen reader gets no name.
  const icon = document.createElement("span");
  icon.style.cssText = "display: inline-block; width: 1em; height: 1em; background: currentColor;";
  button.append(icon);
  button.addEventListener("click", () => input.emit("open"));
  root.append(button);
  return { update: () => undefined, unmount: () => undefined };
};
