import { useRef, type ComponentProps, type KeyboardEvent, type MutableRefObject, type ReactElement } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight, type LucideIcon } from "lucide-react";
import { useOverlayInteraction, useScopedOverlayState } from "./overlay-interaction";
import "./action-menu.css";

interface ActionMenuEntryBase {
  id: string;
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  selected?: boolean;
}
export type ActionMenuEntry = ActionMenuEntryBase & (
  | { onSelect: () => void; shortcut?: string; restoreFocus?: boolean; groups?: never }
  | { groups: ActionMenuGroup[]; onSelect?: never; shortcut?: never; restoreFocus?: never }
);
export type ActionMenuGroup = ActionMenuEntry[];

/** 自定义操作菜单；仅复用 Radix 的定位、焦点和键盘行为，外观完全独立。 */
export function ActionMenu({ label, trigger, groups, side = "right", align = "start", onOpenChange }: {
  label: string;
  trigger: ReactElement;
  groups: ActionMenuGroup[];
  side?: ComponentProps<typeof Menu.Content>["side"];
  align?: ComponentProps<typeof Menu.Content>["align"];
  onOpenChange?: (open: boolean) => void;
}): ReactElement {
  const skipRestoreFocus = useRef(false);
  const state = useScopedOverlayState(undefined, false, open => {
    if (open) skipRestoreFocus.current = false;
    onOpenChange?.(open);
  });
  return <Menu.Root modal={false} {...state}>
    <Menu.Trigger asChild>{trigger}</Menu.Trigger>
    <ActionMenuSurface groups={groups} label={label} side={side} align={align} skipRestoreFocus={skipRestoreFocus} />
  </Menu.Root>;
}

function ActionMenuSurface({ groups, label, sub = false, side, align, skipRestoreFocus }: {
  groups: ActionMenuGroup[];
  label: string;
  sub?: boolean;
  side?: ComponentProps<typeof Menu.Content>["side"];
  align?: ComponentProps<typeof Menu.Content>["align"];
  skipRestoreFocus: MutableRefObject<boolean>;
}): ReactElement {
  const interactive = useOverlayInteraction();
  const items = useRef(new Map<string, HTMLDivElement>());
  const visibleGroups = groups.filter(group => group.length);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1) return;
    // 子菜单通过 Portal 冒泡时，只处理当前层；不在任何输入控件中抢占按键。
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-action-menu-content]") !== event.currentTarget || target.closest("input, textarea, [contenteditable=true]")) return;
    const action = visibleGroups.flat().find(item => !item.groups && !item.disabled && item.shortcut?.toLowerCase() === event.key.toLowerCase());
    if (!action) return;
    event.preventDefault(); event.stopPropagation();
    items.current.get(action.id)?.click();
  };
  const contents = <>      {visibleGroups.map((group, index) => <Menu.Group key={group[0].id}>
        {index > 0 ? <Menu.Separator className="action-menu__separator" /> : null}
        {group.map(action => {
          const Icon = action.icon;
          const row = <>
            <Icon className="action-menu__icon" size={16} strokeWidth={1.7} aria-hidden="true" />
            <span className="action-menu__label">{action.label}</span>
            {action.groups ? <ChevronRight className="action-menu__trailing" size={14} aria-hidden="true" />
              : action.shortcut ? <kbd className="action-menu__shortcut" aria-hidden="true">{action.shortcut.toUpperCase()}</kbd>
              : action.selected ? <Check className="action-menu__trailing" size={14} aria-hidden="true" /> : null}
          </>;
          if (action.groups) return <Menu.Sub key={action.id}>
            <Menu.SubTrigger className="action-menu__item" disabled={action.disabled} title={action.label}>{row}</Menu.SubTrigger>
            <ActionMenuSurface sub groups={action.groups} label={action.label} skipRestoreFocus={skipRestoreFocus} />
          </Menu.Sub>;
          return <Menu.Item key={action.id} className="action-menu__item" disabled={action.disabled} title={action.label}
            aria-keyshortcuts={action.shortcut?.toUpperCase()}
            ref={element => { if (element) items.current.set(action.id, element); else items.current.delete(action.id); }}
            onSelect={() => { skipRestoreFocus.current = action.restoreFocus === false; action.onSelect(); }}>{row}</Menu.Item>;
        })}
      </Menu.Group>)}
  </>;
  const surface = { className: "action-menu", "data-action-menu-content": "", "aria-label": label,
    inert: !interactive || undefined, sideOffset: 5, collisionPadding: 12, loop: true, onKeyDown };
  return <Menu.Portal>
    {sub ? <Menu.SubContent {...surface} alignOffset={-4}>{contents}</Menu.SubContent>
      : <Menu.Content {...surface} side={side} align={align} onCloseAutoFocus={event => {
        if (skipRestoreFocus.current) event.preventDefault();
        skipRestoreFocus.current = false;
      }}>{contents}</Menu.Content>}
  </Menu.Portal>;
}
