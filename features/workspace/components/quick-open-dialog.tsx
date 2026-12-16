"use client";

import { File, FileImage, FileText, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
    DialogOverlay,
    DialogSurface,
    IconButton,
    SegmentedControl,
} from "../../../common/components/ui-controls";
import {
    isImageFilePath,
    isMarkdownFilePath,
    isPreviewableFilePath,
    workspaceRelativePath,
} from "../lib/path";
import type {
    FileTreeNode,
    WorkspaceFullTextSearchState,
    WorkspaceSearchResultItem,
} from "../lib/types";

export type QuickOpenMode = "files" | "content";

interface QuickOpenDialogProps {
    open: boolean;
    mode: QuickOpenMode;
    rootPath: string;
    fileTree: FileTreeNode[];
    searchState: WorkspaceFullTextSearchState;
    onModeChange: (mode: QuickOpenMode) => void;
    onSearchQueryChange: (query: string) => void;
    onSearchCaseSensitiveToggle: () => void;
    onSelectFile: (path: string) => void;
    onSelectSearchResult: (result: WorkspaceSearchResultItem) => void;
    onClose: () => void;
}

interface FlatFileEntry {
    path: string;
    name: string;
    relativePath: string;
    dir: string;
}

const MODE_OPTIONS: ReadonlyArray<{ value: QuickOpenMode; label: string }> = [
    { value: "files", label: "文件" },
    { value: "content", label: "全文" },
];

function flattenPreviewableFiles(
    nodes: FileTreeNode[],
    rootPath: string,
    out: FlatFileEntry[] = [],
): FlatFileEntry[] {
    for (const node of nodes) {
        if (node.kind === "folder") {
            flattenPreviewableFiles(node.children, rootPath, out);
            continue;
        }
        if (!isPreviewableFilePath(node.path)) {
            continue;
        }
        const relativePath = workspaceRelativePath(rootPath, node.path) || node.name;
        const slash = relativePath.lastIndexOf("/");
        out.push({
            path: node.path,
            name: node.name,
            relativePath,
            dir: slash > 0 ? relativePath.slice(0, slash) : "",
        });
    }
    return out;
}

function scoreFileMatch(entry: FlatFileEntry, needle: string): number {
    if (!needle) return 1;
    const lowerName = entry.name.toLowerCase();
    const lowerRel = entry.relativePath.toLowerCase();
    if (lowerName === needle) return 100;
    if (lowerName.startsWith(needle)) return 80;
    const nameIdx = lowerName.indexOf(needle);
    if (nameIdx >= 0) return 60 - Math.min(nameIdx, 20);
    const relIdx = lowerRel.indexOf(needle);
    if (relIdx >= 0) return 35 - Math.min(relIdx, 20);

    // Fuzzy subsequence fallback on relativePath.
    let cursor = 0;
    for (let i = 0; i < lowerRel.length && cursor < needle.length; i += 1) {
        if (lowerRel[i] === needle[cursor]) {
            cursor += 1;
        }
    }
    return cursor === needle.length ? 10 : 0;
}

export function QuickOpenDialog({
    open,
    mode,
    rootPath,
    fileTree,
    searchState,
    onModeChange,
    onSearchQueryChange,
    onSearchCaseSensitiveToggle,
    onSelectFile,
    onSelectSearchResult,
    onClose,
}: QuickOpenDialogProps) {
    const [fileQuery, setFileQuery] = useState("");
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const listRef = useRef<HTMLDivElement | null>(null);

    const allFiles = useMemo(
        () => (open ? flattenPreviewableFiles(fileTree, rootPath) : []),
        [open, fileTree, rootPath],
    );

    const fileMatches = useMemo(() => {
        if (!open) {
            return { items: [] as FlatFileEntry[], total: 0 };
        }
        const needle = fileQuery.trim().toLowerCase();
        const scored: Array<{ entry: FlatFileEntry; score: number }> = [];
        for (const entry of allFiles) {
            const score = scoreFileMatch(entry, needle);
            if (score > 0) {
                scored.push({ entry, score });
            }
        }
        if (needle) {
            scored.sort(
                (a, b) =>
                    b.score - a.score ||
                    a.entry.relativePath.localeCompare(b.entry.relativePath),
            );
        }
        return {
            items: scored.slice(0, 80).map((item) => item.entry),
            total: scored.length,
        };
    }, [open, allFiles, fileQuery]);
    const matchedFiles = fileMatches.items;

    const contentItems = searchState.results;
    const isContentSearching =
        searchState.status === "typing" || searchState.status === "searching";
    const activeCount =
        mode === "files" ? matchedFiles.length : contentItems.length;
    const clampedIndex =
        activeCount === 0 ? 0 : Math.min(selectedIndex, activeCount - 1);

    useEffect(() => {
        if (!open) return;
        const timer = window.setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [open, mode]);

    useEffect(() => {
        if (!open) return;
        const activeRow = listRef.current?.querySelector<HTMLElement>(
            `[data-quick-open-index="${clampedIndex}"]`,
        );
        activeRow?.scrollIntoView({ block: "nearest" });
    }, [clampedIndex, open]);

    if (!open) {
        return null;
    }

    const activeQuery = mode === "files" ? fileQuery : searchState.query;

    const handleQueryChange = (next: string) => {
        setSelectedIndex(0);
        if (mode === "files") {
            setFileQuery(next);
        } else {
            onSearchQueryChange(next);
        }
    };

    const activateCurrent = () => {
        if (mode === "files") {
            const target = matchedFiles[clampedIndex];
            if (!target) return;
            onSelectFile(target.path);
            onClose();
            return;
        }
        const target = contentItems[clampedIndex];
        if (!target) return;
        onSelectSearchResult(target);
        onClose();
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
            return;
        }
        if (event.key === "ArrowDown") {
            event.preventDefault();
            if (activeCount > 0) {
                setSelectedIndex((current) => (current + 1) % activeCount);
            }
            return;
        }
        if (event.key === "ArrowUp") {
            event.preventDefault();
            if (activeCount > 0) {
                setSelectedIndex(
                    (current) => (current - 1 + activeCount) % activeCount,
                );
            }
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            activateCurrent();
        }
    };

    return (
        <DialogOverlay
            onDismiss={onClose}
            className="items-start pt-[min(14vh,120px)]"
        >
            <DialogSurface
                label={mode === "files" ? "快速打开" : "全文搜索"}
                className="w-[min(92vw,580px)] max-h-[min(540px,74dvh)]"
            >
                <div
                    data-mdx-quick-open=""
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                    <div className="flex shrink-0 items-center gap-2 border-b border-[var(--mdx-separator)] px-3.5 py-2.5">
                        <Search
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 stroke-[1.7] text-base-content/45"
                        />
                        <input
                            ref={inputRef}
                            type="text"
                            aria-label={
                                mode === "files"
                                    ? "快速打开文件"
                                    : "全文搜索工作区"
                            }
                            placeholder={
                                mode === "files"
                                    ? "输入文件名快速跳转…"
                                    : "搜索所有笔记正文…"
                            }
                            value={activeQuery}
                            onChange={(event) =>
                                handleQueryChange(event.target.value)
                            }
                            onKeyDown={handleKeyDown}
                            className="h-7 min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-base-content outline-none placeholder:text-base-content/50"
                        />
                        {mode === "content" ? (
                            <button
                                type="button"
                                data-mdx-find-btn=""
                                aria-label="区分大小写"
                                aria-pressed={searchState.caseSensitive}
                                onClick={onSearchCaseSensitiveToggle}
                                className="inline-flex h-6 items-center justify-center px-1.5 font-mono text-[11px] font-semibold"
                            >
                                Aa
                            </button>
                        ) : null}
                        <SegmentedControl
                            variant="tabs"
                            label="搜索范围"
                            value={mode}
                            options={MODE_OPTIONS}
                            onChange={(next) => {
                                setSelectedIndex(0);
                                onModeChange(next);
                            }}
                        />
                        <IconButton
                            label="关闭"
                            icon={<X />}
                            onClick={onClose}
                        />
                    </div>

                    <div
                        ref={listRef}
                        className="min-h-0 flex-1 overflow-y-auto p-1.5"
                    >
                        {mode === "files" ? (
                            matchedFiles.length === 0 ? (
                                <div className="py-12 text-center text-xs text-base-content/45">
                                    没有匹配的文件
                                </div>
                            ) : (
                                matchedFiles.map((entry, index) => {
                                    const active = index === clampedIndex;
                                    const Icon = isMarkdownFilePath(entry.path)
                                        ? FileText
                                        : isImageFilePath(entry.path)
                                          ? FileImage
                                          : File;
                                    return (
                                        <button
                                            key={entry.path}
                                            type="button"
                                            data-mdx-quick-open-row=""
                                            data-active={active ? "true" : undefined}
                                            data-quick-open-index={index}
                                            onMouseEnter={() =>
                                                setSelectedIndex(index)
                                            }
                                            onClick={() => {
                                                onSelectFile(entry.path);
                                                onClose();
                                            }}
                                            className="flex w-full min-w-0 items-center gap-2.5 px-2.5 py-2 text-left"
                                        >
                                            <Icon
                                                aria-hidden="true"
                                                className={[
                                                    "h-4 w-4 shrink-0 stroke-[1.6]",
                                                    active
                                                        ? "text-primary"
                                                        : "text-base-content/50",
                                                ].join(" ")}
                                            />
                                            <span className="min-w-0 truncate text-[13px] font-medium">
                                                {entry.name}
                                            </span>
                                            {entry.dir ? (
                                                <span className="min-w-0 flex-1 truncate text-right text-[11.5px] text-base-content/58">
                                                    {entry.dir}
                                                </span>
                                            ) : null}
                                        </button>
                                    );
                                })
                            )
                        ) : searchState.query.trim().length === 0 ? (
                            <div className="py-12 text-center text-xs text-base-content/55">
                                输入关键词在工作区全文检索
                            </div>
                        ) : isContentSearching && contentItems.length === 0 ? (
                            <div className="py-12 text-center text-xs text-base-content/55">
                                正在搜索…
                            </div>
                        ) : searchState.status === "error" ? (
                            <div className="py-12 text-center text-xs text-error">
                                {searchState.error || "搜索失败"}
                            </div>
                        ) : searchState.status === "complete" &&
                          contentItems.length === 0 ? (
                            <div className="py-12 text-center text-xs text-base-content/55">
                                没有找到匹配内容
                            </div>
                        ) : (
                            contentItems.map((item, index) => {
                                const active = index === clampedIndex;
                                const displayPath =
                                    workspaceRelativePath(rootPath, item.path) ||
                                    item.path;
                                const start = Math.max(
                                    0,
                                    Math.min(item.columnStart, item.line.length),
                                );
                                const end = Math.max(
                                    start,
                                    Math.min(item.columnEnd, item.line.length),
                                );
                                return (
                                    <button
                                        key={`${item.path}:${item.lineNumber}:${item.columnStart}:${index}`}
                                        type="button"
                                        data-mdx-quick-open-row=""
                                        data-active={active ? "true" : undefined}
                                        data-quick-open-index={index}
                                        onMouseEnter={() =>
                                            setSelectedIndex(index)
                                        }
                                        onClick={() => {
                                            onSelectSearchResult(item);
                                            onClose();
                                        }}
                                        className="flex w-full min-w-0 flex-col gap-0.5 px-2.5 py-2 text-left"
                                    >
                                        <div className="flex min-w-0 items-center justify-between gap-2">
                                            <span className="min-w-0 truncate text-[12.5px] font-medium">
                                                {displayPath}
                                            </span>
                                            <span className="shrink-0 text-[11px] tabular-nums text-base-content/58">
                                                第 {item.lineNumber} 行
                                            </span>
                                        </div>
                                        <div className="truncate font-mono text-[11.5px] text-base-content/72">
                                            <span>{item.line.slice(0, start)}</span>
                                            <mark className="bg-warning/35 px-0 text-base-content">
                                                {item.line.slice(start, end)}
                                            </mark>
                                            <span>{item.line.slice(end)}</span>
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>

                    <div className="flex shrink-0 items-center justify-between border-t border-[var(--mdx-separator)] px-3.5 py-1.5 text-[11px] text-base-content/58">
                        <span>↑↓ 选择 · ↩ 打开 · Esc 关闭</span>
                        <span className="tabular-nums">
                            {mode === "files"
                                ? fileMatches.total > matchedFiles.length
                                    ? `前 ${matchedFiles.length} / 共 ${fileMatches.total} 个文件`
                                    : `${fileMatches.total} 个文件`
                                : isContentSearching
                                  ? "搜索中…"
                                  : `${contentItems.length} 处匹配`}
                        </span>
                    </div>
                </div>
            </DialogSurface>
        </DialogOverlay>
    );
}
