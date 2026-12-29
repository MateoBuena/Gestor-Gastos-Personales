import { TotalFlujos } from '../Models/total-flujos.models';
import { ResumenPeriodoResponse } from '../Models/resumen.models';

// La suma y las proporciones se calculan con centavos enteros exactos.
function centavos(valor: string): bigint {
  if (!/^\d+(?:\.\d{1,2})?$/.test(valor)) throw new Error('Importe inválido.');
  const [entero, fraccion = ''] = valor.split('.');
  return BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, '0'));
}

function decimal(valor: bigint): string {
  // El resultado puede ser negativo; se conserva su signo y sus centavos.
  const absoluto = valor < 0n ? -valor : valor;
  return `${valor < 0n ? '-' : ''}${absoluto / 100n}.${String(absoluto % 100n).padStart(2, '0')}`;
}

export function crearTotalFlujos(resumen: ResumenPeriodoResponse): TotalFlujos {
  const ingresos = centavos(resumen.ingresosArs);
  const egresos = centavos(resumen.egresosArs);
  const total = ingresos + egresos;
  // Redondeo a dos decimales; el denominador siempre incluye ambos flujos.
  const porcentaje = (importe: bigint) =>
    total === 0n ? '0.00' : decimal((importe * 10000n + total / 2n) / total);
  return {
    fechaDesde: resumen.fechaDesde,
    fechaHasta: resumen.fechaHasta,
    totalArs: decimal(total),
    resultadoArs: decimal(ingresos - egresos),
    flujos: [
      { type: 1, nombre: 'Ingresos', importeArs: decimal(ingresos), porcentaje: porcentaje(ingresos) },
      { type: 2, nombre: 'Egresos', importeArs: decimal(egresos), porcentaje: porcentaje(egresos) },
    ],
  };
}
