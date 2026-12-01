import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { railLink, section } from './nav';

const goodFile = path.join(__dirname, '..', 'fixtures', 'good.json');
const astralGood = path.join(
  __dirname,
  '..',
  '..',
  'web',
  'public',
  'seeds',
  'astral-forge.good.json',
);

/** Abre el inventario del juego sintetico integrado desde el hub. */
async function openInventory(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Open Astral Forge optimizer' }).click();
  await expect(page.getByRole('heading', { name: 'Astral Forge', level: 1 })).toBeVisible();
  await railLink(page, 'Inventory').click();
  await expect(page.getByRole('heading', { name: 'Astral Forge', level: 1 })).toBeVisible();
}

test('importa el GOOD de Astral Forge y deja el optimizador listo', async ({ page }) => {
  await openInventory(page);
  const inventory = section(page, 'inventory');
  await expect(inventory.getByText('Your inventory is empty')).toBeVisible();

  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByLabel('Inventory file').setInputFiles(astralGood);

  const preview = page.locator('aside');
  await expect(preview.getByText('Preview')).toBeVisible();
  await preview.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported 12 items.')).toBeVisible();

  await railLink(page, 'Optimize').click();
  await expect(page.getByRole('button', { name: 'Run search' })).toBeEnabled();
  await page.getByRole('button', { name: 'Run search' }).click();
  await expect(page.getByText('Best builds')).toBeVisible({ timeout: 20_000 });
});

test('importa un GOOD, exporta el inventario y lo restaura', async ({ page }) => {
  await openInventory(page);
  const inventory = section(page, 'inventory');
  await expect(inventory.getByText('Your inventory is empty')).toBeVisible();

  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByLabel('Inventory file').setInputFiles(goodFile);

  const preview = page.locator('aside');
  await expect(preview.getByText('Preview')).toBeVisible();
  await preview.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported 2 items.')).toBeVisible();

  await page.getByRole('tab', { name: /Items/ }).click();
  await expect(inventory.getByText('Starlight Blade · Lv. 90')).toBeVisible();
  await expect(inventory.getByText('Flower +20 · HP')).toBeVisible();

  await page.reload();
  await expect(inventory.getByText('Starlight Blade · Lv. 90')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  /**
   * `exact: true` porque en la misma pantalla conviven DOS exportaciones
   * distintas a proposito: `Export` (el paquete de Zenith, para duplicar el
   * optimizador) y `Export as GOOD` (para volver a otra herramienta). El
   * selector por subcadena casaba con las dos y Playwright abortaba.
   */
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;
  const packageFile = test.info().outputPath('inventory.json');
  await download.saveAs(packageFile);
  expect(download.suggestedFilename()).toMatch(/^gacha-demo-inventory-\d{4}-\d{2}-\d{2}\.json$/);

  /**
   * `exact: true` y acotado a la seccion: `Delete` (la fila) convive con
   * `Delete 1` (borrado masivo de la seleccion). Con `.first()` el orden depende
   * del DOM y a veces pulsaba el masivo, que abre un dialogo distinto.
   */
  for (let index = 0; index < 2; index++) {
    await inventory.getByRole('button', { name: 'Delete', exact: true }).first().click();
    await page.getByRole('button', { name: 'Confirm delete' }).click();
  }
  await expect(inventory.getByText('Your inventory is empty')).toBeVisible();

  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByLabel('Inventory file').setInputFiles(packageFile);
  await expect(page.locator('aside').getByText('Preview')).toBeVisible();
  await page
    .locator('aside')
    .getByRole('button', { name: 'Import', exact: true })
    .click();

  await expect(page.getByText('Restored 2 items.')).toBeVisible();
  await page.getByRole('tab', { name: /Items/ }).click();
  await expect(inventory.getByText('Starlight Blade · Lv. 90')).toBeVisible();
  await expect(inventory.getByText('Flower +20 · HP')).toBeVisible();
});
