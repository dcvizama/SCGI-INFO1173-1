import { ApiError, get } from '../api/client';

function filas(respuesta) {
  const lista = respuesta?.data ?? respuesta?.datos ?? respuesta?.ordenes ?? respuesta;
  if (!Array.isArray(lista)) {
    throw new ApiError({
      tipo: 'datos',
      mensaje: 'TI2 devolvió una lista de avisos con formato inesperado.',
    });
  }
  return lista;
}

function claveLectura(usuario, aviso) {
  if (!usuario)
    throw new ApiError({ tipo: 'datos', mensaje: 'Falta identificar al usuario de la sesión.' });
  return `scgi:ti2:avisos:${encodeURIComponent(usuario)}:${aviso}`;
}

function almacenamiento() {
  return require('@react-native-async-storage/async-storage').default;
}

export async function marcarAvisoTi2(usuario, aviso) {
  await almacenamiento().setItem(claveLectura(usuario, aviso.id_notificacion), '1');
  return { ...aviso, leida: true };
}

export async function listarAvisosTi2({ usuario, rol, puedeListarOrdenes }, filtros = {}) {
  const limite = filtros.limite ?? 10;
  const params = { limit: limite };
  let ordenes = [];
  let incidencias = [];
  if (rol === 'Tecnico') {
    try {
      ordenes = filas(await get('/ordenes-trabajo/mis-ordenes', { params }));
    } catch (error) {
      if (error.status !== 404 || !usuario) throw error;
      ordenes = filas(
        await get('/ordenes-trabajo/tecnico/' + encodeURIComponent(usuario), { params })
      );
    }
  } else {
    incidencias = filas(await get('/incidencias', { params }));
    if (puedeListarOrdenes) {
      try {
        ordenes = filas(await get('/ordenes-trabajo', { params }));
      } catch (error) {
        if (error.status !== 403) throw error;
      }
    }
  }

  const avisos = new Map();
  for (const orden of ordenes) {
    const id = orden.id_incidencia ?? orden.incidencia?.id_incidencia;
    if (!orden.id_orden || !id) continue;
    const clave = 'orden-' + orden.id_orden;
    avisos.set(clave, {
      id_notificacion: clave,
      id_incidencia: id,
      tipo: 'incidencia_asignada',
      titulo:
        orden.incidencia?.titulo ??
        orden.incidencia_titulo ??
        orden.titulo ??
        'Orden de trabajo asignada',
      mensaje:
        rol === 'Tecnico'
          ? 'Te asignaron esta orden de trabajo.'
          : 'Se asignó una orden de trabajo.',
      fecha_creacion: orden.fecha_creacion,
    });
  }
  for (const incidencia of incidencias) {
    if (!incidencia.id_incidencia) continue;
    const clave = 'incidencia-' + incidencia.id_incidencia;
    avisos.set(clave, {
      id_notificacion: clave,
      id_incidencia: incidencia.id_incidencia,
      tipo: 'nueva_incidencia',
      titulo: incidencia.titulo ?? 'Nueva incidencia',
      mensaje: 'Se registró esta incidencia.',
      fecha_creacion: incidencia.fecha_creacion,
    });
  }
  const lista = Array.from(avisos.values()).sort(
    (a, b) => (Date.parse(b.fecha_creacion) || 0) - (Date.parse(a.fecha_creacion) || 0)
  );
  if (!lista.length) return [];
  const claves = lista.map((a) => claveLectura(usuario, a.id_notificacion));
  const lecturas = new Map(await almacenamiento().multiGet(claves));
  return lista
    .map((a, i) => ({ ...a, leida: lecturas.get(claves[i]) === '1' }))
    .filter((a) => filtros.leida == null || a.leida === filtros.leida)
    .slice(0, limite);
}
