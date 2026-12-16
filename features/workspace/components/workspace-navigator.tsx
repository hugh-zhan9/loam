"use client";

import {
    FileText,
    FolderTree,
    ListTree,
    Plus,
} from "lucide-react";
import type { HTMLAttributes, ReactNode, UIEvent } from "react";

import {
    IconButton,
    SearchField,
    SegmentedControl,
} from "../../../common/components/ui-controls";
import type {
    NoteCard,
    NoteGroup,
    NoteGroupCounts,
} from "../lib/note-index";
import type { MarkdownOutlineHeading } from "../lib/types";
import { NoteList } from "./note-list";
import { OutlinePanel } from "./outline-panel";

/** Which view the unified Left Island is currently showing. */
export type NavigatorTab = "notes" | "files" | "outline";

interface WorkspaceNavigatorProps {
    /** Display name of the open workspace folder. */
    workspaceName?: string;
    /** The notes on screen, most recently edited first. */
    rows: NoteCard[];
    /** How many notes each group holds, whichever one is being listed. */
    counts: NoteGroupCounts;
    /** How many notes the current group and filter hold in total. */
    matched: number;
    /** Whether there are notes past the rows on screen. */
    hasMore: boolean;
    /** Asks for the next page, when the list is scrolled near its end. */
    onLoadMore: () => void;
    notesLoading: boolean;
    notesError: string | null;
    group: NoteGroup;
    onGroupChange: (group: NoteGroup) => void;
    query: string;
    onQueryChange: (query: string) => void;
    /** The note open in the editor, so its row can say so. */
    activePath: string | null;
    onOpenNote: (path: string) => void;
    /** Absent while the workspace cannot take a new file. */
    onCreateNote?: () => void;
    /** Absent while the workspace cannot delete one. */
    onDeleteNote?: (path: string, title: string) => void;
    /** The rest of what a right-click on a note offers. */
    onRevealNote?: (path: string) => void;
    onCopyNotePath?: (path: string) => void;
    /** Now, passed in rather than read, so every row's age agrees. */
    nowMs: number;
    tab: NavigatorTab;
    onTabChange: (tab: NavigatorTab) => void;
    headings: MarkdownOutlineHeading[];
    onHeadingClick: (heading: MarkdownOutlineHeading, index: number) => void;
    /** The folder tree, rendered by the caller so menu actions stay mounted. */
    tree: ReactNode;
    resizeHandleProps?: HTMLAttributes<HTMLDivElement>;
}

const GROUPS: ReadonlyArray<{
    value: NoteGroup;
    label: string;
    shortLabel: string;
}> = [
    { value: "all", label: "所有笔记", shortLabel: "全部" },
    { value: "recent", label: "最近编辑", shortLabel: "最近" },
    { value: "unfiled", label: "未归类", shortLabel: "未归类" },
];

const NAVIGATOR_TABS: ReadonlyArray<{
    value: NavigatorTab;
    label: string;
    icon: ReactNode;
}> = [
    { value: "notes", label: "笔记", icon: <FileText /> },
    { value: "files", label: "文件", icon: <FolderTree /> },
    { value: "outline", label: "大纲", icon: <ListTree /> },
];

const LOAD_MORE_DISTANCE_PX = 320;

/**
 * Unified Winc-style Left Island navigator.
 *
 * Houses Notes, File Tree, and Outline in a single floating island card with a
 * top segmented switcher beside the macOS traffic lights and fixed sidebar
 * toggle. Keeps the file tree mounted across view switches so folder expansion
 * state and native menu bindings stay intact.
 */
export function WorkspaceNavigator({
    workspaceName,
    rows,
    counts,
    matched,
    hasMore,
    onLoadMore,
    notesLoading,
    notesError,
    group,
    onGroupChange,
    query,
    onQueryChange,
    activePath,
    onOpenNote,
    onCreateNote,
    onDeleteNote,
    onRevealNote,
    onCopyNotePath,
    nowMs,
    tab,
    onTabChange,
    headings,
    onHeadingClick,
    tree,
}: WorkspaceNavigatorProps) {
    const handleListScroll = (event: UIEvent<HTMLDivElement>) => {
        if (!hasMore || notesLoading) {
            return;
        }

        const list = event.currentTarget;
        const remaining =
            list.scrollHeight - list.scrollTop - list.clientHeight;

        if (remaining <= LOAD_MORE_DISTANCE_PX) {
            onLoadMore();
        }
    };

    return (
        <aside
            data-mdx-workspace-navigator=""
            className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--mdx-sidebar-bg)] select-none"
        >
            {/* Row 1: 40px top band aligned with traffic lights & editor tab bar. */}
            <div
                data-tauri-drag-region
                className="flex h-[var(--mdx-window-toolbar-height)] shrink-0 items-center justify-end gap-1.5 pr-2"
                style={{
                    paddingLeft:
                        "max(46px, calc(var(--mdx-traffic-light-inset) - var(--mdx-island-margin) + 34px))",
                }}
            >
                <SegmentedControl
                    variant="tabs"
                    label="侧栏视图"
                    value={tab}
                    options={NAVIGATOR_TABS}
                    onChange={onTabChange}
                />
            </div>

            {/* Row 2: Workspace identity & new-note action. */}
            <div className="flex h-8 shrink-0 items-center justify-between gap-1.5 px-2.5">
                <div className="min-w-0 flex-1 truncate text-[12.5px] font-semibold tracking-[-0.01em] text-base-content/90">
                    {workspaceName || "工作区"}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                    <IconButton
                        label="新建笔记"
                        icon={<Plus />}
                        onClick={onCreateNote}
                        disabled={!onCreateNote}
                    />
                </div>
            </div>

            {/* Notes view */}
            {tab === "notes" ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <nav
                        aria-label="笔记分组"
                        className="flex shrink-0 items-center gap-1 px-2 pb-1.5 pt-0.5"
                    >
                        {GROUPS.map((entry) => {
                            const active = group === entry.value;
                            return (
                                <button
                                    key={entry.value}
                                    type="button"
                                    data-mdx-group-pill=""
                                    aria-pressed={active}
                                    title={entry.label}
                                    onClick={() => onGroupChange(entry.value)}
                                    className="inline-flex h-6 min-w-0 flex-1 items-center justify-center gap-1 px-1.5 text-[11.5px] font-medium"
                                >
                                    <span className="truncate">
                                        {entry.shortLabel}
                                    </span>
                                    <span className="shrink-0 text-[10.5px] tabular-nums opacity-75">
                                        {counts[entry.value]}
                                    </span>
                                </button>
                            );
                        })}
                    </nav>

                    <div className="shrink-0 px-2 pb-1.5">
                        <SearchField
                            value={query}
                            onChange={onQueryChange}
                            placeholder="按名称筛选…"
                            label="按文件名筛选笔记"
                        />
                    </div>

                    <div className="flex shrink-0 items-center justify-between px-3 pb-1 text-[11px] text-base-content/58">
                        <span className="tabular-nums">{matched} 篇</span>
                        {notesLoading ? <span>读取中</span> : null}
                    </div>

                    <div
                        className="min-h-0 flex-1 overflow-auto"
                        onScroll={handleListScroll}
                    >
                        {notesError ? (
                            <p className="px-3 py-4 text-xs leading-relaxed text-warning">
                                {notesError}
                            </p>
                        ) : (
                            <NoteList
                                notes={rows}
                                activePath={activePath}
                                nowMs={nowMs}
                                onOpenNote={onOpenNote}
                                onDeleteNote={onDeleteNote}
                                onRevealNote={onRevealNote}
                                onCopyNotePath={onCopyNotePath}
                                emptyTitle={
                                    query.trim().length > 0
                                        ? "没有匹配的笔记"
                                        : "这里还没有笔记"
                                }
                                emptyDescription={
                                    query.trim().length > 0
                                        ? "换个词，或者清空筛选看这一组的全部笔记。"
                                        : "点击上方加号新建一篇，或切到文件视图浏览目录。"
                                }
                            />
                        )}
                    </div>
                </div>
            ) : null}

            {/* File tree stays mounted so menu actions & folder expansion persist. */}
            <div
                className={
                    tab === "files"
                        ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                        : "hidden"
                }
            >
                {tree}
            </div>

            {/* Outline view */}
            {tab === "outline" ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <OutlinePanel
                        embedded
                        headings={headings}
                        collapsed={false}
                        onHeadingClick={onHeadingClick}
                        resizeHandleProps={{}}
                    />
                </div>
            ) : null}
        </aside>
    );
}
