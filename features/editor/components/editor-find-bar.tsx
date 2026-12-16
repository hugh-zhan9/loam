"use client";

import {
    ChevronDown,
    ChevronUp,
    Replace,
    Search,
    X,
} from "lucide-react";
import type { ChangeEvent, CompositionEvent, KeyboardEvent } from "react";

export interface EditorFindBarProps {
    caseSensitive: boolean;
    countLabel: string;
    isReplaceExpanded: boolean;
    matchCount: number;
    query: string;
    replacement: string;
    onCaseSensitiveToggle: () => void;
    onClose: () => void;
    onNext: () => void;
    onPrevious: () => void;
    onQueryChange: (query: string) => void;
    onReplaceAll: () => void;
    onReplaceCurrent: () => void;
    onReplacementChange: (replacement: string) => void;
    onReplaceToggle: () => void;
}

const iconActionClass =
    "inline-flex h-6 w-6 shrink-0 items-center justify-center disabled:cursor-not-allowed disabled:opacity-35";

const inputClass =
    "h-7 min-w-0 flex-1 px-2 text-xs placeholder:text-base-content/50";

export function EditorFindBar({
    caseSensitive,
    countLabel,
    isReplaceExpanded,
    matchCount,
    query,
    replacement,
    onCaseSensitiveToggle,
    onClose,
    onNext,
    onPrevious,
    onQueryChange,
    onReplaceAll,
    onReplaceCurrent,
    onReplacementChange,
    onReplaceToggle,
}: EditorFindBarProps) {
    const hasReplaceTarget = query.length > 0 && matchCount > 0;
    const hasMatches = matchCount > 0;

    function handleFindKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (isComposingKeyDown(event)) {
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            if (event.shiftKey) {
                onPrevious();
                return;
            }
            onNext();
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();
            onClose();
        }
    }

    function handleFindChange(event: ChangeEvent<HTMLInputElement>) {
        if (isComposingChange(event)) {
            return;
        }

        onQueryChange(event.target.value);
    }

    function handleFindCompositionEnd(
        event: CompositionEvent<HTMLInputElement>,
    ) {
        onQueryChange(event.currentTarget.value);
    }

    function handleReplacementChange(event: ChangeEvent<HTMLInputElement>) {
        if (isComposingChange(event)) {
            return;
        }

        onReplacementChange(event.target.value);
    }

    function handleReplacementCompositionEnd(
        event: CompositionEvent<HTMLInputElement>,
    ) {
        onReplacementChange(event.currentTarget.value);
    }

    function handleReplacementKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (isComposingKeyDown(event)) {
            return;
        }
        if (event.key === "Enter") {
            event.preventDefault();
            if (hasReplaceTarget) {
                onReplaceCurrent();
            }
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();
            onClose();
        }
    }

    return (
        <div
            data-mdx-find-bar=""
            className="mdx-animate-popover absolute right-4 top-3 z-20 w-[min(430px,calc(100%-2rem))] p-1.5"
        >
            <div className="flex items-center gap-1">
                <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-base-content/50"
                >
                    <Search className="h-3.5 w-3.5 stroke-[1.7]" />
                </span>
                <input
                    data-mdx-find-input=""
                    aria-label="查找"
                    autoFocus
                    placeholder="在文档中查找…"
                    className={inputClass}
                    value={query}
                    onChange={handleFindChange}
                    onCompositionEnd={handleFindCompositionEnd}
                    onKeyDown={handleFindKeyDown}
                />
                <span className="min-w-10 shrink-0 px-1 text-center text-[11px] tabular-nums text-base-content/60">
                    {countLabel}
                </span>
                <button
                    data-mdx-find-btn=""
                    aria-label="大小写敏感"
                    aria-pressed={caseSensitive}
                    title="区分大小写"
                    className={`${iconActionClass} w-auto px-1.5 font-mono text-[11px] font-semibold`}
                    type="button"
                    onClick={onCaseSensitiveToggle}
                >
                    Aa
                </button>
                <button
                    data-mdx-find-btn=""
                    aria-label="上一处"
                    title="上一处 (⇧↩)"
                    className={iconActionClass}
                    disabled={!hasMatches}
                    type="button"
                    onClick={onPrevious}
                >
                    <ChevronUp aria-hidden="true" className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
                <button
                    data-mdx-find-btn=""
                    aria-label="下一处"
                    title="下一处 (↩)"
                    className={iconActionClass}
                    disabled={!hasMatches}
                    type="button"
                    onClick={onNext}
                >
                    <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
                <button
                    data-mdx-find-btn=""
                    aria-label="替换"
                    aria-pressed={isReplaceExpanded}
                    title="切换替换"
                    className={iconActionClass}
                    type="button"
                    onClick={onReplaceToggle}
                >
                    <Replace aria-hidden="true" className="h-3.5 w-3.5 stroke-[1.65]" />
                </button>
                <button
                    data-mdx-find-btn=""
                    aria-label="关闭查找"
                    title="关闭 (Esc)"
                    className={iconActionClass}
                    type="button"
                    onClick={onClose}
                >
                    <X aria-hidden="true" className="h-3.5 w-3.5 stroke-[1.75]" />
                </button>
            </div>
            {isReplaceExpanded ? (
                <div className="mt-1.5 flex items-center gap-1 pl-7">
                    <input
                        data-mdx-find-input=""
                        aria-label="替换为"
                        placeholder="替换为…"
                        className={inputClass}
                        value={replacement}
                        onChange={handleReplacementChange}
                        onCompositionEnd={handleReplacementCompositionEnd}
                        onKeyDown={handleReplacementKeyDown}
                    />
                    <button
                        data-mdx-find-action="secondary"
                        className="inline-flex h-7 shrink-0 items-center justify-center px-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={!hasReplaceTarget}
                        type="button"
                        onClick={onReplaceCurrent}
                    >
                        替换
                    </button>
                    <button
                        data-mdx-find-action="primary"
                        className="inline-flex h-7 shrink-0 items-center justify-center px-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={!hasReplaceTarget}
                        type="button"
                        onClick={onReplaceAll}
                    >
                        替换全部
                    </button>
                </div>
            ) : null}
        </div>
    );
}

function isComposingKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const native = event.nativeEvent as globalThis.KeyboardEvent & {
        isComposing?: boolean;
        keyCode?: number;
    };
    return Boolean(native?.isComposing || native?.keyCode === 229);
}

function isComposingChange(event: ChangeEvent<HTMLInputElement>) {
    return Boolean(
        (event.nativeEvent as Event & { isComposing?: boolean }).isComposing,
    );
}
