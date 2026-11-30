import { get, post, setOnUnauthorized, ApiError } from '../client';
import {
  getRefreshToken,
  getToken,
  saveRefreshToken,
  saveToken,
} from '../../storage/secureStorage';

// Renovación del token de TI2: un 401 en ruta protegida canjea el
// refreshToken por un token nuevo y repite la petición una sola vez.

jest.mock('../../storage/secureStorage', () => ({
  getToken: jest.fn(),
  saveToken: jest.fn(),
  getRefreshToken: jest.fn(),
  saveRefreshToken: jest.fn(),
}));

function respuesta({ ok = true, status = 200, cuerpo = '' }) {
  return { ok, status, text: async () => cuerpo };
}

const NO_AUTORIZADO = respuesta({ ok: false, status: 401 });

let cerrarSesion;

beforeEach(() => {
  jest.clearAllMocks();
  cerrarSesion = jest.fn();
  setOnUnauthorized(cerrarSesion);
  getToken.mockResolvedValue('token-vencido');
  getRefreshToken.mockResolvedValue('refresh-de-prueba');
  global.fetch = jest.fn();
});

describe('renovación del token (TI2)', () => {
  it('canjea el refreshToken y repite la petición con el token nuevo', async () => {
    getToken.mockResolvedValueOnce('token-vencido').mockResolvedValueOnce('token-nuevo');
    global.fetch
      .mockResolvedValueOnce(NO_AUTORIZADO)
      .mockResolvedValueOnce(respuesta({ cuerpo: '{"accessToken":"token-nuevo"}' }))
      .mockResolvedValueOnce(respuesta({ cuerpo: '[{"id":1}]' }));

    await expect(get('/incidencias')).resolves.toEqual([{ id: 1 }]);

    expect(global.fetch).toHaveBeenCalledTimes(3);

    const [urlRenovar, opcionesRenovar] = global.fetch.mock.calls[1];
    expect(urlRenovar).toContain('/v1/autenticacion/renovar-token');
    expect(opcionesRenovar.method).toBe('POST');
    expect(JSON.parse(opcionesRenovar.body)).toEqual({ refreshToken: 'refresh-de-prueba' });
    expect(opcionesRenovar.headers.Authorization).toBeUndefined();
    expect(opcionesRenovar.headers['X-Client-Type']).toBe('mobile');

    expect(saveToken).toHaveBeenCalledWith('token-nuevo');
    const [, opcionesReintento] = global.fetch.mock.calls[2];
    expect(opcionesReintento.headers.Authorization).toBe('Bearer token-nuevo');
    expect(cerrarSesion).not.toHaveBeenCalled();
  });

  it('repite también las peticiones con cuerpo', async () => {
    global.fetch
      .mockResolvedValueOnce(NO_AUTORIZADO)
      .mockResolvedValueOnce(respuesta({ cuerpo: '{"accessToken":"token-nuevo"}' }))
      .mockResolvedValueOnce(respuesta({ status: 201, cuerpo: '{"id":"abc"}' }));

    await expect(post('/incidencias', { titulo: 'Proyector' })).resolves.toEqual({ id: 'abc' });

    const [, opcionesReintento] = global.fetch.mock.calls[2];
    expect(opcionesReintento.method).toBe('POST');
    expect(JSON.parse(opcionesReintento.body)).toEqual({ titulo: 'Proyector' });
  });

  it('guarda el refreshToken nuevo si TI2 lo rota', async () => {
    global.fetch
      .mockResolvedValueOnce(NO_AUTORIZADO)
      .mockResolvedValueOnce(
        respuesta({ cuerpo: '{"accessToken":"token-nuevo","refreshToken":"refresh-nuevo"}' })
      )
      .mockResolvedValueOnce(respuesta({ cuerpo: '[]' }));

    await get('/incidencias');

    expect(saveRefreshToken).toHaveBeenCalledWith('refresh-nuevo');
  });

  it('cierra la sesión sin llamar a TI2 cuando no hay refreshToken (mock)', async () => {
    getRefreshToken.mockResolvedValue(null);
    global.fetch.mockResolvedValue(NO_AUTORIZADO);

    await expect(get('/incidencias')).rejects.toBeInstanceOf(ApiError);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(cerrarSesion).toHaveBeenCalledTimes(1);
  });

  it('cierra la sesión cuando TI2 rechaza el refreshToken', async () => {
    global.fetch.mockResolvedValueOnce(NO_AUTORIZADO).mockResolvedValueOnce(NO_AUTORIZADO);

    await expect(get('/incidencias')).rejects.toMatchObject({ status: 401 });

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(saveToken).not.toHaveBeenCalled();
    expect(cerrarSesion).toHaveBeenCalledTimes(1);
  });

  it('no renueva dos veces: si la repetición vuelve a dar 401, cierra la sesión', async () => {
    global.fetch
      .mockResolvedValueOnce(NO_AUTORIZADO)
      .mockResolvedValueOnce(respuesta({ cuerpo: '{"accessToken":"token-nuevo"}' }))
      .mockResolvedValueOnce(NO_AUTORIZADO);

    await expect(get('/incidencias')).rejects.toMatchObject({ status: 401 });

    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(cerrarSesion).toHaveBeenCalledTimes(1);
  });

  it('varias peticiones con 401 a la vez comparten una sola renovación', async () => {
    global.fetch.mockImplementation(async (url, opciones) => {
      if (url.includes('/renovar-token')) {
        return respuesta({ cuerpo: '{"accessToken":"token-nuevo"}' });
      }
      return opciones.headers.Authorization === 'Bearer token-nuevo'
        ? respuesta({ cuerpo: '[]' })
        : NO_AUTORIZADO;
    });
    let tokenActual = 'token-vencido';
    getToken.mockImplementation(async () => tokenActual);
    saveToken.mockImplementation(async (token) => {
      tokenActual = token;
    });

    await Promise.all([get('/incidencias'), get('/activos'), get('/usuarios')]);

    const renovaciones = global.fetch.mock.calls.filter(([url]) => url.includes('/renovar-token'));
    expect(renovaciones).toHaveLength(1);
    expect(cerrarSesion).not.toHaveBeenCalled();
  });

  it('el login con 401 no intenta renovar', async () => {
    global.fetch.mockResolvedValue(NO_AUTORIZADO);

    await expect(
      post(
        '/autenticacion/inicio-sesion',
        { correo: 'a@uct.cl', contrasena: 'x' },
        { sinSesion: true }
      )
    ).rejects.toMatchObject({ status: 401 });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(getRefreshToken).not.toHaveBeenCalled();
    expect(cerrarSesion).not.toHaveBeenCalled();
  });
});