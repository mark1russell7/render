// A fixture component that throws when it runs.

import { evaluated } from "./evaluations.ts";

evaluated("broken@1.0.0");

throw new Error("the module has a defect");
