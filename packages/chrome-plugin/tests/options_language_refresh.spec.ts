import { existsSync } from 'node:fs';
import path from 'node:path';
import type { BrowserContext } from '@playwright/test';
import { expect, test } from './fixtures';
import { getBackground, getExtensionId } from './testUtils';

// A real language plugin, e.g. harper-sk's `harper-sk.wasm`.
const PLUGIN =
	process.env.HARPER_TEST_LANGUAGE_PLUGIN ??
	path.join(import.meta.dirname, 'plugin-fixtures/harper-sk.wasm');

async function storedLanguage(context: BrowserContext): Promise<string> {
	const background = await getBackground(context);
	return background.evaluate(
		async () => (await chrome.storage.local.get({ language: 'en' })).language,
	);
}

test.describe('options page follows a language switch made elsewhere', () => {
	test.skip(({ browserName }) => browserName === 'firefox', 'Uses the background service worker.');
	test.skip(!existsSync(PLUGIN), `no language plugin at ${PLUGIN}`);
	test.setTimeout(240_000);

	test('the language select shows the new language without a reload', async ({ context, page }) => {
		const optionsUrl = `chrome-extension://${await getExtensionId(context)}/options.html`;
		const options = await context.newPage();
		await options.goto(optionsUrl);
		await options.setInputFiles('#language-plugin-file', PLUGIN);
		await expect.poll(() => storedLanguage(context), { timeout: 120_000 }).not.toBe('en');
		const pluginId = await storedLanguage(context);

		const select = options.locator('select[aria-labelledby="language-label"]');
		await expect(select).toHaveValue(pluginId, { timeout: 15000 });

		// Another extension page stands in for the keyboard shortcut: both store a new language
		// without going through this options page.
		await page.goto(optionsUrl);
		const switchTo = (language: string) =>
			page.evaluate(
				(language) => chrome.runtime.sendMessage({ kind: 'setLanguage', language }).catch(() => {}),
				language,
			);

		await switchTo('en');
		await expect.poll(() => storedLanguage(context), { timeout: 60_000 }).toBe('en');
		await expect(select).toHaveValue('en', { timeout: 15000 });
		// The rules list belongs to the language too.
		await expect(options.getByText('Slovak Spell Check')).toHaveCount(0, { timeout: 30000 });

		await switchTo(pluginId);
		await expect.poll(() => storedLanguage(context), { timeout: 60_000 }).toBe(pluginId);
		await expect(select).toHaveValue(pluginId, { timeout: 15000 });
		await expect(options.getByText('Slovak Spell Check')).toBeVisible({ timeout: 30000 });
	});
});
