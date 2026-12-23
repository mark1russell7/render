/**
 * The signal interface on Angular, the entry `/signals/angular`. It has the same names as the entry `/signals/preact`,
 * so code with no framework can run in the one reactive graph of its host. The build of the host selects the entry.
 *
 * The signals are the ones of `@angular/core`. This file adds only the owner of an effect.
 */
import { effect as angularEffect, type EffectRef as AngularEffectRef, type Injector } from "@angular/core";

export { computed, effect, isSignal, signal, untracked } from "@angular/core";
export type { EffectRef, Signal, WritableSignal } from "@angular/core";

let effectRoot: Injector | undefined;

/** This function gives the root injector to `ownedEffect`. The boot of an Angular app calls it one time. */
export function bindEffectRoot(root: Injector): void {
  effectRoot = root;
}

/**
 * This function starts an effect that its caller owns. It needs no injection context, and only `destroy` stops the effect.
 * It throws an error before `bindEffectRoot`, because Angular then has no scheduler for the effect.
 */
export function ownedEffect(fn: () => void): AngularEffectRef {
  if (effectRoot === undefined) throw new Error("ownedEffect has no root injector: call bindEffectRoot in the boot of the app");
  return angularEffect(fn, { injector: effectRoot, manualCleanup: true });
}
