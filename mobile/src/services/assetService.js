import { ApiError, get } from '../api/client';
import { API_DESTINO, DESTINOS } from '../api/config';
import { extraerLista } from '../api/listas';

// Servicio de activos (RF2, RF6). Usa las rutas del contrato OpenAPI v1.3.0.
// Guarda en memoria los activos ya consultados para no repetir peticiones:
// al volver a escanear el mismo equipo, la ficha se abre sin esperar al servidor.

const cache = new Map();

// TI2 entrega algunos activos en camelCase (id, codigoQr, numeroSerie) y con
// categoría, estado y ubicación como texto. La app usa los nombres del
// contrato: se completan sin borrar los campos originales.
const NOMBRES_DEL_CONTRATO = [
  ['id_activo', 'id'],
  ['codigo_qr', 'codigoQr'],
  ['numero_serie', 'numeroSerie'],
];

const TEXTO_A_OBJETO = [
  ['categoria', 'nombre_categoria'],
  ['estado', 'nombre_estado'],
  ['ubicacion', 'nombre_espacio'],
];

export function normalizarActivo(activo) {
  if (!activo || typeof activo !== 'object') return activo;

  const normalizado = { ...activo };

  NOMBRES_DEL_CONTRATO.forEach(([campo, alias]) => {
    if (normalizado[campo] === undefined && activo[alias] !== undefined) {
      normalizado[campo] = activo[alias];
    }
  });

  TEXTO_A_OBJETO.forEach(([campo, nombre]) => {
    if (typeof activo[campo] === 'string') normalizado[campo] = { [nombre]: activo[campo] };
  });

  return normalizado;
}

export function estaDadoDeBaja(activo) {
  const estado = activo?.estado?.nombre_estado ?? activo?.estado;
  return typeof estado === 'string' &&
    estado.trim().toUpperCase().replace(/\s+/g, '_') === 'DADO_DE_BAJA';
}

// Formato de los identificadores del contrato (RNF7: claves primarias UUID).
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// true si el valor tiene la forma de un UUID (8-4-4-4-12 en hexadecimal).
export function esUuid(valor) {
  return typeof valor === 'string' && FORMATO_UUID.test(valor);
}

function guardarEnCache(activo) {
  if (!activo) return activo;

  cache.set(activo.codigo_qr, activo);
  cache.set(activo.id_activo, activo);

  return activo;
}

// Vacia la cache. Se usa al cerrar sesion y en las pruebas.
export function limpiarCache() {
  cache.clear();
}

// Escaneo: recibe el contenido del codigo QR y devuelve el activo.
// Si el codigo no esta registrado, client.js lanza un ApiError con status 404.
export async function obtenerActivoPorCodigoQr(codigoQr, { actualizar = false } = {}) {
  const guardado = cache.get(codigoQr);

  if (guardado && !actualizar) return guardado;

  const activo = await get(`/activos/codigo-qr/${encodeURIComponent(codigoQr)}`);

  return guardarEnCache(normalizarActivo(activo));
}

// Busqueda manual: se usa cuando el QR no se puede leer o no esta registrado.
// No lee de la cache, porque los resultados cambian, pero si la alimenta.
// El mock responde un arreglo y TI2 una pagina { datos }: siempre sale un arreglo.
export async function buscarActivos(busqueda, limite = 20) {
  const respuesta = await get('/activos', { params: { busqueda, limite } });
  const resultados = extraerLista(respuesta).map(normalizarActivo);

  resultados.forEach(guardarEnCache);

  return resultados;
}

// Ficha abierta desde la busqueda o desde el historial de escaneos.
export async function obtenerActivoPorId(idActivo) {
  const guardado = cache.get(idActivo);

  if (guardado) return guardado;

  const activo = await get(`/activos/${idActivo}`);

  return guardarEnCache(normalizarActivo(activo));
}

// Las fallas de TI2 se cuentan sobre las últimas 50 incidencias del activo,
// el máximo que acepta GET /incidencias.
export const LIMITE_CONSULTA_FALLAS = 50;

function fechaDeCierre(incidencia) {
  return incidencia.fecha_cierre ?? incidencia.orden_trabajo?.fecha_cierre ?? null;
}

// Una falla sigue abierta si su estado no es final. Si el backend no informa
// es_final, cuenta como cerrada la que tiene fecha de cierre.
function estaAbierta(falla) {
  if (typeof falla.estado?.es_final === 'boolean') return !falla.estado.es_final;

  return !falla.fecha_cierre;
}

// Historial de fallas armado desde GET /incidencias?id_activo= (acordado con
// TI2, que no tiene /activos/{id}/historial-fallas). Devuelve la misma forma
// que esa ruta, para que la pantalla no cambie.
export async function historialDesdeIncidencias(idActivo, limite = 20) {
  const respuesta = await get('/incidencias', {
    params: { id_activo: idActivo, limite: LIMITE_CONSULTA_FALLAS },
  });

  const fallas = extraerLista(respuesta)
    .map((incidencia) => ({
      id_incidencia: incidencia.id_incidencia,
      titulo: incidencia.titulo,
      prioridad: incidencia.prioridad,
      estado: incidencia.estado,
      fecha_creacion: incidencia.fecha_creacion,
      fecha_cierre: fechaDeCierre(incidencia),
    }))
    .sort((a, b) => String(b.fecha_creacion ?? '').localeCompare(String(a.fecha_creacion ?? '')));

  return {
    id_activo: idActivo,
    total_fallas: fallas.length,
    fallas_abiertas: fallas.filter(estaAbierta).length,
    fallas: fallas.slice(0, limite),
  };
}

// Historial de fallas de la ficha del activo (RF2, RF6).
// GET /activos/{id_activo}/historial-fallas -> HistorialFallasActivo:
// { id_activo, total_fallas, fallas_abiertas, fallas: ResumenFalla[] },
// con las fallas de la mas reciente a la mas antigua.
// - Recibe el id_activo (UUID, RNF7), no el codigo QR: si no tiene forma de UUID
//   lanza un ApiError de tipo 'datos' sin llamar a la API.
// - No usa la cache, porque el historial cambia con cada cambio de estado.
// - Si el activo no existe, client.js lanza un ApiError con status 404.
// - Con destino ti2 se arma desde las incidencias del activo, porque TI2 no
//   tiene esta ruta. El mock la mantiene, con la fecha de cierre de cada falla.
export async function obtenerHistorialFallas(idActivo, limite = 20) {
  if (!esUuid(idActivo)) {
    throw new ApiError({
      mensaje: 'El identificador del activo no es valido. Vuelve a abrir la ficha del activo.',
      tipo: 'datos',
    });
  }

  if (API_DESTINO === DESTINOS.TI2) return historialDesdeIncidencias(idActivo, limite);

  const historial = await get(`/activos/${encodeURIComponent(idActivo)}/historial-fallas`, {
    params: { limite },
  });

  // Asegura un arreglo para que la pantalla pueda mostrar el estado vacio.
  return { ...historial, fallas: Array.isArray(historial?.fallas) ? historial.fallas : [] };
}
