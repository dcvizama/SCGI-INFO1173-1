import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AuthProvider, useAuth } from '../AuthContext';
import { renovarToken } from '../../api/client';
import { iniciarSesion, obtenerUsuarioActual } from '../../services/authService';
import { deleteToken, getToken, saveRefreshToken } from '../../storage/secureStorage';

// Sesión con TI2: guarda el refreshToken al iniciar sesión y lo usa para
// recuperar la sesión cuando el token venció con la app cerrada.

jest.mock('../../storage/secureStorage', () => ({
  getToken: jest.fn(),
  saveToken: jest.fn(),
  saveRefreshToken: jest.fn(),
  deleteToken: jest.fn(),
}));

jest.mock('../../services/authService', () => ({
  iniciarSesion: jest.fn(),
  obtenerUsuarioActual: jest.fn(),
}));

jest.mock('../../services/notificationService', () => ({
  darDeBajaDispositivo: jest.fn(),
}));

jest.mock('../../api/client', () => ({
  setOnUnauthorized: jest.fn(),
  renovarToken: jest.fn(),
}));

const TOKEN_VIGENTE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI4NGIzN2NmNS1lMTQ5LTU0NjgtOTE4OS0xYWMyYmNjZWNmYzMiLCJub21icmUiOiJBbmEiLCJhcGVsbGlkbyI6IlJlcG9ydGFudGUiLCJjb3JyZW8iOiJyZXBvcnRhbnRlQHVjdC5jbCIsInJvbCI6IlJlcG9ydGFudGUiLCJleHAiOjE4OTM0NTYwMDB9.mock-signature-no-verificada';

const TOKEN_EXPIRADO =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI4MDBhNDc1OC1kNTE1LTVjNTMtOTQzYy01ODEyNDkxYmI1ODgiLCJub21icmUiOiJCcnVubyIsImFwZWxsaWRvIjoiU290byIsImNvcnJlbyI6InN1cGVydmlzb3JAdWN0LmNsIiwicm9sIjoiU3VwZXJ2aXNvciIsImV4cCI6MTcwMDAwMDAwMH0.mock-signature-no-verificada';

const USUARIO_TECNICO = {
  id_usuario: '5b2f1c3d-7e4a-4b6c-8d9e-0f1a2b3c4d5e',
  nombre: 'Marta',
  apellido: 'Silva',
  correo: 'marta.silva@uct.cl',
  rol: { id_rol: 3, nombre_rol: 'TECNICO' },
};

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;

async function montarSesion() {
  const { result } = await renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  return result;
}

describe('AuthContext con renovación de token', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getToken.mockResolvedValue(null);
    renovarToken.mockResolvedValue(null);
  });

  it('guarda el refreshToken cuando el login lo entrega (TI2)', async () => {
    iniciarSesion.mockResolvedValue({
      token: TOKEN_VIGENTE,
      refreshToken: 'refresh-de-prueba',
      usuario: USUARIO_TECNICO,
    });

    const result = await montarSesion();

    await act(async () => {
      await result.current.signIn('marta.silva@uct.cl', 'Secreta123');
    });

    expect(saveRefreshToken).toHaveBeenCalledWith('refresh-de-prueba');
  });

  it('no guarda refreshToken cuando el login no lo trae (mock)', async () => {
    iniciarSesion.mockResolvedValue({ token: TOKEN_VIGENTE, usuario: USUARIO_TECNICO });

    const result = await montarSesion();

    await act(async () => {
      await result.current.signIn('marta.silva@uct.cl', 'Secreta123');
    });

    expect(saveRefreshToken).not.toHaveBeenCalled();
  });

  it('recupera la sesión con un token renovado si el guardado venció', async () => {
    getToken.mockResolvedValue(TOKEN_EXPIRADO);
    renovarToken.mockResolvedValue(TOKEN_VIGENTE);
    obtenerUsuarioActual.mockResolvedValue(USUARIO_TECNICO);

    const result = await montarSesion();

    expect(renovarToken).toHaveBeenCalledTimes(1);
    expect(result.current.token).toBe(TOKEN_VIGENTE);
    expect(result.current.user.rol.nombre_rol).toBe('TECNICO');
    expect(deleteToken).not.toHaveBeenCalled();
  });

  it('descarta la sesión si el token venció y no se pudo renovar', async () => {
    getToken.mockResolvedValue(TOKEN_EXPIRADO);

    const result = await montarSesion();

    expect(result.current.token).toBeNull();
    expect(deleteToken).toHaveBeenCalledTimes(1);
    expect(obtenerUsuarioActual).not.toHaveBeenCalled();
  });

  it('no renueva si el token guardado sigue vigente', async () => {
    getToken.mockResolvedValue(TOKEN_VIGENTE);
    obtenerUsuarioActual.mockResolvedValue(USUARIO_TECNICO);

    await montarSesion();

    expect(renovarToken).not.toHaveBeenCalled();
  });
});