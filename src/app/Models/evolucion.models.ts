import { Decimal } from './movimiento.models';
import { Periodo } from './resumen.models';

// Totales en pesos argentinos para una fecha de calendario.
export interface PuntoEvolucionResponse {
  fecha: string;
  ingresosArs: Decimal;
  egresosArs: Decimal;
}

// Evolución de los movimientos durante el período consultado.
export interface EvolucionResponse extends Periodo {
  puntos: PuntoEvolucionResponse[];
  totalMovimientos: number;
}
