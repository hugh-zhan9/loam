import { isHiddenFileTreeEntry, normalizeWorkspacePath } from "./path";
import type { FileTreeNode } from "./types";

export interface FileTreeBuildError {
    code: "duplicate_name";
    message: string;
    path: string;
    name: string;
}

export type FileTreeBuildResult =
    | {
          ok: true;
          nodes: FileTreeNode[];
      }
    | {
          ok: false;
          error: FileTreeBuildError;
      };

const naturalNameCollator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: "base",
});

export function buildFileTree(rawNodes: FileTreeNode[]): FileTreeBuildResult {
    return buildFolderChildren(
        rawNodes,
        rawNodes.length > 0 ? getFileTreeParentPath(rawNodes[0].path) : "",
    );
}

/**
 * The tree as seen from one folder.
 *
 * Returns that folder's children, so the tree reads as if the workspace started
 * there. `null` means the folder is not in this tree — deleted, renamed, or
 * belonging to another workspace — which the caller has to tell apart from a
 * folder that is simply empty.
 */
export function focusedTreeNodes(
    nodes: FileTreeNode[],
    focusPath: string,
): FileTreeNode[] | null {
    const target = normalizeWorkspacePath(focusPath);

    if (!target) {
        return null;
    }

    for (const node of nodes) {
        if (node.kind !== "folder") {
            continue;
        }

        if (node.path === target) {
            return node.children;
        }

        // Only descend where the path can be: the tree is sorted but not
        // indexed, and a folder cannot contain a path it is not a prefix of.
        if (isPathWithinFolder(target, node.path)) {
            const found = focusedTreeNodes(node.children, target);

            if (found !== null) {
                return found;
            }
        }
    }

    return null;
}

export function getFileTreeParentPath(path: string) {
    const normalizedPath = normalizeWorkspacePath(path);
    const slashIndex = normalizedPath.lastIndexOf("/");

    if (slashIndex <= 0) {
        return slashIndex === 0 ? "/" : "";
    }

    if (/^[A-Za-z]:$/.test(normalizedPath.slice(0, slashIndex))) {
        return normalizedPath.slice(0, slashIndex + 1);
    }

    return normalizedPath.slice(0, slashIndex);
}

export function isPathWithinFolder(path: string, folderPath: string) {
    const normalizedPath = normalizeWorkspacePath(path);
    const normalizedFolderPath = normalizeWorkspacePath(folderPath);

    if (!normalizedPath || !normalizedFolderPath) {
        return false;
    }

    const folderPrefix = normalizedFolderPath.endsWith("/")
        ? normalizedFolderPath
        : `${normalizedFolderPath}/`;

    return (
        normalizedPath === normalizedFolderPath ||
        normalizedPath.startsWith(folderPrefix)
    );
}

export function insertFileIntoTree(
    nodes: FileTreeNode[],
    rootPath: string,
    filePath: string,
    name: string,
): FileTreeNode[] | null {
    const normalizedRoot = normalizeWorkspacePath(rootPath);
    const normalizedFilePath = normalizeWorkspacePath(filePath);
    const parentPath = getFileTreeParentPath(normalizedFilePath);

    if (!normalizedFilePath || !name.trim()) {
        return null;
    }

    const fileNode: FileTreeNode = {
        kind: "file",
        name: name.trim(),
        path: normalizedFilePath,
    };

    if (parentPath === normalizedRoot) {
        return insertSortedNode(nodes, fileNode);
    }

    return insertIntoFolder(nodes, parentPath, fileNode);
}

export function renameFileInTree(
    nodes: FileTreeNode[],
    rootPath: string,
    fromPath: string,
    toPath: string,
): FileTreeNode[] | null {
    const normalizedFrom = normalizeWorkspacePath(fromPath);
    const normalizedTo = normalizeWorkspacePath(toPath);

    if (!normalizedFrom || !normalizedTo || normalizedFrom === normalizedTo) {
        return null;
    }

    const removed = removeFileFromTree(nodes, normalizedFrom);

    if (!removed.removed) {
        return null;
    }

    const nextName =
        normalizedTo.split("/").filter(Boolean).at(-1) ?? normalizedTo;

    return (
        insertFileIntoTree(removed.nodes, rootPath, normalizedTo, nextName) ??
        removed.nodes
    );
}

export function fileTreeStructureEqual(
    left: readonly FileTreeNode[],
    right: readonly FileTreeNode[],
): boolean {
    if (left.length !== right.length) {
        return false;
    }

    for (let index = 0; index < left.length; index += 1) {
        const a = left[index];
        const b = right[index];

        if (a.kind !== b.kind || a.path !== b.path || a.name !== b.name) {
            return false;
        }

        if (
            a.kind === "folder" &&
            b.kind === "folder" &&
            !fileTreeStructureEqual(a.children, b.children)
        ) {
            return false;
        }
    }

    return true;
}

function insertSortedNode(
    nodes: FileTreeNode[],
    fileNode: FileTreeNode,
): FileTreeNode[] {
    if (
        nodes.some(
            (existing) =>
                existing.path === fileNode.path ||
                (existing.kind === fileNode.kind &&
                    existing.name.toLowerCase() ===
                        fileNode.name.toLowerCase()),
        )
    ) {
        return nodes;
    }

    return [...nodes, fileNode].sort(compareTreeNodes);
}

function insertIntoFolder(
    nodes: FileTreeNode[],
    folderPath: string,
    fileNode: FileTreeNode,
): FileTreeNode[] | null {
    for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index];

        if (node.kind !== "folder") {
            continue;
        }

        if (node.path === folderPath) {
            const nextChildren = insertSortedNode(node.children, fileNode);

            if (nextChildren === node.children) {
                return nodes;
            }

            const next = [...nodes];
            next[index] = { ...node, children: nextChildren };
            return next;
        }

        if (isPathWithinFolder(folderPath, node.path)) {
            const updatedChildren = insertIntoFolder(
                node.children,
                folderPath,
                fileNode,
            );

            if (updatedChildren === null) {
                return null;
            }

            if (updatedChildren === node.children) {
                return nodes;
            }

            const next = [...nodes];
            next[index] = { ...node, children: updatedChildren };
            return next;
        }
    }

    return null;
}

function removeFileFromTree(
    nodes: FileTreeNode[],
    targetPath: string,
): { nodes: FileTreeNode[]; removed: boolean } {
    for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index];

        if (node.kind === "file" && node.path === targetPath) {
            return {
                nodes: [...nodes.slice(0, index), ...nodes.slice(index + 1)],
                removed: true,
            };
        }

        if (node.kind === "folder" && isPathWithinFolder(targetPath, node.path)) {
            const childResult = removeFileFromTree(node.children, targetPath);

            if (childResult.removed) {
                const next = [...nodes];
                next[index] = { ...node, children: childResult.nodes };
                return { nodes: next, removed: true };
            }
        }
    }

    return { nodes, removed: false };
}

function buildFolderChildren(
    rawNodes: FileTreeNode[],
    parentPath: string,
): FileTreeBuildResult {
    const children: FileTreeNode[] = [];

    for (const rawNode of rawNodes) {
        const normalizedNode = normalizeNode(rawNode);

        if (!normalizedNode) {
            continue;
        }

        if (normalizedNode.kind === "file") {
            children.push(normalizedNode);
            continue;
        }

        const result = buildFolderChildren(
            normalizedNode.children,
            normalizedNode.path,
        );

        if (!result.ok) {
            return result;
        }

        children.push({
            ...normalizedNode,
            children: result.nodes,
        });
    }

    const duplicate = findDuplicateSibling(children);

    if (duplicate) {
        return {
            ok: false,
            error: {
                code: "duplicate_name",
                message: `Duplicate file tree entry "${duplicate.name}".`,
                path: parentPath,
                name: duplicate.name,
            },
        };
    }

    return {
        ok: true,
        nodes: children.sort(compareTreeNodes),
    };
}

function normalizeNode(node: FileTreeNode): FileTreeNode | null {
    const normalizedPath = normalizeWorkspacePath(node.path);
    const normalizedName = node.name.trim();

    if (!normalizedName || !normalizedPath) {
        return null;
    }

    if (node.kind === "file") {
        if (isHiddenFileTreeEntry(normalizedPath)) {
            return null;
        }

        return {
            kind: "file",
            name: normalizedName,
            path: normalizedPath,
        };
    }

    return {
        kind: "folder",
        name: normalizedName,
        path: normalizedPath,
        children: node.children,
    };
}

function findDuplicateSibling(nodes: FileTreeNode[]) {
    const seenNames = new Set<string>();

    for (const node of nodes) {
        const key = node.name.toLowerCase();

        if (seenNames.has(key)) {
            return node;
        }

        seenNames.add(key);
    }

    return null;
}

function compareTreeNodes(left: FileTreeNode, right: FileTreeNode) {
    if (left.kind !== right.kind) {
        return left.kind === "folder" ? -1 : 1;
    }

    const nameComparison = naturalNameCollator.compare(left.name, right.name);

    if (nameComparison !== 0) {
        return nameComparison;
    }

    return left.path.localeCompare(right.path);
}
