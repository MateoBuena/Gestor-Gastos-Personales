import { TipoMovimiento } from './movimiento.models';
import { Periodo } from './resumen.models';

// Son tipos de movimiento, no categorías ficticias ni saldo disponible.
export interface FlujoTotal {
  type: TipoMovimiento;
  nombre: string;
  importeArs: string;
  porcentaje: string;
}

export interface TotalFlujos extends Periodo {
  // Base interna de las proporciones; no es el resultado del período.
  totalArs: string;
  resultadoArs: string;
  flujos: FlujoTotal[];
}
