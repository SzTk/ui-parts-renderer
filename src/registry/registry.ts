// Server side (Node): checks a part, and loads the parts a lock pins. A part
// that fails any check is left out; the others still load.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CONTRACT } from "../core/contract.js";
import { templateCode } from "../core/template-runtime.js";
import { checkTemplate, parseTemplate } from "../core/template.js";
import type { PartDefinition, UserAction } from "../core/types.js";

/**
 * One value per file of a part. A part is drawn by part.js, or by part.html
 * (with part.css and part.js beside it if it needs them).
 */
type Files<T> = { manifest: T; schema: T; part?: T; html?: T; css?: T };

export type LockEntry = {
  id: string;
  version: string;
  sha256: Files<string>;
};
export type Lock = { parts: LockEntry[] };

/** Reads one file of a registry; `path` is "<id>/<version>/<file>". */
export type ReadFile = (path: string) => Promise<Uint8Array>;

const FILES = {
  manifest: "manifest.json",
  schema: "schema.json",
  part: "part.js",
  html: "part.html",
  css: "part.css",
} as const;
const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 5000;

/** The text of a part's files. */
export type PartFiles = Files<string>;

export type CheckOptions = {
  /** For a registry taking a new part: the manifest must declare `CONTRACT.current`. */
  requireCurrent?: boolean;
  /** Tool names the runtime keeps for itself. */
  reservedNames?: string[];
};

/** `base` is an http(s) URL or a directory. */
export function registryReader(base: string): ReadFile {
  const remote = /^https?:\/\//i.test(base);
  return async (path) => {
    let body: Uint8Array;
    if (remote) {
      const res = await fetch(`${base.replace(/\/+$/, "")}/${path}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = new Uint8Array(await res.arrayBuffer());
    } else {
      body = await readFile(join(/*turbopackIgnore: true*/ base, path));
    }
    if (body.byteLength > MAX_BYTES) throw new Error("file too large");
    return body;
  };
}

export async function loadParts(
  lock: Lock,
  read: ReadFile,
  options: { cache?: Map<string, PartDefinition>; reservedNames?: string[] } = {},
) {
  const { cache = new Map<string, PartDefinition>(), reservedNames = [] } = options;
  const loaded = await Promise.all(
    lock.parts.map(async (entry) => {
      // The key holds the hashes, so a cached part is exactly what the lock pins.
      const key = JSON.stringify(entry);
      try {
        const part = cache.get(key) ?? (await loadPart(entry, read));
        cache.set(key, part);
        return { part };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { error: { id: String(entry.id), reason } };
      }
    }),
  );

  const parts: PartDefinition[] = [];
  const errors: { id: string; reason: string }[] = [];
  const names = new Set(reservedNames);
  for (const { part, error } of loaded) {
    if (!part) errors.push(error);
    else if (names.has(part.name)) {
      errors.push({ id: part.id, reason: `tool name "${part.name}" is already taken` });
    } else {
      names.add(part.name);
      parts.push(part);
    }
  }
  return { parts, errors };
}

async function loadPart({ id, version, sha256 }: LockEntry, read: ReadFile) {
  // Before anything is read: these become part of the path.
  checkId(id, version);

  const file = async (kind: keyof typeof FILES) => {
    const body = await read(`${id}/${version}/${FILES[kind]}`);
    const actual = createHash("sha256").update(body).digest("hex");
    check(actual === sha256[kind], `hash mismatch: ${FILES[kind]}`);
    return new TextDecoder().decode(body);
  };
  // Only what the lock pins is read: a file it does not name is not part of it.
  const kinds = (Object.keys(FILES) as (keyof typeof FILES)[]).filter(
    (kind) => kind === "manifest" || kind === "schema" || sha256[kind] !== undefined,
  );
  const texts = await Promise.all(kinds.map(async (kind) => [kind, await file(kind)]));
  return checkPart(id, version, Object.fromEntries(texts) as PartFiles);
}

function checkId(id: string, version: string): void {
  check(/^[a-z0-9-]+$/.test(id), "invalid id");
  check(/^\d+\.\d+\.\d+$/.test(version), "invalid version");
}

/**
 * Checks a part's files and returns its definition; throws with the reason
 * otherwise. The code is not run: only drawing it shows whether it works.
 */
export function checkPart(
  id: string,
  version: string,
  files: PartFiles,
  { requireCurrent = false, reservedNames = [] }: CheckOptions = {},
): PartDefinition {
  checkId(id, version);
  for (const kind of ["manifest", "schema"] as const) {
    check(typeof files[kind] === "string", `${FILES[kind]} is required`);
  }
  for (const text of Object.values(files)) {
    if (text === undefined) continue;
    check(new TextEncoder().encode(text).byteLength <= MAX_BYTES, "file too large");
  }
  const manifest = JSON.parse(files.manifest);
  const schema = JSON.parse(files.schema);

  const contract = manifest.contract ?? 1;
  const { min, current } = CONTRACT;
  check(Number.isInteger(contract), "contract must be a whole number");
  check(
    contract >= min && contract <= current,
    `needs contract ${contract}; this renderer supports ${min} to ${current}`,
  );
  check(manifest.id === id && manifest.version === version, "manifest is for another part");
  // A missing name or a number would pass the pattern as text.
  const named = typeof schema.name === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(schema.name);
  check(named, "invalid tool name");
  check(!reservedNames.includes(schema.name), `tool name "${schema.name}" is already taken`);
  check(typeof schema.description === "string", "missing description");
  check(schema.parameters?.type === "object", "parameters must be an object schema");
  check(isNames(schema.parameters.required), "parameters.required must be a list of names");
  check(typeof manifest.fallback?.text === "string", "missing fallback.text");
  check(Array.isArray(manifest.userActions), "userActions must be an array");

  const userActions: UserAction[] = manifest.userActions.map(
    (a: { name?: unknown; title?: unknown; payload?: UserAction["payload"] }): UserAction => {
      const { name, title, payload } = a;
      check(typeof name === "string" && /^\w+$/.test(name), "invalid action name");
      check(title === undefined || typeof title === "string", "an action title must be a string");
      const properties = payload?.properties ?? {};
      check(
        typeof properties === "object" && !Array.isArray(properties),
        "payload.properties must be an object",
      );
      check(isNames(payload?.required), "payload.required must be a list of names");
      for (const [key, rule] of Object.entries(properties)) {
        // `action` would overwrite the action name in the tool result.
        check(key !== "action", 'a payload field may not be called "action"');
        check(rule?.type !== "image" || contract >= 3, "image needs contract 3");
        const buildable =
          rule?.type === "string" || rule?.type === "image" || (rule?.type === "array" && rule.items?.type === "string");
        check(buildable, `payload field "${key}" must be a string, image, or an array of strings`);
        check(isLabelFrom(rule.labelFrom), `payload field "${key}" has a malformed labelFrom`);
        const limits = rule as { maxLength?: unknown; minItems?: unknown; maxItems?: unknown };
        check(
          [limits.maxLength, limits.minItems, limits.maxItems].every(isCount),
          `payload field "${key}" has a limit that is not a whole number`,
        );
        const named = rule.title === undefined || typeof rule.title === "string";
        check(named, `payload field "${key}" has a title that is not a string`);
      }
      return {
        name: name as string,
        title: title as string | undefined,
        payload: { properties, required: payload?.required ?? [] },
      };
    },
  );

  // Report a template's versioned attributes with their location before the
  // general registration requirement, even when the manifest uses an old contract.
  const code = partCode(files, contract);
  check(!requireCurrent || manifest.contract === current, `contract must be declared as ${current}`);

  return {
    id,
    version,
    name: schema.name,
    description: schema.description,
    parameters: schema.parameters,
    userActions,
    fallback: manifest.fallback.text,
    code,
  } satisfies PartDefinition;
}

/** What runs in the Worker: part.js itself, or the code that draws part.html. */
function partCode({ part, html, css }: PartFiles, contract: number): string {
  // A blank part.js draws nothing, so it counts as none.
  const script = part?.trim() ? part : undefined;
  check(html !== undefined || script !== undefined, "part.js or part.html is required");
  if (html === undefined) {
    check(css === undefined, "part.css needs part.html; part.js has <style> for its CSS");
    return script!;
  }
  check(contract >= 2, "part.html needs contract 2");

  let root;
  try {
    root = parseTemplate(html);
  } catch (error) {
    throw new Error(`part.html ${(error as Error).message}`);
  }
  const [problem] = checkTemplate(root, css ?? "", contract);
  if (problem) throw new Error(problem.startsWith("part.css") ? problem : `part.html ${problem}`);
  return templateCode(root, css ?? "", script);
}

// The host reads these while it draws: a wrong type would break the page.
function isNames(list: unknown): boolean {
  return list === undefined || (Array.isArray(list) && list.every((v) => typeof v === "string"));
}

function isCount(n: unknown): boolean {
  return n === undefined || (Number.isInteger(n) && (n as number) >= 0);
}

function isLabelFrom(from: unknown): boolean {
  if (from === undefined) return true;
  const { list, value, label } = (from ?? {}) as Record<string, unknown>;
  const labels = [label].flat();
  return (
    typeof list === "string" &&
    typeof value === "string" &&
    labels.length > 0 &&
    labels.every((key) => typeof key === "string")
  );
}

function check(ok: boolean, reason: string): void {
  if (!ok) throw new Error(reason);
}
