// Two chart components in the form of a catalog: a record as data, and a mount function with the contract of the entry
// `/catalog` of `@mark1russell7/splay`. They have the forms of a bar chart and of a list of chips. The types of the
// logger and the telemetry are their own, as in a chart package that imports no runtime.

/** The logger of a chart. */
interface ChartLogger {
  warn(message: string, attributes: Readonly<Record<string, string>>): void;
}

/** The parts of a tracer and a meter that a chart uses. */
interface ChartTelemetry {
  readonly tracer?: { startSpan(name: string): { end(): void } } | undefined;
  readonly meter?: { createCounter(name: string): { add(value: number): void } } | undefined;
}

/** The input of a chart: the type `MountInput` of the catalog contract. */
interface ChartInput<Props, Rows> {
  readonly props?: Props | null | undefined;
  readonly rows?: Rows | null | undefined;
  readonly emit: (event: string, payload?: unknown) => void;
  readonly theme: "light" | "dark";
  readonly logger?: ChartLogger | undefined;
  readonly telemetry?: ChartTelemetry | undefined;
}

/** A mounted chart: the type `Mounted` of the catalog contract. */
interface MountedChart<Props, Rows> {
  update(rows: Rows | null | undefined, props?: Props | null): void;
  destroy(): void;
}

/** The props of the two charts. */
export interface ChartProps {
  readonly label?: string;
  readonly limit?: number;
}

/** The rows of the shape `categories`: a value for each name. */
export interface Categories {
  readonly items: readonly { readonly name: string; readonly value: number }[];
}

/** The rows of the shape `table`, with a name for each row. */
export interface Named {
  readonly rows: readonly { readonly name: string }[];
}

/** The name of the span of one draw of the bar chart. */
export const BARS_SPAN = "fixture.bars.render";

/** The words of the warning about the names with no bar. */
export const BARS_WARNING = "The chart does not draw each name.";

/** The style sheet of the two charts. A chart package has it as a file, so the host gives the text. */
export const CHARTS_CSS = "button { color: var(--ink); }";

const record = <const Id extends string, const Shape extends string>(id: Id, shape: Shape, mounted: string) => ({
  id,
  version: "1.0.0",
  kind: "chart",
  places: ["page"],
  title: id,
  hint: id,
  icon: ["M4 4v16h16"],
  layer: "chart",
  order: 20,
  accepts: [{ shape, min: 1 }],
  props: { type: "object", additionalProperties: false, properties: { label: { type: "string" }, limit: { type: "integer" } } },
  module: { href: "/shared/charts.js", export: mounted },
  fits: [],
});

/** The catalog record of the bar chart. It has the event `pick`. */
export const BARS_RECORD = {
  ...record("chart.bars", "categories", "mountBars"),
  actions: [{ event: "pick", payload: { type: "object", required: ["names"], properties: { names: { type: "array", items: { type: "string" } } } }, says: "A person chose a bar." }],
};

/** The catalog record of the list of chips. It has no event. */
export const CHIPS_RECORD = { ...record("chart.chips", "table", "mountChips"), actions: [] };

/** This function mounts the bar chart: one button for each name. A click of a button sends the event `pick`. */
export function mountBars(element: HTMLElement, { props, rows, emit, theme, logger, telemetry }: ChartInput<ChartProps, Categories>): MountedChart<ChartProps, Categories> {
  const document = element.ownerDocument;
  const figure = document.createElement("figure");
  figure.setAttribute("data-theme", theme);
  element.append(figure);
  let last = props;
  const draw = (data: Categories | null | undefined): void => {
    const span = telemetry?.tracer?.startSpan(BARS_SPAN);
    const items = data?.items ?? [];
    const limit = last?.limit ?? items.length;
    if (items.length > limit) logger?.warn(BARS_WARNING, { label: last?.label ?? "" });
    figure.setAttribute("aria-label", last?.label ?? "");
    figure.replaceChildren(
      ...items.slice(0, limit).map(({ name, value }) => {
        const bar = document.createElement("button");
        bar.textContent = `${name} ${value}`;
        bar.addEventListener("click", () => emit("pick", { names: [name] }));
        return bar;
      }),
    );
    span?.end();
  };
  draw(rows);
  return {
    // As in a chart package, an update with no props keeps the last props.
    update(next, nextProps) {
      if (nextProps !== undefined) last = nextProps;
      draw(next);
    },
    destroy: () => figure.remove(),
  };
}

/** This function mounts the list of chips: one item for each name. */
export function mountChips(element: HTMLElement, { rows }: ChartInput<ChartProps, Named>): MountedChart<ChartProps, Named> {
  const document = element.ownerDocument;
  const list = document.createElement("ul");
  element.append(list);
  const draw = (data: Named | null | undefined): void =>
    list.replaceChildren(
      ...(data?.rows ?? []).map(({ name }) => {
        const chip = document.createElement("li");
        chip.textContent = name;
        return chip;
      }),
    );
  draw(rows);
  return { update: draw, destroy: () => list.remove() };
}
