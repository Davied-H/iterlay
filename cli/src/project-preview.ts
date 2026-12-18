import path from "node:path";
import { writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";

type Item = {
  file: string;
  id: string;
  selected: number | null;
  choices: {
    candidate: number;
    ready: boolean;
    cache: string;
    sha256?: string;
    width?: number;
    height?: number;
  }[];
};
export async function preview(dir: string, runId: string, items: Item[]) {
  const html = path.resolve(dir, "preview.html");
  const rows = items
    .map(
      (item, i) =>
        `<fieldset><legend>${item.file}</legend><div class="grid">${item.choices.map((c) => `<label><input type="radio" name="asset${i}" data-id="${item.id}" value="${c.candidate}" data-hash="${c.sha256 ?? ""}" ${item.selected === c.candidate ? "checked" : ""} ${c.ready ? "" : "disabled"}><span>${c.ready ? `<img loading="lazy" src="./${encodeURIComponent(path.basename(c.cache))}" alt="${item.id} 候选 ${c.candidate}">` : "<em>暂不可用</em>"}<b>候选 ${c.candidate}<small>${c.ready ? c.width + " × " + c.height : "待处理"}</small></b></span></label>`).join("")}</div></fieldset>`,
    )
    .join("");
  const nonce = randomUUID();
  const body = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'"><title>Iterlay · 选择交付版本</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:#182338;font:15px/1.5 system-ui}header{position:sticky;top:0;background:#fff;z-index:1;border-bottom:1px solid #dde3ec}header div,main{max-width:1180px;margin:auto;padding:20px 4%}header div{display:flex;align-items:center;gap:16px;flex-wrap:wrap}strong{margin-right:auto}output,small,p{color:#58657a}button{font:inherit;border:0;padding:9px 16px;border-radius:8px;background:#2459d6;color:white;cursor:pointer}button:disabled{opacity:.5;cursor:default}fieldset{border:0;padding:0;margin:28px 0;min-width:0}legend{font-size:19px;font-weight:650;overflow-wrap:anywhere;margin-bottom:12px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,225px),1fr));gap:14px}label{position:relative;cursor:pointer;max-width:550px}input{position:absolute;opacity:0}span{display:block;border-radius:12px;border:2px solid transparent;background:white;overflow:hidden;transition:border-color .16s}label:hover span{border-color:#a5b8df}input:checked+span{border-color:#2459d6;color:#2459d6}input:checked+span b:before{content:'✓ ' }input:focus-visible+span,button:focus-visible{outline:3px solid #659afa;outline-offset:3px}img,em{display:block;width:100%;height:235px;object-fit:contain;background:repeating-conic-gradient(#eef0f4 0 25%,#fafbfc 0 50%) 0/20px 20px}b{display:block;padding:12px}small{float:right;font-weight:400}em{padding:40px}
</style><header><div><strong>Iterlay　选择交付版本</strong><output></output><button disabled>下载选择清单</button></div></header><main><p>每项选一个版本，下载清单后交给 Agent 应用。页面不会修改项目。</p>${rows}</main>
<script nonce="${nonce}">
const button=document.querySelector('button'),total=document.querySelectorAll('fieldset').length;
function choices(){return [...document.querySelectorAll('input:checked:enabled')].map(el=>({id:el.dataset.id,candidate:Number(el.value),sha256:el.dataset.hash}))}
function update(){const n=choices().length;document.querySelector('output').textContent='已选 '+n+' / '+total;button.disabled=n!==total}
document.addEventListener('change',update);update();
button.onclick=()=>{const a=document.createElement('a');a.download='iterlay-${runId}.json';a.href=URL.createObjectURL(new Blob([JSON.stringify({runId:'${runId}',selections:choices()},null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)};
</script></html>`;
  const tmp = html + "." + nonce;
  await writeFile(tmp, body, { flag: "wx", mode: 0o600 });
  await rename(tmp, html);
  return { html, runId, total: items.length };
}
