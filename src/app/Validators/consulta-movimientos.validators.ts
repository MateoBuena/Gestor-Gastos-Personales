import { ValidatorFn } from '@angular/forms';
import { esFechaValida } from '../Utils/fechas';
import { esCategoriaValida } from '../Utils/identificadores';

// Validaciones de los filtros; consultar admite fechas futuras.
export const fechaConsultaValidator: ValidatorFn = (control) =>
  !control.value || esFechaValida(control.value) ? null : { fecha: true };

export const intervaloConsultaValidator: ValidatorFn = (group) => {
  const desde = group.get('fechaDesde')?.value;
  const hasta = group.get('fechaHasta')?.value;
  return desde && hasta && esFechaValida(desde) && esFechaValida(hasta) && desde > hasta
    ? { intervalo: true }
    : null;
};

export const categoriaConsultaValidator: ValidatorFn = (control) =>
  !control.value || esCategoriaValida(control.value) ? null : { categoria: true };
