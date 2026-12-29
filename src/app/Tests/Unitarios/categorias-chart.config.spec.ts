import type { TooltipItem, TooltipModel } from 'chart.js';
import { describe, expect, it, vi } from 'vitest';
import { crearConfiguracionCategorias } from '../../Configuracion/categorias-chart.config';

describe('HU-13: configuración del gráfico circular', () => {
  const categories = [
    { categoryId: 'a', categoryName: 'Alimentación', isArchived: true, totalArs: '19999999999999999.98', porcentaje: '66.67' },
    { categoryId: 'b', categoryName: 'Otros', isArchived: false, totalArs: '0.01', porcentaje: '33.33' },
  ];
  it('usa un gráfico circular con etiquetas y valores en el orden de la tabla', () => {
    const config = crearConfiguracionCategorias(categories);
    expect(config.type).toBe('pie'); expect(config.data.labels).toEqual(['Alimentación', 'Otros']);
    expect(config.data.datasets).toHaveLength(1); expect(config.data.datasets[0].data).toEqual([Number('19999999999999999.98'), 0.01]);
    expect(config.options?.locale).toBe('es-AR');
  });
  it.each([
    [0, 'Alimentación: ARS 19.999.999.999.999.999,98 (66,67 %)'],
    [1, 'Otros: ARS 0,01 (33,33 %)'],
  ])('tooltip %s conserva los decimales originales de importe y porcentaje', (index, expected) => {
    const callback = crearConfiguracionCategorias(categories).options!.plugins!.tooltip!.callbacks!.label!;
    expect(callback.call({} as TooltipModel<'pie'>, { dataIndex: index } as TooltipItem<'pie'>)).toBe(expected);
  });
  it('la leyenda no oculta segmentos ni cambia porcentajes al pulsarla', () => {
    const hide = vi.fn(); const show = vi.fn();
    const callback = crearConfiguracionCategorias(categories).options!.plugins!.legend!.onClick! as unknown as (...args: unknown[]) => void;
    callback({}, { index: 0 }, { chart: { hide, show } });
    expect(hide).not.toHaveBeenCalled(); expect(show).not.toHaveBeenCalled();
  });
  it('una lista vacía no inventa proporciones ni etiquetas', () => {
    const config = crearConfiguracionCategorias([]); expect(config.data.labels).toEqual([]); expect(config.data.datasets[0].data).toEqual([]);
  });
});
