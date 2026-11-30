import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { renovarToken, setOnUnauthorized } from '../api/client';
import { iniciarSesion, obtenerUsuarioActual } from '../services/authService';
import { darDeBajaDispositivo } from '../services/notificationService';
import { deleteToken, getToken, saveRefreshToken, saveToken } from '../storage/secureStorage';
import { isTokenExpired } from '../utils/jwt';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const signOut = useCallback(async () => {
    await darDeBajaDispositivo();
    await deleteToken();
    setToken(null);
    setUser(null);
  }, []);

  // Cualquier 401 en ruta protegida cierra la sesión (RNF4).
  // El 401 del login no lo dispara: ahí significa contraseña incorrecta.
  useEffect(() => {
    setOnUnauthorized(signOut);
  }, [signOut]);

  useEffect(() => {
    async function restaurarSesion() {
      try {
        let vigente = await getToken();

        if (!vigente) return;

        // El token de TI2 dura 15 minutos: si venció mientras la app estaba
        // cerrada, se intenta renovar con el refreshToken antes de descartarlo.
        if (isTokenExpired(vigente)) {
          vigente = await renovarToken();

          if (!vigente) {
            await deleteToken();
            return;
          }
        }

        const usuario = await obtenerUsuarioActual();

        setToken(vigente);
        setUser(usuario);
      } catch (error) {
        // Sin red no sabemos si el token sigue valiendo: se conserva para
        // restaurar la sesión en el próximo arranque, en vez de borrarlo.
        if (error?.tipo === 'sin_conexion' || error?.tipo === 'timeout') return;

        await deleteToken();
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }

    restaurarSesion();
  }, []);

  const signIn = useCallback(async (correo, contrasena) => {
    const sesion = await iniciarSesion(correo, contrasena);

    await saveToken(sesion.token);
    // Solo TI2 entrega refreshToken (con la cabecera X-Client-Type: mobile).
    if (sesion.refreshToken) await saveRefreshToken(sesion.refreshToken);
    setToken(sesion.token);
    setUser(sesion.usuario);
    return sesion.usuario;
  }, []);

  const value = useMemo(
    () => ({ user, token, isLoading, signIn, signOut }),
    [user, token, isLoading, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth debe usarse dentro de un AuthProvider');
  }

  return context;
}