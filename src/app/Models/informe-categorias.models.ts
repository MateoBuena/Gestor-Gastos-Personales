import { Decimal, TipoMovimiento } from './movimiento.models';
import { Periodo } from './resumen.models';

// Los importes y porcentajes son decimales exactos. La categoría conserva
// su información histórica, incluso si está archivada.
export interface TotalCategoriaResponse {
  categoryId: string;
  categoryName: string;
  isArchived: boolean;
  totalArs: Decimal;
  porcentaje: Decimal;
}

// El total y las categorías corresponden a la misma respuesta y período.
export interface TotalesCategoriasResponse extends Periodo {
  type: TipoMovimiento;
  totalArs: Decimal;
  categorias: TotalCategoriaResponse[];
}
