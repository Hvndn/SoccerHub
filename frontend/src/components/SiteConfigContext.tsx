"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  DEFAULT_SITE_CONFIG,
  RoleKey,
  SITE_CONFIG_STORAGE_KEY,
  SiteConfigData,
  fetchPublicSiteConfig,
  mergeSiteConfig,
  resolveRoleKey,
} from "@/lib/siteConfigService";

interface SiteConfigContextValue {
  config: SiteConfigData;
  loaded: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  refreshSiteConfig: () => Promise<void>;
  applyLocalSiteConfig: (next: SiteConfigData) => void;
}

const SiteConfigContext = createContext<SiteConfigContextValue>({
  config: DEFAULT_SITE_CONFIG,
  loaded: false,
  updatedAt: null,
  updatedBy: null,
  refreshSiteConfig: async () => {},
  applyLocalSiteConfig: () => {},
});

export function SiteConfigProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<SiteConfigData>(DEFAULT_SITE_CONFIG);
  const [loaded, setLoaded] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);

  const applyCssVars = useCallback((cfg: SiteConfigData) => {
    if (typeof document === "undefined") return;
    document.documentElement.style.setProperty(
      "--tz-accent",
      cfg.theme.accentColor || "#0369a1"
    );
    document.documentElement.style.setProperty(
      "--tz-page-bg",
      cfg.theme.pageBackground || "#f8fafc"
    );
    document.documentElement.style.setProperty(
      "--tz-radius",
      cfg.theme.borderRadius || "16px"
    );
    document.documentElement.style.setProperty(
      "--tz-container-max",
      cfg.theme.containerWidth || "1720px"
    );
    document.documentElement.style.setProperty(
      "--tz-font-base",
      cfg.theme.fontSizeScale || "14px"
    );
    if (cfg.microUi?.browserTabTitle?.trim()) {
      document.title = cfg.microUi.browserTabTitle.trim();
    }
  }, []);

  const refreshSiteConfig = useCallback(async () => {
    try {
      const res = await fetchPublicSiteConfig();
      setConfig(res.config);
      setUpdatedAt(res.updatedAt ?? null);
      setUpdatedBy(res.updatedBy ?? null);
      applyCssVars(res.config);
    } catch {
      // Giữ cache local nếu backend tạm chưa kết nối
    } finally {
      setLoaded(true);
    }
  }, [applyCssVars]);

  const applyLocalSiteConfig = useCallback(
    (next: SiteConfigData) => {
      const merged = mergeSiteConfig(next);
      setConfig(merged);
      applyCssVars(merged);
    },
    [applyCssVars]
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem(SITE_CONFIG_STORAGE_KEY);
        if (cached) {
          const merged = mergeSiteConfig(JSON.parse(cached));
          setConfig(merged);
          applyCssVars(merged);
        }
      } catch {
        /* ignore */
      }
    }

    refreshSiteConfig();

    const onUpdated = () => {
      try {
        const cached = localStorage.getItem(SITE_CONFIG_STORAGE_KEY);
        if (cached) {
          const merged = mergeSiteConfig(JSON.parse(cached));
          setConfig(merged);
          applyCssVars(merged);
        }
      } catch {
        /* ignore */
      }
    };

    window.addEventListener("turfzone_site_config_updated", onUpdated);
    return () => {
      window.removeEventListener("turfzone_site_config_updated", onUpdated);
    };
  }, [refreshSiteConfig, applyCssVars]);

  return (
    <SiteConfigContext.Provider
      value={{
        config,
        loaded,
        updatedAt,
        updatedBy,
        refreshSiteConfig,
        applyLocalSiteConfig,
      }}
    >
      {children}
    </SiteConfigContext.Provider>
  );
}

export function useSiteConfig() {
  return useContext(SiteConfigContext);
}

export function useRoleUi(userRole?: string | null) {
  const { config } = useSiteConfig();
  const roleKey: RoleKey = resolveRoleKey(userRole);
  const roleCfg = config.roles[roleKey];
  const effectiveAccent =
    roleCfg.themeOverride.accentColor || config.theme.accentColor || "#0369a1";
  const effectiveNavbarStyle =
    roleCfg.themeOverride.navbarStyle === "inherit"
      ? config.theme.navbarStyle
      : roleCfg.themeOverride.navbarStyle;

  return {
    roleKey,
    roleCfg,
    effectiveAccent,
    effectiveNavbarStyle,
    config,
  };
}
