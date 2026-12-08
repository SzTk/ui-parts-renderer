import { expect, test } from "@playwright/test";
import { IMAGE, open, part, problems, show } from "./helpers";

const button = (name: string) =>
  part(name, `part({ render: () => h("div", null, h("button", { "data-action": "ok" }, "送る")) })`, [
    { name: "ok", payload: { properties: {} } },
  ]);

test("styles come with the renderer, once, without any setup", async ({ page }) => {
  await open(page, "/");
  await show(page, button("a"), {});
  await show(page, button("b"), {});
  const send = page.getByRole("button", { name: "送る" }).first();
  await expect(page.locator("[data-action-area] span").first()).toHaveCSS("word-break", "break-all");
  await expect(send).toBeVisible();
  // Without a theme the host's button still has an edge.
  await expect(send).toHaveCSS("border-top-style", "solid");
  await expect(page.locator("style[data-href='uip']")).toHaveCount(1);
  await send.click();
  await expect(page.getByText('受け取った結果: {"action":"ok"}')).toBeVisible();
});

test("why a part did not show is reported", async ({ page }) => {
  await open(page);
  const thrower = part("thrower", `part({ render() { throw new Error("boom") } })`);
  await show(page, thrower, {}, { showProblems: true });
  await expect(page.locator("[data-part-problem]")).toContainText("boom");
  const dropper = part(
    "dropper",
    `part({ render: () => h("div", null, h("marquee", null, "x")) })`,
  );
  await show(page, dropper, {}, { showProblems: true });
  await expect(page.locator("[data-part-warnings]")).toContainText("marquee");
  expect(await problems(page)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "stopped" }),
      expect.objectContaining({ kind: "dropped" }),
    ]),
  );
});

test("a cut-off call loads no URL", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => r.url().startsWith("https://img.test/") && asked.push(r.url()));
  await open(page);
  const pic = part("pic", `part({ render: ({ args }) => h("img", { src: args.src }) })`);
  await show(page, pic, { src: IMAGE }, { cutOff: true });
  await expect(page.locator('[data-part="pic"]')).toHaveAttribute("data-part-state", "shown");
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
});

// The label and the values are one sentence, not stacked pieces.
test("what was sent reads as one line", async ({ page }) => {
  await open(page);
  await show(page, button("done"), {});
  await page.getByRole("button", { name: "送る" }).click();
  const line = page.locator("[data-action-area]");
  await expect(line).toContainText("操作: ok ／ 送った内容: なし");
  await expect(line).toHaveCSS("display", "block");
  expect((await line.boundingBox())!.height).toBeLessThan(24);
});
