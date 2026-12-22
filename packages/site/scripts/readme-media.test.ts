import { describe, expect, it } from "vitest";
import { FRAME_MS, clipOf, ffmpegArguments, frameName } from "./readme-media.ts";

describe("frameName", () => {
  it("pads the index to three digits, as the pattern of ffmpeg reads it", () => {
    expect(frameName(0)).toBe("frame-000.png");
    expect(frameName(77)).toBe("frame-077.png");
  });
});

describe("clipOf", () => {
  it("rounds the box outward and adds 8 pixels on each side", () => {
    expect(clipOf({ x: 10.7, y: 20.2, width: 100.1, height: 50 })).toEqual({ x: 2, y: 12, width: 117, height: 66 });
  });
});

describe("ffmpegArguments", () => {
  it("reads the frames at the rate of the clock and writes the given file", () => {
    const args = ffmpegArguments("/w", "/o/hero.gif");
    expect(args[args.indexOf("-framerate") + 1]).toBe(String(1000 / FRAME_MS));
    expect(args[args.indexOf("-i") + 1]).toBe("/w/frame-%03d.png");
    expect(args.at(-1)).toBe("/o/hero.gif");
  });
});
