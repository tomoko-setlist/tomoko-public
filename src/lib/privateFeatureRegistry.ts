import { adminPrivateFeature } from "./privateFeatureAdapter";

import type { FC, LazyExoticComponent } from "react";

export type AdminPrivatePageProps = Record<string, never>;

export type PrivateFeatureSlot<Props> = {
    isEnabled: () => boolean;
    Page: LazyExoticComponent<FC<Props>> | null;
};

export const privateFeatureRegistry: {
    admin: PrivateFeatureSlot<AdminPrivatePageProps>;
} = {
    admin: adminPrivateFeature,
};
