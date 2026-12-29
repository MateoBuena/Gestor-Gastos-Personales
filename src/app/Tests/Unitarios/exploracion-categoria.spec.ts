import type { ChartConfiguration } from 'chart.js';
import { convertToParamMap } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { crearConfiguracionCategorias } from '../../Configuracion/categorias-chart.config';
import { leerConsultaUrl, parametrosConsulta } from '../../Utils/filtros-movimientos';

describe('HU-14: selección de categorías desde segmentos y leyenda', () => {
  const categories = [
    { categoryId: '11111111-1111-1111-1111-111111111111', categoryName: 'Mismo nombre', isArchived: false, totalArs: '80', porcentaje: '80' },
    { categoryId: '22222222-2222-2222-2222-222222222222', categoryName: 'Mismo nombre', isArchived: true, totalArs: '20', porcentaje: '20' },
  ];
  function click(config: ChartConfiguration<'pie', number[], string>, origin: string, index?: number) {
    if (origin === 'segmento') {
      const callback = config.options!.onClick as unknown as (...args: unknown[]) => void;
      callback({}, index === undefined ? [] : [{ index }], {});
    } else {
      const callback = config.options!.plugins!.legend!.onClick as unknown as (...args: unknown[]) => void;
      callback({}, { index }, {});
    }
  }
  it.each([['segmento', 0], ['segmento', 1], ['leyenda', 0], ['leyenda', 1]])('%s índice %s selecciona el ID correcto aunque los nombres coincidan', (origin, index) => {
    const select = vi.fn(); click(crearConfiguracionCategorias(categories, select), String(origin), Number(index));
    expect(select).toHaveBeenCalledOnce(); expect(select).toHaveBeenCalledWith(categories[Number(index)].categoryId);
  });
  it.each([['segmento', undefined], ['segmento', -1], ['segmento', 9], ['leyenda', undefined], ['leyenda', -1], ['leyenda', 9]])('%s índice inválido %s no selecciona una categoría ficticia', (origin, index) => {
    const select = vi.fn(); click(crearConfiguracionCategorias(categories, select), String(origin), index as number | undefined); expect(select).not.toHaveBeenCalled();
  });
  it('configuración sin callback sigue admitiendo pulsaciones', () => {
    const config = crearConfiguracionCategorias(categories); expect(() => click(config, 'segmento', 0)).not.toThrow(); expect(() => click(config, 'leyenda', 1)).not.toThrow();
  });
  it.each([1, 2] as const)('los parámetros del tipo %s conservan categoría/período y reinician página sin propietario', type => {
    const query = { fechaDesde: '2000-01-01', fechaHasta: '2000-01-03', type, categoryId: categories[1].categoryId, pagina: 1, tamanioPagina: 20 };
    const params = parametrosConsulta(query);
    const serialized = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)]));
    expect(leerConsultaUrl(convertToParamMap(serialized))).toEqual(query); expect(params['UserId']).toBeUndefined();
  });
});
