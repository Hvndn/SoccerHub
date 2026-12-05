"use client";

import React from "react";
import { useSiteConfig } from "@/components/SiteConfigContext";
import TurfzoneAiAssistant from "@/components/TurfzoneAiAssistant";

export default function SiteAiAssistantSlot() {
  const { config } = useSiteConfig();
  if (!config.theme.showAiAssistant) return null;
  return <TurfzoneAiAssistant />;
}
