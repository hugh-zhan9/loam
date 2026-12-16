"use client";

import {
    ChevronRight,
    File,
    FileCode2,
    FileImage,
    FileText,
    Folder,
    FolderOpen,
} from "lucide-react";
import { useState } from "react";
import type {
    DragEvent,
    MouseEvent as ReactMouseEvent,
} from "react";
import {
    isImageFilePath,
    isMarkdownFilePath,
    isPdfFilePath,
    isRenderableHtmlFilePath,
} from "../lib/path";
import type {
    FilteredFileTreeNode,
    HighlightSegment,
} from "../lib/types";

interface FileTreeNodeViewProps {
    node: FilteredFileTreeNode;
    depth: number;
    selectedPaths: Set<string>;
    activeTabPath?: string | null;
    expandedPaths: Set<string>;
    searchActive: boolean;
    onSelect: (
        node: FilteredFileTreeNode,
        event: ReactMouseEvent<HTMLButtonElement>,
    ) => void;
    onToggleFolder: (path: string) => void;
    onContextMenu: (
        node: FilteredFileTreeNode,
        event: ReactMouseEvent<HTMLButtonElement>,
    ) => void;
    onDoubleClick: (node: FilteredFileTreeNode) => void;
    onDragStart: (
        node: FilteredFileTreeNode,
        event: DragEvent<HTMLButtonElement>,
    ) => void;
    onDropOnFolder: (fromPath: string, targetDir: string) => void;
}

export function FileTreeNodeView({
    node,
    depth,
    selectedPaths,
    activeTabPath = null,
    expandedPaths,
    searchActive,
    onSelect,
    onToggleFolder,
    onContextMenu,
    onDoubleClick,
    onDragStart,
    onDropOnFolder,
}: FileTreeNodeViewProps) {
    const [dragOver, setDragOver] = useState(false);
    const isSelected = selectedPaths.has(node.path);
    const isActiveFile =
        node.kind === "file" && activeTabPath !== null && node.path === activeTabPath;
    const isFolder = node.kind === "folder";
    const isExpanded =
        isFolder && (searchActive || expandedPaths.has(node.path));
    const paddingLeft = 8 + depth * 14;
    const rowClassName = [
        "mx-1.5 flex h-[28px] w-[calc(100%-0.75rem)] min-w-0 items-center gap-1.5 pr-2.5 text-left text-[13px]",
        isFolder ? "text-base-content/80" : "text-base-content/88",
    ].join(" ");

    return (
        <div>
            <button
                type="button"
                data-mdx-tree-row=""
                data-selected={isSelected ? "true" : undefined}
                data-active-file={isActiveFile ? "true" : undefined}
                data-drag-over={dragOver ? "true" : undefined}
                className={rowClassName}
                style={{ paddingLeft }}
                title={node.path}
                draggable
                onClick={(event) => {
                    if (shouldOpenFileTreeContextMenuFromClick(event)) {
                        onContextMenu(node, event);
                        return;
                    }

                    onSelect(node, event);

                    if (node.kind === "folder") {
                        onToggleFolder(node.path);
                    }
                }}
                onContextMenu={(event) => onContextMenu(node, event)}
                onDoubleClick={() => onDoubleClick(node)}
                onDragStart={(event) => onDragStart(node, event)}
                onDragOver={
                    isFolder
                        ? (event) => {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                              if (!dragOver) setDragOver(true);
                          }
                        : undefined
                }
                onDragLeave={
                    isFolder
                        ? () => {
                              if (dragOver) setDragOver(false);
                          }
                        : undefined
                }
                onDrop={
                    isFolder
                        ? (event) => {
                              event.preventDefault();
                              setDragOver(false);
                              const fromPath =
                                  event.dataTransfer.getData("text/plain");

                              if (fromPath) {
                                  onDropOnFolder(fromPath, node.path);
                              }
                          }
                        : undefined
                }
            >
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center text-base-content/40">
                    {isFolder ? (
                        <ChevronRight
                            aria-hidden="true"
                            className={[
                                "h-3 w-3 stroke-[1.75] transition-transform duration-[var(--mdx-dur-base)] ease-[var(--mdx-ease-out)]",
                                isExpanded ? "rotate-90" : undefined,
                            ]
                                .filter(Boolean)
                                .join(" ")}
                        />
                    ) : null}
                </span>
                <span
                    aria-hidden="true"
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center"
                >
                    <NodeGlyph
                        kind={node.kind}
                        path={node.path}
                        expanded={isExpanded}
                        active={isSelected || isActiveFile}
                    />
                </span>
                <span className="min-w-0 flex-1 truncate">
                    <HighlightedName
                        segments={
                            node.nameSegments ?? [
                                { text: node.name, highlighted: false },
                            ]
                        }
                    />
                </span>
            </button>

            {isFolder && isExpanded ? (
                node.children.length > 0 ? (
                    <div>
                        {node.children.map((child) => (
                            <FileTreeNodeView
                                key={child.path}
                                node={child}
                                depth={depth + 1}
                                selectedPaths={selectedPaths}
                                activeTabPath={activeTabPath}
                                expandedPaths={expandedPaths}
                                searchActive={searchActive}
                                onSelect={onSelect}
                                onToggleFolder={onToggleFolder}
                                onContextMenu={onContextMenu}
                                onDoubleClick={onDoubleClick}
                                onDragStart={onDragStart}
                                onDropOnFolder={onDropOnFolder}
                            />
                        ))}
                    </div>
                ) : (
                    <div
                        className="h-6 truncate pr-2 text-xs text-base-content/40"
                        style={{ paddingLeft: paddingLeft + 28 }}
                    >
                        空文件夹
                    </div>
                )
            ) : null}
        </div>
    );
}

function NodeGlyph({
    kind,
    path,
    expanded,
    active,
}: {
    kind: FilteredFileTreeNode["kind"];
    path: string;
    expanded: boolean;
    active: boolean;
}) {
    if (kind === "folder") {
        const Icon = expanded ? FolderOpen : Folder;
        return (
            <Icon className="h-[14px] w-[14px] stroke-[1.6] text-base-content/50" />
        );
    }
    if (isMarkdownFilePath(path)) {
        return (
            <FileText
                className={[
                    "h-[13.5px] w-[13.5px] stroke-[1.6]",
                    active ? "text-primary" : "text-base-content/45",
                ].join(" ")}
            />
        );
    }
    if (isImageFilePath(path)) {
        return (
            <FileImage className="h-[13.5px] w-[13.5px] stroke-[1.6] text-base-content/45" />
        );
    }
    if (isRenderableHtmlFilePath(path)) {
        return (
            <FileCode2 className="h-[13.5px] w-[13.5px] stroke-[1.6] text-base-content/45" />
        );
    }
    if (isPdfFilePath(path)) {
        return (
            <File className="h-[13.5px] w-[13.5px] stroke-[1.6] text-base-content/45" />
        );
    }
    return <File className="h-[13.5px] w-[13.5px] stroke-[1.6] text-base-content/40" />;
}

export function shouldOpenFileTreeContextMenuFromClick(event: {
    button: number;
    ctrlKey: boolean;
}) {
    return event.ctrlKey && event.button === 0;
}

function HighlightedName({ segments }: { segments: HighlightSegment[] }) {
    return (
        <>
            {segments.map((segment, index) => (
                <span
                    key={`${segment.text}-${index}`}
                    className={
                        segment.highlighted
                            ? "rounded-[2px] bg-warning/28 text-base-content"
                            : undefined
                    }
                >
                    {segment.text}
                </span>
            ))}
        </>
    );
}
