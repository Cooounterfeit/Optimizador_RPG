/**
 * Aviso de "el equipamiento cambio"
 * =================================
 * Los hooks de lectura (`useAllEquipment`, `useEquipment`) leen una vez por
 * personaje. Eso estaba bien mientras la unica pantalla que escribia era la
 * propia hoja: cada instancia actualizaba su estado y nadie mas miraba.
 *
 * Con el boton "Equip" del optimizador dejo de ser cierto. Equipar desde ahi
 * guarda en Dexie, pero la vista de personajes ya tenia su lectura hecha y no
 * volvia a preguntar: habia que recargar el navegador para ver la build nueva.
 *
 * Se resuelve con una revision global y `useSyncExternalStore`. No es una copia
 * del estado —nadie guarda builds aqui—: es solo un contador que dice "esto
 * cambio, vuelve a leer", para que haya UNA fuente de verdad, que sigue siendo
 * Dexie.
 */
type Listener = () => void;

let revision = 0;
const listeners = new Set<Listener>();

export function equipmentRevision(): number {
  return revision;
}

export function subscribeEquipment(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Lo llama quien escribe equipamiento, nunca quien lee. */
export function notifyEquipmentChanged(): void {
  revision += 1;
  for (const listener of listeners) listener();
}
