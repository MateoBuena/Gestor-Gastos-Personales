import { ValidatorFn } from '@angular/forms';
import { normalizarSaldoReal } from '../Utils/balance-financiero';
import { esFechaValida } from '../Utils/fechas';

// Valida una fecha civil.
export const fechaCorteValidator: ValidatorFn = control =>
  esFechaValida(String(control.value ?? '')) ? null : { fechaCorte: true };

// Acepta saldos positivos, cero y negativos.
export const saldoRealValidator: ValidatorFn = control =>
  normalizarSaldoReal(String(control.value ?? '')) !== null ? null : { saldoReal: true };
