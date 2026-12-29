// Comprueba GUID de categorias sin consultar datos ni autenticar usuarios.
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function esCategoriaValida(value: string): boolean {
  return guid.test(value) && value.toLowerCase() !== '00000000-0000-0000-0000-000000000000';
}
