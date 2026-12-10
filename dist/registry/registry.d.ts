import type { PartDefinition } from "../core/types.js";
/**
 * One value per file of a part. A part is drawn by part.js, or by part.html
 * (with part.css and part.js beside it if it needs them).
 */
type Files<T> = {
    manifest: T;
    schema: T;
    part?: T;
    html?: T;
    css?: T;
};
export type LockEntry = {
    id: string;
    version: string;
    sha256: Files<string>;
};
export type Lock = {
    parts: LockEntry[];
};
/** Reads one file of a registry; `path` is "<id>/<version>/<file>". */
export type ReadFile = (path: string) => Promise<Uint8Array>;
/** The text of a part's files. */
export type PartFiles = Files<string>;
export type CheckOptions = {
    /** For a registry taking a new part: the manifest must declare `CONTRACT.current`. */
    requireCurrent?: boolean;
    /** Tool names the runtime keeps for itself. */
    reservedNames?: string[];
};
/** `base` is an http(s) URL or a directory. */
export declare function registryReader(base: string): ReadFile;
export declare function loadParts(lock: Lock, read: ReadFile, options?: {
    cache?: Map<string, PartDefinition>;
    reservedNames?: string[];
}): Promise<{
    parts: PartDefinition[];
    errors: {
        id: string;
        reason: string;
    }[];
}>;
/**
 * Checks a part's files and returns its definition; throws with the reason
 * otherwise. The code is not run: only drawing it shows whether it works.
 */
export declare function checkPart(id: string, version: string, files: PartFiles, { requireCurrent, reservedNames }?: CheckOptions): PartDefinition;
export {};
