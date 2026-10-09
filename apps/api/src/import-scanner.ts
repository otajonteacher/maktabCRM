import { connect } from "node:net";
// INSTREAM sends private bytes to the local daemon. No filename, shell command or external scanning service.
function daemon(
  command: string,
  buffer?: Buffer,
  port = 3310,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: "127.0.0.1", port });
    let reply = "";
    let settled = false;
    const deadline = setTimeout(() => finish(Error("Scanner timeout")), 15000);
    function finish(error?: Error) {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      socket.destroy();
      if (error) reject(error);
      else resolve(reply.replace(/\0.*$/s, "").trim());
    }
    socket.on("error", () => finish(Error("Scanner unavailable")));
    socket.on("end", () => finish());
    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
      if (reply.length > 1024) finish(Error("Scanner response"));
      else if (reply.includes("\0")) finish();
    });
    socket.on("connect", async () => {
      try {
        socket.write(`z${command}\0`);
        if (buffer) {
          for (let start = 0; start < buffer.length; start += 65536) {
            const chunk = buffer.subarray(start, start + 65536),
              size = Buffer.alloc(4);
            size.writeUInt32BE(chunk.length);
            socket.write(size);
            if (!socket.write(chunk))
              await new Promise<void>((resolve, reject) => {
                const closed = () => {
                  socket.removeListener("drain", drained);
                  reject(Error("Scanner closed"));
                };
                const drained = () => {
                  socket.removeListener("close", closed);
                  resolve();
                };
                socket.once("drain", drained);
                socket.once("close", closed);
              });
          }
          socket.write(Buffer.alloc(4));
        }
      } catch {
        finish(Error("Scanner unavailable"));
      }
    });
  });
}
export async function scannerReady(port = 3310): Promise<void> {
  const version = await daemon("VERSION", undefined, port);
  const match = /^ClamAV [\d.]+(?:[^/]*)\/\d+\/(.+)$/.exec(version);
  if (!match) throw Error("Scanner response");
  const updated = Date.parse(match[1]);
  if (
    !Number.isFinite(updated) ||
    Date.now() - updated > 7 * 86400000 ||
    updated > Date.now() + 86400000
  )
    throw Error("Scanner database stale");
}
export async function scanXlsx(buffer: Buffer, port = 3310): Promise<void> {
  await scannerReady(port);
  const reply = await daemon("INSTREAM", buffer, port);
  if (reply !== "stream: OK")
    throw Error(
      reply.endsWith(" FOUND") ? "Unsafe file" : "Scanner unavailable",
    );
}
