import type { ChartConfiguration } from 'chart.js';
import { TipoMovimiento } from '../Models/movimiento.models';
import { TotalFlujos } from '../Models/total-flujos.models';
import { formatearDecimal } from '../Utils/formato-financiero';

export function crearConfiguracionTotalFlujos(
  total: TotalFlujos,
  seleccionar: (tipo: TipoMovimiento) => void,
): ChartConfiguration<'pie', number[], string> {
  return {
    type: 'pie',
    data: {
      labels: total.flujos.map(flujo => flujo.nombre),
      // Number se utiliza solo para dibujar; tooltip y tabla conservan decimales.
      datasets: [{ data: total.flujos.map(flujo => Number(flujo.importeArs)), backgroundColor: ['#166534', '#b91c1c'], borderWidth: 2, borderColor: '#fff', hoverOffset: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, locale: 'es-AR',
      // Un segmento o su etiqueta abre los movimientos del tipo correspondiente.
      onClick: (_, elementos) => {
        const elemento = elementos[0];
        const flujo = elemento ? total.flujos[elemento.index] : null;
        if (flujo) seleccionar(flujo.type);
      },
      plugins: {
        legend: { position: 'bottom', onClick: (_, item) => {
          const flujo = item.index === undefined ? null : total.flujos[item.index];
          if (flujo) seleccionar(flujo.type);
        } },
        tooltip: { callbacks: { label: contexto => {
          const flujo = total.flujos[contexto.dataIndex];
          return `${flujo.nombre}: ARS ${formatearDecimal(flujo.importeArs)} (${formatearDecimal(flujo.porcentaje)} %)`;
        } } },
      },
    },
  };
}
