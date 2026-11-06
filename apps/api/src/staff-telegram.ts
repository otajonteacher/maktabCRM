import { Injectable } from "@nestjs/common";
// Fixed HTTPS origin; message text, chat and external users never choose a URL.
@Injectable()
export class StaffTelegramProvider {
  ready() {
    return (
      /^\d{5,20}:[A-Za-z0-9_-]{20,200}$/.test(
        process.env.STAFF_TELEGRAM_BOT_TOKEN || "",
      ) &&
      /^[A-Za-z0-9_]{5,32}bot$/i.test(process.env.STAFF_TELEGRAM_BOT_NAME || "")
    );
  }
  botName() {
    return this.ready() ? process.env.STAFF_TELEGRAM_BOT_NAME! : null;
  }
  async request(
    method: "sendMessage" | "getUpdates",
    body: Record<string, unknown>,
  ) {
    if (!this.ready()) throw Error("TELEGRAM_NOT_CONFIGURED");
    const response = await fetch(
      "https://api.telegram.org/bot" +
        process.env.STAFF_TELEGRAM_BOT_TOKEN +
        "/" +
        method,
      {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw Error("TELEGRAM_UNAVAILABLE");
    }
    const reader = response.body?.getReader();
    if (!reader) throw Error("TELEGRAM_RESPONSE");
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.length;
        if (size > 262144) throw Error("TELEGRAM_RESPONSE");
        parts.push(next.value);
      }
    } finally {
      await reader.cancel();
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  }
  async send(
    chat: string,
    text: string,
  ): Promise<"ACCEPTED" | "FAILED" | "UNKNOWN"> {
    if (!/^\d{1,18}$/.test(chat)) return "FAILED";
    try {
      const result = await this.request("sendMessage", {
        chat_id: chat,
        text,
        link_preview_options: { is_disabled: true },
      });
      return result.ok === true ? "ACCEPTED" : "FAILED";
    } catch {
      return "UNKNOWN";
    }
  }
  async updates(offset: number) {
    const result = await this.request("getUpdates", {
      offset,
      limit: 100,
      timeout: 0,
      allowed_updates: ["message"],
    });
    if (
      !result.ok ||
      !Array.isArray(result.result) ||
      result.result.length > 100
    )
      throw Error("TELEGRAM_RESPONSE");
    return result.result as {
      update_id: number;
      message?: {
        text?: string;
        from?: { id: number; is_bot?: boolean };
        chat?: { id: number; type: string };
      };
    }[];
  }
}
