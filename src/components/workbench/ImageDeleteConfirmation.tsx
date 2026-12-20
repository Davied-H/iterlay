import { useUiText } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ImageDeleteConfirmation({ count, busy, onCancel, onConfirm }: {
  count: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}): React.ReactElement {
  const uiText = useUiText();
  return (
    <Dialog open={count > 0} onOpenChange={open => { if (!open && !busy) onCancel(); }}>
      <DialogContent
        confirmation
        onOpenAutoFocus={event => {
          event.preventDefault();
          if (event.target instanceof HTMLElement) event.target.focus();
        }}
        onKeyDown={event => {
          // 初始焦点在窗口上，切到按钮后由按钮自己处理回车。
          if (event.target !== event.currentTarget || event.key !== "Enter" || event.nativeEvent.isComposing || event.repeat || busy) return;
          event.preventDefault();
          onConfirm();
        }}
      >
        <DialogHeader>
          <DialogTitle>{count > 1 ? uiText("删除 {{ui:0}} 张图片？", [count]) : uiText("删除图片？")}</DialogTitle>
          <DialogDescription>{uiText("自动清理前可从回收站恢复，评论会保留。")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>{uiText("取消")}</Button>
          <Button variant="destructive" disabled={busy} aria-keyshortcuts="Enter" onClick={onConfirm}>
            {busy ? uiText("正在移入回收站…") : <>{uiText("移入回收站")}<kbd aria-hidden="true">↵</kbd></>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
