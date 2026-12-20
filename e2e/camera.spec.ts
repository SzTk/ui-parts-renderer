import { expect, test } from "@playwright/test";
import { open, part, show } from "./helpers";

const cameraPart = part("camera", `part({ render: () => h("div", {},
  h("style", {}, "* { display: none !important }") ,
  h("camera", { name: "photo" }),
  h("button", { "data-action": "send" }, "送る")) })`, [
  { name: "send", payload: { properties: { photo: { type: "image" } }, required: ["photo"] } },
]);

test("host camera stays usable even if the part hides every element", async ({ page, browserName }) => {
  await page.addInitScript((mockPlayback) => {
    // Headless WebKit can create a live Canvas stream but does not start its
    // video playback. This test exercises host CSS isolation and track cleanup,
    // not the browser's media pipeline; keep the stream and tracks real.
    if (mockPlayback) HTMLVideoElement.prototype.play = async function () {};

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
  }, browserName === "webkit");
  await open(page);
  // Model the host app's Preflight reset, which removes native button styling.
  await page.addStyleTag({
    content: "@layer base { button { border: 0 solid; background: transparent; padding: 0; } }",
  });
  await show(page, cameraPart, {});
  const openCamera = page.getByRole("button", { name: "カメラを開く" });
  await expect(openCamera).not.toHaveCSS("border-top-width", "0px");
  await openCamera.click();
  const capture = page.getByRole("button", { name: "撮影", exact: true });
  const cancel = page.getByRole("button", { name: "中止" });
  await expect(capture).toBeVisible();
  await expect(capture).not.toHaveCSS("border-top-width", "0px");
  await expect(cancel).not.toHaveCSS("border-top-width", "0px");
  const captureBox = (await capture.boundingBox())!;
  const cancelBox = (await cancel.boundingBox())!;
  expect(cancelBox.x - (captureBox.x + captureBox.width)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => (window as any).cameraTrack.readyState)).toBe("live");
  await cancel.click();
  await expect.poll(() => page.evaluate(() => (window as any).cameraTrack.readyState)).toBe("ended");
  await page.evaluate(() => clearInterval((window as any).cameraTimer));
});
