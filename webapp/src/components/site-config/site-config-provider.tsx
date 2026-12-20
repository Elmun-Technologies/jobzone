"use client";

import { createContext, useContext } from "react";

import { EMPTY_SITE_CONFIG, type SiteConfig } from "@/lib/site-config";

// The public integration values (admin Integratsiyalar → public_integrations(),
// read on the server by the root layout) handed to the client components that
// need them: the analytics loaders and the Yandex maps. Outside the provider
// (tests, a stray island) everything reads as unset: no trackers, OSM maps.
const SiteConfigContext = createContext<SiteConfig>(EMPTY_SITE_CONFIG);

export function SiteConfigProvider({
  value,
  children,
}: {
  value: SiteConfig;
  children: React.ReactNode;
}) {
  return <SiteConfigContext value={value}>{children}</SiteConfigContext>;
}

export function useSiteConfig(): SiteConfig {
  return useContext(SiteConfigContext);
}
