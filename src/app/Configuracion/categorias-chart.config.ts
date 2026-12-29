import type { ChartConfiguration } from 'chart.js';
import type { TotalCategoriaResponse } from '../Models/informe-categorias.models';
import { formatearDecimal } from '../Utils/formato-financiero';

export function crearConfiguracionCategorias(categorias: TotalCategoriaResponse[], seleccionar?: (categoryId: string) => void): ChartConfiguration<'pie', number[], string> {
  // Los colores se asignan por posición y se reutilizan si hay más de ocho categorías.
  const colores = ['#2563eb', '#16a34a', '#f97316', '#9333ea', '#dc2626', '#06b6d4', '#ec4899', '#6b7280'];

  // Tanto los segmentos como la leyenda seleccionan la categoría correspondiente.
  const seleccionarIndice = (indice: number | undefined): void => {
    if (indice !== undefined && categorias[indice]) {
      seleccionar?.(categorias[indice].categoryId);
    }
  };

  return {
    type: 'pie',
    data: {
      labels: categorias.map(categoria => categoria.categoryName),
      // La conversión a número se utiliza solo para dibujar el gráfico.
      datasets: [{
        label: 'Total por categoría',
        data: categorias.map(categoria => Number(categoria.totalArs)),
        backgroundColor: categorias.map((_, indice) => colores[indice % colores.length]),
        borderColor: '#ffffff',
        borderWidth: 2,
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      locale: 'es-AR',
      onClick: (_, elementos) => seleccionarIndice(elementos[0]?.index),
      plugins: {
        // La leyenda no oculta segmentos para conservar la coherencia de los porcentajes.
        legend: { position: 'bottom', onClick: (_, elemento) => seleccionarIndice(elemento.index) },
        tooltip: {
          callbacks: {
            // Se muestran los decimales originales sin perder precisión.
            label: ctx => {
              const categoria = categorias[ctx.dataIndex];
              return `${categoria.categoryName}: ARS ${formatearDecimal(categoria.totalArs)} (${formatearDecimal(categoria.porcentaje)} %)`;
            },
          },
        },
      },
    },
  };
}
