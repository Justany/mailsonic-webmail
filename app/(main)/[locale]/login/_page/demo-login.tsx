"use client";

import { LoginBrand } from "@/components/auth/login-brand";
import { LoginFrame } from "@/components/auth/login-frame";
import { AlertCircle, Loader2, Play } from "@/components/icons";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { LoginCornerControls, LoginFooter, LoginMark, loginHasFooter } from "./login-chrome";
import type { LoginParts } from "./login-actions";

/** Demo-only mode: only a large demo login button. */
export function DemoLoginPage({ page, actions }: LoginParts) {
  const { appName, demoLoading, error, isLoading, shakeError, t } = page;
  const { handleDemoLogin } = actions;
  return (
    <LoginFrame brand={<LoginBrand />} size="wide" mark={<LoginMark page={page} />} before=<LoginCornerControls page={page} /> footer={<LoginFooter page={page} />} footerNarrowOnly={!loginHasFooter(page)}>
      <div className="pb-4 text-center">
        <h1 className="text-2xl font-semibold text-foreground tracking-tight text-balance">
          {t("welcome_back", { app: appName })}
        </h1>
        <p className="text-sm text-muted-foreground mt-2 mx-auto leading-relaxed text-balance">
          {t("demo_tagline")}
        </p>
      </div>

      {/* Large demo button */}
      <div className="pt-4">
        {error && (
          <div role="alert" className={cn(
            "mb-5 p-3 rounded-md border border-destructive/20 bg-destructive/5 flex items-start gap-3",
            shakeError && "animate-shake"
          )}>
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-destructive leading-snug">
                {t(`error.${error}`)}
              </p>
            </div>
          </div>
        )}

        <Button
          type="button"
          className="login-cta w-full h-11 font-semibold"
          onClick={handleDemoLogin}
          disabled={demoLoading || isLoading}
        >
          {demoLoading ? (
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin" />
              {t("demo_launching")}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Play className="w-5 h-5" />
              {t("demo_login_button")}
            </div>
          )}
        </Button>

        <p className="text-center text-sm text-muted-foreground mt-4 leading-relaxed">
          {t("demo_no_signup")}
        </p>
      </div>
    </LoginFrame>
  );
}
