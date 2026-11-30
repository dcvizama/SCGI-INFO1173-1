import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'scgi.session.token';

// TI2 entrega un refreshToken junto al token de acceso (dura 15 minutos).
// Con él la app pide un token nuevo sin volver a iniciar sesión.
// El mock no lo entrega, así que en modo mock esta clave queda vacía.
const REFRESH_TOKEN_KEY = 'scgi.session.refresh-token';

export async function saveToken(token) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function getToken() {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function saveRefreshToken(refreshToken) {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
}

export async function getRefreshToken() {
  try {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

// Al cerrar sesión se borran los dos: un refreshToken suelto permitiría
// recuperar la sesión de otra persona en el mismo teléfono.
export async function deleteToken() {
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Si no existe la clave, no hay nada que borrar
  }

  try {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    // Si no existe la clave, no hay nada que borrar
  }
}