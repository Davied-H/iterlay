import { useState } from "react";
import { useUiText } from "@/i18n";
import { Button } from "./button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./dialog";

interface Confirmation {
  title: string;
  description: string;
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export function useConfirmAction() {
  const uiText = useUiText();
  const [request, setRequest] = useState<Confirmation | null>(null);
  const cancel = () => setRequest(null);
  const dialog = (
    <Dialog open={Boolean(request)} onOpenChange={open => { if (!open) cancel(); }}>
      <DialogContent confirmation role="alertdialog" onPointerDownOutside={event => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{request?.title}</DialogTitle>
          <DialogDescription>{request?.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={cancel}>{uiText("取消")}</Button>
          <Button type="button" variant={request?.destructive ? "destructive" : "default"}
            onClick={() => {
              setRequest(null);
              request?.onConfirm();
            }}>
            {request?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { confirmAction: setRequest, confirmationDialog: dialog };
}
