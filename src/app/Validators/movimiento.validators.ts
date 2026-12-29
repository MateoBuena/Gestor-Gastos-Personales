import { ValidatorFn } from '@angular/forms';
import { normalizarImporte } from '../Utils/formato-financiero';
import { hoyBuenosAires } from '../Utils/fechas';

// Adaptadores de validación de importes y fechas para formularios Angular.
export const importeMovimientoValidator: ValidatorFn = (control) => {
  if (control.value === null || control.value === undefined || control.value === '') return null;
  return normalizarImporte(String(control.value)) === null ? { importe: true } : null;
};

export const fechaMovimientoValidator: ValidatorFn = (control) => {
  const valor = control.value;
  if (valor === null || valor === undefined || valor === '') return null;
  if (
    typeof valor !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valor) ||
    valor.slice(0, 4) === '0000'
  )
    return { futura: true };
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  if (
    !Number.isFinite(fecha.getTime()) ||
    fecha.toISOString().slice(0, 10) !== valor ||
    valor > hoyBuenosAires()
  )
    return { futura: true };
  return null;
};
