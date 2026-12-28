import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface LoginFrameProps {
  /** The card's contents. */
  children: ReactNode;
  /** The panel beside the form: LoginBrand, or its placeholder. */
  brand: ReactNode;
  /** The logo at the panel's top start corner. */
  mark?: ReactNode;
  /** Above the card: the theme menu in the corner, dialogs. */
  before?: ReactNode;
  /** Under the card: company name and links. */
  footer?: ReactNode;
  /** The footer holds only what a narrow window needs, so a wide one leaves it out. */
  footerNarrowOnly?: boolean;
  /** The demo card is a little wider. */
  size?: "default" | "wide";
  cardClassName?: string;
}

/**
 * The login page's frame: the backdrop, and on it a dark shell holding the
 * brand panel and the form's panel (logo and corner controls, card, footer).
 * Layout and background follow the admin's settings through app/login.css,
 * so the page and its loading skeleton (components/boot-skeleton/
 * login-skeleton.tsx) share this and come out the same on the first paint.
 */
export function LoginFrame({ children, brand, mark, before, footer, footerNarrowOnly, size = "default", cardClassName }: LoginFrameProps) {
  return (
    <div className="login-frame">
      <div aria-hidden="true" className="login-backdrop" />
      <div className="login-stage">
        <div className="login-shell">
          {brand}
          <div className="login-panel" data-size={size === "wide" ? "wide" : undefined}>
            {before}
            <div className="login-mark">{mark}</div>
            <div className={cn("login-card", cardClassName)}>{children}</div>
            {footer ? <div className="login-footer" data-narrow-only={footerNarrowOnly ? "" : undefined}>{footer}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
