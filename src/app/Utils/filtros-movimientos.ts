import { esFechaValida } from './fechas';
import { esCategoriaValida } from './identificadores';
import { ParamMap, Params } from '@angular/router';
import { ConsultarMovimientosRequest, TipoMovimiento } from '../Models/movimiento.models';

// La URL es la fuente de los filtros; sus claves usan camelCase.
// El propietario proviene del JWT y nunca se incluye en la URL.
export function leerConsultaUrl(params: ParamMap): ConsultarMovimientosRequest {
  const fechaDesde = params.get('fechaDesde') || undefined;
  const fechaHasta = params.get('fechaHasta') || undefined;
  const type = params.get('type') || undefined;
  const categoryId = params.get('categoryId') || undefined;
  if ((fechaDesde && !esFechaValida(fechaDesde)) || (fechaHasta && !esFechaValida(fechaHasta))) {
    throw new Error('La fecha de consulta no es válida.');
  }
  if (fechaDesde && fechaHasta && fechaDesde > fechaHasta)
    throw new Error('El intervalo de fechas no es válido.');
  if (type && type !== '1' && type !== '2') throw new Error('El tipo de movimiento no es válido.');
  if (categoryId && !esCategoriaValida(categoryId)) throw new Error('La categoría no es válida.');

  // La paginación se valida antes de calcular el desplazamiento del servidor.
  const paginaTexto = params.get('pagina') ?? '1';
  const tamanioTexto = params.get('tamanioPagina') ?? '20';
  if (!/^[1-9]\d*$/.test(paginaTexto) || !/^[1-9]\d*$/.test(tamanioTexto)) {
    throw new Error('La paginación no es válida.');
  }
  const pagina = Number(paginaTexto);
  const tamanioPagina = Number(tamanioTexto);
  if (
    !Number.isSafeInteger(pagina) ||
    !Number.isSafeInteger(tamanioPagina) ||
    pagina > 2147483647 ||
    tamanioPagina > 100 ||
    (pagina - 1) * tamanioPagina > 2147483647
  ) {
    throw new Error('La paginación está fuera de los límites permitidos.');
  }
  return {
    fechaDesde,
    fechaHasta,
    type: type ? (Number(type) as TipoMovimiento) : undefined,
    categoryId,
    pagina,
    tamanioPagina,
  };
}

// Los valores nulos eliminan los filtros ausentes de la URL.
export function parametrosConsulta(query: ConsultarMovimientosRequest): Params {
  return {
    fechaDesde: query.fechaDesde ?? null,
    fechaHasta: query.fechaHasta ?? null,
    type: query.type ?? null,
    categoryId: query.categoryId ?? null,
    pagina: query.pagina,
    tamanioPagina: query.tamanioPagina,
  };
}
