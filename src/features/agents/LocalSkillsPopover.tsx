import { Popover } from "@base-ui/react/popover";
import { FolderOpenIcon, InboxIcon, XIcon } from "lucide-react";
import { renderEmojiSafeText } from "@/components/EmojiSafeText";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DiscoveredSkill } from "@/shared/discovery";
import { tr } from "@/shared/language";

interface LocalSkillsPopoverProps {
  agentName: string;
  rows: DiscoveredSkill[];
  conflictPaths: ReadonlySet<string>;
  busy: boolean;
  onDetail: (row: DiscoveredSkill) => void;
  onReveal: (path: string) => void;
  onAdopt: (rows: DiscoveredSkill[]) => void;
  onCompare: () => void;
}

export function LocalSkillsPopover({
  agentName,
  rows,
  conflictPaths,
  busy,
  onDetail,
  onReveal,
  onAdopt,
  onCompare,
}: LocalSkillsPopoverProps) {
  if (!rows.length) return null;
  const title = tr(`仅在 ${agentName} 中`, `Only in ${agentName}`);
  const ready = rows.filter((row) => !conflictPaths.has(row.path));
  const close = tr("关闭", "Close");

  return (
    <Popover.Root modal={false}>
      <Popover.Trigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="max-w-48 text-xs data-popup-open:bg-accent sm:text-xs"
            title={title}
          />
        }
      >
        <InboxIcon />
        <span className="truncate">{title}</span>
        <Badge variant="secondary" className="tabular-nums">
          {rows.length}
        </Badge>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="end"
          sideOffset={6}
          collisionPadding={{ top: 76, right: 12, bottom: 12, left: 12 }}
          className="z-50"
        >
          <Popover.Popup
            initialFocus={() => null}
            className="flex max-h-[min(28rem,var(--available-height))] w-96 max-w-[calc(100vw-24px)] flex-col overflow-y-auto rounded-xl border bg-popover text-popover-foreground shadow-lg/10 outline-none"
          >
            <div className="shrink-0 border-b px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <Popover.Title className="truncate font-semibold text-sm" title={title}>
                  {title}
                </Popover.Title>
                <Popover.Close
                  render={
                    <Button size="icon-xs" variant="ghost" aria-label={close} title={close} />
                  }
                >
                  <XIcon />
                </Popover.Close>
              </div>
              <Popover.Description className="mt-1 text-muted-foreground text-xs">
                {tr(
                  "这些 Skill 尚未收进库，收进后仍会在当前工具中启用。",
                  "These skills will stay enabled in this tool when added to your library.",
                )}
              </Popover.Description>
            </div>
            <ul className="min-h-14 divide-y overflow-y-auto overscroll-contain">
              {rows.map((row) => {
                const conflict = conflictPaths.has(row.path);
                const reveal = tr(`在访达中打开 ${row.name}`, `Reveal ${row.name}`);
                return (
                  <li
                    key={row.path}
                    className="flex items-center gap-2 px-4 py-2.5 hover:bg-accent/40"
                  >
                    <Popover.Close
                      className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => onDetail(row)}
                    >
                      <span className="w-full truncate font-medium text-sm" title={row.name}>
                        {renderEmojiSafeText(row.name)}
                      </span>
                      <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
                        {row.status === "externalLink"
                          ? tr("外部软链", "External link")
                          : tr("独立文件夹", "Local folder")}
                        {conflict && (
                          <Badge variant="warning" size="sm">
                            {tr("同名差异", "Differs")}
                          </Badge>
                        )}
                      </span>
                    </Popover.Close>
                    <Button
                      aria-label={reveal}
                      title={reveal}
                      variant="ghost"
                      size="icon-xs"
                      className="text-muted-foreground"
                      onClick={() => onReveal(row.path)}
                    >
                      <FolderOpenIcon />
                    </Button>
                    <Button
                      disabled={busy}
                      size="xs"
                      variant="outline"
                      onClick={() => (conflict ? onCompare() : onAdopt([row]))}
                    >
                      {conflict ? tr("对比并处理", "Resolve") : tr("收进库", "Add to library")}
                    </Button>
                  </li>
                );
              })}
            </ul>
            <div className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2.5">
              <Button disabled={busy} size="xs" variant="ghost" onClick={onCompare}>
                {tr("扫描并对比", "Compare in Scan")}
              </Button>
              {ready.length > 0 && rows.length > 1 && (
                <Button disabled={busy} size="xs" onClick={() => onAdopt(ready)}>
                  {ready.length === rows.length
                    ? tr("全部收进库", "Add all to library")
                    : tr(`收进无冲突项（${ready.length}）`, `Add ready (${ready.length})`)}
                </Button>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
