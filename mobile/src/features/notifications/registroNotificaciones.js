export function registrarEvento(rol, mensaje, error) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return;
  const motivo = error?.status ? ` | HTTP ${error.status}` : error ? ` | ${error.tipo ?? 'error'}` : '';
  const escribir = error ? console.warn : console.log;
  escribir(`[Notificaciones][${rol ?? 'sin rol'}] ${mensaje}${motivo}`);
}
