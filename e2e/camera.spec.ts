import { expect, test, type Page } from "@playwright/test";
import { checkPart } from "../dist/registry/index.js";
import { open, part, show } from "./helpers";

const cameraPart = part("camera", `part({ render: () => h("div", {},
  h("style", {}, "* { display: none !important }") ,
  h("camera", { name: "photo" }),
  h("button", { "data-action": "send" }, "送る")) })`, [
  { name: "send", payload: { properties: { photo: { type: "image" } }, required: ["photo"] } },
]);

async function mockCamera(page: Page, browserName: string) {
  await page.addInitScript((mockPlayback) => {
    // Headless WebKit can create a live Canvas stream but does not start its
    // video playback. This test exercises host CSS isolation and track cleanup,
    // not the browser's media pipeline; keep the stream and tracks real.
    if (mockPlayback) HTMLVideoElement.prototype.play = async function () {};

    const tracks: MediaStreamTrack[] = [];
    (window as any).cameraTracks = tracks;
    Object.defineProperty(navigator, "mediaDevices", { value: {
      getUserMedia: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 16;
        canvas.height = 16;
        const stream = canvas.captureStream(10);
        const context = canvas.getContext("2d")!;
        context.fillRect(0, 0, 16, 16);
        const track = stream.getTracks()[0];
        tracks.push(track);
        const timer = setInterval(() => {
          if (track.readyState === "ended") clearInterval(timer);
          else context.fillRect(0, 0, 16, 16);
        }, 50);
        return stream;
      },
    }});
  }, browserName === "webkit");
}

const cameraTracks = (page: Page) =>
  page.evaluate(() => ((window as any).cameraTracks as MediaStreamTrack[]).map((track) => track.readyState));

const openButton = (page: Page) => page.getByRole("button", { name: "カメラを開く", exact: true });
const captureButton = (page: Page) => page.getByRole("button", { name: "撮影", exact: true });
const cancelButton = (page: Page) => page.getByRole("button", { name: "中止", exact: true });

async function themeColors(page: Page) {
  const colors = await page.evaluate(() => {
    const swatch = document.createElement("span");
    document.body.append(swatch);
    const color = (token: string) => {
      swatch.style.backgroundColor = `var(${token})`;
      return getComputedStyle(swatch).backgroundColor;
    };
    const primary = color("--primary");
    const background = color("--background");
    const primaryForeground = color("--primary-foreground");
    swatch.remove();
    return { primary, background, primaryForeground };
  });
  expect(colors.primary).not.toBe("rgba(0, 0, 0, 0)");
  expect(colors.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(colors.primary).not.toBe(colors.background);
  return colors;
}

test("host camera stays usable even if the part hides every element", async ({ page, browserName }) => {
  await mockCamera(page, browserName);
  await open(page);
  // Model the host app's Preflight reset, which removes native button styling.
  await page.addStyleTag({
    content: "@layer base { button { border: 0 solid; background: transparent; padding: 0; } }",
  });
  await show(page, cameraPart, {});
  const openCamera = openButton(page);
  await expect(openCamera).not.toHaveCSS("border-top-width", "0px");
  await openCamera.click();
  const capture = captureButton(page);
  const cancel = cancelButton(page);
  await expect(capture).toBeVisible();
  await expect(capture).not.toHaveCSS("border-top-width", "0px");
  await expect(cancel).not.toHaveCSS("border-top-width", "0px");
  const captureBox = (await capture.boundingBox())!;
  const cancelBox = (await cancel.boundingBox())!;
  expect(cancelBox.x - (captureBox.x + captureBox.width)).toBeGreaterThan(0);
  await expect.poll(() => cameraTracks(page)).toEqual(["live"]);
  await cancel.click();
  await expect.poll(() => cameraTracks(page)).toEqual(["ended"]);
});

test("styles only the first declaration of the named camera", async ({ page, browserName }) => {
  await mockCamera(page, browserName);
  await open(page, "/?theme");
  const { primary, background } = await themeColors(page);
  await show(page, part("styled-camera", `part({ render: () => h("div", {},
    h("camera", { name: "photo", "capture-variant": "primary", "capture-shape": "pill" }),
    h("camera", { name: "photo", "capture-variant": "outline", "capture-shape": "rounded" }),
    h("camera", { name: "other" }),
    h("button", { "data-action": "send" }, "送る")) })`, cameraPart.userActions), {});

  const openCameras = openButton(page);
  await expect(openCameras).toHaveCount(2);
  const rounded = await openCameras.last().evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  await expect(openCameras.first()).toHaveCSS("background-color", background);
  await expect(openCameras.first()).toHaveCSS("border-top-left-radius", rounded);
  await openCameras.first().click();
  await expect(captureButton(page)).toBeVisible();
  await openCameras.click();
  await page.mouse.move(0, 0);

  const capture = captureButton(page);
  await expect(capture).toHaveCount(2);
  await expect(capture.first()).toHaveCSS("background-color", primary);
  await expect(capture.first()).toHaveCSS("border-top-left-radius", "9999px");
  for (const button of [capture.last(), cancelButton(page).first(), page.getByRole("button", { name: "送る" })]) {
    await expect(button).toHaveCSS("background-color", background);
    await expect(button).toHaveCSS("border-top-left-radius", rounded);
  }
});

test("restyles capture without restarting the named camera", async ({ page, browserName }) => {
  await mockCamera(page, browserName);
  await open(page, "/?theme");
  const { primary, background } = await themeColors(page);
  const definition = checkPart("camera", "1.0.0", {
    manifest: JSON.stringify({
      id: "camera", version: "1.0.0", contract: 4, userActions: [], fallback: { text: "カメラ" },
    }),
    schema: JSON.stringify({ name: "camera", description: "d", parameters: { type: "object" } }),
    html: `<div>
      <camera name="photo" capture-variant="{{ state.variant }}" />
      <button data-local="toggle">装飾を切り替える</button>
    </div>`,
    part: `part({ state: { variant: "outline" }, on: { toggle: () => ({ variant: "primary" }) } });`,
  });
  await show(page, definition, {});
  await openButton(page).click();
  await page.mouse.move(0, 0);
  const capture = captureButton(page);
  await expect(capture).toHaveCSS("background-color", background);
  const rounded = await capture.evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  await expect.poll(() => cameraTracks(page)).toEqual(["live"]);

  await page.getByRole("button", { name: "装飾を切り替える" }).click();
  await expect(capture).toHaveCSS("background-color", primary);
  await expect(capture).toHaveCSS("border-top-left-radius", rounded);
  expect(await cameraTracks(page)).toEqual(["live"]);
  await cancelButton(page).click();
  await expect.poll(() => cameraTracks(page)).toEqual(["ended"]);
});

for (const theme of ["light", "dark"]) {
  test(`keeps the capture label and keyboard focus visible in the ${theme} theme`, async ({ page, browserName }) => {
    await mockCamera(page, browserName);
    await open(page, "/?theme");
    await page.evaluate((dark) => document.documentElement.classList.toggle("dark", dark), theme === "dark");
    const { primary, primaryForeground } = await themeColors(page);
    expect(primaryForeground).not.toBe(primary);
    await show(page, part("camera", `part({ render: () => h("camera", {
      name: "photo", "capture-variant": "primary", "capture-shape": "pill",
    }) })`), {});
    await openButton(page).click();
    const capture = captureButton(page);
    await expect(capture).toBeVisible();
    await expect(capture).toHaveText("撮影");
    await expect(capture).toHaveAccessibleName("撮影");
    await page.mouse.move(0, 0);
    await expect(capture).toHaveCSS("background-color", primary);
    await expect(capture).toHaveCSS("color", primaryForeground);
    await page.getByRole("button", { name: "ping 0" }).focus();
    await page.keyboard.press("Tab");
    // Firefox includes the live <video> in the tab order even without controls.
    if (await page.locator("video").evaluate((el) => el === document.activeElement)) {
      await page.keyboard.press("Tab");
    }
    await expect(capture).toBeFocused();
    expect(await capture.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    await expect(capture).toHaveCSS("outline-style", "solid");
    await expect(capture).toHaveCSS("outline-width", "2px");
  });
}
