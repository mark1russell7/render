// The adapter of a catalog component. The entry `/catalog` of `@mark1russell7/splay` has the one contract of a component:
// a function that draws into an element and gives `update(rows, props)` and `destroy()`. `mountPlan` turns such a function
// into the mount of a block. A chart then keeps no code for this runtime, and one module draws on each host.

import { diagnostics } from "@mark1russell7/otel-ts/log";
import { isRecord } from "@mark1russell7/optional/read";
import { metrics, trace, type Meter, type Tracer } from "@opentelemetry/api";
import type { Mount, Theme, ViewInput } from "./contract.ts";
import { nodeLogger, nodeTelemetry } from "./node-telemetry.ts";
import { RUNTIME_SCOPE } from "./telemetry.ts";

/** The logger of a component. A component uses only `warn`. */
export interface ComponentLogger {
  warn(message: string, attributes: Readonly<Record<string, string>>): void;
}

/** The tracer and the meter that a component gets. */
export interface ComponentTelemetry {
  readonly tracer?: Tracer | undefined;
  readonly meter?: Meter | undefined;
}

/** The input of a catalog component: the type `MountInput` of the entry `/catalog`, with the parts that this runtime gives. */
export interface ComponentInput<Props = unknown, Rows = unknown> {
  readonly props?: Props | null | undefined;
  readonly rows?: Rows | null | undefined;
  readonly emit: (event: string, payload?: unknown) => void;
  /** The color scheme of the page at the mount. */
  readonly theme: Theme["scheme"];
  readonly logger?: ComponentLogger | undefined;
  readonly telemetry?: ComponentTelemetry | undefined;
}

/** A catalog component after its mount: the type `Mounted` of the entry `/catalog`. */
export interface MountedComponent<Props = unknown, Rows = unknown> {
  update(rows: Rows | null | undefined, props?: Props | null): void;
  destroy(): void;
}

/**
 * The function that the module of a catalog component exports. A function of the type `Mount` of the entry `/catalog`
 * fits this type when its element is an `HTMLElement`.
 */
export type ComponentMount<Props = unknown, Rows = unknown> = (element: HTMLElement, input: ComponentInput<Props, Rows>) => MountedComponent<Props, Rows>;

/** The options of `mountPlan`. */
export interface MountPlanOptions {
  /**
   * The style sheet of the component, as a constant text. A style of the page does not go into the root of a block. Thus
   * the style sheet of a chart package comes here.
   */
  readonly css?: string;
  /** The logger of the warnings. The default sends each warning as a log record to the global provider. */
  readonly logger?: ComponentLogger;
  /** The tracer and the meter. The default is the ones of the global providers, in the scope of the runtime. */
  readonly telemetry?: ComponentTelemetry;
}

/** One start of a component. Its events count only while it lives. */
interface Turn {
  live: boolean;
}

/** This function tells if the result of a component has the two functions of the contract. */
const isComponent = <Props, Rows>(value: MountedComponent<Props, Rows>): boolean => isRecord(value) && typeof value["update"] === "function" && typeof value["destroy"] === "function";

/**
 * This function turns a component of the catalog contract into the mount function of a block. Give the result to
 * `blockMounter` or `mountPage` through the option `adapt`.
 *
 * - The component draws into one element of its own in the root of the block.
 * - New props or new data give one `update`. A change of the tokens only gives none, because the style reads them.
 * - The contract gives the color scheme at the mount only. Thus a change of the scheme stops the component and starts it
 *   again with the last facts. The component then loses its own state, for example an open row.
 * - A component that throws, or that gives no `update` or no `destroy`, is a problem of the block. The block then shows
 *   its fallback.
 * - Each span, each warning and each measurement of the component gets the id of its node (`page.node.id`).
 */
export function mountPlan<Props = unknown, Rows = unknown>(mount: ComponentMount<Props, Rows>, options: MountPlanOptions = {}): Mount<Props, Rows> {
  const { css, logger: hostLogger = diagnostics(RUNTIME_SCOPE), telemetry: hostTelemetry = { tracer: trace.getTracer(RUNTIME_SCOPE), meter: metrics.getMeter(RUNTIME_SCOPE) } } = options;
  return (root, input) => {
    if (css !== undefined) input.addStyle(css);
    const { node } = input;
    const logger = node === undefined ? hostLogger : nodeLogger(node, hostLogger);
    const telemetry = node === undefined ? hostTelemetry : nodeTelemetry(node, hostTelemetry);
    const element = root.ownerDocument.createElement("div");
    root.append(element);
    let wanted: ViewInput<Props, Rows> = input;
    let shown: ViewInput<Props, Rows> | undefined;
    let turn: Turn = { live: false };
    let component: MountedComponent<Props, Rows> | undefined;
    let busy = false;
    let closed = false;

    const stop = (): void => {
      const last = component;
      component = undefined;
      turn.live = false;
      last?.destroy();
    };

    const start = ({ props, data, theme }: ViewInput<Props, Rows>): void => {
      element.replaceChildren();
      const now: Turn = { live: true };
      turn = now;
      const emit = (event: string, payload?: unknown): void => {
        if (now.live) input.emit(event, payload);
      };
      const made = mount(element, { props, rows: data, emit, theme: theme.scheme, logger, telemetry });
      if (!isComponent(made)) throw new TypeError("the component gave no update function or no destroy function");
      component = made;
    };

    const isDue = (): boolean => !closed && shown !== wanted;

    /** This function shows the last facts. An event of the component can bring new facts while this function runs. */
    const show = (): void => {
      if (busy) return;
      busy = true;
      try {
        while (isDue()) {
          const last = shown;
          shown = wanted;
          if (component === undefined || last?.theme.scheme !== wanted.theme.scheme) {
            stop();
            start(wanted);
          } else if (last.props !== wanted.props || last.data !== wanted.data) component.update(wanted.data, wanted.props);
        }
      } finally {
        busy = false;
      }
      // An event of the start can make the host unmount the block.
      if (closed) stop();
    };

    show();
    return {
      update(next) {
        wanted = next;
        show();
      },
      unmount() {
        closed = true;
        stop();
      },
    };
  };
}
