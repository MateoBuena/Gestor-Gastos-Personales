import { RenderMode } from '@angular/ssr';
import { describe, expect, it } from 'vitest';
import { serverRoutes } from '../../Configuracion/app.routes.server';
import { formatearDecimal, formatearFechaMovimiento, formatearInstante } from '../../Utils/formato-financiero';

describe('HU-17: presentación argentina y renderizado privado en cliente', () => {
  it.each(['panel', 'movimientos', 'movimientos/nuevo', 'movimientos/uno/editar', 'categorias', 'balance'])('la ruta privada %s se configura para el cliente, sin prerender de datos', path => {
    const route = serverRoutes.find(rule => rule.path === path || rule.path === '**');
    expect(route).toBeDefined(); expect(route!.renderMode).toBe(RenderMode.Client);
  });
  it.each([
    ['0', '0,00'], ['1234.5', '1.234,50'], ['-1234.50', '-1.234,50'],
    ['19999999999999999.98', '19.999.999.999.999.999,98'], ['-0.01', '-0,01'],
  ])('presenta %s como %s sin pérdida de precisión', (value, expected) => {
    expect(formatearDecimal(value)).toBe(expected);
  });
  it.each([['2024-02-29', '29/02/2024'], ['2026-12-31', '31/12/2026'], ['0001-01-01', '01/01/0001']])('fecha civil %s mantiene día/mes/año sin pasar por zona horaria', (value, expected) => {
    expect(formatearFechaMovimiento(value)).toBe(expected);
  });
  it('dos representaciones del mismo instante se muestran iguales en Buenos Aires', () => {
    expect(formatearInstante('2027-01-01T01:30:00Z')).toBe(formatearInstante('2026-12-31T22:30:00-03:00'));
  });
  it('el instante UTC de cambio de año se presenta en el día de Buenos Aires', () => {
    expect(formatearInstante('2027-01-01T01:30:00Z')).toContain('31/12/26');
  });
});
