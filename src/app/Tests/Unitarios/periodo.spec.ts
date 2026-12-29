import { afterEach, describe, expect, it, vi } from 'vitest';
import { PeriodoService } from '../../Services/periodo.service';
import { mesActualBuenosAires, validarPeriodo } from '../../Validators/periodo.validators';

describe('HU-11: validación y mes actual de Buenos Aires', () => {
  afterEach(() => vi.useRealTimers());
  it.each([
    ['2026-01-01T01:00:00Z', '2025-12-01', '2025-12-31'],
    ['2024-03-01T02:59:59Z', '2024-02-01', '2024-02-29'],
    ['2025-03-01T02:59:59Z', '2025-02-01', '2025-02-28'],
    ['2026-04-01T03:00:00Z', '2026-04-01', '2026-04-30'],
    ['2026-05-15T12:00:00Z', '2026-05-01', '2026-05-31'],
  ])('en %s usa el mes civil de Buenos Aires', (now, from, to) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(now));
    expect(mesActualBuenosAires()).toEqual({ fechaDesde: from, fechaHasta: to });
  });

  it.each([
    ['', '2000-01-31'], ['2000-01-01', ''], ['2000-02-30', '2000-03-01'],
    ['0000-01-01', '2000-01-31'], ['2000-1-1', '2000-01-31'],
    ['2000-01-01T00:00:00Z', '2000-01-31'], ['2000-02-01', '2000-01-31'],
  ])('rechaza fechas inválidas o invertidas: %s / %s', (from, to) => {
    expect(validarPeriodo({ fechaDesde: from, fechaHasta: to })).toBeTypeOf('string');
  });

  it.each([
    ['2000-01-01', '2000-01-01'], ['2024-02-29', '2024-03-01'],
    ['2099-01-01', '2099-01-31'], ['1999-12-31', '2000-01-01'],
  ])('permite rangos inclusivos, pasados y futuros: %s / %s', (from, to) => {
    expect(validarPeriodo({ fechaDesde: from, fechaHasta: to })).toBeNull();
  });
});

describe('HU-11: período compartido del panel', () => {
  it('comienza sin período y guarda una copia del período aplicado', () => {
    const service = new PeriodoService(); expect(service.periodo()).toBeNull();
    const value = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' };
    service.establecer(value); value.fechaDesde = '2099-01-01';
    expect(service.periodo()).toEqual({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' });
  });
  it('rechazar un rango no reemplaza el período válido', () => {
    const service = new PeriodoService(); const valid = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' };
    service.establecer(valid);
    expect(() => service.establecer({ fechaDesde: '2000-02-01', fechaHasta: '2000-01-31' })).toThrow();
    expect(service.periodo()).toEqual(valid);
  });
  it('limpiar elimina el período compartido', () => {
    const service = new PeriodoService(); service.establecer({ fechaDesde: '2000-01-01', fechaHasta: '2000-01-31' });
    service.limpiar(); expect(service.periodo()).toBeNull();
  });
});
