import { Popover } from "@base-ui/react/popover";
import { ArrowUpRightIcon, CheckIcon, ChevronRightIcon, SearchIcon, XIcon } from "lucide-react";
import * as React from "react";
import { renderEmojiSafeText } from "@/components/EmojiSafeText";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { tr } from "@/shared/language";
import type { AgentAssignment, Skill } from "@/shared/library";
import { skillSearchMatcher } from "@/shared/skill-search";

export interface CategoryGroup {
  key: string;
  id: string | null;
  name: string;
  skills: Skill[];
  enabledCount: number;
  syncing: boolean;
}

function isActiveGroup(group: CategoryGroup) {
  return group.syncing || group.enabledCount > 0;
}

interface ConfigurationProps {
  groups: CategoryGroup[];
  assignments: Map<string, AgentAssignment>;
  showEmpty: boolean;
  onlyEnabled: boolean;
  onOnlyEnabledChange: (value: boolean) => void;
  renderSync: (group: CategoryGroup) => React.ReactNode;
  renderRow: (skill: Skill, highlighted: boolean) => React.ReactNode;
  onExpand: (group: CategoryGroup, query: string) => void;
}

function CategoryCard({
  group,
  assignments,
}: {
  group: CategoryGroup;
  assignments: ConfigurationProps["assignments"];
}) {
  const total = group.skills.length;
  const count = group.enabledCount;
  const direct =
    !group.syncing && count > 0 && count <= 2
      ? group.skills.filter((skill) => assignments.get(skill.id)?.path)
      : [];
  const excluded = group.syncing
    ? group.skills.filter((skill) => assignments.get(skill.id)?.excluded).length
    : 0;
  const status = group.syncing
    ? excluded
      ? tr(`自动同步 · 已排除 ${excluded} 个`, `Auto · ${excluded} excluded`)
      : tr("自动同步中", "Auto-sync on")
    : count
      ? tr("单独启用", "Individual")
      : tr("未启用", "Off");
  const accent = group.syncing ? "bg-success" : "bg-info";

  return (
    <Popover.Trigger
      data-category-card={group.key}
      data-default-skill={direct[0]?.id}
      className="grid h-[114px] min-w-0 cursor-pointer grid-cols-1 grid-rows-[21px_38px_18px] content-between items-center overflow-hidden rounded-xl border bg-card px-3.5 py-[11px] text-left shadow-xs/5 outline-none transition-colors hover:border-ring/60 hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:border-ring data-popup-open:bg-accent/40"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-sm" title={group.name}>
          {renderEmojiSafeText(group.name)}
        </span>
        <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </span>
      {direct.length > 0 ? (
        <span className="grid min-w-0 gap-px text-xs">
          {direct.map((skill) => (
            <span
              key={skill.id}
              data-skill-id={skill.id}
              className="flex min-w-0 items-center gap-1.5"
              title={skill.name}
            >
              <CheckIcon aria-hidden="true" className="size-3.5 shrink-0 text-info-foreground" />
              <span className="truncate">{renderEmojiSafeText(skill.name)}</span>
            </span>
          ))}
        </span>
      ) : total > 40 ? (
        <span
          aria-hidden="true"
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted-foreground/20"
        >
          {count > 0 && (
            <span
              className={cn("block h-full min-w-1.5 rounded-full", accent)}
              style={{ width: `${(count / total) * 100}%` }}
            />
          )}
        </span>
      ) : (
        <span aria-hidden="true" className="grid grid-cols-[repeat(10,5px)] gap-1">
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={cn(
                "size-[5px] rounded-full",
                i < count ? accent : "bg-muted-foreground/20",
              )}
            />
          ))}
        </span>
      )}
      <span
        className={cn(
          "flex items-center justify-between gap-2 text-xs",
          group.syncing
            ? "text-success-foreground"
            : count
              ? "text-info-foreground"
              : "text-muted-foreground",
        )}
      >
        <span className="truncate font-medium" title={status}>
          {status}
        </span>
        <span className="shrink-0 tabular-nums">
          {count} / {total}
          <span className="sr-only">{tr(" 已启用", " enabled")}</span>
        </span>
      </span>
    </Popover.Trigger>
  );
}

function FilterField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <InputGroup>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        aria-label={label}
        placeholder={label}
        type="search"
        size="sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <InputGroupAddon align="inline-end">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={tr("清空搜索", "Clear search")}
            onClick={() => onChange("")}
          >
            <XIcon />
          </Button>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

function CategoryPopup({
  group,
  skillId,
  renderSync,
  renderRow,
  onExpand,
}: Pick<ConfigurationProps, "renderSync" | "renderRow" | "onExpand"> & {
  group: CategoryGroup;
  skillId?: string;
}) {
  const [query, setQuery] = React.useState("");
  const matches = group.skills.filter(skillSearchMatcher(query));
  const expandLabel = tr("打开完整分类", "Open full category");
  const closeLabel = tr("关闭", "Close");
  return (
    <Popover.Portal>
      <Popover.Positioner
        className="z-50"
        align="start"
        sideOffset={6}
        collisionPadding={{ top: 76, right: 12, bottom: 12, left: 12 }}
      >
        <Popover.Popup
          className="flex max-h-[min(28rem,var(--available-height))] w-96 max-w-[calc(100vw-24px)] flex-col overflow-y-auto rounded-xl border bg-popover text-popover-foreground shadow-lg/10 outline-none"
          initialFocus={() => null}
          onKeyDown={(event) => {
            if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "f") return;
            const field =
              event.currentTarget.querySelector<HTMLInputElement>('input[type="search"]');
            if (!field) return;
            event.preventDefault();
            event.stopPropagation();
            field.focus();
            field.select();
          }}
        >
          <div className="flex shrink-0 flex-col gap-2.5 border-b px-4 py-3">
            <div className="flex items-center gap-1">
              <Popover.Title
                className="min-w-0 flex-1 truncate font-semibold text-sm"
                title={group.name}
              >
                {renderEmojiSafeText(group.name)}
              </Popover.Title>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={expandLabel}
                title={expandLabel}
                onClick={() => onExpand(group, query)}
              >
                <ArrowUpRightIcon />
              </Button>
              <Popover.Close
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={closeLabel}
                    title={closeLabel}
                  />
                }
              >
                <XIcon />
              </Popover.Close>
            </div>
            <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
              <span className="tabular-nums">
                {tr(
                  `${group.enabledCount} / ${group.skills.length} 已启用`,
                  `${group.enabledCount} / ${group.skills.length} enabled`,
                )}
              </span>
              {renderSync(group)}
            </div>
            {group.skills.length > 5 && (
              <FilterField
                label={tr("在分类中搜索", "Search in category")}
                value={query}
                onChange={setQuery}
              />
            )}
          </div>
          {matches.length ? (
            <ul className="min-h-12 divide-y overflow-y-auto overscroll-contain">
              {matches.map((skill) => renderRow(skill, skill.id === skillId))}
            </ul>
          ) : (
            <p className="px-4 py-5 text-center text-muted-foreground text-xs">
              {query
                ? tr("没有匹配的 Skill。", "No matching skills.")
                : tr("此分类还没有 Skill。", "This category has no skills yet.")}
            </p>
          )}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

type CardPosition = { x: number; y: number; width: number; top: boolean };

// Measure relative to the grid so scrolling never becomes part of the animation.
function useCategoryMotion(enabled: CategoryGroup[], others: CategoryGroup[], editing: boolean) {
  const root = React.useRef<HTMLDivElement>(null);
  const previous = React.useRef(new Map<string, CardPosition>());
  const layout = JSON.stringify([enabled.map((g) => g.key), others.map((g) => g.key)]);

  React.useLayoutEffect(() => {
    if (
      !root.current ||
      !Element.prototype.animate ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      previous.current.clear();
      return;
    }
    const before = previous.current;
    const after = new Map<string, CardPosition>();
    const cards = root.current.querySelectorAll<HTMLElement>("[data-category-card]");
    for (const card of cards) {
      after.set(card.dataset.categoryCard!, {
        x: card.offsetLeft,
        y: card.offsetTop,
        width: card.offsetWidth,
        top: Boolean(card.closest("[data-enabled-group]")),
      });
    }
    previous.current = after;
    if (editing) return;
    for (const card of cards) {
      const key = card.dataset.categoryCard!;
      const start = before.get(key);
      const end = after.get(key)!;
      if (!start || start.width !== end.width) continue;
      const dx = start.x - end.x;
      const dy = start.y - end.y;
      if (!dx && !dy) continue;
      const zIndex = start.top === end.top ? 1 : 2;
      card.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, zIndex },
          { transform: "translate(0, 0)", zIndex },
        ],
        { duration: 220, easing: "cubic-bezier(.2,.7,.3,1)" },
      );
    }
  }, [layout, editing]);
  return root;
}

export function AgentConfiguration({
  groups,
  assignments,
  showEmpty,
  onlyEnabled,
  onOnlyEnabledChange,
  ...popup
}: ConfigurationProps) {
  // Preserve card positions across consecutive popovers while counts update live.
  const [target, setTarget] = React.useState<{
    key: string;
    skillId?: string;
    enabled: ReadonlySet<string>;
  } | null>(null);
  const active = groups.find((group) => group.key === target?.key);
  const isTop = (group: CategoryGroup) =>
    active && target ? target.enabled.has(group.key) : isActiveGroup(group);
  const top = groups.filter(isTop);
  const others = onlyEnabled
    ? []
    : groups.filter((group) => !isTop(group) && (showEmpty || group.skills.length));
  const gridRef = useCategoryMotion(top, others, Boolean(active));
  const filterLabel = tr("仅看已启用", "Enabled only");

  function grid(items: CategoryGroup[]) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-2.5">
        {items.map((group) => (
          <CategoryCard key={group.key} group={group} assignments={assignments} />
        ))}
      </div>
    );
  }

  return (
    <Popover.Root
      modal={false}
      onOpenChange={(open, details) => {
        const trigger = details.trigger;
        const key = trigger?.getAttribute("data-category-card");
        if (!open || !key) {
          setTarget(null);
          return;
        }
        const clicked = details.event.target;
        const line = clicked instanceof Element ? clicked.closest("[data-skill-id]") : null;
        const skillId =
          line?.getAttribute("data-skill-id") ??
          trigger?.getAttribute("data-default-skill") ??
          undefined;
        setTarget((previous) => ({
          key,
          skillId,
          enabled: previous?.enabled ?? new Set(top.map((group) => group.key)),
        }));
      }}
    >
      <div ref={gridRef} className="relative flex flex-col gap-5 [overflow-anchor:none]">
        <section data-enabled-group="" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-medium text-sm">
              {tr("已启用", "Enabled")}
              <span className="ml-2 text-muted-foreground text-xs tabular-nums">{top.length}</span>
            </h2>
            <div className="flex items-center gap-2 text-muted-foreground text-xs">
              {filterLabel}
              <Switch
                aria-label={filterLabel}
                checked={onlyEnabled}
                onCheckedChange={onOnlyEnabledChange}
              />
            </div>
          </div>
          {top.length > 0
            ? grid(top)
            : onlyEnabled && (
                <p className="py-6 text-center text-muted-foreground text-sm">
                  {tr("没有已启用的分类。", "No enabled categories.")}
                </p>
              )}
        </section>
        {others.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="font-medium text-sm">
              {tr("其他分类", "Other categories")}
              <span className="ml-2 text-muted-foreground text-xs tabular-nums">
                {others.length}
              </span>
            </h2>
            {grid(others)}
          </section>
        )}
      </div>
      {active && (
        <CategoryPopup key={active.key} group={active} skillId={target?.skillId} {...popup} />
      )}
    </Popover.Root>
  );
}
