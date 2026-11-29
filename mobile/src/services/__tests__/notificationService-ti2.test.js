import { del, get, patch, post } from '../../api/client';
import { tokenExpo } from '../fixtures/notificaciones';
import {
  NOTIFICACIONES_DISPONIBLES,
  darDeBajaDispositivo,
  listarNotificaciones,
  marcarNotificacionLeida,
  obtenerDispositivoActual,
  registrarDispositivo,
} from '../notificationService';

// Destino ti2 sin microservicio de notificaciones (acuerdo con TI2: siguen en
// el mock). El servicio no debe llamar a la API.
jest.mock('../../api/config', () => ({
  ...jest.requireActual('../../api/config'),
  API_NOTIFICACIONES_DISPONIBLES: false,
}));

jest.mock('../../storage/secureStorage', () => ({ getToken: jest.fn(async () => null) }));

jest.mock('../../api/client', () => ({
  ...jest.requireActual('../../api/client'),
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  del: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('notificationService con destino ti2 (sin notificaciones)', () => {
  it('informa que las notificaciones no están disponibles', () => {
    expect(NOTIFICACIONES_DISPONIBLES).toBe(false);
  });

  it('listarNotificaciones devuelve una lista vacía sin llamar a la API', async () => {
    await expect(listarNotificaciones({ leida: false })).resolves.toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it('marcarNotificacionLeida no llama a la API, pero sigue validando el id', async () => {
    await expect(marcarNotificacionLeida('n-1')).resolves.toBeNull();
    await expect(marcarNotificacionLeida('')).rejects.toMatchObject({ tipo: 'datos' });
    expect(patch).not.toHaveBeenCalled();
  });

  it('registrarDispositivo omite el registro y no deja dispositivo para la baja', async () => {
    await expect(registrarDispositivo(tokenExpo, 'android')).resolves.toBeNull();
    expect(post).not.toHaveBeenCalled();
    expect(obtenerDispositivoActual()).toBeNull();

    await expect(darDeBajaDispositivo()).resolves.toBe(true);
    expect(del).not.toHaveBeenCalled();
  });
});