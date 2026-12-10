// A part written as part.html, taken from the registry check to the screen.
import { expect, test } from "@playwright/test";
import { checkPart } from "../dist/registry/index.js";
import { open, show } from "./helpers";

const HTML = `
<div class="card">
  <h3 class="title">{{ args.title ?? "…" }}</h3>
  <ul>
    <li each="item in sorted">{{ item.label }}</li>
  </ul>
  <button data-local="flip">並べ替え</button>
  <label each="item in args.items" if="item.id">
    <input type="radio" name="pick" value="{{ item.id }}">{{ item.label }}を選ぶ
  </label>
  <button data-action="send" data-variant="primary">送る</button>
</div>
`;
const CSS = ".title { color: rgb(255, 0, 0); }";
const SCRIPT = `
part({
  state: { down: false },
  on: { flip: (state) => ({ down: !state.down }) },
  view({ args, state }) {
    const items = (args.items ?? []).filter((item) => item?.label);
    return { sorted: state.down ? items.reverse() : items };
  },
});
`;

// Built when a test runs: the server's build of dist comes first.
const picker = () =>
  checkPart("picker", "1.0.0", {
    manifest: JSON.stringify({
      id: "picker",
      version: "1.0.0",
      contract: 2,
      userActions: [
        { name: "send", payload: { properties: { pick: { type: "string" } }, required: ["pick"] } },
      ],
      fallback: { text: "代替" },
    }),
    schema: JSON.stringify({
      name: "picker",
      description: "d",
      parameters: { type: "object", properties: {} },
    }),
    html: HTML,
    css: CSS,
    part: SCRIPT,
  });

const title = '<img src=x onerror="alert(1)">';
const items = [
  { id: "a", label: "りんご" },
  { id: "b", label: "みかん" },
];

test("a template part draws values as text, with its CSS", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => (dialogs.push(d.message()), d.dismiss()));
  await open(page, "/csp?theme");
  await show(page, picker(), { title, items });
  const heading = page.getByRole("heading");
  await expect(heading).toHaveText(title);
  await expect(heading).toHaveCSS("color", "rgb(255, 0, 0)");
  await expect(page.locator('[data-part="picker"] img')).toHaveCount(0);
  await expect(page.getByRole("listitem")).toHaveText(["りんご", "みかん"]);
  expect(dialogs).toEqual([]);
});

test("a template part keeps its own state and sends an answer", async ({ page }) => {
  await open(page, "/csp?theme");
  await show(page, picker(), { title: "果物", items });
  await page.getByRole("button", { name: "並べ替え" }).click();
  await expect(page.getByRole("listitem")).toHaveText(["みかん", "りんご"]);
  await page.getByRole("radio", { name: "みかんを選ぶ" }).check();
  await page.getByRole("button", { name: "送る" }).click();
  await expect(page.getByText('受け取った結果: {"action":"send","pick":"b"}')).toBeVisible();
});

test("a template part follows arguments as they arrive", async ({ page }) => {
  await open(page, "/csp?theme");
  await show(page, picker(), { title: "果物", items }, { streamMs: 20 });
  await expect(page.getByRole("listitem")).toHaveText(["りんご", "みかん"]);
  await expect(page.getByRole("radio")).toHaveCount(2);
});
