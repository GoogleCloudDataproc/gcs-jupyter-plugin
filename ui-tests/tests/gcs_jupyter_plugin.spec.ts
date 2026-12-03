import { expect, test } from '@jupyterlab/galata';

/**
 * Don't load JupyterLab webpage before running the tests.
 * This is required to ensure we capture all log messages.
 */
test.use({ autoGoto: false });

test('should emit an activation console message', async ({ page }) => {
  const logs: string[] = [];

  page.on('console', message => {
    logs.push(message.text());
  });

  await page.goto();

  expect(
    logs.filter(
      s => s === 'JupyterLab extension gcs-jupyter-plugin is activated!'
    )
  ).toHaveLength(1);
});

test('should create a local notebook from the launcher when the page loads without focus', async ({
  page
}) => {
  // In a page without focus (for example a tab opened in the background),
  // focus() fires no focus event. Playwright gives every page focus, so drop
  // the browser's own focus events inside file browsers to match. The
  // extension relies on them to choose where the launcher creates notebooks.
  await page.addInitScript(() => {
    window.addEventListener(
      'focus',
      event => {
        const target = event.target as Element | null;
        if (event.isTrusted && target?.closest?.('.jp-FileBrowser')) {
          event.stopImmediatePropagation();
        }
      },
      true
    );
  });

  await page.goto();
  await page
    .locator('.jp-LauncherCard[data-category="Notebook"]')
    .first()
    .click();

  await expect(page.locator('.jp-NotebookPanel')).toBeVisible();
  await expect(page.locator('.jp-Dialog')).toHaveCount(0);
  expect(await page.contents.fileExists('Untitled.ipynb')).toBe(true);
  await page.contents.deleteFile('Untitled.ipynb');
});
