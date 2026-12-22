// @vitest-environment happy-dom

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startApp } from "../src/app";
import { renderEmojiSafeText } from "../src/components/EmojiSafeText";
import type { DiscoveredSkill, DiscoveryGateway } from "../src/shared/discovery";
import type { AgentGateway, DesktopGateway, LibrarySnapshot } from "../src/shared/library";

import { createDiscoveryGateway } from "./support/discovery";

let stop: (() => void) | undefined;
let discovery: DiscoveryGateway = createDiscoveryGateway();

afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.innerHTML = "";
  document.documentElement.lang = "zh-CN";
  window.localStorage.removeItem("skill-library:view-mode");
  discovery = createDiscoveryGateway();
});

function baseSnapshot(): LibrarySnapshot {
  return {
    categories: [{ id: "writing", name: "写作" }],
    skills: [
      {
        id: "outline",
        name: "Writing Outline",
        description: "规划长文的结构",
        folderName: "outline",
        fingerprint: "fp-outline",
        categoryId: "writing",
        source: null,
      },
    ],
    agents: [
      {
        id: "claude",
        kind: "claudeCode",
        name: "Claude Code",
        directory: "/Users/dev/.claude/skills",
        syncedCategories: [],
        syncUncategorized: false,
      },
    ],
    assignments: [],
  };
}

function createAgentGateway(overrides: Partial<AgentGateway> = {}): AgentGateway {
  return {
    presets: vi.fn().mockResolvedValue([
      { kind: "claudeCode", name: "Claude Code", directory: "/Users/dev/.claude/skills" },
      { kind: "codex", name: "Codex", directory: "/Users/dev/.codex/skills" },
    ]),
    chooseDirectory: vi.fn().mockResolvedValue(null),
    previewDirectory: vi.fn().mockImplementation(async (dir) => ({ directory: dir, exists: true })),
    add: vi.fn(),
    remove: vi.fn(),
    changeDirectory: vi.fn(),
    reorder: vi.fn(),
    setSkill: vi.fn(),
    setCategorySync: vi.fn(),
    undoCategorySync: vi.fn(),
    previewInstall: vi.fn().mockResolvedValue({ targets: [], conflicts: [] }),
    commitImport: vi.fn(),
    previewUnload: vi.fn(),
    unload: vi.fn(),
    ...overrides,
  };
}

function createDesktop(initial: LibrarySnapshot, agents: AgentGateway): DesktopGateway {
  return {
    chooseFolders: vi.fn().mockResolvedValue([]),
    onFolderDrag: vi.fn().mockResolvedValue(() => {}),
    agents,
    discovery,
    library: {
      snapshot: vi.fn().mockResolvedValue(initial),
      previewFolders: vi.fn().mockResolvedValue([]),
      commitImport: vi.fn(),
      managedPath: vi.fn().mockResolvedValue("/managed/outline"),
      createCategory: vi.fn(),
      renameCategory: vi.fn(),
      deleteCategory: vi.fn(),
      reorderCategories: vi.fn(),
      moveSkills: vi.fn(),
      undoMove: vi.fn(),
    },
  };
}

describe("agent management (React + coss ui)", () => {
  it("adds a preset tool and navigates to its page", async () => {
    const initial = baseSnapshot();
    const afterAdd: LibrarySnapshot = {
      ...initial,
      agents: [
        ...initial.agents!,
        {
          id: "codex",
          kind: "codex",
          name: "Codex",
          directory: "/Users/dev/.codex/skills",
          syncedCategories: [],
          syncUncategorized: false,
        },
      ],
    };
    const agents = createAgentGateway({
      add: vi.fn().mockResolvedValue(afterAdd),
    });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    fireEvent.click(screen.getByRole("button", { name: "添加工具" }));
    const dialog = await screen.findByRole("dialog");

    // Codex should be auto-selected because Claude Code is already added
    await waitFor(() => {
      const submit = within(dialog).getByRole("button", { name: "添加工具" });
      expect((submit as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "添加工具" }));

    await waitFor(() =>
      expect(agents.add).toHaveBeenCalledWith(
        { kind: "codex", name: "Codex", directory: "/Users/dev/.codex/skills" },
        false,
      ),
    );
    expect(await screen.findByRole("heading", { name: "Codex" })).toBeTruthy();
  });

  it("toggles a skill switch and category auto-enable with undo", async () => {
    const initial = baseSnapshot();
    const afterEnable: LibrarySnapshot = {
      ...initial,
      assignments: [
        {
          agentId: "claude",
          skillId: "outline",
          direct: true,
          viaCategory: false,
          excluded: false,
          path: "/Users/dev/.claude/skills/outline",
        },
      ],
    };
    const afterSync: LibrarySnapshot = {
      ...afterEnable,
      agents: [{ ...initial.agents![0], syncedCategories: ["writing"] }],
    };

    const agents = createAgentGateway({
      setSkill: vi.fn().mockResolvedValue(afterEnable),
      setCategorySync: vi.fn().mockResolvedValue({
        library: afterSync,
        impact: { enabled: 1, disabled: 0, retainedDirect: 0 },
        undo: "sync-undo-1",
      }),
      undoCategorySync: vi.fn().mockResolvedValue({
        library: afterEnable,
        impact: { enabled: 0, disabled: 1, retainedDirect: 0 },
        undo: null,
      }),
    });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    expect(await screen.findByRole("heading", { name: "Claude Code" })).toBeTruthy();

    expect(screen.queryByRole("button", { name: "当前配置" })).toBeNull();
    expect(screen.queryByRole("button", { name: "全部分类" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "在 Claude Code 中启用 Writing Outline" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /写作.*0 \/ 1 已启用/ }));
    const categorySwitch = await screen.findByRole("switch", {
      name: "整类自动开启「写作」",
    });

    const skillSwitch = await screen.findByRole("switch", {
      name: "在 Claude Code 中启用 Writing Outline",
    });
    fireEvent.click(skillSwitch);
    await waitFor(() => expect(agents.setSkill).toHaveBeenCalledWith("claude", "outline", true));

    fireEvent.click(categorySwitch);
    await waitFor(() =>
      expect(agents.setCategorySync).toHaveBeenCalledWith("claude", "writing", true),
    );

    const undoBtn = await screen.findByRole("button", { name: "撤销" });
    fireEvent.click(undoBtn);
    await waitFor(() => expect(agents.undoCategorySync).toHaveBeenCalledWith("sync-undo-1"));
  });

  it.each(["hover", "window blur"])("dismisses the category undo toast after %s", async (interaction) => {
    const afterDisable = baseSnapshot();
    const initial: LibrarySnapshot = {
      ...afterDisable,
      agents: [{ ...afterDisable.agents![0], syncedCategories: ["writing"] }],
    };
    const agents = createAgentGateway({
      setCategorySync: vi.fn().mockResolvedValue({
        library: afterDisable,
        impact: { enabled: 0, disabled: 1, retainedDirect: 0 },
        undo: "sync-undo-1",
      }),
    });
    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    fireEvent.click(await screen.findByRole("button", { name: /写作.*0 \/ 1 已启用/ }));
    const categorySwitch = await screen.findByRole("switch", { name: "整类自动开启「写作」" });

    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(categorySwitch);
      });
      const notice = screen.getByText("已关闭「写作」的整类自动开启。");
      expect(screen.getByRole("button", { name: "撤销" })).toBeTruthy();

      if (interaction === "hover") {
        fireEvent.mouseMove(notice);
        act(() => vi.advanceTimersByTime(5999));
        expect(screen.getByRole("button", { name: "撤销" })).toBeTruthy();
        act(() => vi.advanceTimersByTime(1));
      } else {
        fireEvent.blur(window);
      }

      await act(async () => vi.advanceTimersByTimeAsync(1000));
      expect(screen.queryByText("已关闭「写作」的整类自动开启。")).toBeNull();
      expect(agents.undoCategorySync).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a disabled category in place until Escape, then moves it to Other categories", async () => {
    const initial = baseSnapshot();
    initial.assignments = [{
      agentId: "claude", skillId: "outline", direct: true, viaCategory: false,
      excluded: false, path: "/managed/outline",
    }];
    const agents = createAgentGateway({ setSkill: vi.fn().mockResolvedValue(baseSnapshot()) });
    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));

    const card = await screen.findByRole("button", { name: /写作.*Writing Outline/ });
    fireEvent.mouseEnter(card);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(card);
    const panel = await screen.findByRole("dialog", { name: "写作" });
    fireEvent.click(within(panel).getByRole("switch", { name: /停用 Writing Outline/ }));
    expect(await within(panel).findByRole("switch", { name: /启用 Writing Outline/ })).toBeTruthy();
    expect(within(card).getByText("未启用")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /其他分类/ })).toBeNull();
    expect(screen.queryByText(/进入时已启用|已保留卡片位置/)).toBeNull();
    fireEvent.keyDown(panel, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "写作" })).toBeNull());
    expect(screen.queryByText("Writing Outline")).toBeNull();
    const other = await screen.findByRole("heading", { name: /其他分类/ });
    expect(within(other.closest("section")!).getByRole("button", { name: /写作.*未启用/ })).toBeTruthy();
    const filter = screen.getByRole("switch", { name: "仅看已启用" });
    fireEvent.click(filter);
    expect(screen.queryByRole("button", { name: /写作.*未启用/ })).toBeNull();
    fireEvent.click(filter);
    expect(screen.getByRole("button", { name: /写作.*未启用/ })).toBeTruthy();
  });

  it("defers regrouping while moving between popovers and restores library order on close", async () => {
    const initial = baseSnapshot();
    initial.categories.push({ id: "design", name: "设计" });
    initial.skills.push({ ...initial.skills[0], id: "design-1", name: "Design", categoryId: "design" });
    const enabled = (skillId: string) => ({
      agentId: "claude", skillId, direct: true, viaCategory: false,
      excluded: false, path: "/managed/" + skillId,
    });
    initial.assignments = [enabled("design-1")];
    const agents = createAgentGateway({
      setSkill: vi.fn().mockResolvedValue({
        ...initial, assignments: [enabled("design-1"), enabled("outline")],
      }),
    });
    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    const other = await screen.findByRole("heading", { name: /其他分类/ });
    const card = within(other.closest("section")!).getByRole("button", { name: /写作/ });
    fireEvent.click(card);
    fireEvent.click(await screen.findByRole("switch", { name: /启用 Writing Outline/ }));
    expect(await within(card).findByText("Writing Outline")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /设计.*Design/ }));
    const panel = await screen.findByRole("dialog", { name: "设计" });
    expect(other.closest("section")!.contains(card)).toBe(true);
    expect(card.isConnected).toBe(true);
    fireEvent.click(within(panel).getByRole("button", { name: "关闭" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: /其他分类/ })).toBeNull());
    const heading = screen.getByRole("heading", { name: /已启用.*2/ });
    const cards = within(heading.closest("section")!).getAllByRole("button");
    expect(cards.map((item) => item.dataset.categoryCard)).toEqual(["writing", "design"]);
  });

  it("uses a single category card for two direct skills, then switches to dots without moving it", async () => {
    const initial = baseSnapshot();
    const outline = initial.skills[0];
    initial.skills.push(
      { ...outline, id: "edit", name: "Edit draft" },
      { ...outline, id: "publish", name: "Publish draft" },
    );
    const all = initial.skills.map((skill) => ({
      agentId: "claude",
      skillId: skill.id,
      direct: true,
      viaCategory: false,
      excluded: false,
      path: "/managed/" + skill.id,
    }));
    initial.assignments = all.slice(0, 2);
    const agents = createAgentGateway({
      setSkill: vi.fn().mockResolvedValue({ ...initial, assignments: all }),
    });
    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    const card = await screen.findByRole("button", { name: /写作.*Writing Outline.*Edit draft/ });
    fireEvent.click(within(card).getByText("Edit draft"));
    const panel = await screen.findByRole("dialog", { name: "写作" });
    const second = within(panel).getByText("Edit draft").closest("li");
    expect(second?.getAttribute("aria-current")).toBe("true");
    fireEvent.click(within(panel).getByRole("switch", { name: /启用 Publish draft/ }));
    await waitFor(() => expect(within(card).queryByText("Edit draft")).toBeNull());
    expect(within(card).getByText("单独启用")).toBeTruthy();
    expect(screen.getByRole("button", { name: /写作.*3 \/ 3 已启用/ })).toBe(card);
    expect(agents.setCategorySync).not.toHaveBeenCalled();
  });

  it("shows sync exclusions without duplicating direct skills and scopes search to the open category", async () => {
    const initial = baseSnapshot();
    initial.agents![0].syncedCategories = ["writing"];
    const outline = initial.skills[0];
    initial.skills.push(...Array.from({ length: 5 }, (_, i) => ({
      ...outline, id: "post-" + i, name: "Post " + i, description: "草稿",
    })), { ...outline, id: "other", name: "Post 4 outside", categoryId: null });
    initial.assignments = initial.skills.slice(0, 6).map((skill, i) => ({
      agentId: "claude", skillId: skill.id, direct: i === 0, viaCategory: i !== 1,
      excluded: i === 1, path: i === 1 ? null : "/managed/" + skill.id,
    }));
    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, createAgentGateway()));
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));

    const category = await screen.findByRole("button", { name: /写作.*已排除 1 个.*5 \/ 6 已启用/ });
    expect(screen.queryByText("Writing Outline")).toBeNull();
    fireEvent.click(category);
    const panel = await screen.findByRole("dialog", { name: "写作" });
    expect(within(panel).getByText("已排除")).toBeTruthy();
    fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "post 4" } });
    expect(within(panel).getByText("Post 4")).toBeTruthy();
    expect(within(panel).queryByText("Post 3")).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "打开完整分类" }));
    expect(screen.getByText("Post 4")).toBeTruthy();
    expect(screen.queryByText("Post 3")).toBeNull();
    expect(screen.queryByText("Post 4 outside")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "返回分类" }));
    expect(screen.queryByText("Post 4")).toBeNull();
    expect(screen.getByRole("button", { name: /写作.*已排除 1 个/ })).toBeTruthy();
  });

  it("removes a tool after confirmation", async () => {
    const initial = baseSnapshot();
    const agents = createAgentGateway({
      remove: vi.fn().mockResolvedValue({ ...initial, agents: [], assignments: [] }),
    });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    fireEvent.click(await screen.findByRole("button", { name: "更多操作" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "从「我的工具」移除…" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("移除 Claude Code？")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "移除工具" }));

    await waitFor(() => expect(agents.remove).toHaveBeenCalledWith("claude", []));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Claude Code" })).toBeNull());
  });

  it("highlights a direct skill, keeps disabled rows in the detail filter and syncs Uncategorized", async () => {
    const initial: LibrarySnapshot = {
      categories: [
        { id: "writing", name: "写作" },
        { id: "design", name: "设计" },
      ],
      skills: [
        {
          id: "outline",
          name: "Writing Outline",
          description: "规划长文的结构",
          folderName: "outline",
          fingerprint: "fp-outline",
          categoryId: "writing",
          source: null,
        },
        {
          id: "apple-design",
          name: "Apple Design",
          description: "界面走查",
          folderName: "apple-design",
          fingerprint: "fp-design",
          categoryId: "design",
          source: null,
        },
        {
          id: "misc",
          name: "Misc Helper",
          description: "未分类助手",
          folderName: "misc",
          fingerprint: "fp-misc",
          categoryId: null,
          source: null,
        },
      ],
      agents: [
        {
          id: "claude",
          kind: "claudeCode",
          name: "Claude Code",
          directory: "/Users/dev/.claude/skills",
          syncedCategories: [],
          syncUncategorized: false,
        },
      ],
      assignments: [
        {
          agentId: "claude",
          skillId: "outline",
          direct: true,
          viaCategory: false,
          excluded: false,
          path: "/Users/dev/.claude/skills/outline",
        },
      ],
    };
    const afterDisableOutline: LibrarySnapshot = {
      ...initial,
      assignments: [],
    };
    const afterSyncUncategorized: LibrarySnapshot = {
      ...afterDisableOutline,
      agents: [{ ...initial.agents![0], syncUncategorized: true }],
      assignments: [
        {
          agentId: "claude",
          skillId: "misc",
          direct: false,
          viaCategory: true,
          excluded: false,
          path: "/Users/dev/.claude/skills/misc",
        },
      ],
    };
    const agents = createAgentGateway({
      setSkill: vi.fn().mockResolvedValue(afterDisableOutline),
      setCategorySync: vi.fn().mockResolvedValue({
        library: afterSyncUncategorized,
        impact: { enabled: 1, disabled: 0, retainedDirect: 0 },
        undo: "sync-undo-uncat",
      }),
    });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));

    expect(await screen.findByText("Writing Outline")).toBeTruthy();
    expect(screen.queryByText("Apple Design")).toBeNull();
    expect(screen.queryByText("Misc Helper")).toBeNull();

    fireEvent.click(screen.getByText("Writing Outline"));
    const popover = await screen.findByRole("dialog", { name: "写作" });
    const selected = within(popover).getByText("Writing Outline").closest("li");
    expect(selected?.getAttribute("aria-current")).toBe("true");
    fireEvent.click(within(popover).getByRole("button", { name: "打开完整分类" }));

    // Turn on "仅看已启用": auto-expands matching groups, hides disabled items, keeps enabled item
    fireEvent.click(screen.getByRole("button", { name: "仅看已启用" }));
    expect(await screen.findByText("Writing Outline")).toBeTruthy();
    expect(screen.queryByText("Apple Design")).toBeNull();
    expect(screen.queryByText("Misc Helper")).toBeNull();

    // Disabling Writing Outline while "仅看已启用" is active keeps it in place (no vanishing!)
    fireEvent.click(
      screen.getByRole("switch", { name: "在 Claude Code 中停用 Writing Outline" }),
    );
    await waitFor(() =>
      expect(agents.setSkill).toHaveBeenCalledWith("claude", "outline", false),
    );
    expect(screen.getByText("Writing Outline")).toBeTruthy();
    expect(screen.getByText("已关闭")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "返回分类" }));
    expect(screen.queryByText("Writing Outline")).toBeNull();
    const filter = screen.getByRole("searchbox", { name: "搜索分类或 Skill" });
    fireEvent.change(filter, { target: { value: "未分类" } });
    expect(screen.queryByRole("button", { name: /设计.*已启用/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /未分类.*0 \/ 1 已启用/ }));
    expect(within(await screen.findByRole("dialog", { name: "未分类" })).getByText("Misc Helper")).toBeTruthy();
    expect(screen.queryByText("Apple Design")).toBeNull();

    // Uncategorized supports auto-sync directly in its group header
    fireEvent.click(screen.getByRole("switch", { name: "整类自动开启「未分类」" }));
    await waitFor(() =>
      expect(agents.setCategorySync).toHaveBeenCalledWith("claude", null, true),
    );
  });

  it("reorders agents via pointer drag, ignores menu trigger press, and keeps click navigation", async () => {
    const claude = {
      id: "claude",
      kind: "claudeCode",
      name: "Claude Code",
      directory: "/Users/dev/.claude/skills",
      syncedCategories: [],
      syncUncategorized: false,
    };
    const codex = {
      id: "codex",
      kind: "codex",
      name: "Codex",
      directory: "/Users/dev/.codex/skills",
      syncedCategories: [],
      syncUncategorized: false,
    };
    const cursor = {
      id: "cursor",
      kind: "cursor",
      name: "Cursor",
      directory: "/Users/dev/.cursor/skills",
      syncedCategories: [],
      syncUncategorized: false,
    };
    const initial: LibrarySnapshot = {
      categories: [],
      skills: [],
      agents: [claude, codex, cursor],
      assignments: [],
    };
    const reorder = vi.fn().mockResolvedValue({
      ...initial,
      agents: [codex, cursor, claude],
    });
    const agents = createAgentGateway({ reorder });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    const toolsNav = screen.getByRole("navigation", { name: "我的工具" });
    const agentLabels = () =>
      [...toolsNav.querySelectorAll("button[id^='agent-nav-']")].map((el) =>
        el.getAttribute("aria-label"),
      );

    expect(agentLabels()).toEqual(["Claude Code", "Codex", "Cursor"]);

    // Pressing the row's More button must not start a drag
    const moreBtn = screen.getByRole("button", { name: "Claude Code 的更多操作" });
    fireEvent.pointerDown(moreBtn, { button: 0, clientY: 10, pointerId: 1, isPrimary: true });
    fireEvent.pointerMove(window, { clientY: 120, pointerId: 1 });
    expect(document.body.dataset.reordering).toBeUndefined();
    fireEvent.pointerUp(window, { clientY: 120, pointerId: 1 });
    expect(reorder).not.toHaveBeenCalled();

    // Drag Claude Code to the bottom
    const claudeBtn = screen.getByRole("button", { name: "Claude Code" });
    fireEvent.pointerDown(claudeBtn, { button: 0, clientY: 10, pointerId: 1, isPrimary: true });
    fireEvent.pointerMove(window, { clientY: 120, pointerId: 1 });
    expect(document.body.dataset.reordering).toBe("true");
    fireEvent.pointerUp(window, { clientY: 120, pointerId: 1 });
    fireEvent.click(claudeBtn);

    expect(document.body.dataset.reordering).toBeUndefined();
    await waitFor(() => expect(reorder).toHaveBeenCalledWith(["codex", "cursor", "claude"]));
    expect(agentLabels()).toEqual(["Codex", "Cursor", "Claude Code"]);
    expect(claudeBtn.getAttribute("aria-current")).toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.click(screen.getByRole("button", { name: "Codex" }));
    expect(await screen.findByRole("heading", { name: "Codex" })).toBeTruthy();
  });

  it("reorders agents via menu and keyboard and rolls back on failure", async () => {
    const claude = {
      id: "claude",
      kind: "claudeCode",
      name: "Claude Code",
      directory: "/Users/dev/.claude/skills",
      syncedCategories: [],
      syncUncategorized: false,
    };
    const codex = {
      id: "codex",
      kind: "codex",
      name: "Codex",
      directory: "/Users/dev/.codex/skills",
      syncedCategories: [],
      syncUncategorized: false,
    };
    const initial: LibrarySnapshot = {
      categories: [],
      skills: [],
      agents: [claude, codex],
      assignments: [],
    };
    const reorder = vi
      .fn()
      .mockResolvedValueOnce({ ...initial, agents: [codex, claude] })
      .mockRejectedValueOnce(new Error("工具排序失败"));
    const agents = createAgentGateway({ reorder });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    const toolsNav = screen.getByRole("navigation", { name: "我的工具" });
    const agentLabels = () =>
      [...toolsNav.querySelectorAll("button[id^='agent-nav-']")].map((el) =>
        el.getAttribute("aria-label"),
      );

    // Move Claude Code down via menu ("上移" disabled at top)
    fireEvent.click(screen.getByRole("button", { name: "Claude Code 的更多操作" }));
    const moveUpItem = await screen.findByRole("menuitem", { name: "上移" });
    expect(moveUpItem.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(screen.getByRole("menuitem", { name: "下移" }));

    await waitFor(() => expect(reorder).toHaveBeenNthCalledWith(1, ["codex", "claude"]));
    expect(agentLabels()).toEqual(["Codex", "Claude Code"]);

    // Keyboard Alt+ArrowDown triggers second call which fails and rolls back
    fireEvent.keyDown(screen.getByRole("button", { name: "Codex" }), {
      key: "ArrowDown",
      altKey: true,
    });
    expect(await screen.findByText("工具排序失败")).toBeTruthy();
    expect(agentLabels()).toEqual(["Codex", "Claude Code"]);
  });

  it("supports card grid view in My tools with Switch, sticky Enabled-only, detail dialog, and syncs view mode with Library", async () => {
    const initial: LibrarySnapshot = {
      categories: [{ id: "writing", name: "写作" }],
      skills: [
        {
          id: "outline",
          name: "Writing Outline",
          description: "规划长文的结构",
          folderName: "outline",
          fingerprint: "fp-outline",
          categoryId: "writing",
          source: null,
        },
        {
          id: "polish",
          name: "Prose Polish",
          description: "检查段落表述",
          folderName: "polish",
          fingerprint: "fp-polish",
          categoryId: "writing",
          source: null,
        },
      ],
      agents: [
        {
          id: "claude",
          kind: "claudeCode",
          name: "Claude Code",
          directory: "/Users/dev/.claude/skills",
          syncedCategories: [],
          syncUncategorized: false,
        },
      ],
      assignments: [
        {
          agentId: "claude",
          skillId: "outline",
          direct: true,
          viaCategory: false,
          excluded: false,
          path: "/Users/dev/.claude/skills/outline",
        },
      ],
    };

    const afterDisableOutline: LibrarySnapshot = {
      ...initial,
      assignments: [],
    };
    const agents = createAgentGateway({
      setSkill: vi.fn().mockResolvedValue(afterDisableOutline),
    });

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, agents));

    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    expect(await screen.findByRole("heading", { name: "Claude Code" })).toBeTruthy();

    fireEvent.click(screen.getByText("Writing Outline"));
    fireEvent.click(await screen.findByRole("button", { name: "打开完整分类" }));
    const gridBtn = screen.getByRole("button", { name: "网格视图" });
    expect(gridBtn.getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByText("Writing Outline")).toBeTruthy();
    expect(screen.getByText("已启用")).toBeTruthy();
    expect(screen.getByText("未启用")).toBeTruthy();

    // Clicking card title opens detail dialog without toggling switch
    fireEvent.click(screen.getByText("Prose Polish"));
    const detailDialog = await screen.findByRole("dialog");
    expect(within(detailDialog).getByText("检查段落表述")).toBeTruthy();
    expect(agents.setSkill).not.toHaveBeenCalled();
    fireEvent.click(within(detailDialog).getByRole("button", { name: "关闭" }));

    // Sticky Enabled-only + Switch works inside grid view
    fireEvent.click(screen.getByRole("button", { name: "仅看已启用" }));
    expect(screen.getByText("Writing Outline")).toBeTruthy();
    expect(screen.queryByText("Prose Polish")).toBeNull();

    fireEvent.click(
      screen.getByRole("switch", { name: "在 Claude Code 中停用 Writing Outline" }),
    );
    await waitFor(() =>
      expect(agents.setSkill).toHaveBeenCalledWith("claude", "outline", false),
    );
    expect(screen.getByText("Writing Outline")).toBeTruthy();
    expect(screen.getByText("已关闭")).toBeTruthy();

    // Switch to list view and confirm sync back to All skills
    const listBtn = screen.getByRole("button", { name: "列表视图" });
    fireEvent.click(listBtn);
    expect(listBtn.getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("skill-library:view-mode")).toBe("list");

    fireEvent.click(screen.getByRole("button", { name: "全部 Skill" }));
    expect(screen.getByRole("button", { name: "列表视图" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("opens tool-only skills in the header popover with Reveal, conflict handling, undo, and category selection", async () => {
    const initial = baseSnapshot();
    const localFolderSkill: DiscoveredSkill = {
      path: "/Users/dev/.claude/skills/local-refactor",
      name: "local-refactor",
      description: "重构 TypeScript 模块",
      sourceDirectory: "/Users/dev/.claude/skills",
      sourceName: "Claude Code",
      agentId: "claude",
      agentKind: "claudeCode",
      status: "directory",
      target: null,
      fingerprint: "fp-local-refactor",
      identity: "/Users/dev/.claude/skills/local-refactor",
      reason: null,
    };
    const conflictSkill: DiscoveredSkill = {
      path: "/Users/dev/.claude/skills/outline-custom",
      name: "Writing Outline",
      description: "本地修改版大纲 Skill",
      sourceDirectory: "/Users/dev/.claude/skills",
      sourceName: "Claude Code",
      agentId: "claude",
      agentKind: "claudeCode",
      status: "externalLink",
      target: "/Users/dev/shared/outline-custom",
      fingerprint: "fp-different-outline",
      identity: "/Users/dev/.claude/skills/outline-custom",
      reason: null,
    };

    const afterSingleAdopt: LibrarySnapshot = {
      ...initial,
      skills: [
        ...initial.skills,
        {
          id: "adopted-1",
          name: "local-refactor",
          description: "重构 TypeScript 模块",
          folderName: "local-refactor",
          fingerprint: "fp-local-refactor",
          categoryId: null,
          source: null,
        },
      ],
      assignments: [
        {
          agentId: "claude",
          skillId: "adopted-1",
          direct: true,
          viaCategory: false,
          excluded: false,
          path: "/Users/dev/.claude/skills/local-refactor",
        },
      ],
    };
    const afterMove: LibrarySnapshot = {
      ...afterSingleAdopt,
      skills: afterSingleAdopt.skills.map((s) =>
        s.id === "adopted-1" ? { ...s, categoryId: "writing" } : s,
      ),
    };

    vi.mocked(discovery.scan)
      .mockResolvedValueOnce([conflictSkill])
      .mockResolvedValueOnce([localFolderSkill, conflictSkill])
      .mockResolvedValueOnce([conflictSkill]);

    vi.mocked(discovery.commitBatch).mockResolvedValue({
      snapshot: afterSingleAdopt,
      results: [{ path: localFolderSkill.path, skipped: false, error: null }],
      managedCount: 1,
      importedCount: 1,
      backedUpCount: 1,
      skippedCount: 0,
      batchId: "batch-single-1",
    });
    vi.mocked(discovery.undoBatch).mockResolvedValue(initial);

    const moveSkills = vi.fn().mockResolvedValue({
      library: afterMove,
      moved: 1,
      undo: "undo-move-1",
    });
    const undoMove = vi.fn().mockResolvedValue(afterSingleAdopt);

    const desktop = createDesktop(initial, createAgentGateway());
    desktop.scanUnmanagedIndicators = vi.fn().mockResolvedValue([localFolderSkill, conflictSkill]);
    desktop.library.moveSkills = moveSkills;
    desktop.library.undoMove = undoMove;

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, desktop);

    // Sidebar does NOT render yellow dot for unmanaged skills
    await waitFor(() => expect(desktop.scanUnmanagedIndicators).toHaveBeenCalled());
    expect(screen.queryByLabelText(/未托管/)).toBeNull();

    // Navigate to Claude Code: renders immediately from startup preload without re-scanning
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));

    const entry = await screen.findByRole("button", { name: "仅在 Claude Code 中 2" });
    expect(entry.closest("header")).toBeTruthy();
    expect(screen.queryByText(/仅在本工具|未纳入 Skill 库/)).toBeNull();
    expect(screen.queryByRole("button", { name: "扫描并对比" })).toBeNull();
    expect(discovery.scan).not.toHaveBeenCalled();
    expect(screen.queryByText(/发现 .* 个未收进 Skill 库的 Skill/)).toBeNull();
    expect(screen.queryByText("local-refactor")).toBeNull();

    const search = screen.getByRole<HTMLInputElement>("searchbox");
    fireEvent.keyDown(document, { key: "f", metaKey: true });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "模块 REFACTOR" } });
    expect(screen.getByText("local-refactor")).toBeTruthy();
    expect(screen.queryByText("Writing Outline")).toBeNull();
    fireEvent.change(search, { target: { value: "结构 outline" } });
    expect(screen.getByText("Writing Outline")).toBeTruthy();
    expect(screen.queryByText("local-refactor")).toBeNull();
    fireEvent.click(entry);
    const firstPanel = await screen.findByRole("dialog", { name: "仅在 Claude Code 中" });
    expect(within(firstPanel).getByText("local-refactor")).toBeTruthy();
    fireEvent.keyDown(firstPanel, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "仅在 Claude Code 中" })).toBeNull(),
    );
    expect(search.value).toBe("结构 outline");
    fireEvent.click(screen.getByRole("button", { name: "清空搜索" }));
    expect(document.activeElement).toBe(search);

    fireEvent.click(entry);
    const panel = await screen.findByRole("dialog", { name: "仅在 Claude Code 中" });
    expect(within(panel).getByRole("button", { name: "扫描并对比" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "对比并处理" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "收进无冲突项（1）" })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "全部收进库" })).toBeNull();
    expect(within(panel).getByText("local-refactor")).toBeTruthy();
    expect(screen.getByText("独立文件夹")).toBeTruthy();
    expect(screen.getByText("外部软链")).toBeTruthy();
    expect(screen.getByText("同名差异")).toBeTruthy();
    expect(screen.queryByText("0 / 1 已启用")).toBeNull();

    // Reveal button opens Finder via openInSystem
    fireEvent.click(screen.getByRole("button", { name: "在访达中打开 local-refactor" }));
    await waitFor(() => expect(discovery.openInSystem).toHaveBeenCalledWith(localFolderSkill.path));

    // Single-item adopt commits just that row and supports Toast Undo
    fireEvent.click(screen.getByRole("button", { name: "收进库" }));
    await waitFor(() =>
      expect(discovery.commitBatch).toHaveBeenCalledWith(
        expect.objectContaining({
          readyRows: [localFolderSkill],
          copyOnly: false,
        }),
      ),
    );
    expect(await screen.findByRole("button", { name: "仅在 Claude Code 中 1" })).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "关闭" }));
    fireEvent.click(await screen.findByRole("button", { name: "撤销" }));
    await waitFor(() => expect(discovery.undoBatch).toHaveBeenCalledWith("batch-single-1"));
    fireEvent.click(await screen.findByRole("button", { name: "仅在 Claude Code 中 2" }));
    const restored = await screen.findByRole("dialog", { name: "仅在 Claude Code 中" });
    fireEvent.click(within(restored).getByText("local-refactor"));
    const dialog = await screen.findByRole("dialog", { name: "local-refactor" });
    expect(within(dialog).getByText(localFolderSkill.path)).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "仅在 Claude Code 中" })).toBeNull(),
    );

    // Select target category "写作" and submit
    fireEvent.click(within(dialog).getByRole("combobox", { name: "目标分类" }));
    const writingOption = await screen.findByRole("option", { name: "写作" });
    fireEvent.pointerDown(writingOption);
    fireEvent.click(writingOption);
    fireEvent.click(within(dialog).getByRole("button", { name: "收进 Skill 库" }));

    await waitFor(() =>
      expect(moveSkills).toHaveBeenCalledWith(["adopted-1"], {
        kind: "existing",
        id: "writing",
      }),
    );
  });

  it("adds only non-conflicting rows in bulk and hides the entry when no local skills remain", async () => {
    const initial = baseSnapshot();
    function local(name: string): DiscoveredSkill {
      const path = "/Users/dev/.claude/skills/" + name;
      return {
        path,
        name,
        description: null,
        sourceDirectory: initial.agents![0].directory,
        sourceName: "Claude Code",
        agentId: "claude",
        agentKind: "claudeCode",
        status: "directory",
        target: null,
        fingerprint: "local-" + name,
        identity: path,
        reason: null,
      };
    }
    const ready = [local("notes"), local("draft")];
    const conflict = local("Writing Outline");
    const desktop = createDesktop(initial, createAgentGateway());
    desktop.scanUnmanagedIndicators = vi.fn().mockResolvedValue([...ready, conflict]);
    vi.mocked(discovery.scan).mockResolvedValueOnce([conflict]).mockResolvedValueOnce([]);
    vi.mocked(discovery.commitBatch).mockResolvedValue({
      snapshot: initial,
      results: ready.map(({ path }) => ({ path, skipped: false, error: null })),
      managedCount: 2,
      importedCount: 2,
      backedUpCount: 2,
      skippedCount: 0,
      batchId: "bulk",
    });
    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, desktop);
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    const filter = await screen.findByRole("switch", { name: "仅看已启用" });
    fireEvent.click(filter);
    fireEvent.click(await screen.findByRole("button", { name: "仅在 Claude Code 中 3" }));
    fireEvent.click(await screen.findByRole("button", { name: "收进无冲突项（2）" }));
    await waitFor(() =>
      expect(discovery.commitBatch).toHaveBeenCalledWith(
        expect.objectContaining({ readyRows: ready, conflicts: [] }),
      ),
    );
    expect(await screen.findByRole("button", { name: "仅在 Claude Code 中 1" })).toBeTruthy();
    expect(filter.getAttribute("aria-checked")).toBe("true");
    const panel = screen.getByRole("dialog", { name: "仅在 Claude Code 中" });
    expect(within(panel).queryByRole("button", { name: /收进/ })).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "关闭" }));
    fireEvent.click(screen.getByRole("button", { name: "更多操作" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "重新检查文件夹" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /仅在 Claude Code 中/ })).toBeNull(),
    );
  });

  it("preloads unmanaged skills across multiple tools for instant switching and refreshes on manual rescan", async () => {
    const initial: LibrarySnapshot = {
      categories: [{ id: "writing", name: "写作" }],
      skills: baseSnapshot().skills,
      agents: [
        {
          id: "claude",
          kind: "claudeCode",
          name: "Claude Code",
          directory: "/Users/dev/.claude/skills",
          syncedCategories: [],
          syncUncategorized: false,
        },
        {
          id: "codex",
          kind: "codex",
          name: "Codex",
          directory: "/Users/dev/.codex/skills",
          syncedCategories: [],
          syncUncategorized: false,
        },
      ],
      assignments: [],
    };
    const claudeUnmanaged: DiscoveredSkill = {
      path: "/Users/dev/.claude/skills/claude-only-skill",
      name: "claude-only-skill",
      description: "Claude 独立本地技能",
      sourceDirectory: "/Users/dev/.claude/skills",
      sourceName: "Claude Code",
      agentId: "claude",
      agentKind: "claudeCode",
      status: "directory",
      target: null,
      fingerprint: "fp-claude-only",
      identity: "/Users/dev/.claude/skills/claude-only-skill",
      reason: null,
    };
    const codexUnmanaged: DiscoveredSkill = {
      path: "/Users/dev/.codex/skills/codex-only-skill",
      name: "codex-only-skill",
      description: "Codex 独立本地技能",
      sourceDirectory: "/Users/dev/.codex/skills",
      sourceName: "Codex",
      agentId: "codex",
      agentKind: "codex",
      status: "directory",
      target: null,
      fingerprint: "fp-codex-only",
      identity: "/Users/dev/.codex/skills/codex-only-skill",
      reason: null,
    };
    const claudeRefreshed: DiscoveredSkill = {
      ...claudeUnmanaged,
      path: "/Users/dev/.claude/skills/claude-refreshed-skill",
      name: "claude-refreshed-skill",
      description: "刷新后发现的新本地技能",
      fingerprint: "fp-claude-refreshed",
      identity: "/Users/dev/.claude/skills/claude-refreshed-skill",
    };

    vi.mocked(discovery.scan).mockResolvedValueOnce([claudeRefreshed]);

    const desktop = createDesktop(initial, createAgentGateway());
    desktop.scanUnmanagedIndicators = vi
      .fn()
      .mockResolvedValue([claudeUnmanaged, codexUnmanaged]);

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, desktop);

    await waitFor(() => expect(desktop.scanUnmanagedIndicators).toHaveBeenCalledTimes(1));

    // Open Claude Code: preloaded unmanaged skill shows immediately with zero per-page scans
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    expect(await screen.findByText("仅在 Claude Code 中")).toBeTruthy();
    expect(discovery.scan).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /仅在 .* 中 1$/ }));
    expect(await screen.findByText("claude-only-skill")).toBeTruthy();
    expect(discovery.scan).not.toHaveBeenCalled();

    // Switch to Codex: preloaded unmanaged skill shows immediately with zero per-page scans
    fireEvent.click(screen.getByRole("button", { name: "Codex" }));
    expect(await screen.findByText("仅在 Codex 中")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /仅在 .* 中 1$/ }));
    expect(await screen.findByText("codex-only-skill")).toBeTruthy();
    expect(discovery.scan).not.toHaveBeenCalled();

    // Switch back to Claude Code: still instant from cache
    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    expect(await screen.findByText("仅在 Claude Code 中")).toBeTruthy();
    expect(discovery.scan).not.toHaveBeenCalled();

    // Manual "重新检查文件夹" performs a single-agent refresh
    fireEvent.click(await screen.findByRole("button", { name: "更多操作" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "重新检查文件夹" }));

    await waitFor(() =>
      expect(discovery.scan).toHaveBeenCalledWith([], "claude", true, true),
    );
    fireEvent.click(screen.getByRole("button", { name: /仅在 .* 中 1$/ }));
    expect(await screen.findByText("claude-refreshed-skill")).toBeTruthy();
  });

  it("keeps sidebar counts on Uncategorized and My tools visible when opening and closing dialogs", async () => {
    const initial: LibrarySnapshot = {
      categories: [{ id: "writing", name: "写作" }],
      skills: [
        ...baseSnapshot().skills,
        {
          id: "misc",
          name: "Misc Helper",
          description: "未分类助手",
          folderName: "misc",
          fingerprint: "fp-misc",
          categoryId: null,
          source: null,
        },
      ],
      agents: [
        {
          id: "claude",
          kind: "claudeCode",
          name: "Claude Code",
          directory: "/Users/dev/.claude/skills",
          syncedCategories: [],
          syncUncategorized: false,
        },
      ],
      assignments: [
        {
          agentId: "claude",
          skillId: "misc",
          direct: true,
          viaCategory: false,
          excluded: false,
          path: "/Users/dev/.claude/skills/misc",
        },
      ],
    };

    const desktop = createDesktop(initial, createAgentGateway());
    desktop.settings = {
      preferences: vi.fn().mockResolvedValue({
        language: "zh-CN",
        theme: "system",
        backupRetention: "30d",
      }),
      setPreferences: vi.fn(),
      chooseManagedDirectory: vi.fn().mockResolvedValue(null),
      changeManagedDirectory: vi.fn(),
      chooseBackup: vi.fn().mockResolvedValue(null),
      chooseExport: vi.fn().mockResolvedValue(null),
      exportBackup: vi.fn(),
      previewBackup: vi.fn(),
      restoreBackup: vi.fn(),
      previewDefaults: vi.fn(),
      restoreDefaults: vi.fn(),
      listOriginalBackups: vi.fn().mockResolvedValue([]),
      restoreOriginalBackup: vi.fn(),
      deleteOriginalBackup: vi.fn(),
    };

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, desktop);

    const assertCountsVisible = () => {
      const uncatBtn = document.getElementById("library-nav-uncategorized");
      const claudeBtn = document.getElementById("agent-nav-claude");
      expect(uncatBtn).toBeTruthy();
      expect(claudeBtn).toBeTruthy();
      const uncatCount = uncatBtn!.querySelector("[data-nav-count]") as HTMLElement | null;
      const claudeCount = claudeBtn!.querySelector("[data-nav-count]") as HTMLElement | null;
      expect(uncatCount).toBeTruthy();
      expect(claudeCount).toBeTruthy();
      expect(uncatCount!.textContent?.trim()).toBe("1");
      expect(claudeCount!.textContent?.trim()).toBe("1");
      expect(uncatCount!.className).not.toContain("group-focus-within:opacity-0");
      expect(claudeCount!.className).not.toContain("group-focus-within:opacity-0");
      expect(uncatCount!.className).toContain("group-has-[[data-nav-more]:focus-visible]:opacity-0");
      expect(claudeCount!.className).toContain("group-has-[[data-nav-more]:focus-visible]:opacity-0");
    };

    // Click sidebar items so they receive focus, then open and close dialogs
    fireEvent.click(screen.getByRole("button", { name: "未分类" }));
    assertCountsVisible();

    fireEvent.click(screen.getByRole("button", { name: "添加工具" }));
    const addDialog = await screen.findByRole("dialog");
    assertCountsVisible();
    fireEvent.click(within(addDialog).getByRole("button", { name: "取消" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    assertCountsVisible();

    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    assertCountsVisible();

    fireEvent.click(screen.getByRole("button", { name: "设置" }));
    const settingsDialog = await screen.findByRole("dialog");
    assertCountsVisible();
    fireEvent.keyDown(settingsDialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    assertCountsVisible();
  });

  it("wraps VS16 emoji sequences in .emoji-run when expanding a category group without altering text", async () => {
    const emojiDesc = "认知劫持理论驱动，选题诊断（🚲🛵🚗✈️分级）、大纲设计";
    const plainDesc = "普通中文与English说明";
    const initial: LibrarySnapshot = {
      categories: [{ id: "writing", name: "写作" }],
      skills: [
        {
          id: "sun-topic",
          name: "sun-topic",
          description: emojiDesc,
          folderName: "sun-topic",
          fingerprint: "fp-sun-topic",
          categoryId: "writing",
          source: null,
        },
        {
          id: "plain-skill",
          name: "plain-skill",
          description: plainDesc,
          folderName: "plain-skill",
          fingerprint: "fp-plain",
          categoryId: "writing",
          source: null,
        },
      ],
      agents: baseSnapshot().agents,
      assignments: [],
    };

    const root = document.createElement("div");
    document.body.append(root);
    stop = await startApp(root, createDesktop(initial, createAgentGateway()));

    fireEvent.click(screen.getByRole("button", { name: "Claude Code" }));
    expect(await screen.findByRole("heading", { name: "Claude Code" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /写作.*0 \/ 2 已启用/ }));

    const emojiNode = await screen.findByTitle(emojiDesc);
    expect(emojiNode.textContent).toBe(emojiDesc);
    const emojiRuns = [...emojiNode.querySelectorAll(".emoji-run")].map((el) => el.textContent);
    expect(emojiRuns).toEqual(["🚲🛵🚗✈️"]);

    const plainNode = screen.getByTitle(plainDesc);
    expect(plainNode.textContent).toBe(plainDesc);
    expect(plainNode.querySelectorAll(".emoji-run")).toHaveLength(0);
  });
});

describe("renderEmojiSafeText", () => {
  it("returns plain strings unchanged without extra DOM nodes", () => {
    const plain = "普通中文 English 「引号」（括号）→ © ® ™ 123 #*";
    const result = renderEmojiSafeText(plain);
    expect(typeof result).toBe("string");
    expect(result).toBe(plain);
  });

  it("wraps VS16, skin-tone, ZWJ, keycap, regional flags, and stray VS16 in .emoji-run", () => {
    const cases: [string, string[]][] = [
      ["按爆款等级（✈️🚗🛵🚲🚶）分类", ["✈️🚗🛵🚲🚶"]],
      ["手势 👍🏻 测试", ["👍🏻"]],
      ["家庭 👨‍👩‍👧‍👦 与 🤷‍♀️ 组合", ["👨‍👩‍👧‍👦", "🤷‍♀️"]],
      ["按键 1️⃣ 和 #️⃣", ["1️⃣", "#️⃣"]],
      ["旗帜 🇨🇳 标识", ["🇨🇳"]],
      ["孤立\uFE0F符", ["\uFE0F"]],
    ];

    for (const [sample, expectedRuns] of cases) {
      const { container, unmount } = render(createElement("div", null, renderEmojiSafeText(sample)));
      expect(container.textContent).toBe(sample);
      const runs = [...container.querySelectorAll(".emoji-run")].map((el) => el.textContent);
      expect(runs).toEqual(expectedRuns);
      unmount();
    }
  });
});
