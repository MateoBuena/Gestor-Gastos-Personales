import { Decimal } from './movimiento.models';

/** El decimal se representa como una cadena exacta. */
export interface CapitalResponse {
  capitalTotalArs: Decimal;
}

/** Estado derivado en el frontend; no forma parte del DTO del servidor. */
export type EstadoCapital = 'positivo' | 'cero' | 'negativo';
