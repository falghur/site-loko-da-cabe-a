import { automotive } from "./automotive/module";
import { martialArts } from "./martial-arts/module";
import type { AdminModule } from "./module";

export const adminModules: readonly AdminModule[] = [automotive, martialArts];
