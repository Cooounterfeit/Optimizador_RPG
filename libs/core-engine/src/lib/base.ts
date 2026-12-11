/**
 * Reexporta `baseOf` / `baseValue` desde `shared-types`.
 *
 * POR QUE UN REEXPORT Y NO LA DEFINICION
 * --------------------------------------
 * El helper vive en `shared-types` porque lo necesitan el motor, la app y el
 * editor, y tres copias de "lo mismo" acaban divergiendo. Este archivo existe
 * solo para que los modulos del motor sigan importando `./base.js` sin cambiar
 * cada uno: mover el original no debe obligar a tocar 8 imports.
 *
 * Si algun dia el motor necesita algo propio de base, va aqui; hoy no lo necesita.
 */
export { baseOf, baseValue, type ConBase } from '@zenith/shared-types';
