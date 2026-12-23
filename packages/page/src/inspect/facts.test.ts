import { afterEach, describe, expect, it } from "vitest";
import { ATTR_BLOCK_ID, ATTR_BLOCK_VIEW, ATTR_NODE_ID, BLOCK_METRICS, LOAD_METRICS, LOAD_SPAN, MOUNT_SPAN, UPDATE_SPAN } from "../runtime/index.ts";
import { ACTION_SPAN, STATE_METRICS } from "../runtime/action-telemetry.ts";
import { BARS_SPAN, BARS_WARNING } from "../../test/charts.ts";
import { DRAWS } from "../../test/charts-page.ts";
import { inspectHost, type InspectHost } from "../../test/inspect-host.ts";
import { inspectNode, NODE_FACTS, PAGE_SOURCE, type NodeInspection } from "./facts.ts";

describe.each([
  ["with a context manager", true],
  ["with no context manager", false],
])("the inspection of a node, %s", (_, managed) => {
  let host: InspectHost;
  afterEach(() => host.stop());

  const inspect = (block: string): NodeInspection => {
    const found = inspectNode(host.page, block, host.signals);
    if (found === undefined) throw new Error(`no block ${block}`);
    return found;
  };
  const names = ({ context, metrics }: NodeInspection) => ({
    spans: new Set(context.spans.map((s) => s.name)),
    logs: context.logs.map((l) => l.body),
    metrics: new Set(metrics.map((m) => m.name)),
  });
  const values = (block: string): Record<string, string | undefined> => Object.fromEntries(inspect(block).context.keys.filter((k) => k.source === PAGE_SOURCE).map((k) => [k.key, k.value]));

  it("has the records of its own component only", async () => {
    host = await inspectHost({ managed });
    // The runtime loads the shared module of the two charts one time, so the import is a record of the first block. The
    // loader takes the active context. Thus the import has no node in a page with no context manager.
    const load = managed ? { spans: [LOAD_SPAN], metrics: [LOAD_METRICS.duration] } : { spans: [], metrics: [] };
    expect(names(inspect("jobs"))).toEqual({ spans: new Set([BARS_SPAN, MOUNT_SPAN, ...load.spans]), logs: [BARS_WARNING], metrics: new Set([DRAWS, BLOCK_METRICS.mountDuration, ...load.metrics]) });
    expect(names(inspect("tags"))).toEqual({ spans: new Set([MOUNT_SPAN]), logs: [], metrics: new Set([BLOCK_METRICS.mountDuration]) });
    const ids = (block: string) => inspect(block).context.spans.map((s) => s.spanId);
    expect(ids("jobs").filter((id) => ids("tags").includes(id))).toEqual([]);
  });

  it("has a record of a component after its mount, and the event of one block gives its neighbour only the update", async () => {
    host = await inspectHost({ managed });
    host.chart().tracer?.startSpan("late").end();
    host.chart().meter?.createHistogram("late.duration", { unit: "s" }).record(2);
    await host.page.state.dispatch("jobs", "pick", { names: ["Build"] });
    await host.page.state.settled();
    const [jobs, tags] = [names(inspect("jobs")), names(inspect("tags"))];
    expect([jobs.spans.has("late"), jobs.metrics.has("late.duration")]).toEqual([true, true]);
    expect([tags.spans.has("late"), tags.metrics.has("late.duration"), tags.spans.has(ACTION_SPAN), tags.metrics.has(STATE_METRICS.actionDuration)]).toEqual([false, false, false, false]);
    expect([jobs.spans.has(UPDATE_SPAN), tags.spans.has(UPDATE_SPAN)]).toEqual([false, true]);
  });

  it("shows the ids and the data scope of the node, with no value of a state field", async () => {
    host = await inspectHost({ managed });
    expect(values("jobs")).toEqual({
      [ATTR_BLOCK_ID]: "jobs",
      [ATTR_BLOCK_VIEW]: "chart.bars",
      [NODE_FACTS.plan]: "draw",
      "url.path": "/shared/charts.js",
      "page.module.version": "1.0.0",
      "page.action.id": "pick",
    });
    expect(values("tags")).toMatchObject({ "page.binding.id": "picked", "page.binding.source": "state", [NODE_FACTS.source]: "found", [NODE_FACTS.shape]: "table", [NODE_FACTS.fields]: "found, tone" });
    const { context, node } = inspect("tags");
    expect([node, context.keys.find((k) => k.key === ATTR_NODE_ID)?.value]).toEqual(["page/tags", "page/tags"]);
    // A key of the host that has no value here is no fault of the node.
    expect(context.missing).toEqual([]);
    expect(JSON.stringify(inspect("tags"))).not.toContain("a private text");
  });

  it("follows the plan of the block, and gives nothing for a key with no block", async () => {
    host = await inspectHost({ managed });
    expect(host.page.state.set("tone", null).tag).toBe("ok");
    const hidden = values("tags");
    expect([hidden[NODE_FACTS.plan], hidden["page.module.version"], hidden["page.binding.id"]]).toEqual(["hidden", undefined, "picked"]);
    expect(inspectNode(host.page, "none", host.signals)).toBeUndefined();
  });
});
