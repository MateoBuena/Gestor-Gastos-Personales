// Tipos de movimiento y modalidad de moneda del contrato.
export type TipoMovimiento = 1 | 2;
export type ModalidadMoneda = 1 | 2 | 3;

// Las cadenas decimales internas son exactas; el transporte debe conservar
// los valores numéricos sin pérdida de precisión.
export type Decimal = string;

// La fecha es una fecha de calendario sin zona horaria.
export interface CrearMovimientoRequest {
  type: TipoMovimiento;
  importeOriginal: Decimal;
  moneda: ModalidadMoneda;
  categoryId: string;
  fecha: string;
  descripcion: string | null;
}

// HU06: se editan los mismos campos que al crear un movimiento. El propietario,
// la cotización y el importe convertido no son entradas; tampoco se envía una
// bandera para solicitar el recálculo desde el cliente.
export type ActualizarMovimientoRequest = CrearMovimientoRequest;

// fecha es una fecha de calendario; los campos Utc son instantes en UTC.
export interface MovimientoResponse {
  id: string;
  type: TipoMovimiento;
  categoryId: string;
  categoryName: string;
  fecha: string;
  descripcion: string | null;
  importeOriginal: Decimal;
  moneda: ModalidadMoneda;
  importeArs: Decimal;
  cotizacionAplicada: Decimal | null;
  fechaActualizacionFuenteUtc: string | null;
  convertidoEnUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

// HU05: filtros opcionales; el propietario se obtiene del JWT y nunca es entrada.
export interface ConsultarMovimientosRequest {
  fechaDesde?: string;
  fechaHasta?: string;
  type?: TipoMovimiento;
  categoryId?: string;
  pagina: number;
  tamanioPagina: number;
}

// Los totales corresponden a todos los registros filtrados, no solo a la página.
// Los importes son cadenas decimales internas; el transporte numérico debe
// conservar su precisión sin pérdidas. totalArs suma ingresos y egresos;
// resultadoArs resta egresos de ingresos y no representa el capital global.
export interface MovimientosPaginadosResponse {
  registros: MovimientoResponse[];
  pagina: number;
  tamanioPagina: number;
  totalRegistros: number;
  totalPaginas: number;
  totalArs: Decimal;
  ingresosArs: Decimal;
  egresosArs: Decimal;
  resultadoArs: Decimal;
}

// Estimación de conversión con instantes de fuente y conversión en UTC.
export interface EstimacionConversionResponse {
  importeOriginal: Decimal;
  moneda: ModalidadMoneda;
  importeArs: Decimal;
  cotizacionAplicada: Decimal | null;
  fechaActualizacionFuenteUtc: string | null;
  convertidoEnUtc: string | null;
  esEstimacion: boolean;
}
