import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "iterlay-web-"));
const site = join(temp, "website");
const source = join(temp, "source");
const cli = (cwd, ...args) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [process.env.ITERLAY_TEST_CLI || join(root, "cli/dist/main.js"), ...args, "--no-launch", "--json"],
      { cwd, encoding: "utf8" },
    ),
  ).data;
try {
  mkdirSync(source);
  mkdirSync(site);
  cpSync(join(root, "shared"), join(temp, "shared"), { recursive: true });
  for (const name of [
    "src",
    "public",
    "scripts",
    "package.json",
    "index.html",
    "vite.config.ts",
    "tsconfig.json",
    "postcss.config.cjs",
  ])
    cpSync(join(root, "website", name), join(site, name), { recursive: true });
  symlinkSync(
    resolve(root, "website/node_modules"),
    join(site, "node_modules"),
    "junction",
  );
  const detected=cli(site,"project","detect");
  assert(detected.fonts.some(f=>f.value==="Inter"));
  assert(detected.colors.length && detected.assetDirectories.length);
  cli(source, "project", "init");
  const icons = cli(
    source,
    "icon",
    "set",
    "--names",
    "search,home,settings,download,upload,plus,user,menu,check,close,arrow-right,heart",
    "--color",
    "#2463EB",
    "--stroke-width",
    "1.75",
  );
  cli(source, "pack", "export", "--run", icons.runId, "--out", "ui");
  cli(site, "project", "init", "--out", "public/iterlay-icons");
  const batch = cli(site, "pack", "import", "--input", join(source, "ui"));
  assert.equal(batch.items.length, 12);
  cli(site, "export", "--run", batch.runId);
  const index = join(site, "index.html");
  writeFileSync(
    index,
    readFileSync(index, "utf8").replace(
      "</head>",
      '<link rel="icon" href="%BASE_URL%iterlay-icons/home.svg"></head>',
    ),
  );
  execFileSync("npm", ["run", "build"], { cwd: site, stdio: "inherit" });
  assert.match(
    readFileSync(join(site, "dist/index.html"), "utf8"),
    /iterlay-icons\/home.svg/,
  );
  for (const item of batch.items)
    assert.deepEqual(
      readFileSync(join(source, "ui", item.file)),
      readFileSync(join(site, "dist/iterlay-icons", item.file)),
    );
  console.log("官网生产构建成功，12 个图标均与原素材包一致");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
