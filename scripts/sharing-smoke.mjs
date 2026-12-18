// 无浏览器自动化：在 Node 中运行真实接收页面脚本、WebCrypto 和 WebRTC UDP 通道。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { webcrypto } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import { RTCPeerConnection } from "werift";

const root = fileURLToPath(new URL("../", import.meta.url));
const build = path.resolve(root, process.env.ITERLAY_SHARING_BUILD_DIR || "dist-electron");
const { SharingIdentity, sharingApiBaseUrl } = await import(pathToFileURL(path.join(build, "electron/sharing-identity.js")).href);
const { ManagerPublicShareClient } = await import(pathToFileURL(path.join(build, "electron/public-share-client.js")).href);
const directory = await mkdtemp(path.join(os.tmpdir(), "iterlay-sharing-smoke-"));
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const large = Buffer.alloc(3 * 1024 * 1024, 90);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const server = createServer((request, response) => {
  if (request.url === "/local/manifest") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ title: "协议验收", kind: "image", items: [
      { path: "/image", name: "pixel.png", contentType: "image/png" },
      { path: "/large", name: "large.bin", contentType: "application/octet-stream" }
    ] }));
  } else if (request.url === "/local/image" || request.url === "/local/large") {
    response.setHeader("Content-Type", request.url.endsWith("image") ? "image/png" : "application/octet-stream");
    response.end(request.url.endsWith("image") ? image : large);
  } else { response.statusCode = 404; response.end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const client = new ManagerPublicShareClient(new SharingIdentity(directory, "0.1.71"), sharingApiBaseUrl());
const windows = [];
try {
  const shared = await client.start(`http://127.0.0.1:${server.address().port}/local`);
  const publicURL = new URL(shared.url);
  assert(publicURL.hash.startsWith("#k="));
  const shell = await fetch(publicURL);
  assert.equal(shell.status, 200);
  const html = await shell.text();
  assert(!html.includes("large.bin"));
  assert(!html.includes(publicURL.hash.slice(3)));
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
  assert(script, "接收页面脚本缺失");
  const runViewer = async (direct) => {
    const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ""), { url: shared.url, runScripts: "outside-only" });
    windows.push(dom.window);
    const window = dom.window;
    const received = [];
    Object.defineProperty(window, "crypto", { value: webcrypto });
    Object.assign(window, { TextEncoder: globalThis.TextEncoder, TextDecoder: globalThis.TextDecoder, Blob: globalThis.Blob, fetch, RTCPeerConnection: direct ? RTCPeerConnection : undefined });
    window.AbortSignal = AbortSignal;
    window.URL.createObjectURL = (blob) => { received.push(blob); return "blob:https://example.test/" + received.length; };
    window.URL.revokeObjectURL = () => {};
    window.IntersectionObserver = class {
      constructor(callback) { this.callback = callback; }
      observe(target) { globalThis.queueMicrotask(() => this.callback([{ target, isIntersecting: true }])); }
      unobserve() {}
    };
    await window.eval(`(async()=>{${script}\n})()`);
    const deadline = Date.now() + 40_000;
    while (received.length < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(received.length, 2, `接收端未获取文件：${window.document.querySelector('#status').textContent}; ${window.document.querySelector('#items').textContent}`);
    assert.equal(digest(Buffer.from(await received[0].arrayBuffer())), digest(image));
    assert.equal(digest(Buffer.from(await received[1].arrayBuffer())), digest(large));
    assert.equal(window.document.querySelector('#mode').textContent, direct ? "设备直连 · 已加密" : "加密中继");
    window.dispatchEvent(new window.Event("pagehide"));
    window.close();
  };
  await runViewer(true);
  await runViewer(false);
  const plain = new URL(publicURL); plain.hash = ""; plain.pathname += "image";
  assert.equal((await fetch(plain)).status, 404);
  await client.stop();
  assert.equal((await fetch(publicURL)).status, 410);
  console.log(JSON.stringify({ service: publicURL.host, authentication: "passed", realUDPDirect: "passed", encryptedHTTPSFallback: "passed", receiverScript: "passed", largeFileBytes: large.length, sha256: digest(large), plaintextPath: 404, closedLink: 410, browserVisualCheck: "not_run" }, null, 2));
} finally {
  for (const window of windows) { window.dispatchEvent(new window.Event("pagehide")); window.close(); }
  await client.stop();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
