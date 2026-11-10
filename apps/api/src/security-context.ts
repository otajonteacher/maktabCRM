import { AsyncLocalStorage } from "node:async_hooks";
import { Request } from "express";
import { loginAddress } from "./login-address";
import { config } from "./config";
import { digest } from "./crypto";
export type SecurityRequestContext = {
  schoolId?: string;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  securityVersion?: number;
  requestHash?: string;
  exporting?: boolean;
  generatedRows?: number;
  exportReason?: string;
  sessionId?: string;
  ipHash?: string;
  ipMasked?: string;
  device: string;
  path: string;
  method: string;
};
export const securityContext = new AsyncLocalStorage<SecurityRequestContext>();
export function securityRequest(req: Request): SecurityRequestContext {
  let ipHash: string | undefined, ipMasked: string | undefined;
  try {
    const ip = loginAddress(req, config.loginProxyMode);
    ipHash = digest("security-ip:" + ip);
    ipMasked = ip.includes(":")
      ? ip.split(":").slice(0, 3).join(":") + ":…"
      : ip.split(".").slice(0, 2).join(".") + ".•.•";
  } catch {}
  const ua = req.get("user-agent") || "",
    browser = /Edg\//.test(ua)
      ? "Edge"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Noma’lum brauzer",
    os = /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Macintosh/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "Noma’lum qurilma";
  return {
    ipHash,
    ipMasked,
    device: browser + " · " + os,
    path: req.path.replace(/^\/api/, ""),
    method: req.method,
  };
}

export function securityWatermark() {
  const c = securityContext.getStore();
  return c?.actorName
    ? c.actorName +
        " · " +
        new Intl.DateTimeFormat("uz-UZ", {
          timeZone: "Asia/Tashkent",
          dateStyle: "short",
          timeStyle: "medium",
        }).format(new Date()) +
        " · WM-" +
        digest(c.sessionId + ":" + c.path + ":" + Date.now())
          .slice(0, 12)
          .toUpperCase()
    : null;
}
