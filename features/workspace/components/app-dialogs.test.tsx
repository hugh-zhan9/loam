// @vitest-environment jsdom

import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppDialogProvider, useAppDialogs } from "./app-dialogs";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
    .IS_REACT_ACT_ENVIRONMENT = true;

describe("AppDialogProvider prompt keyboard handling", () => {
    let host: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;

    beforeEach(() => {
        host = document.createElement("div");
        document.body.append(host);
        root = createRoot(host);
    });

    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    it("prevents default on Enter when submitting a prompt so Enter cannot leak into restored editor focus", async () => {
        const promptRef: {
            current:
                | ((options: {
                      title?: string;
                      label?: string;
                      initialValue?: string;
                      confirmLabel?: string;
                  }) => Promise<string | null>)
                | null;
        } = { current: null };

        function Harness() {
            const dialogs = useAppDialogs();
            useEffect(() => {
                promptRef.current = dialogs.prompt;
            }, [dialogs.prompt]);
            return <div contentEditable suppressContentEditableWarning />;
        }

        await act(async () => {
            root.render(
                <AppDialogProvider>
                    <Harness />
                </AppDialogProvider>,
            );
        });

        let resultPromise!: Promise<string | null>;
        await act(async () => {
            resultPromise = promptRef.current!({
                title: "保存文件",
                label: "文件名",
                initialValue: "",
                confirmLabel: "保存",
            });
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        const input = host.querySelector<HTMLInputElement>("input");
        expect(input).not.toBeNull();

        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )?.set;
            setter?.call(input, "问题复核");
            input!.dispatchEvent(new Event("input", { bubbles: true }));
        });

        const enterEvent = new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
        });

        await act(async () => {
            input!.dispatchEvent(enterEvent);
        });

        expect(enterEvent.defaultPrevented).toBe(true);
        await expect(resultPromise).resolves.toBe("问题复核");
    });
});
