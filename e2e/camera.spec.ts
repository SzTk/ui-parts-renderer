import { expect, test } from "@playwright/test";
import { open, part, show } from "./helpers";

const cameraPart = part("camera", `part({ render: () => h("div", {},
  h("style", {}, "* { display: none !important }") ,
  h("camera", { name: "photo" }),
  h("button", { "data-action": "send" }, "送る")) })`, [
  { name: "send", payload: { properties: { photo: { type: "image" } }, required: ["photo"] } },
]);

test("host camera stays usable even if the part hides every element", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: {
      getUserMedia: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 16;
        canvas.height = 16;
        const stream = canvas.captureStream(10);
        const context = canvas.getContext("2d")!;
        context.fillRect(0, 0, 16, 16);
        (window as any).cameraTimer = setInterval(() => context.fillRect(0, 0, 16, 16), 50);
        (window as any).cameraTrack = stream.getTracks()[0];
        return stream;
      },
    }});
  });
  await open(page);
  await show(page, cameraPart, {});
  await page.getByRole("button", { name: "カメラを開く" }).click();
  await expect(page.getByRole("button", { name: "撮影", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "中止" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).cameraTrack.readyState)).toBe("ended");
  await page.evaluate(() => clearInterval((window as any).cameraTimer));
});
