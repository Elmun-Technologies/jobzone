import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page, baseURL }) => {
  // Keep tiles, metrics and any third-party assets out of the guest journey.
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.continue()
      : route.abort(),
  );
});

for (const locale of ["uz", "ru", "en"]) {
  test(`guest browsing and sign-in return URL in ${locale}`, async ({
    page,
  }) => {
    const response = await page.goto("/" + locale + "/jobs");
    expect(response?.ok()).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("main")).toBeVisible();
    const path = "/" + locale + "/account?from=jobs";
    await page.goto(path);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/" + locale + "/sign-in");
    expect(url.searchParams.get("next")).toBe(path);
  });
}

test("a guest can review a vacancy and go back without losing the draft", async ({
  page,
}) => {
  await page.goto("/en/employer/jobs/new");
  const title = page.locator('input[name="title"]');
  const next = page.getByRole("button", { name: /^Next →/ });
  await next.click();
  await expect(title).toBeFocused();
  await title.fill("Retail assistant");
  const description = page.locator('textarea[name="description"]');
  await description.fill("Help customers choose a product.");
  for (let i = 0; i < 4; i++) await next.click();
  await expect(
    page.getByText("Retail assistant", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Help customers choose a product.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('button[name="status"][value="open"]'),
  ).toBeVisible();
  await page.locator('button[name="status"][value="draft"]').click();
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "Your draft is still on this page.",
  );
  const back = page.getByRole("button", { name: /← Back/ });
  for (let i = 0; i < 4; i++) await back.click();
  await expect(description).toHaveValue("Help customers choose a product.");
  await expect(title).toHaveValue("Retail assistant");
});

test("phone-sized résumé wizard validates required fields and retains data", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/en/resumes/new");
  // The form is one of three ways to start, and the one open to guests.
  await page.getByRole("button", { name: /^Fill it in myself/ }).click();
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(next).toBeDisabled();
  const name = page.getByLabel("Full name", { exact: true });
  const position = page.getByLabel("What positions is this resume for?", {
    exact: true,
  });
  await name.fill("Test Seeker");
  await position.fill("Cashier");
  await next.click();
  const experience = page.getByRole("button", {
    name: "1–3 years",
    exact: true,
  });
  await experience.click();
  await next.click();
  await next.click();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeDisabled();
  await page.locator('input[type="tel"]').fill("901234567");
  await expect(save).toBeEnabled();
  const back = page.getByRole("button", { name: "Back", exact: true });
  await back.click();
  await back.click();
  await expect(experience).toHaveAttribute("aria-pressed", "true");
  await back.click();
  await expect(name).toHaveValue("Test Seeker");
  await expect(position).toHaveValue("Cashier");
});
