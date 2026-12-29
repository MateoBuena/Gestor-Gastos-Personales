import { FormControl, FormGroup } from '@angular/forms';
import { convertToParamMap } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { categoriaConsultaValidator, fechaConsultaValidator, intervaloConsultaValidator } from '../../Validators/consulta-movimientos.validators';
import { leerConsultaUrl, parametrosConsulta } from '../../Utils/filtros-movimientos';
import { leerJsonFinanciero } from '../../Utils/formato-financiero';

describe('HU-05: filtros, paginación y totales exactos', () => {
  const category = '11111111-1111-1111-1111-111111111111';
  it('restaura todos los filtros y no incorpora un propietario enviado por URL', () => {
    expect(leerConsultaUrl(convertToParamMap({ fechaDesde: '2026-12-01', fechaHasta: '2026-12-31', type: '2', categoryId: category, pagina: '2', tamanioPagina: '15', userId: 'otra-cuenta' })))
      .toEqual({ fechaDesde: '2026-12-01', fechaHasta: '2026-12-31', type: 2, categoryId: category, pagina: 2, tamanioPagina: 15 });
  });
  it('los valores predeterminados son página 1 y tamaño 20', () => {
    expect(leerConsultaUrl(convertToParamMap({}))).toEqual({ fechaDesde: undefined, fechaHasta: undefined, type: undefined, categoryId: undefined, pagina: 1, tamanioPagina: 20 });
  });
  it('admite un rango futuro: consultar no es crear un movimiento', () => {
    expect(leerConsultaUrl(convertToParamMap({ fechaDesde: '2050-01-01', fechaHasta: '2050-12-31' })).fechaDesde).toBe('2050-01-01');
  });
  it.each([
    { fechaDesde: '2026-02-30' }, { fechaHasta: '0000-01-01' }, { fechaDesde: '2026-12-02', fechaHasta: '2026-12-01' },
    { type: '0' }, { type: '9' }, { categoryId: 'no-guid' }, { categoryId: '00000000-0000-0000-0000-000000000000' },
    { pagina: '0' }, { pagina: '-1' }, { pagina: '1.5' }, { pagina: '2147483648' }, { tamanioPagina: '0' }, { tamanioPagina: '101' },
    { pagina: '2147483647', tamanioPagina: '100' },
  ])('rechaza parámetros inválidos: %j', params => expect(() => leerConsultaUrl(convertToParamMap(params))).toThrow());
  it('serializa y recupera filtros, usando null para eliminar los ausentes', () => {
    const query = { type: 1 as const, categoryId: category, pagina: 3, tamanioPagina: 10 };
    const params = parametrosConsulta(query);
    expect(params['fechaDesde']).toBeNull(); expect(params['fechaHasta']).toBeNull();
    // Una URL real elimina null y convierte los números a texto antes de producir ParamMap.
    const urlParams = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== null).map(([key, value]) => [key, String(value)]));
    expect(leerConsultaUrl(convertToParamMap(urlParams))).toEqual({ ...query, fechaDesde: undefined, fechaHasta: undefined });
  });
  it.each(['', '2024-02-29', '2050-01-01'])('acepta fecha de consulta opcional o válida: %s', value => expect(fechaConsultaValidator(new FormControl(value))).toBeNull());
  it.each(['2025-02-29', '2026-02-30', '01/12/2026'])('rechaza una fecha inválida: %s', value => expect(fechaConsultaValidator(new FormControl(value))).toEqual({ fecha: true }));
  it('el rango acepta igualdad y rechaza extremos invertidos', () => {
    const group = new FormGroup({ fechaDesde: new FormControl('2026-12-01'), fechaHasta: new FormControl('2026-12-01') });
    expect(intervaloConsultaValidator(group)).toBeNull(); group.controls.fechaDesde.setValue('2026-12-02');
    expect(intervaloConsultaValidator(group)).toEqual({ intervalo: true });
  });
  it.each(['', category])('acepta categoría opcional o GUID válido: %s', value => expect(categoriaConsultaValidator(new FormControl(value))).toBeNull());
  it('rechaza el GUID vacío en el formulario', () => expect(categoriaConsultaValidator(new FormControl('00000000-0000-0000-0000-000000000000'))).toEqual({ categoria: true }));
  it('lee los cuatro totales sin perder centavos ni el signo del resultado', () => {
    const totals = leerJsonFinanciero<Record<string, string>>('{"totalArs":9999999999999999.99,"ingresosArs":0.01,"egresosArs":9999999999999999.99,"resultadoArs":-9999999999999999.98}');
    expect(totals).toEqual({ totalArs: '9999999999999999.99', ingresosArs: '0.01', egresosArs: '9999999999999999.99', resultadoArs: '-9999999999999999.98' });
  });
});
