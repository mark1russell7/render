// The settings of a context pool: the style of the face and the form of the parent chain, with defaults and a parse
// of unknown input.
import { type Result, mapResult } from "@mark1russell7/optional";
import { type DecodeError, decodeFields, decodeOneOf, decodeOptional, fieldOf } from "@mark1russell7/optional/read";

/**
 * The styles of a face. `watch` is a round face of icon circles. `bar` is a row of labelled buttons. `standard` is the
 * round face with labelled buttons in the place of the icon circles. `pill` is a block of labelled pills inside the clicked
 * box: the box grows to hold them.
 */
export const POOL_STYLES = ["watch", "bar", "standard", "pill"] as const;
/** The forms of the parent chain: a spiral round the target, or a line. */
export const HIERARCHY_MODES = ["spiral", "line"] as const;

/** A style of a face. */
export type PoolStyle = (typeof POOL_STYLES)[number];
/** A form of the parent chain. */
export type HierarchyMode = (typeof HIERARCHY_MODES)[number];

/** The settings of a context pool. */
export interface PoolSettings {
  readonly style: PoolStyle;
  readonly hierarchy: HierarchyMode;
}

/** The default settings: the watch and the spiral. */
export const DEFAULT_SETTINGS: PoolSettings = Object.freeze({ style: "watch", hierarchy: "spiral" });

const decodeSettings = decodeFields({
  style: decodeOptional(decodeOneOf(POOL_STYLES, "a style: watch, bar, standard or pill")),
  hierarchy: decodeOptional(decodeOneOf(HIERARCHY_MODES, "a hierarchy mode: spiral or line")),
});

/**
 * This function parses settings from an unknown value, for example a parsed JSON text. An absent field gets its
 * default. A value that is not a record, and a field with an unknown value, give an error with the path of the field.
 */
export function parseSettings(input: unknown): Result<PoolSettings, DecodeError> {
  return mapResult(decodeSettings(input ?? {}), (fields) => ({
    style: fields.style ?? DEFAULT_SETTINGS.style,
    hierarchy: fields.hierarchy ?? DEFAULT_SETTINGS.hierarchy,
  }));
}

/** This function tells if a value is a style. */
export function isPoolStyle(value: unknown): value is PoolStyle {
  return (POOL_STYLES as readonly unknown[]).includes(value);
}

/** This function tells if a value is a hierarchy mode. */
export function isHierarchyMode(value: unknown): value is HierarchyMode {
  return (HIERARCHY_MODES as readonly unknown[]).includes(value);
}

/**
 * This function reads settings from an unknown value and does not fail at any time. Each field that is absent or unknown gets its
 * default. Use it to show a face from a stored record. Use `parseSettings` to refuse bad input.
 */
export function settingsOf(input: unknown): PoolSettings {
  const style = fieldOf(input, "style");
  const hierarchy = fieldOf(input, "hierarchy");
  return {
    style: isPoolStyle(style) ? style : DEFAULT_SETTINGS.style,
    hierarchy: isHierarchyMode(hierarchy) ? hierarchy : DEFAULT_SETTINGS.hierarchy,
  };
}
