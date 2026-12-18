// 每个图形共享同一坐标系，颜色与描边由整套参数控制。
const shapes = new Map([
  ["search", '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>'],
  ["plus", '<path d="M4 12h16M12 4v16"/>'],
  ["check", '<path d="m4 12 5 5 11-11"/>'],
  ["close", '<path d="M5 5l14 14M19 5 5 19"/>'],
  ["download", '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'],
  ["upload", '<path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4"/>'],
  ["home", '<path d="M3 11l9-8 9 8M5 10v11h5v-7h4v7h5V10"/>'],
  [
    "settings",
    '<path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  ],
  ["user", '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 6 0 0 1 16 0"/>'],
  ["menu", '<path d="M3 5h18M3 12h18M3 19h18"/>'],
  ["arrow-right", '<path d="M3 12h18m-7-7 7 7-7 7"/>'],
  ["heart", '<path d="M12 21 4 13C-2 6 7 0 12 6c5-6 14 0 8 7Z"/>'],
]);
export function iconSet(get: (key: string) => string | undefined) {
  const size = Number(get("size") ?? 24),
    stroke = Number(get("stroke-width") ?? 2),
    color = get("color") ?? "currentColor";
  if (
    !Number.isInteger(size) ||
    size < 8 ||
    size > 1024 ||
    !(stroke >= 0.5 && stroke <= 3) ||
    !/^(currentColor|#[a-fA-F0-9]{6})$/.test(color)
  )
    throw Error(
      "尺寸为 8–1024 整数，描边为 0.5–3，颜色为 currentColor 或六位十六进制色值",
    );
  return (get("names") ?? "").split(",").map((s) => {
    const id = s.trim(),
      shape = shapes.get(id);
    if (!shape) throw Error("支持的图标：" + [...shapes.keys()].join(","));
    const bytes = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        size +
        '" height="' +
        size +
        '" viewBox="0 0 24 24" fill="none" stroke="' +
        color +
        '" stroke-width="' +
        stroke +
        '" stroke-linecap="round" stroke-linejoin="round">' +
        shape +
        "</svg>",
    );
    return { id, file: id + ".svg", kind: "icon", bytes };
  });
}
