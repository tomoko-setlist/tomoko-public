import { ROUTE_REGISTRY } from "./routeRegistry";

import type { AppRoute } from "./appRoute";
import type { DbLoadTarget } from "./setlistSearchDb/types";

export const getDbLoadTarget = (route: AppRoute): DbLoadTarget => {
    return ROUTE_REGISTRY[route.name].dbLoadTarget;
};
