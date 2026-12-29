import { Decimal } from './movimiento.models';

// Fechas de calendario que delimitan el período consultado.
export interface Periodo {
  fechaDesde: string;
  fechaHasta: string;
}

// Totales en pesos argentinos correspondientes al período.
export interface ResumenPeriodoResponse extends Periodo {
  ingresosArs: Decimal;
  egresosArs: Decimal;
  resultadoArs: Decimal;
  totalMovimientos: number;
}
