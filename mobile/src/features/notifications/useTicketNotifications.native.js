import { registrarEvento } from './registroNotificaciones';
import { useEffect } from 'react';
import { Alert, Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useAbrirSeguimiento } from '../../navigation/useAbrirSeguimiento';
import {
  leerCargaPush,
  marcarNotificacionLeida,
  registrarDispositivo,
} from '../../services/notificationService';

export default function useTicketNotifications(habilitado, rol) {
  const abrir = useAbrirSeguimiento();
  useEffect(() => {
    if (!habilitado) return;
    const push = require('expo-notifications');
    let activo = true;
    const vistos = new Set();
    function pulsar(respuesta) {
      const carga = leerCargaPush(respuesta);
      if (!activo || !carga?.id_incidencia || vistos.has(carga.id_notificacion)) return;
      if (abrir(carga.id_incidencia)) {
        registrarEvento(rol, `Push abierta: ${carga.tipo}; seguimiento abierto`);
        vistos.add(carga.id_notificacion);
        push.clearLastNotificationResponse();
        marcarNotificacionLeida(carga.id_notificacion).then(
          () => registrarEvento(rol, 'Push marcada como leída'),
          error => registrarEvento(rol, 'Fallo al marcar la push como leída', error)
        );
      }
    }
    const recepcion = push.addNotificationReceivedListener((aviso) => {
      const carga = leerCargaPush(aviso);
      if (carga) {
        registrarEvento(rol, `Push recibida en primer plano: ${carga.tipo}`);
        Alert.alert(
          aviso.request.content.title || 'Notificación SCGI',
          aviso.request.content.body || '',
          [
            { text: 'Cerrar' },
            { text: 'Ver ticket', onPress: () => pulsar({ notification: aviso }) },
          ]
        );
      }
    });
    const pulsacion = push.addNotificationResponseReceivedListener(pulsar);
    pulsar(push.getLastNotificationResponse());
    async function registrar() {
      // Expo Go no recibe notificaciones remotas (SDK 53+): registrar el
      // dispositivo siempre falla ahí. Se omite; en un build real sí se registra.
      if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
        registrarEvento(rol, 'Expo Go: se omite el registro para push remota');
        return;
      }
      if (Platform.OS === 'android') {
        await push.setNotificationChannelAsync('default', {
          name: 'Incidencias',
          importance: push.AndroidImportance.HIGH,
        });
      }
      let permiso = await push.getPermissionsAsync();
      if (!permiso.granted && permiso.canAskAgain && activo)
        permiso = await push.requestPermissionsAsync();
      if (!activo) return;
      if (!permiso.granted) {
        registrarEvento(rol, 'Permiso de notificaciones no concedido');
        return;
      }
      const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
      const token = await push.getExpoPushTokenAsync({ projectId });
      if (activo) {
        await registrarDispositivo(token.data);
        registrarEvento(rol, 'Dispositivo registrado para push');
      }
    }
    // En un APK sin Firebase (FCM) configurado, Android no entrega token de push
    // y esto falla en cada inicio. No se avisa con un Alert: la app sigue
    // funcionando y los avisos llegan igual a la pestaña Notificaciones.
    registrar().catch((error) => {
      registrarEvento(rol, 'Fallo al registrar el dispositivo para push', error);
    });
    return () => {
      activo = false;
      recepcion.remove();
      pulsacion.remove();
    };
  }, [habilitado, abrir, rol]);
}
