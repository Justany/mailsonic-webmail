"use client";

import { useTranslations } from "next-intl";
import { LoginBrandPanel } from "./login-brand-panel";

/** The brand panel with its words, where the message catalog is there. */
export function LoginBrand() {
  const t = useTranslations("login");
  return <LoginBrandPanel headline={t("brand_headline")} headlineEnd={t("brand_headline_end")} text={t("brand_text")} />;
}
