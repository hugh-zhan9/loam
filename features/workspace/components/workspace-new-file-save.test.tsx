// @vitest-environment jsdom

import { act, useEffect, useReducer } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { documentFingerprint } from "@/features/file-watch/lib/external-change";
import type { FrontendFileWatchEvent } from "@/features/file-watch/lib/types";
import { createWorkspaceState, workspaceReducer } from "../lib/workspace-reducer";
import type {
    AppPreferences,
    WorkspaceMenuActions,
    WorkspaceState,
} from "../lib/types";
import { AppDialogProvider } from "./app-dialogs";
import { WorkspaceShell } from "./workspace-shell";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;

const invoke = vi.fn();
const fileWatch: {
    current: { onEvent: (event: FrontendFileWatchEvent) => void } | null;
} = { current: null };

vi.mock("@/common/lib/tauri", () => ({
    tauriCore: async () => ({ invoke }),
    tauriDialog: async () => ({}),
    tauriWindow: async () => ({
        getCurrentWindow: () => ({
            close: vi.fn(),
            destroy: vi.fn(),
            listen: vi.fn(async () => () => {}),
            onCloseRequested: vi.fn(async () => () => {}),
        }),
    }),
}));

vi.mock("@tauri-apps/api/core", () => ({
    invoke: (...args: unknown[]) => invoke(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
    listen: vi.fn(async () => () => {}),
}));

vi.mock("@/features/file-watch/hooks/use-file-watch", () => ({
    useFileWatch: (options: {
        onEvent: (event: FrontendFileWatchEvent) => void;
    }) => {
        fileWatch.current = options;
    },
}));

vi.mock("@/features/llm-wiki", () => ({
    LlmWikiPanel: () => null,
    useLlmWikiWorkspace: () => ({
        status: "idle",
        operations: [],
        operationSummaries: [],
        selectedRawPath: null,
        setSelectedRawPath: vi.fn(),
        startIngest: vi.fn(),
        startQuery: vi.fn(),
        startContextBuild: vi.fn(),
        cancelOperation: vi.fn(),
        retryOperation: vi.fn(),
        refreshStatus: vi.fn(),
        handleRawFileSaved: vi.fn(),
    }),
}));

vi.mock("@/features/memory", () => ({
    MemoryPanel: () => null,
    useMemoryWorkspace: () => ({
        status: null,
        viewState: null,
        hasMemory: false,
        tabs: [],
        loading: false,
        error: null,
        refresh: vi.fn(async () => {}),
        initialize: vi.fn(async () => {}),
    }),
}));

vi.mock("@/features/recovery/hooks/use-draft-autosave", () => ({
    useDraftAutosave: () => ({
        flush: async () => {},
        cancel: () => {},
        createFlushTask: () => async () => {},
    }),
}));

vi.mock("@/features/recovery/lib/draft-client", () => ({
    draftCleanupExpired: vi.fn(async () => ({ deleted: 0 })),
    draftDelete: vi.fn(async () => {}),
    draftGet: vi.fn(async () => ({ draft: null, fileExists: true })),
    draftListForWorkspace: vi.fn(async () => ({ drafts: [] })),
    draftSave: vi.fn(async () => {}),
}));

vi.mock("../hooks/use-panel-resize", () => ({
    usePanelResize: () => ({
        width: 300,
        isCollapsed: false,
        setCollapsed: vi.fn(),
        toggleCollapsed: vi.fn(),
        resizeHandleProps: {},
    }),
}));

vi.mock("../lib/cli-sync", () => ({
    syncCliWorkspaceSnapshot: vi.fn(async () => {}),
}));

vi.mock("./editor-stage", () => ({
    EditorStage: ({
        activeTab,
        dispatch,
    }: {
        activeTab: WorkspaceState["tabs"][string] | null;
        dispatch: (action: unknown) => void;
    }) => (
        <div data-testid="editor-stage">
            <div data-testid="editor-path">{activeTab?.path ?? ""}</div>
            <div data-testid="editor-loaded">
                {activeTab?.markdown === undefined ? "loading" : "loaded"}
            </div>
            <textarea
                data-testid="mock-editor-input"
                value={activeTab?.markdown ?? ""}
                onChange={(event) => {
                    if (!activeTab) return;
                    dispatch({
                        type: "tab/contentChanged",
                        tabId: activeTab.tabId,
                        markdown: event.target.value,
                    });
                }}
            />
        </div>
    ),
}));

vi.mock("./settings-button", () => ({
    SettingsButton: () => null,
}));

const preferences: AppPreferences = {
    fileTreeExcludeDirs: ["vendor", "archive"],
    fileWatchEnabled: true,
    searchMaxFileBytes: 1048576,
    searchMaxResults: 100,
    searchMaxMatchesPerFile: 20,
};

function WorkspaceHarness({
    initialWorkspace,
    stateRef,
    actionsRef,
}: {
    initialWorkspace: WorkspaceState;
    stateRef: { current: WorkspaceState | null };
    actionsRef: { current: WorkspaceMenuActions | null };
}) {
    const [workspace, dispatch] = useReducer(workspaceReducer, initialWorkspace);

    useEffect(() => {
        stateRef.current = workspace;
    });

    return (
        <AppDialogProvider>
            <WorkspaceShell
                workspace={workspace}
                dispatch={dispatch}
                onChooseWorkspace={vi.fn()}
                canChooseWorkspace={true}
                preferences={preferences}
                onPreferencesChange={vi.fn()}
                onActionsChange={(actions) => {
                    actionsRef.current = actions;
                }}
            />
        </AppDialogProvider>
    );
}

describe("new file creation and first-save rename flow", () => {
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        vi.clearAllMocks();
        fileWatch.current = null;
        Object.defineProperty(window, "__TAURI_INTERNALS__", {
            configurable: true,
            value: {},
        });
        host = document.createElement("div");
        document.body.append(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
        Reflect.deleteProperty(window, "__TAURI_INTERNALS__");
    });

    it("opens newly created Untitled.md immediately without extra reads, suppresses watch echoes, avoids scan storms, and renames cleanly on first save", async () => {
        const files = new Map<string, string>([
            ["/tmp/ws/existing.md", "# Existing\n"],
        ]);
        let createResolve: ((value: unknown) => void) | null = null;
        let createCalls = 0;

        invoke.mockImplementation(
            async (command: string, args: Record<string, unknown> = {}) => {
                if (command === "create_markdown_file") {
                    createCalls += 1;
                    return new Promise((resolve) => {
                        createResolve = resolve;
                    });
                }

                if (command === "read_markdown_file") {
                    return files.get(String(args.path)) ?? "";
                }

                if (command === "rename_path") {
                    const fromPath = String(args.fromPath);
                    const newPath = `/tmp/ws/${String(args.newName)}`;
                    const existing = files.get(fromPath) ?? "";
                    files.delete(fromPath);
                    files.set(newPath, existing);
                    return { oldPath: fromPath, newPath };
                }

                if (command === "write_markdown_file") {
                    files.set(String(args.path), String(args.content));
                    return undefined;
                }

                if (command === "scan_workspace") {
                    return {
                        rootPath: "/tmp/ws",
                        nodes: Array.from(files.keys())
                            .sort()
                            .map((path) => ({
                                kind: "file",
                                name: path.split("/").at(-1) ?? path,
                                path,
                            })),
                        truncated: false,
                        entryCount: files.size,
                        warnings: [],
                    };
                }

                if (command === "workspace_note_page") {
                    return {
                        rootPath: "/tmp/ws",
                        notes: Array.from(files.entries()).map(
                            ([path, content]) => ({
                                path,
                                modifiedMs: Date.now(),
                                head: content,
                                headTruncated: false,
                            }),
                        ),
                        matched: files.size,
                        counts: {
                            all: files.size,
                            recent: files.size,
                            unfiled: files.size,
                        },
                        truncated: false,
                        warnings: [],
                    };
                }

                return undefined;
            },
        );

        const initialWorkspace = createWorkspaceState("/tmp/ws", [
            {
                kind: "file",
                name: "existing.md",
                path: "/tmp/ws/existing.md",
            },
        ]);
        const stateRef: { current: WorkspaceState | null } = { current: null };
        const actionsRef: { current: WorkspaceMenuActions | null } = {
            current: null,
        };

        await act(async () => {
            root.render(
                <WorkspaceHarness
                    initialWorkspace={initialWorkspace}
                    stateRef={stateRef}
                    actionsRef={actionsRef}
                />,
            );
            await flush();
        });

        // Initial note page request must forward excludeDirs preferences.
        const initialNotePageCalls = invoke.mock.calls.filter(
            ([command]) => command === "workspace_note_page",
        );
        expect(initialNotePageCalls.length).toBeGreaterThan(0);
        expect(initialNotePageCalls[0]?.[1]).toMatchObject({
            options: { excludeDirs: ["vendor", "archive"] },
        });

        invoke.mockClear();

        // Rapid double-click on "+" while create_markdown_file is in flight
        // must only create one temporary file.
        const newNoteButton = host.querySelector<HTMLButtonElement>(
            'button[aria-label="新建笔记"]',
        );
        expect(newNoteButton).not.toBeNull();

        await act(async () => {
            newNoteButton!.click();
            newNoteButton!.click();
            await flush();
        });

        expect(createCalls).toBe(1);

        // Resolve file creation.
        await act(async () => {
            files.set("/tmp/ws/Untitled.md", "");
            createResolve?.({
                path: "/tmp/ws/Untitled.md",
                name: "Untitled.md",
                needsRenameOnFirstSave: true,
            });
            await flush();
        });

        // Tab must open already loaded with empty markdown (no extra read_markdown_file).
        expect(host.querySelector("[data-testid='editor-loaded']")?.textContent).toBe(
            "loaded",
        );
        expect(
            invoke.mock.calls.filter(([cmd]) => cmd === "read_markdown_file"),
        ).toHaveLength(0);

        // File tree must immediately contain Untitled.md without waiting for scan_workspace.
        expect(
            stateRef.current?.fileTree.some(
                (node) => node.path === "/tmp/ws/Untitled.md",
            ),
        ).toBe(true);

        // User starts typing right away.
        const editorInput = host.querySelector<HTMLTextAreaElement>(
            "[data-testid='mock-editor-input']",
        )!;
        invoke.mockClear();

        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                "value",
            )?.set;
            setter?.call(editorInput, "# 问题复核记录\n\n第一条内容");
            editorInput.dispatchEvent(new Event("input", { bubbles: true }));
            await flush();
        });

        // Turning a tab dirty must NOT trigger a full workspace_note_page disk walk.
        expect(
            invoke.mock.calls.filter(([cmd]) => cmd === "workspace_note_page"),
        ).toHaveLength(0);

        // Delayed file-watch echo for our own newly created Untitled.md arrives
        // after the user already started typing: must NOT show external conflict
        // or trigger a redundant scan_workspace.
        await act(async () => {
            fileWatch.current?.onEvent({
                kind: "created",
                watchId: "watch-1",
                path: "/tmp/ws/Untitled.md",
                fingerprint: documentFingerprint(""),
                eventTime: "2026-12-19T00:00:00Z",
            });
            await flush();
        });

        expect(host.textContent).not.toContain("文件已被外部修改");
        expect(
            invoke.mock.calls.filter(([cmd]) => cmd === "scan_workspace"),
        ).toHaveLength(0);

        // Now save the new file, enter "问题复核", and press Enter.
        invoke.mockClear();
        let savePromise!: Promise<void>;
        await act(async () => {
            savePromise = actionsRef.current!.saveActiveTab();
            await flush();
        });

        const promptInput = host.querySelector<HTMLInputElement>(
            '[role="dialog"] input',
        );
        expect(promptInput).not.toBeNull();

        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )?.set;
            setter?.call(promptInput, "问题复核");
            promptInput!.dispatchEvent(new Event("input", { bubbles: true }));
        });

        const enterEvent = new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
        });

        await act(async () => {
            promptInput!.dispatchEvent(enterEvent);
            await savePromise;
            await flush();
        });

        expect(enterEvent.defaultPrevented).toBe(true);

        // Only ONE tab exists, renamed in place to 问题复核.md (Untitled.md is gone).
        const openTabs = stateRef.current!.tabOrder.map(
            (id) => stateRef.current!.tabs[id],
        );
        expect(openTabs).toHaveLength(1);
        expect(openTabs[0]).toMatchObject({
            path: "/tmp/ws/问题复核.md",
            title: "问题复核.md",
            dirty: false,
            needsRenameOnFirstSave: false,
        });

        // Disk file has the real written content (not empty!).
        expect(files.has("/tmp/ws/Untitled.md")).toBe(false);
        expect(files.get("/tmp/ws/问题复核.md")).toBe(
            "# 问题复核记录\n\n第一条内容",
        );

        // Sidebar file tree and notes list both reflect 问题复核.md without Untitled.md.
        expect(
            stateRef.current!.fileTree.some(
                (node) => node.path === "/tmp/ws/问题复核.md",
            ),
        ).toBe(true);
        expect(
            stateRef.current!.fileTree.some(
                (node) => node.path === "/tmp/ws/Untitled.md",
            ),
        ).toBe(false);
        expect(host.textContent).toContain("问题复核记录");

        // Save-rename must trigger at most 1 note-page refresh, not a multi-scan storm.
        const postSaveNotePageCalls = invoke.mock.calls.filter(
            ([cmd]) => cmd === "workspace_note_page",
        );
        expect(postSaveNotePageCalls.length).toBe(1);

        // Delayed macOS FSEvents rename echo for old Untitled.md and new 问题复核.md
        // must be ignored rather than triggering redundant scans.
        invoke.mockClear();
        await act(async () => {
            fileWatch.current?.onEvent({
                kind: "changed",
                watchId: "watch-1",
                path: "/tmp/ws/Untitled.md",
                eventTime: "2026-12-19T00:00:01Z",
            });
            fileWatch.current?.onEvent({
                kind: "changed",
                watchId: "watch-1",
                path: "/tmp/ws/问题复核.md",
                fingerprint: documentFingerprint("# 问题复核记录\n\n第一条内容"),
                eventTime: "2026-12-19T00:00:01Z",
            });
            await flush();
        });

        expect(
            invoke.mock.calls.filter(([cmd]) => cmd === "scan_workspace"),
        ).toHaveLength(0);
        expect(
            invoke.mock.calls.filter(([cmd]) => cmd === "workspace_note_page"),
        ).toHaveLength(0);
    });
});

async function flush() {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
}
