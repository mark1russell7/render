/**
 * The signal interface on `@preact/signals-core`, the entry `/signals/preact`. It has the same names as the entry
 * `/signals/angular`. A read is a call of the signal, as in Angular. Use it in a host with no Angular, for example React or Svelte.
 */
import { computed as preactComputed, effect as preactEffect, signal as preactSignal, untracked as preactUntracked } from "@preact/signals-core";

const REACTIVE: unique symbol = Symbol("render-signal");

/** A value that a computed or an effect follows. A call reads it. */
export interface Signal<T> {
  (): T;
  readonly [REACTIVE]?: true;
}

/** A signal that the page writes. */
export interface WritableSignal<T> extends Signal<T> {
  /** This function writes a value. A write of an equal value starts no pass. */
  set(value: T): void;
  /** This function writes a value from the last one. The read adds no dependency to an effect. */
  update(fn: (prev: T) => T): void;
  /** This function gives a view with no write. A signal has one view. */
  asReadonly(): Signal<T>;
}

/** The handle of an effect. */
export interface EffectRef {
  /** This function stops the effect. */
  destroy(): void;
}

/** The options of a signal and of a computed. */
export interface SignalOptions<T> {
  /** This function tells if two values are equal. The default is `===`. */
  readonly equal?: (a: T, b: T) => boolean;
}

/** This function marks a read function, so `isSignal` knows it. */
const reactive = <T>(read: () => T): Signal<T> => Object.assign(read, { [REACTIVE]: true as const });

/** This function makes a signal with its first value. */
export function signal<T>(initial: T, options?: SignalOptions<T>): WritableSignal<T> {
  const source = preactSignal(initial);
  let view: Signal<T> | undefined;
  // The reads of `set` and `update` are `peek`. A tracked read in an effect makes the effect follow the signal that it writes, and preact stops with a cycle.
  const set = (value: T): void => {
    if (options?.equal?.(source.peek(), value) !== true) source.value = value;
  };
  return Object.assign(reactive(() => source.value), {
    set,
    update: (fn: (prev: T) => T): void => {
      set(fn(source.peek()));
    },
    asReadonly: (): Signal<T> => (view ??= reactive(() => source.value)),
  });
}

/**
 * This function makes a value from other signals. While `equal` tells that the result is equal, a read gives the last reference.
 * A reader of the computed runs again also for an equal result. In Angular it does not run again.
 */
export function computed<T>(fn: () => T, options?: SignalOptions<T>): Signal<T> {
  const source = preactComputed(fn);
  let last: { readonly value: T } | undefined;
  return reactive(() => {
    const next = source.value;
    if (last === undefined || options?.equal?.(last.value, next) !== true) last = { value: next };
    return last.value;
  });
}

/**
 * This function starts an effect. The first pass runs in this call. The value that the body returns is no cleanup, as in Angular.
 * The second parameter has the options of Angular, and this entry does not read it.
 */
export function effect(fn: () => void, _options?: unknown): EffectRef {
  return {
    destroy: preactEffect(() => {
      fn();
    }),
  };
}

/** This function starts an effect that its caller owns. Only `destroy` stops it. */
export function ownedEffect(fn: () => void): EffectRef {
  return effect(fn);
}

/** This function does nothing: an effect of preact needs no root. The entry of Angular has the same name for its boot. */
export function bindEffectRoot(_root: unknown): void {
  return;
}

/** This function runs a function whose reads add no dependency. */
export function untracked<T>(fn: () => T): T {
  return preactUntracked(fn);
}

/** This function tells if a value is a signal, a computed or a view of this entry. */
export function isSignal(value: unknown): value is Signal<unknown> {
  return typeof value === "function" && REACTIVE in value;
}
