import { expect, test } from '@playwright/test';

import { railLink, section } from './nav';

/**
 * Recorrido completo del juego integrado: hub → detalle → inventario. El e2e
 * corre en modo mock, asi que la tarjeta es la semilla sintetica local.
 */
test('agrega, recarga, edita y borra un objeto del inventario', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: 'Open Astral Forge optimizer' }).click();
  await expect(page.getByRole('heading', { name: 'Astral Forge', level: 1 })).toBeVisible();

  await railLink(page, 'Inventory').click();
  await expect(page.getByRole('heading', { name: 'Astral Forge', level: 1 })).toBeVisible();

  const inventory = section(page, 'inventory');
  await expect(inventory.getByText('Your inventory is empty')).toBeVisible();

  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Test sword');
  await page.getByLabel('Slot', { exact: true }).selectOption('weapon');
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(inventory.getByText('Test sword')).toBeVisible();

  await page.reload();
  await expect(inventory.getByText('Test sword')).toBeVisible();

  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Edited sword');
  await page.getByRole('button', { name: 'Save item' }).click();
  await expect(inventory.getByText('Edited sword')).toBeVisible();

  /**
   * `exact: true` porque coinciden dos: la barra de seleccion ofrece "Delete 1"
   * (borrado masivo de lo marcado) y la fila ofrece "Delete" (esa pieza). El
   * selector por subcadena casaba con las dos.
   */
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete' }).click();
  await expect(inventory.getByText('Your inventory is empty')).toBeVisible();
});
