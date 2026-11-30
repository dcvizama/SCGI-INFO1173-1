// Formato de las listas que devuelve la API.
// El mock las entrega como arreglo. TI2 pagina algunas (/usuarios, /activos)
// y las entrega como { datos: [...], totalItems, currentPage, ... }; otras
// rutas suyas usan { data: [...] }. Las pantallas siempre reciben un arreglo.
export function extraerLista(respuesta) {
  if (Array.isArray(respuesta)) return respuesta;
  if (Array.isArray(respuesta?.datos)) return respuesta.datos;
  if (Array.isArray(respuesta?.data)) return respuesta.data;

  return [];
}