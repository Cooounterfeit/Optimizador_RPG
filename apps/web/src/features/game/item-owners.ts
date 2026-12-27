import type { GameTemplate } from '@zenith/shared-types';

/**
 * Quien lleva cada pieza, con NOMBRE, indexado por id.
 *
 * `ownersOf` responde lo mismo con el id del perfil, que es lo que necesita el
 * filtro. Aqui hace falta el nombre porque se le ensena al jugador: "la lleva
 * Barbara" se entiende, "la lleva profile_barbara" no.
 *
 * Es una sola definicion para todas las vistas —inventario, optimizador,
 * selector de armas—: si cada pantalla montara su mapa, una ensenaria la pieza
 * como libre y otra como ocupada, y el jugador desvestiria a alguien sin querer.
 */
export function ownerNamesOf(
  builds: Record<string, Record<string, string | null | undefined>>,
  template: GameTemplate | undefined,
): Map<string, string> {
  const nombre = (profileId: string) =>
    template?.baseProfiles.find((profile) => profile.id === profileId)?.name ?? profileId;

  const duenios = new Map<string, string>();
  for (const [profileId, slots] of Object.entries(builds)) {
    for (const itemId of Object.values(slots ?? {})) {
      if (itemId) duenios.set(itemId, nombre(profileId));
    }
  }
  return duenios;
}
