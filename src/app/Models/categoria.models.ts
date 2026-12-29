// Contrato de categorías propias, incluidas las archivadas: ingreso 1 y egreso 2.
export interface Categoria {
  id: string;
  name: string;
  type: 1 | 2;
  isArchived: boolean;
}

// Contrato de creación: solo nombre y tipo; el propietario se obtiene del JWT.
export interface CrearCategoriaRequest {
  name: string;
  type: Categoria['type'];
}

// Contrato de renombrado: solo se permite cambiar el nombre, no el tipo.
export interface RenombrarCategoriaRequest {
  name: string;
}
