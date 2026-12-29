import { Periodo } from '../Models/resumen.models';
import { esFechaValida, hoyBuenosAires } from '../Utils/fechas';

// Comprueba que las fechas existan y que el período esté ordenado.
export function validarPeriodo(periodo: Periodo): string | null {
  if (!esFechaValida(periodo.fechaDesde) || !esFechaValida(periodo.fechaHasta)) {
    return 'Ingresá fechas válidas para el período.';
  }
  if (periodo.fechaDesde > periodo.fechaHasta) {
    return 'La fecha desde no puede ser posterior a la fecha hasta.';
  }
  return null;
}

// Obtiene el primer y último día del mes actual en Buenos Aires.
export function mesActualBuenosAires(): Periodo {
  const hoy = hoyBuenosAires();
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7));
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const prefijo = hoy.slice(0, 7);
  return { fechaDesde: `${prefijo}-01`, fechaHasta: `${prefijo}-${String(ultimoDia).padStart(2, '0')}` };
}
