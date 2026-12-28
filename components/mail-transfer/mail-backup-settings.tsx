"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { SettingItem, SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import { openMailImport } from "@/stores/mail-transfer-store";
import { getDesktopBridge } from "@/lib/desktop/bridge";

/** Settings > Backup & reset > Mail files: bring mail in from files, and save all of it as one file. */
export function MailBackupSettings() {
  const tImport = useTranslations("mail_import");
  const tLocal = useTranslations("desktopImport");
  // After mount: the server's render can't know about the app.
  const [inDesktopApp, setInDesktopApp] = useState(false);
  useEffect(() => setInDesktopApp(!!getDesktopBridge()?.localImport), []);
  return (
    <SettingsSection id="mail-files" title={tImport("section_title")} description={tImport("section_description")}>
      <SettingItem label={tImport("settings_label")} description={inDesktopApp ? tLocal("settings_description") : tImport("settings_description")}>
        <Button variant="outline" size="sm" onClick={() => openMailImport()} data-testid="settings-mail-import">
          {tImport("settings_button")}
        </Button>
      </SettingItem>
      {/* "Export all emails" is hidden for now: re-add its SettingItem (openMailExport) to bring it back. */}
    </SettingsSection>
  );
}
