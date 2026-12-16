"use client";

import { FileText, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { ContextMenu } from "../../../common/components/context-menu";
import type { ContextMenuItem } from "../../../common/components/context-menu";
import { IconButton } from "../../../common/components/ui-controls";
import type { WorkspaceAction, WorkspaceTab } from "../lib/types";

interface TabStripProps {
    tabs: WorkspaceTab[];
    activeTabId: string | null;
    dispatch: (action: WorkspaceAction) => void;
    onCloseTab: (tabId: string) => Promise<void>;
    /** Opens a new note directly from the end of the tab strip. */
    onCreateTab?: () => void;
    /** Shows the file where it lives, without opening it. */
    onRevealTab?: (tab: WorkspaceTab) => void;
    onCopyTabPath?: (tab: WorkspaceTab) => void;
    /** Closes every tab but this one, and every tab, respectively. */
    onCloseOtherTabs?: (tabId: string) => void;
    onCloseAllTabs?: () => void;
}

interface TabMenuState {
    tab: WorkspaceTab;
    x: number;
    y: number;
}

function parentFolderName(path: string): string | null {
    const normalized = path.replace(/\\/g, "/");
    const parts = normalized.split("/").filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 2] : null;
}

/**
 * Compact capsule tab strip living directly inside the 40px top bar of the
 * main workspace island (no separate stacked tab bar, no bottom rule).
 */
export function TabStrip({
    tabs,
    activeTabId,
    dispatch,
    onCloseTab,
    onCreateTab,
    onRevealTab,
    onCopyTabPath,
    onCloseOtherTabs,
    onCloseAllTabs,
}: TabStripProps) {
    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const activeTabRef = useRef<HTMLDivElement | null>(null);
    const [menu, setMenu] = useState<TabMenuState | null>(null);

    useEffect(() => {
        activeTabRef.current?.scrollIntoView({
            block: "nearest",
            inline: "nearest",
        });
    }, [activeTabId]);

    useEffect(() => {
        const scroller = scrollerRef.current;
        if (!scroller) return;

        const updateOverflow = () => {
            const left = scroller.scrollLeft > 2;
            const right =
                scroller.scrollLeft + scroller.clientWidth <
                scroller.scrollWidth - 2;
            if (left) {
                scroller.dataset.overflowLeft = "true";
            } else {
                delete scroller.dataset.overflowLeft;
            }
            if (right) {
                scroller.dataset.overflowRight = "true";
            } else {
                delete scroller.dataset.overflowRight;
            }
        };

        updateOverflow();
        scroller.addEventListener("scroll", updateOverflow, { passive: true });
        if (typeof ResizeObserver === "undefined") {
            return () => scroller.removeEventListener("scroll", updateOverflow);
        }
        const observer = new ResizeObserver(() => {
            updateOverflow();
            activeTabRef.current?.scrollIntoView({
                block: "nearest",
                inline: "nearest",
            });
        });
        observer.observe(scroller);

        return () => {
            scroller.removeEventListener("scroll", updateOverflow);
            observer.disconnect();
        };
    }, [tabs.length, activeTabId]);

    const duplicateTitles = useMemo(() => {
        const counts = new Map<string, number>();
        for (const tab of tabs) {
            counts.set(tab.title, (counts.get(tab.title) ?? 0) + 1);
        }
        return counts;
    }, [tabs]);

    const openMenu = (
        tab: WorkspaceTab,
        event: ReactMouseEvent<HTMLDivElement>,
    ) => {
        event.preventDefault();
        event.stopPropagation();
        setMenu({ tab, x: event.clientX, y: event.clientY });
    };

    const menuItems = (tab: WorkspaceTab): ContextMenuItem[] => {
        const items: ContextMenuItem[] = [];

        if (onRevealTab) {
            items.push({
                label: "在 Finder 中显示",
                onSelect: () => onRevealTab(tab),
            });
        }

        if (onCopyTabPath) {
            items.push({
                label: "复制路径",
                onSelect: () => onCopyTabPath(tab),
            });
        }

        items.push({
            label: "关闭",
            onSelect: () => void onCloseTab(tab.tabId),
            separatorBefore: items.length > 0,
        });

        if (onCloseOtherTabs) {
            items.push({
                label: "关闭其他标签页",
                onSelect: () => onCloseOtherTabs(tab.tabId),
                disabled: tabs.length < 2,
                disabledReason: "只有这一个标签页",
            });
        }

        if (onCloseAllTabs) {
            items.push({
                label: "关闭全部标签页",
                onSelect: () => onCloseAllTabs(),
            });
        }

        return items;
    };

    return (
        <div
            data-mdx-workspace-main-tabs=""
            data-tauri-drag-region
            className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-hidden select-none"
        >
            {tabs.length === 0 ? (
                <div
                    data-tauri-drag-region
                    className="pointer-events-none flex items-center px-2 text-xs text-base-content/55"
                >
                    未打开文档
                </div>
            ) : (
                <div
                    ref={scrollerRef}
                    data-tauri-drag-region
                    className="mdx-tab-scroller flex min-w-0 items-center gap-0.5 overflow-x-auto py-1"
                >
                    {tabs.map((tab, index) => {
                        const active = activeTabId === tab.tabId;
                        const prevActive =
                            index > 0 && tabs[index - 1]?.tabId === activeTabId;
                        const showDivider = index > 0 && !active && !prevActive;
                        const folderHint =
                            (duplicateTitles.get(tab.title) ?? 0) > 1
                                ? parentFolderName(tab.path)
                                : null;

                        return (
                            <div
                                key={tab.tabId}
                                className="flex shrink-0 items-center"
                            >
                                {showDivider ? (
                                    <span
                                        aria-hidden="true"
                                        className="mr-0.5 h-3 w-px shrink-0 bg-[var(--mdx-tab-divider)]"
                                    />
                                ) : null}
                                <div
                                    ref={active ? activeTabRef : undefined}
                                    data-mdx-workspace-tab=""
                                    data-active={active ? "true" : undefined}
                                    onContextMenu={(event) =>
                                        openMenu(tab, event)
                                    }
                                    className="group flex h-[26px] min-w-[78px] max-w-[210px] items-center text-[12.5px]"
                                >
                                    <button
                                        type="button"
                                        className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5 pl-2.5 pr-1 text-left outline-none"
                                        title={tab.path}
                                        onClick={() =>
                                            dispatch({
                                                type: "tab/activated",
                                                tabId: tab.tabId,
                                            })
                                        }
                                    >
                                        <FileText
                                            aria-hidden="true"
                                            className={[
                                                "h-3 w-3 shrink-0 stroke-[1.65]",
                                                active
                                                    ? "text-primary/85"
                                                    : "text-base-content/45",
                                            ].join(" ")}
                                        />
                                        <span className="min-w-0 truncate">
                                            {tab.title}
                                        </span>
                                        {folderHint ? (
                                            <span className="max-w-[64px] shrink-0 truncate text-[11px] font-normal text-base-content/56">
                                                {folderHint}
                                            </span>
                                        ) : null}
                                        {tab.dirty ? (
                                            <span className="sr-only">
                                                （未保存）
                                            </span>
                                        ) : null}
                                    </button>
                                    <span className="relative mr-1 flex h-5 w-5 shrink-0 items-center justify-center">
                                        {tab.dirty ? (
                                            <span
                                                aria-hidden="true"
                                                title="未保存"
                                                className="absolute h-[6px] w-[6px] rounded-full bg-primary/75 transition-opacity duration-[var(--mdx-dur-fast)] group-hover:opacity-0"
                                            />
                                        ) : null}
                                        <IconButton
                                            size="xs"
                                            label={`关闭 ${tab.title}`}
                                            icon={<X />}
                                            className="opacity-0 transition-opacity duration-[var(--mdx-dur-fast)] focus-visible:opacity-100 group-hover:opacity-100"
                                            onClick={() =>
                                                void onCloseTab(tab.tabId)
                                            }
                                        />
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
            {onCreateTab ? (
                <IconButton
                    size="sm"
                    label="新建标签页"
                    title="新建笔记"
                    icon={<Plus />}
                    className="shrink-0"
                    onClick={onCreateTab}
                />
            ) : null}
            {menu ? (
                <ContextMenu
                    x={menu.x}
                    y={menu.y}
                    items={menuItems(menu.tab)}
                    onClose={() => setMenu(null)}
                />
            ) : null}
        </div>
    );
}
