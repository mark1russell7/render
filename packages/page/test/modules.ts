// A host of the fixture modules. Each version of a module is one file, so a version that does not exist has no file, and
// its import fails as the import of a page does.

import type { AddressOptions, ModuleRef } from "../src/runtime/address.ts";

/** The address options of the host: `/shared/<name>.js` of the version v is the file `<name>@<v>.ts`. */
export const FIXTURE_HOST: AddressOptions = {
  base: new URL("./fixtures/modules", import.meta.url).href,
  address: (module, version) => module.href.replace(/^\/shared/, "").replace(/\.js$/, `@${version}.ts`),
};

/** This function gives the reference of a fixture module. */
export function moduleRef(name: string, version: string, exported: string): ModuleRef {
  return { module: { href: `/shared/${name}.js`, export: exported }, version };
}
