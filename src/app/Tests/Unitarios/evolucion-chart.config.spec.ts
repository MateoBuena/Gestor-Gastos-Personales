import type { TooltipItem, TooltipModel } from 'chart.js';
import { describe, expect, it } from 'vitest';
import { crearConfiguracionEvolucion } from '../../Configuracion/evolucion-chart.config';

describe('HU-12: configuración del gráfico de evolución', () => {
  const points = [
    { fecha: '2024-02-29', ingresosArs: '19999999999999999.98', egresosArs: '0.01' },
    { fecha: '2024-03-01', ingresosArs: '0', egresosArs: '0' },
  ];
  it('presenta dos líneas con nombres, colores, puntos y trazos diferenciados', () => {
    const config = crearConfiguracionEvolucion(points);
    expect(config.type).toBe('line'); const [income, expense] = config.data.datasets;
    expect([income.label, expense.label]).toEqual(['Ingresos', 'Egresos']);
    expect(income.borderColor).not.toBe(expense.borderColor); expect(income.pointStyle).not.toBe(expense.pointStyle);
    expect(income.borderDash ?? []).toEqual([]); expect(expense.borderDash).toEqual([6, 4]);
    expect(config.options?.plugins?.legend?.labels?.usePointStyle).toBe(true);
  });
  it('conserva las fechas civiles y el orden sin aplicar zona horaria', () => {
    expect(crearConfiguracionEvolucion(points).data.labels).toEqual(['29/02/2024', '01/03/2024']);
  });
  it('mantiene días con cero en ambas series y escala desde cero', () => {
    const config = crearConfiguracionEvolucion(points);
    expect(config.data.datasets[0].data[1]).toBe(0); expect(config.data.datasets[1].data).toEqual([0.01, 0]);
    expect(config.options?.scales?.['y']).toMatchObject({ beginAtZero: true });
    expect(config.options?.interaction).toEqual({ mode: 'index', intersect: false });
  });
  it.each([
    [0, 'Ingresos', 'Ingresos: ARS 19.999.999.999.999.999,98'],
    [1, 'Egresos', 'Egresos: ARS 0,01'],
  ])('tooltip de serie %s usa el decimal original, sin redondearlo a Number', (index, name, expected) => {
    const label = crearConfiguracionEvolucion(points).options!.plugins!.tooltip!.callbacks!.label!;
    const context = { datasetIndex: index, dataIndex: 0, dataset: { label: name } } as unknown as TooltipItem<'line'>;
    expect(label.call({} as TooltipModel<'line'>, context)).toBe(expected);
  });
  it('admite una lista vacía sin inventar puntos', () => {
    const config = crearConfiguracionEvolucion([]);
    expect(config.data.labels).toEqual([]); expect(config.data.datasets.map(series => series.data)).toEqual([[], []]);
  });
});
