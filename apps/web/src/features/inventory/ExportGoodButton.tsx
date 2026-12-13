import { useState } from 'react';

import { downloadJson } from '@zenith/data-access';
import { exportGood, type GoodCharacter } from '@zenith/inventory';
import { constellationKeyOf, talentLevelKeysOf, type GameTemplate, type Item } from '@zenith/shared-types';

import { Button } from '../../components/ui/Button';
import { getProfileBaseRepository } from '../game/repositories';

import { inventoryCopy } from './copy';

/**
 * Exportar el inventario como GOOD (IMP-08)
 * ==========================================
 * Importar sin poder exportar convierte la app en un sumidero: el usuario entra
 * con su inventario y no puede sacarlo. Con esto puede volver a su scanner, a
 * otra herramienta, o guardar una copia antes de tocar nada.
 *
 * Va sin dialogo de confirmacion a proposito: exportar no cambia nada, y pedir
 * permiso para leer es la clase de friccion que enseña a ignorar los avisos.
 *
 * Los PERSONAJES tambien salen. Importar un GOOD trae talentos y constelacion, y
 * exportar sin ellos devolveria un archivo mas pobre que el que entro: el
 * usuario notaria que su talento nivel 10 volvio a 1 solo despues de un viaje
 * redondo.
 */
export function ExportGoodButton({
  template,
  items,
  disabled,
}: {
  template: GameTemplate;
  items: readonly Item[];
  disabled?: boolean;
}) {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * Los valores guardados del perfil son un mapa plano con los numeros del
   * personaje dentro. Se reconstruye la forma de GOOD desde ahi, que es la
   * simetria exacta del importador.
   *
   * SOLO SALE LO QUE EL PERFIL DECLARA
   * ----------------------------------
   * GOOD es el formato de UN juego: trae talentos y rango siempre. Leer las
   * claves a pelo hacia que un juego sin esos conceptos exportara
   * `talent: { auto: undefined }` o un `characters` con entradas que no existen
   * en su perfil. La guarda es `typeof base[clave] === 'number'`, la misma del
   * import y la de `CharacterPanel`: sin la clave en el perfil, no se escribe.
   *
   * Los nombres salen de la plantilla: los talentos de
   * `talentVars.talentLevelKeys` y el rango de `leveling.constellationKey`.
   *
   * EL NIVEL SE LEE DE LA MISMA CLAVE QUE ESCRIBE EL IMPORT
   * ------------------------------------------------------
   * `ImportPanel` guarda el nivel del GOOD en `template.leveling.levelKey`. Aqui
   * se leia `base.level` a pelo, asi que con una plantilla que llama `nivel` a
   * esa clave el nivel entraba y no salia: GOOD escribe `level: ... ?? 1` y el
   * jugador recuperaba un personaje a nivel 1 solo por exportar. Sin `leveling`
   * la clave es `level`, que es lo que hacia antes.
   */
  const levelKey = template.leveling?.levelKey ?? 'level';
  const charactersOf = async (): Promise<GoodCharacter[]> => {
    const repo = getProfileBaseRepository();
    const out: GoodCharacter[] = [];
    const [autoKey, skillKey, burstKey] = talentLevelKeysOf(template.talentVars);
    const rankKey = constellationKeyOf(template.leveling);

    for (const profile of template.baseProfiles) {
      const base = await repo.get(template.gameId, profile.id);
      if (!base) continue;
      const declara = (clave: string) => typeof base[clave] === 'number';
      const talent = {
        auto: declara(autoKey) ? base[autoKey] : undefined,
        skill: declara(skillKey) ? base[skillKey] : undefined,
        burst: declara(burstKey) ? base[burstKey] : undefined,
      };
      const hasTalent = Object.values(talent).some((value) => value !== undefined);
      const constellation = declara(rankKey) ? base[rankKey] : undefined;
      /**
       * El NIVEL tambien cuenta como contenido.
       *
       * Un juego con niveles y sin talentos ni rangos (el caso de una plantilla
       * de otro genero) tiene personajes cuyo unico dato guardado es el nivel:
       * saltarselos dejaria el archivo sin ellos y el nivel se perderia al
       * exportar, que es justo el fallo que esta funcion arregla.
       */
      const level = typeof base[levelKey] === 'number' ? base[levelKey] : undefined;
      if (level === undefined && !hasTalent && constellation === undefined) continue;

      out.push({
        key: profile.id,
        ...(level === undefined ? {} : { level }),
        ...(constellation === undefined ? {} : { constellation }),
        ...(hasTalent
          ? {
              talent: {
                ...(talent.auto === undefined ? {} : { auto: talent.auto }),
                ...(talent.skill === undefined ? {} : { skill: talent.skill }),
                ...(talent.burst === undefined ? {} : { burst: talent.burst }),
              },
            }
          : {}),
      });
    }
    return out;
  };

  const run = async () => {
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const characters = await charactersOf();
      const result = exportGood(items, template, characters);
      downloadJson(`${template.gameId}-good.json`, result.file);
      setDone(
        inventoryCopy.export.done
          .replace('{artifacts}', String(result.artifacts))
          .replace('{weapons}', String(result.weapons))
          .replace('{characters}', String(result.characters)),
      );
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : inventoryCopy.export.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/*
        Se deshabilita por su cuenta cuando no hay nada que exportar, ademas de
        respetar lo que diga quien lo monta: un boton que promete un archivo
        vacio es peor que uno apagado, y el llamante no deberia tener que
        recordarlo.
      */}
      <Button
        type="button"
        variant="outline"
        disabled={disabled || items.length === 0 || busy}
        onClick={() => void run()}
      >
        {inventoryCopy.export.action}
      </Button>
      {done ? (
        <p className="m-0 text-[12.5px] text-muted-foreground" role="status">
          {done}
        </p>
      ) : null}
      {error ? (
        <p className="m-0 text-[12.5px] text-[oklch(0.78_0.16_25)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
