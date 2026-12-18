// The fixture of a glance: a count that counts up to its value, a bar with a transition, and two controls with events.
// Under the reduced motion setting it shows the value at once. A new value goes to the live region of the page.

import type { Mount, Theme } from "../../src/runtime/contract.ts";

interface CounterProps {
  readonly label: string;
  readonly value: number;
  /** The time of the count-up, in milliseconds. The default is 600. */
  readonly countUpMs?: number;
}

const CSS = `
section { color: var(--ink); background: var(--bg); font-family: var(--font-body); }
.count { font-size: 2rem; }
.track { height: 0.5rem; background: var(--soft); }
.bar { height: 100%; background: var(--accent); transition: width 600ms ease-out; }
`;

/** The mount function of the counter. */
export const mountCounter: Mount<CounterProps> = (root, input) => {
  input.addStyle(CSS);
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  const count = document.createElement("p");
  count.className = "count";
  const track = document.createElement("div");
  track.className = "track";
  const bar = document.createElement("div");
  bar.className = "bar";
  track.append(bar);
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "Refresh";
  const follow = document.createElement("input");
  follow.type = "checkbox";
  const followLabel = document.createElement("label");
  followLabel.append(follow, " Follow");
  section.append(heading, count, track, refresh, followLabel);
  root.append(section);

  let props = input.props;
  let theme: Theme = input.theme;
  let shown = 0;
  let frame: number | undefined;
  // The count of the animation frames of the count-up, for the test of the reduced motion.
  let frames = 0;

  const show = (value: number): void => {
    shown = value;
    count.textContent = String(Math.round(value));
    section.dataset["frames"] = String(frames);
  };

  const countTo = (target: number): void => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    bar.style.width = `${Math.min(100, Math.max(0, target))}%`;
    if (theme.motion === "reduce") {
      show(target);
      return;
    }
    const from = shown;
    const start = performance.now();
    const step = (now: number): void => {
      const part = Math.min(1, (now - start) / (props.countUpMs ?? 600));
      frames += 1;
      show(from + (target - from) * part);
      frame = part < 1 ? requestAnimationFrame(step) : undefined;
    };
    frame = requestAnimationFrame(step);
  };

  refresh.addEventListener("click", () => input.emit("refresh", { value: props.value }));
  follow.addEventListener("change", () => input.emit("select", { follow: follow.checked }));
  heading.textContent = props.label;
  show(0);
  countTo(props.value);

  return {
    update(next) {
      const changed = next.props.value !== props.value;
      ({ props, theme } = next);
      heading.textContent = props.label;
      if (changed) input.announce(`${props.label}: ${props.value}`);
      // A count-up that runs when the reader turns on the reduced motion setting stops at its end value.
      if (changed || (theme.motion === "reduce" && frame !== undefined)) countTo(props.value);
    },
    unmount() {
      if (frame !== undefined) cancelAnimationFrame(frame);
    },
  };
};
