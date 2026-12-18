import { readdir, readFile, lstat } from "node:fs/promises";
import path from "node:path";

export async function detectProject() {
  const colors = new Map<string, number>(),
    fonts = new Map<string, number>(),
    dirs = new Map<string, number>();
  const count = (map: Map<string, number>, key: string, n = 1) =>
    map.set(key, (map.get(key) ?? 0) + n);
  const top = (map: Map<string, number>, limit: number) =>
    [...map]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([value, count]) => ({ value, count }));
  const sources: string[] = [];
  const queue = ["."];
  let visited = 0;
  while (queue.length && visited < 5000) {
    const dir = queue.shift()!;
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (++visited > 5000) break;
      const file = path.posix.join(dir, entry.name);
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (
          dir === "." &&
          !/^(src|styles|app|pages|components|public|static|assets|images|icons|web)$/i.test(
            entry.name,
          )
        )
          continue;
        if (
          /^(node_modules|dist|vendor|build|coverage|out|generated)$/i.test(
            entry.name,
          ) ||
          file.split("/").length > 6
        )
          continue;
        if (/^(assets|images|icons|img)$/i.test(entry.name))
          count(dirs, file, 0);
        queue.push(file);
      } else if (entry.isFile()) {
        if (dir !== "." && /\.(svg|png|jpe?g|webp|avif)$/i.test(file))
          count(dirs, dir);
        if (
          sources.length >= 100 ||
          !/\.(css|scss|less|vue|svelte)$/i.test(file) ||
          /\.min\.css$/i.test(file) ||
          (await lstat(file)).size > 512000
        )
          continue;
        const css = (await readFile(file, "utf8")).replace(
          /\/\*[\s\S]*?\*\//g,
          "",
        );
        sources.push(file);
        for (const m of css.matchAll(/:\s*(#[\da-f]{6}|#[\da-f]{3})\b/gi)) {
          const hex = m[1].toLowerCase();
          count(
            colors,
            hex.length === 4
              ? "#" + [...hex.slice(1)].map((c) => c + c).join("")
              : hex,
          );
        }
        for (const m of css.matchAll(
          /font-family\s*:\s*["']?([\p{L}\d _-]{1,60})["']?\s*[,;}]/giu,
        )) {
          const font = m[1].trim();
          if (font && !/^(inherit|initial|unset|revert)$/i.test(font))
            count(fonts, font);
        }
      }
    }
  }
  return {
    colors: top(colors, 8),
    fonts: top(fonts, 4),
    assetDirectories: top(dirs, 8),
    sources,
    truncated: visited > 5000 || sources.length >= 100,
  };
}

export function rank<T>(
  list: T[],
  query: string,
  describe: (item: T) => string,
) {
  const tokens = new Set(
    query.toLowerCase().match(/[a-z0-9]+|[\p{Script=Han}]+/gu) ?? [],
  );
  for (const word of [...tokens])
    if (/^\p{Script=Han}/u.test(word))
      for (let i = 1; i < word.length; i++)
        tokens.add(word.slice(i - 1, i + 1));
  return list
    .map((item) => {
      const text = describe(item).toLowerCase();
      const matched = [...tokens].filter((t) => text.includes(t));
      return {
        item,
        matched,
        score: matched.reduce((v, t) => v + t.length, 0),
      };
    })
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}
