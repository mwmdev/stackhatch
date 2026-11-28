import { expect, test } from "@playwright/test";
import { mockGitHub, trackExternalRequests } from "./helpers/sse-mock";

test("the landing page accurately explains the working product and trust boundary", async ({
  page,
}) => {
  await mockGitHub(page);
  await page.goto("/");

  const hero = page.locator('[data-landing-region="hero"]');
  await expect(hero).toContainText("GitHub repository");
  await expect(hero).toContainText("Markdown brief");
  await expect(hero).toContainText("editable architecture map");
  const privacy = page.locator('[data-landing-region="privacy"]');
  for (const provider of ["Anthropic", "OpenAI", "Google Gemini", "OpenRouter"]) {
    await expect(privacy).toContainText(provider);
  }

  await expect(page.getByRole("heading", { name: "Your key, direct", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Open source", exact: true })).toBeVisible();

  const slot = page.getByTestId("hero-proof");
  await expect(slot).toBeVisible();

  // The tour waits for the visitor, then really plays.
  const tour = slot.getByLabel("StackHatch in two and a half minutes");
  await expect(tour).not.toHaveAttribute("controls");
  expect(await tour.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  await slot.getByRole("button", { name: /Watch the tour/ }).click();
  await expect(tour).toHaveAttribute("controls");
  await expect(tour).toBeFocused();
  await expect
    .poll(() => tour.evaluate((video: HTMLVideoElement) => video.currentTime), { timeout: 15000 })
    .toBeGreaterThan(0.5);
  await tour.evaluate((video: HTMLVideoElement) => video.pause());

  await hero.getByRole("textbox", { name: "GitHub repository" }).fill("umami-software/umami");
  await hero.getByRole("button", { name: "Map repository" }).click();
  await expect(page).toHaveURL(/\/project\/new\?mode=repository#repo=umami-software%2Fumami$/);
  // The landing entry opens the review straight away; cancelling leaves the repository in place.
  const review = page.getByTestId("source-review-dialog");
  await expect(review).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Map umami-software/umami" })).toBeVisible();
  await review.getByRole("button", { name: "Cancel" }).click();
  await expect(review).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Repository" })).toHaveValue(
    "umami-software/umami"
  );
  await page.goBack();
  await expect(hero.getByRole("link", { name: "Start a blank map" })).toBeVisible();
  for (const link of await page
    .getByRole("main")
    .getByRole("link", { name: "Start a map" })
    .all()) {
    await expect(link).toHaveAttribute("href", "/project/new");
  }

  // The blank start skips the chooser and opens an empty map.
  await hero.getByRole("link", { name: "Start a blank map" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Untitled map" })).toBeVisible();
  expect(new URL(page.url()).hash).toMatch(/^#.+/);
});

test("help, privacy, and terms agree on a community-supported local-first app", async ({
  page,
}) => {
  await page.goto("/support");
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Get help" })).toBeVisible();

  await page.goto("/privacy");
  await expect(page.getByText(/no user accounts, product analytics/)).toBeVisible();
  await expect(page.getByText(/contacts no provider while you edit a blank map/)).toBeVisible();

  await page.goto("/terms");
  await expect(
    page.getByText(/browser connects directly to GitHub or your chosen AI provider/)
  ).toBeVisible();
});

test("the landing sandbox runs the live canvas engine and simulated AI with zero external requests", async ({
  page,
}) => {
  const externalRequests = trackExternalRequests(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  const sandbox = page.getByTestId("landing-sandbox");
  await sandbox.scrollIntoViewIfNeeded();
  await expect(sandbox.getByTestId("stack-node-api")).toBeVisible();

  // Select a node and swap a simulated alternative live on the canvas.
  await sandbox.getByTestId("stack-node-auth").click();
  const detail = sandbox.getByTestId("node-detail-panel");
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: "Swap" }).first().click();
  await expect(sandbox.getByTestId("stack-node-auth")).toContainText("Keycloak · Self-hosted");

  // Create a manual node via the real Add node rail menu.
  await sandbox.getByTestId("add-node-button").click();
  await sandbox.getByTestId("category-data").click();
  await sandbox.getByTestId("subtype-cache").click();
  await expect(detail.getByLabel("Node name")).toHaveValue("Cache");

  // Query the simulated assistant and verify it reflects the live edited map.
  await sandbox.getByRole("tab", { name: /Ask the map/ }).click();
  const askPanel = sandbox.getByTestId("sandbox-ask-panel");
  await askPanel.getByRole("button", { name: "Summarize the current map" }).click();
  await expect(askPanel).toContainText("6 components");
  await expect(askPanel).toContainText("Cache");

  expect(externalRequests).toEqual([]);
});
