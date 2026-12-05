import { test, expect } from "@playwright/test";

test("full TrustChain AI end-to-end hackathon workflow", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Decision Intelligence Overview")).toBeVisible();

  // 1. Load Demo Dataset
  const loadBtn = page.getByRole("button", { name: /Load Demo Dataset/i }).first();
  await loadBtn.click();
  await expect(page.getByText("Total Decisions")).toBeVisible({ timeout: 20_000 });

  // 2. Navigate to New Decision & Create Application
  await page.getByRole("link", { name: "New Decision" }).click();
  await page.getByRole("button", { name: /Prefill Rahul Sharma Demo Profile/i }).click();
  await page.getByRole("button", { name: /Save Application & Continue/i }).click();
  await expect(page.getByText(/Upload Supporting Documents/i)).toBeVisible();

  // 3. Upload contradictory evidence files
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: "salary_slip.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Monthly Salary: INR 50000\nDocument Date: 2026-11-15"),
  });
  await expect(page.getByText("salary_slip.txt")).toBeVisible();

  await fileInput.setInputFiles({
    name: "bank_statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("date,description,credit\n2026-11-01,Salary Credit,48000\n"),
  });
  await expect(page.getByText("bank_statement.csv")).toBeVisible();

  // 4. Run Decision Engine
  await page.getByRole("button", { name: /Analyze & Generate Decision/i }).click();
  await expect(page.getByText(/Explainable Confidence Breakdown/i)).toBeVisible({ timeout: 20_000 });

  // 5. Open Evidence Graph
  await page.getByRole("button", { name: /Open Evidence Graph/i }).click();
  await expect(page.getByText("Interactive Evidence Graph")).toBeVisible();
  await expect(page.getByText(/Nodes:/i)).toBeVisible();

  // 6. Navigate to Audit Trails & verify integrity
  await page.getByRole("link", { name: "Audit Trails" }).click();
  await expect(page.getByText("Machine-Readable Audit Trails")).toBeVisible();
  await page.getByText(/Seq #/i).first().click();
  await page.getByRole("button", { name: /Verify Integrity/i }).click();
  await expect(page.getByText(/verified intact/i)).toBeVisible();

  // 7. Navigate to Outcome Feedback & submit outcome
  await page.getByRole("link", { name: "Outcome Feedback" }).click();
  await page.getByRole("button", { name: /Submit Outcome/i }).click();
  await expect(page.getByText(/Outcome recorded/i)).toBeVisible({ timeout: 15_000 });

  // 8. Check Error Attribution & Analytics
  await page.getByRole("link", { name: "Error Attribution" }).click();
  await expect(page.getByText("Error Attribution Engine")).toBeVisible();

  await page.getByRole("link", { name: "Analytics" }).click();
  await expect(page.getByText("Performance & Calibration Analytics")).toBeVisible();
});
