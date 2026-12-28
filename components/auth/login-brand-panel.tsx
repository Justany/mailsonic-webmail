import type { ReactNode } from "react";
import { withBasePath } from "@/lib/browser-navigation";

export interface LoginBrandPanelProps {
  headline: ReactNode;
  /** The headline's second, quieter half. */
  headlineEnd: ReactNode;
  text: ReactNode;
}

/**
 * The dark panel beside the sign-in form, or under it on a phone
 * (app/login.css). Takes its words, so the skeleton can draw it without the
 * message catalog. The icon is a background: the skeleton takes no <img>.
 */
export function LoginBrandPanel({ headline, headlineEnd, text }: LoginBrandPanelProps) {
  return (
    <div className="login-brand">
      <span className="login-brand-tile" aria-hidden="true">
        <span style={{ backgroundImage: `url(${withBasePath("/branding/MailSonic_Icon.png")})` }} />
      </span>
      <div className="login-brand-headline">
        <span>{headline}</span> <span>{headlineEnd}</span>
      </div>
      <div className="login-brand-text">{text}</div>
    </div>
  );
}
