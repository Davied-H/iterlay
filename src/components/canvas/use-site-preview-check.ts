import { useEffect, useState } from "react";
import { getImageWorkbenchApi, hasImageWorkbenchApi } from "@/lib/image-workbench-api";
import type { SitePreviewCheck } from "@shared/canvas-link";

export function useSitePreviewCheck(source: string | undefined, enabled: boolean, reload: number) {
  const api = hasImageWorkbenchApi() ? getImageWorkbenchApi() : undefined;
  const check = api?.checkSitePreview;
  const key = `${source}:${reload}`;
  const [state, setState] = useState<{ key: string; result: SitePreviewCheck }>();
  useEffect(() => {
    if (!source || !enabled || typeof check !== "function") return;
    let active = true;
    void check(source, window.location.origin).then(result => {
      if (active) setState({ key, result });
    }).catch(() => {
      if (active) setState({ key, result: { status: "unknown" } });
    });
    return () => { active = false; };
  }, [source, enabled, key, check]);
  const checking = enabled && typeof check === "function" && state?.key !== key;
  return { checking, result: state?.key === key ? state.result : undefined };
}
