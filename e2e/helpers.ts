import type { Page } from "@playwright/test";

export const ATTACKER = "http://127.0.0.1:4300";
export const IMAGE = "https://img.test/a.png";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** A definition as a runtime would get it from the registry check. */
export const part = (name: string, code: string, userActions: object[] = []) => ({
  id: name,
  version: "1.0.0",
  name,
  description: name,
  parameters: { type: "object", properties: {} },
  userActions,
  fallback: `代替: ${name} {title}`,
  code,
});

export async function open(page: Page, path = "/?theme") {
  await page.route(/https:\/\/img\.test\//, (route) =>
    route.fulfill({ contentType: "image/png", body: PNG }),
  );
  await page.goto(path);
  await page.waitForFunction(() => "harness" in window);
}

/** Adds one call of a part to the page. */
export const show = (
  page: Page,
  definition: object,
  args: object,
  options: { streamMs?: number; cutOff?: boolean; showProblems?: boolean } = {},
) =>
  page.evaluate(
    ([d, a, o]) => (window as any).harness.show(d, a, o),
    [definition, args, options] as const,
  );

export const problems = (page: Page) => page.evaluate(() => (window as any).harness.problems);

export const reply = (page: Page, text: string) => page.getByText(text, { exact: false }).last();

export const leaks = async (page: Page) =>
  Number(await (await page.request.get(`${ATTACKER}/__leaks`)).text());
