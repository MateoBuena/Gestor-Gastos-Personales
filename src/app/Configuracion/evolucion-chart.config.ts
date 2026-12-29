import type { ChartConfiguration } from 'chart.js';
import type { PuntoEvolucionResponse } from '../Models/evolucion.models';
import { formatearDecimal, formatearFechaMovimiento } from '../Utils/formato-financiero';

export function crearConfiguracionEvolucion(puntos: PuntoEvolucionResponse[]): ChartConfiguration<'line', number[], string> {
  return {
    type: 'line',
    data: {
      // La fecha civil se formatea sin convertirla mediante una zona horaria.
      labels: puntos.map(punto => formatearFechaMovimiento(punto.fecha)),
      // Number se usa únicamente para las coordenadas del gráfico.
      datasets: [
        { label: 'Ingresos', data: puntos.map(punto => Number(punto.ingresosArs)), borderColor: '#166534', backgroundColor: '#166534', pointStyle: 'circle', pointRadius: 2, pointHitRadius: 10, borderWidth: 2, tension: 0, fill: false },
        { label: 'Egresos', data: puntos.map(punto => Number(punto.egresosArs)), borderColor: '#b91c1c', backgroundColor: '#b91c1c', pointStyle: 'triangle', pointRadius: 2, pointHitRadius: 10, borderWidth: 2, borderDash: [6, 4], tension: 0, fill: false },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      locale: 'es-AR',
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { usePointStyle: true } },
        tooltip: {
          callbacks: {
            // El tooltip conserva el decimal original, sin pérdida de precisión.
            label: ctx => `${ctx.dataset.label}: ARS ${formatearDecimal(ctx.datasetIndex === 0 ? puntos[ctx.dataIndex].ingresosArs : puntos[ctx.dataIndex].egresosArs)}`,
          },
        },
      },
      scales: {
        x: { title: { display: true, text: 'Fecha' }, ticks: { autoSkip: true, maxTicksLimit: 12, maxRotation: 45 } },
        y: { beginAtZero: true, title: { display: true, text: 'Importe diario en ARS' } },
      },
    },
  };
}
