"use client";

import type { HTMLAttributes } from "react";
import { EmptyState } from "../../../common/components/ui-controls";
import { outlineHeadingLabel } from "../lib/outline";
import type { MarkdownOutlineHeading } from "../lib/types";

interface OutlinePanelProps {
    headings?: MarkdownOutlineHeading[];
    collapsed: boolean;
    embedded?: boolean;
    onHeadingClick?: (heading: MarkdownOutlineHeading, index: number) => void;
    resizeHandleProps: HTMLAttributes<HTMLDivElement>;
}

export function OutlinePanel({
    headings = [],
    collapsed,
    embedded = false,
    onHeadingClick,
    resizeHandleProps,
}: OutlinePanelProps) {
    if (collapsed) {
        return null;
    }

    const hasResizeHandle =
        !embedded && Object.keys(resizeHandleProps).length > 0;

    return (
        <aside
            className={[
                "relative h-full min-h-0 overflow-hidden",
                embedded
                    ? "bg-transparent"
                    : "border-l border-[var(--mdx-separator)] bg-[var(--mdx-sidebar-bg)]",
            ].join(" ")}
        >
            <div className="h-full overflow-auto py-1.5">
                {headings.length === 0 ? (
                    <div className="flex h-full min-h-40 items-center justify-center pb-8">
                        <EmptyState
                            title="没有标题"
                            description="当前文档没有 H1 到 H6 标题。添加标题后，目录会自动显示。"
                        />
                    </div>
                ) : (
                    headings.map((heading, index) => {
                        const label = outlineHeadingLabel(heading.text);

                        return (
                            <button
                                key={heading.id}
                                type="button"
                                className={[
                                    "mx-1.5 block w-[calc(100%-0.75rem)] truncate rounded-[var(--mdx-control-radius)] py-[4px] pr-2.5 text-left transition-colors duration-[var(--mdx-dur-fast)] ease-[var(--mdx-ease-out)] hover:bg-[var(--mdx-control-hover-bg)] hover:text-base-content",
                                    heading.level === 1
                                        ? "text-[13px] font-medium text-base-content/90"
                                        : heading.level === 2
                                          ? "text-[12.5px] text-base-content/80"
                                          : "text-xs text-base-content/55",
                                ].join(" ")}
                                style={{
                                    paddingLeft: 10 + (heading.level - 1) * 12,
                                }}
                                title={heading.text}
                                onClick={() => onHeadingClick?.(heading, index)}
                            >
                                {label.length > 0 ? (
                                    label
                                ) : (
                                    <span className="text-base-content/40">
                                        （空标题）
                                    </span>
                                )}
                            </button>
                        );
                    })
                )}
            </div>

            {hasResizeHandle ? (
                <div
                    {...resizeHandleProps}
                    className="absolute left-0 top-0 h-full w-1 cursor-col-resize bg-transparent hover:bg-primary/35"
                />
            ) : null}
        </aside>
    );
}
