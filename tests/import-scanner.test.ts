import { describe, expect, it } from "vitest";
import { createServer, Server } from "node:net";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url),
  { scannerReady, scanXlsx } = require("../apps/api/dist/import-scanner");
async function daemon(
  options: { version?: string; reply?: string; silent?: boolean } = {},
) {
  const server = createServer((socket) => {
    let data = Buffer.alloc(0),
      mode = "",
      received = 0;
    socket.on("data", (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (!mode) {
        const at = data.indexOf(0);
        if (at === -1) return;
        mode = data.subarray(0, at).toString();
        data = data.subarray(at + 1);
        if (mode === "zVERSION") {
          if (!options.silent)
            socket.end(
              (options.version ??
                `ClamAV 1.5.4/28140/${new Date().toUTCString()}`) + "\0",
            );
          return;
        }
      }
      if (mode === "zINSTREAM")
        while (data.length >= 4) {
          const size = data.readUInt32BE(0);
          if (data.length < 4 + size) return;
          data = data.subarray(4 + size);
          received += size;
          if (!size) {
            expect(received).toBe(100000);
            socket.end((options.reply ?? "stream: OK") + "\0");
            return;
          }
        }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
describe("local ClamAV INSTREAM adapter protocol and fail-closed responses", () => {
  it("sends chunked private bytes and accepts only an exact clean reply with recent definitions", async () => {
    const d = await daemon();
    try {
      await expect(
        scanXlsx(Buffer.alloc(100000), d.port),
      ).resolves.toBeUndefined();
    } finally {
      await d.close();
    }
  });
  it("refuses detected malware, unknown replies and stale/malformed definition metadata", async () => {
    for (const reply of [
      "stream: Eicar-Test-Signature FOUND",
      "stream: ERROR",
      "other: OK",
      "",
    ]) {
      const d = await daemon({ reply });
      try {
        await expect(scanXlsx(Buffer.alloc(100000), d.port)).rejects.toThrow();
      } finally {
        await d.close();
      }
    }
    for (const version of [
      "ClamAV 1.5.4/28140/Sun Sep 27 06:26:12 2020",
      "invalid",
    ]) {
      const d = await daemon({ version });
      try {
        await expect(scannerReady(d.port)).rejects.toThrow();
      } finally {
        await d.close();
      }
    }
  });
  it("times out when a local daemon accepts the connection but never answers", async () => {
    const d = await daemon({ silent: true });
    try {
      await expect(scannerReady(d.port)).rejects.toThrow("timeout");
    } finally {
      await d.close();
    }
  }, 20000);
  it("refuses a missing daemon instead of bypassing the scan", async () => {
    const d = await daemon();
    const port = d.port;
    await d.close();
    await expect(scannerReady(port)).rejects.toThrow();
  });
});
