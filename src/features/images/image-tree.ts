import { imageTreePath, type ImageEntry } from "../../core/images/images.ts";

export interface ImageTreeNode {
    readonly name: string;
    readonly count: number;
    readonly children: Map<string, ImageTreeNode>;
    readonly entries: readonly ImageEntry[];
}

export function buildImageTree(entries: readonly ImageEntry[]): ImageTreeNode {
    const rootChildren = new Map<string, ImageTreeNode>();
    const rootEntries: ImageEntry[] = [];
    for (const entry of entries) {
        const segments = imageTreePath(entry).split("/").filter(Boolean);
        if (segments.length === 0) {
            rootEntries.push(entry);
            continue;
        }
        let children = rootChildren;
        for (const segment of segments.slice(0, -1)) {
            let child = children.get(segment);
            if (!child) {
                child = { name: segment, count: 0, children: new Map(), entries: [] };
                children.set(segment, child);
            }
            child = {
                ...child,
                count: child.count + 1,
            };
            children.set(segment, child);
            children = child.children;
        }
        const leaf = segments.at(-1);
        if (!leaf) {
            rootEntries.push(entry);
            continue;
        }
        let leafNode = children.get(leaf);
        if (!leafNode) {
            leafNode = { name: leaf, count: 0, children: new Map(), entries: [] };
            children.set(leaf, leafNode);
        }
        children.set(leaf, {
            ...leafNode,
            count: leafNode.count + 1,
            entries: [...leafNode.entries, entry],
        });
    }
    return { name: "", count: entries.length, children: rootChildren, entries: rootEntries };
}
