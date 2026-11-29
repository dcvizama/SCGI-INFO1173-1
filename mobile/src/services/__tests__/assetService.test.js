import {
  buscarActivos,
  esUuid,
  historialDesdeIncidencias,
  limpiarCache,
  normalizarActivo,
  obtenerActivoPorCodigoQr,
  obtenerActivoPorId,
  obtenerHistorialFallas,
} from '../assetService';
import { get, ApiError } from '../../api/client';
import { activoComputador, activoImpresora, activoProyector } from '../fixtures/activos';
import { historialFallasProyector, historialFallasVacio } from '../fixtures/incidencias';

jest.mock('../../api/client', () => {
  const real = jest.requireActual('../../api/client');

  return {
    ApiError: real.ApiError,
    get: jest.fn(),
  };
});

// Activo como lo entrega la búsqueda de TI2: camelCase y textos.
const activoTi2 = {
  id: 'c9a1b2c3-4444-4d5e-8f6a-2d7b5a9c0e99',
  codigoQr: 'UCT-PRJ-01',
  nombre: 'Proyector laboratorio',
  categoria: 'AUDIOVISUAL',
  estado: 'OPERATIVO',
  ubicacion: 'Laboratorio 2',
  modelo: 'EB-X06',
  numeroSerie: 'PRJ-0001',
};

beforeEach(() => {
  jest.clearAllMocks();
  limpiarCache();
});

describe('assetService', () => {
  it('busca el activo con el codigo leido del QR', async () => {
    get.mockResolvedValue(activoProyector);

    const activo = await obtenerActivoPorCodigoQr('UCT-INF-1024');

    expect(get).toHaveBeenCalledWith('/activos/codigo-qr/UCT-INF-1024');
    expect(activo).toEqual(activoProyector);
  });

  it('no vuelve a consultar el servidor si el activo ya esta en la cache', async () => {
    get.mockResolvedValue(activoProyector);

    await obtenerActivoPorCodigoQr('UCT-INF-1024');
    const segundo = await obtenerActivoPorCodigoQr('UCT-INF-1024');

    expect(get).toHaveBeenCalledTimes(1);
    expect(segundo).toEqual(activoProyector);
  });

  it('vuelve a consultar el servidor despues de limpiar la cache', async () => {
    get.mockResolvedValue(activoProyector);

    await obtenerActivoPorCodigoQr('UCT-INF-1024');
    limpiarCache();
    await obtenerActivoPorCodigoQr('UCT-INF-1024');

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('avisa cuando el codigo no esta registrado', async () => {
    get.mockRejectedValue(
      new ApiError({ mensaje: 'No encontramos lo que buscabas.', status: 404, tipo: 'http' })
    );

    await expect(obtenerActivoPorCodigoQr('UCT-INF-9999')).rejects.toMatchObject({ status: 404 });
  });

  it('hace la busqueda manual con el texto y el limite', async () => {
    get.mockResolvedValue([activoProyector, activoComputador]);

    const resultados = await buscarActivos('sala 3');

    expect(get).toHaveBeenCalledWith('/activos', { params: { busqueda: 'sala 3', limite: 20 } });
    expect(resultados).toHaveLength(2);
  });

  it('deja en la cache los activos encontrados en la busqueda', async () => {
    get.mockResolvedValue([activoProyector]);

    await buscarActivos('proyector');
    const activo = await obtenerActivoPorId(activoProyector.id_activo);

    expect(get).toHaveBeenCalledTimes(1);
    expect(activo).toEqual(activoProyector);
  });

  it('lee la busqueda paginada de TI2 y completa los nombres del contrato', async () => {
    get.mockResolvedValue({ valido: true, totalItems: 1, currentPage: 1, datos: [activoTi2] });

    const [activo] = await buscarActivos('proyector');

    expect(activo).toMatchObject({
      id_activo: activoTi2.id,
      codigo_qr: 'UCT-PRJ-01',
      numero_serie: 'PRJ-0001',
      categoria: { nombre_categoria: 'AUDIOVISUAL' },
      estado: { nombre_estado: 'OPERATIVO' },
      ubicacion: { nombre_espacio: 'Laboratorio 2' },
    });
    expect(activo.codigoQr).toBe('UCT-PRJ-01');
  });

  it('deja en la cache los activos de TI2 con su codigo_qr', async () => {
    get.mockResolvedValue({ datos: [activoTi2] });

    await buscarActivos('proyector');
    const activo = await obtenerActivoPorCodigoQr('UCT-PRJ-01');

    expect(get).toHaveBeenCalledTimes(1);
    expect(activo.id_activo).toBe(activoTi2.id);
  });

  it('busca el activo por su id cuando no esta en la cache', async () => {
    get.mockResolvedValue(activoComputador);

    const activo = await obtenerActivoPorId(activoComputador.id_activo);

    expect(get).toHaveBeenCalledWith(`/activos/${activoComputador.id_activo}`);
    expect(activo).toEqual(activoComputador);
  });
});

describe('normalizarActivo', () => {
  it('deja igual un activo que ya viene con los nombres del contrato (mock)', () => {
    expect(normalizarActivo(activoProyector)).toEqual(activoProyector);
  });

  it('no falla si la API no devuelve un activo', () => {
    expect(normalizarActivo(null)).toBeNull();
  });
});

describe('esUuid (RNF7)', () => {
  it('acepta los identificadores con forma de UUID', () => {
    expect(esUuid(activoProyector.id_activo)).toBe(true);
    expect(esUuid(activoProyector.id_activo.toUpperCase())).toBe(true);
  });

  it('rechaza codigos QR, textos vacios y otros valores', () => {
    expect(esUuid(activoProyector.codigo_qr)).toBe(false);
    expect(esUuid('')).toBe(false);
    expect(esUuid(` ${activoProyector.id_activo}`)).toBe(false);
    expect(esUuid(null)).toBe(false);
    expect(esUuid(42)).toBe(false);
  });
});

describe('obtenerHistorialFallas (RF2, RF6)', () => {
  const RUTA = `/activos/${activoProyector.id_activo}/historial-fallas`;

  it('consulta el historial del activo por su UUID con el limite por defecto', async () => {
    get.mockResolvedValue(historialFallasProyector);

    const historial = await obtenerHistorialFallas(activoProyector.id_activo);

    expect(get).toHaveBeenCalledWith(RUTA, { params: { limite: 20 } });
    expect(historial).toEqual(historialFallasProyector);
  });

  it('entrega los totales y las fallas de la mas reciente a la mas antigua', async () => {
    get.mockResolvedValue(historialFallasProyector);

    const historial = await obtenerHistorialFallas(activoProyector.id_activo, 5);

    expect(get).toHaveBeenCalledWith(RUTA, { params: { limite: 5 } });
    expect(historial.total_fallas).toBe(2);
    expect(historial.fallas_abiertas).toBe(1);
    expect(historial.fallas[0].fecha_cierre).toBeNull();
    expect(historial.fallas[1].estado.es_final).toBe(true);
    expect(historial.fallas[0].fecha_creacion > historial.fallas[1].fecha_creacion).toBe(true);
  });

  it('devuelve fallas vacio para un activo que nunca ha fallado', async () => {
    get.mockResolvedValue(historialFallasVacio);

    const historial = await obtenerHistorialFallas(activoImpresora.id_activo);

    expect(historial.total_fallas).toBe(0);
    expect(historial.fallas).toEqual([]);
  });

  it('asegura un arreglo de fallas aunque la respuesta no lo traiga', async () => {
    get.mockResolvedValue({ id_activo: activoImpresora.id_activo, total_fallas: 0 });

    const historial = await obtenerHistorialFallas(activoImpresora.id_activo);

    expect(historial.fallas).toEqual([]);
  });

  it('rechaza un id que no es UUID, como el codigo QR, sin llamar a la API', async () => {
    await expect(obtenerHistorialFallas(activoProyector.codigo_qr)).rejects.toMatchObject({
      tipo: 'datos',
    });
    await expect(obtenerHistorialFallas(undefined)).rejects.toMatchObject({ tipo: 'datos' });
    expect(get).not.toHaveBeenCalled();
  });

  it('no usa la cache: cada consulta va al servidor', async () => {
    get.mockResolvedValue(historialFallasProyector);

    await obtenerHistorialFallas(activoProyector.id_activo);
    await obtenerHistorialFallas(activoProyector.id_activo);

    expect(get).toHaveBeenCalledTimes(2);
  });

  it('avisa cuando el activo no existe (404)', async () => {
    get.mockRejectedValue(
      new ApiError({ mensaje: 'No encontramos lo que buscabas.', status: 404, tipo: 'http' })
    );

    await expect(obtenerHistorialFallas(activoComputador.id_activo)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('historialDesdeIncidencias (acuerdo con TI2)', () => {
  const ID_ACTIVO = activoProyector.id_activo;

  // Incidencias como las entrega TI2: estado sin es_final y el cierre en la orden.
  const resuelta = {
    id_incidencia: 'inc-1',
    titulo: 'No enciende',
    prioridad: 'alta',
    estado: { id_estado: 3, nombre_estado: 'Resuelta' },
    fecha_creacion: '2026-11-20T10:00:00Z',
    orden_trabajo: { fecha_cierre: '2026-11-21T09:00:00Z' },
  };
  const reportada = {
    id_incidencia: 'inc-2',
    titulo: 'Imagen borrosa',
    prioridad: 'media',
    estado: { id_estado: 1, nombre_estado: 'Reportada' },
    fecha_creacion: '2026-11-28T15:00:00Z',
    orden_trabajo: null,
  };

  it('arma el historial desde GET /incidencias?id_activo= con la forma de la pantalla', async () => {
    get.mockResolvedValue([resuelta, reportada]);

    const historial = await historialDesdeIncidencias(ID_ACTIVO);

    expect(get).toHaveBeenCalledWith('/incidencias', {
      params: { id_activo: ID_ACTIVO, limite: 50 },
    });
    expect(historial.id_activo).toBe(ID_ACTIVO);
    expect(historial.total_fallas).toBe(2);
    expect(historial.fallas_abiertas).toBe(1);
    expect(historial.fallas.map((f) => f.id_incidencia)).toEqual(['inc-2', 'inc-1']);
    expect(historial.fallas[1].fecha_cierre).toBe('2026-11-21T09:00:00Z');
    expect(historial.fallas[0].fecha_cierre).toBeNull();
  });

  it('usa es_final cuando el backend lo informa', async () => {
    get.mockResolvedValue([
      { ...reportada, estado: { id_estado: 8, nombre_estado: 'Cerrada', es_final: true } },
      { ...resuelta, estado: { id_estado: 6, nombre_estado: 'Resuelta', es_final: false } },
    ]);

    const historial = await historialDesdeIncidencias(ID_ACTIVO);

    expect(historial.fallas_abiertas).toBe(1);
  });

  it('acepta la lista paginada y entrega solo las fallas del limite', async () => {
    get.mockResolvedValue({
      data: [resuelta, reportada, { ...reportada, id_incidencia: 'inc-3' }],
    });

    const historial = await historialDesdeIncidencias(ID_ACTIVO, 2);

    expect(historial.total_fallas).toBe(3);
    expect(historial.fallas).toHaveLength(2);
  });

  it('devuelve un historial vacio si el activo no tiene incidencias', async () => {
    get.mockResolvedValue([]);

    const historial = await historialDesdeIncidencias(ID_ACTIVO);

    expect(historial).toEqual({
      id_activo: ID_ACTIVO,
      total_fallas: 0,
      fallas_abiertas: 0,
      fallas: [],
    });
  });
});