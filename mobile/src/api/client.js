import { getRefreshToken, getToken, saveRefreshToken, saveToken } from '../storage/secureStorage';
import { raizDeRuta } from './config';

// Cliente HTTP de la app: todas las peticiones a la API pasan por aquí.
// Se encarga de la baseURL, del token JWT, del timeout, de los errores
// y de comprobar que la comunicación viaje cifrada.

// La raíz de cada ruta la decide config.js según EXPO_PUBLIC_API_DESTINO
// (mock o ti2) y el servicio que atiende la ruta. La versión del contrato
// la fija la app, porque es la que implementa.
const API_VERSION = 'v1';
const TIMEOUT_MS = 15000;

// Identifica a la app ante la API. Acordado con TI2: con esta cabecera el
// login devuelve el refreshToken en el JSON (a la web se lo entrega en una
// cookie). El mock la ignora.
const TIPO_CLIENTE = 'mobile';

// URL base (raíz del servicio + versión) de una ruta del contrato.
export function urlBase(ruta) {
  return `${raizDeRuta(ruta)}/${API_VERSION}`;
}

// Direcciones de desarrollo local, donde se acepta HTTP.
const DIRECCION_LOCAL =
  /^http:\/\/(localhost|127\.0\.0\.1|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/;

// RNF3: fuera del desarrollo local, ninguna petición puede salir sin cifrar.
export function esDireccionSegura(url) {
  if (!url.startsWith('http://')) return true;

  return DIRECCION_LOCAL.test(url);
}

// Error único de la API. Las pantallas muestran `mensaje` y, si necesitan
// distinguir el caso, miran `tipo` o `status`.
export class ApiError extends Error {
  constructor({ mensaje, status = null, tipo }) {
    super(mensaje);
    this.name = 'ApiError';
    this.mensaje = mensaje;
    this.status = status;
    // 'sin_conexion' | 'timeout' | 'http' | 'no_seguro' | 'configuracion' | 'archivo' | 'datos'
    this.tipo = tipo;
  }
}

// El AuthContext registra aquí su signOut. Así el cierre de sesión por token
// vencido funciona sin que este archivo importe el contexto.
let alPerderSesion = null;

export function setOnUnauthorized(callback) {
  alPerderSesion = callback;
}

// Renovación del token (TI2). El token de acceso dura 15 minutos; cuando una
// ruta protegida responde 401, la app canjea el refreshToken por un token
// nuevo y repite la petición una sola vez. Si no hay refreshToken (mock) o
// TI2 lo rechaza, la sesión se cierra como antes.
const RUTA_RENOVAR_TOKEN = '/autenticacion/renovar-token';

// Si varias peticiones reciben 401 a la vez, todas esperan la misma renovación.
let renovacionEnCurso = null;

export function renovarToken() {
  if (!renovacionEnCurso) {
    renovacionEnCurso = pedirTokenNuevo().finally(() => {
      renovacionEnCurso = null;
    });
  }

  return renovacionEnCurso;
}

// Devuelve el token nuevo, o null si no se pudo renovar.
async function pedirTokenNuevo() {
  try {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) return null;

    const respuesta = await request(RUTA_RENOVAR_TOKEN, {
      metodo: 'POST',
      cuerpo: { refreshToken },
      sinSesion: true,
    });

    const tokenNuevo = respuesta?.accessToken ?? respuesta?.token;
    if (!tokenNuevo) return null;

    await saveToken(tokenNuevo);
    // Por si TI2 empieza a rotar el refreshToken en cada renovación.
    if (respuesta?.refreshToken) await saveRefreshToken(respuesta.refreshToken);

    return tokenNuevo;
  } catch {
    return null;
  }
}

function construirUrl(ruta, params) {
  const url = `${urlBase(ruta)}${ruta}`;

  if (!params) return url;

  const partes = Object.entries(params)
    .filter(([, valor]) => valor !== undefined && valor !== null && valor !== '')
    .map(([clave, valor]) => `${encodeURIComponent(clave)}=${encodeURIComponent(valor)}`);

  return partes.length > 0 ? `${url}?${partes.join('&')}` : url;
}

function mensajePorEstado(status) {
  switch (status) {
    case 400:
      return 'Los datos enviados no son válidos.';
    case 401:
      return 'Tu sesión no es válida o expiró.';
    case 403:
      return 'No tienes permiso para realizar esta acción.';
    case 404:
      return 'No encontramos lo que buscabas.';
    case 409:
      return 'La acción no es válida para el estado actual.';
    // TI2 limita el inicio de sesión a 5 intentos cada 15 minutos por IP.
    case 429:
      return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
    case 500:
      return 'El servidor tuvo un problema. Intenta más tarde.';
    // TI2 responde 503 cuando bloquea temporalmente los cambios (kill switch).
    case 503:
      return 'El servicio no está disponible por el momento. Intenta más tarde.';
    default:
      return `La petición falló con el código ${status}.`;
  }
}

export async function leerCuerpo(respuesta) {
  const texto = await respuesta.text();

  if (!texto) return null;

  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

// Parte reutilizable del cliente: exige HTTPS (RNF3), aplica el timeout y
// convierte las fallas de red en ApiError. La usan request() y los servicios
// que hablan con terceros (Cloudinary), que no deben llevar el token de la app.
export async function fetchSeguro(url, init = {}, timeout = TIMEOUT_MS) {
  if (!esDireccionSegura(url)) {
    throw new ApiError({
      mensaje: 'La dirección no usa HTTPS.',
      tipo: 'no_seguro',
    });
  }

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), timeout);

  const registrar = typeof __DEV__ !== 'undefined' && __DEV__;
  const inicio = Date.now();
  const etiqueta = registrar ? `[HTTP] ${init.method ?? 'GET'} ${url.split(/[?#]/)[0]}` : '';
  if (registrar) console.log(`${etiqueta} | enviando`);

  try {
    const respuesta = await fetch(url, { ...init, signal: controlador.signal });
    if (registrar) console.log(`${etiqueta} | HTTP ${respuesta.status} | ${Date.now() - inicio} ms`);
    return respuesta;
  } catch (error) {
    if (registrar) {
      const motivo = error.name === 'AbortError' ? 'tiempo agotado' : 'fallo de red';
      console.log(`${etiqueta} | ${motivo} | ${Date.now() - inicio} ms`);
    }
    if (error.name === 'AbortError') {
      throw new ApiError({
        mensaje: 'El servidor tardó demasiado en responder.',
        tipo: 'timeout',
      });
    }

    throw new ApiError({
      mensaje: 'No pudimos conectarnos. Revisa tu conexión a internet.',
      tipo: 'sin_conexion',
    });
  } finally {
    clearTimeout(temporizador);
  }
}

async function request(ruta, opciones = {}) {
  const {
    metodo = 'GET',
    cuerpo,
    params,
    sinSesion = false, // true en el login: no lleva token ni cierra sesión al fallar
    timeout = TIMEOUT_MS,
    reintento = false, // true en la repetición tras renovar el token: no renueva de nuevo
  } = opciones;

  const url = construirUrl(ruta, params);

  if (!esDireccionSegura(url)) {
    throw new ApiError({
      mensaje:
        'La dirección de la API no usa HTTPS. Revisa EXPO_PUBLIC_API_URL_MOCK o EXPO_PUBLIC_API_URL_TI2.',
      tipo: 'no_seguro',
    });
  }

  const headers = { Accept: 'application/json', 'X-Client-Type': TIPO_CLIENTE };

  if (!sinSesion) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';

  const respuesta = await fetchSeguro(
    url,
    {
      method: metodo,
      headers,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    },
    timeout
  );

  const datos = await leerCuerpo(respuesta);

  if (!respuesta.ok) {
    if (respuesta.status === 401 && !sinSesion) {
      if (!reintento && (await renovarToken())) {
        return request(ruta, { ...opciones, reintento: true });
      }

      if (alPerderSesion) await alPerderSesion();
    }

    throw new ApiError({
      mensaje: datos?.mensaje ?? mensajePorEstado(respuesta.status),
      status: respuesta.status,
      tipo: 'http',
    });
  }

  return datos;
}

export function get(ruta, opciones) {
  return request(ruta, { ...opciones, metodo: 'GET' });
}

export function post(ruta, cuerpo, opciones) {
  return request(ruta, { ...opciones, metodo: 'POST', cuerpo });
}

// Cambios parciales del ciclo de vida (contrato v1.3.0): estado, clasificación
// y marcar notificaciones como leídas.
export function patch(ruta, cuerpo, opciones) {
  return request(ruta, { ...opciones, metodo: 'PATCH', cuerpo });
}

// Bajas sin cuerpo (contrato v1.3.0): dar de baja el dispositivo al cerrar sesión.
// Se llama del y no delete porque delete es palabra reservada de JavaScript.
export function del(ruta, opciones) {
  return request(ruta, { ...opciones, metodo: 'DELETE' });
}