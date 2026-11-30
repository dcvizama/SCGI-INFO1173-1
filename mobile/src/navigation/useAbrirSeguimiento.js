import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { RUTAS } from './routes';

// Abre el seguimiento de una incidencia desde la bandeja (o desde una
// notificación): la pantalla de destino carga su detalle e historial.
// Acepta la incidencia de la bandeja (se muestra mientras carga) o su id.
// Devuelve true si navegó.
export function useAbrirSeguimiento() {
  const navigation = useNavigation();

  return useCallback(
    (incidenciaOId) => {
      const idIncidencia =
        typeof incidenciaOId === 'string' ? incidenciaOId : incidenciaOId?.id_incidencia;

      if (!idIncidencia) return false;

      navigation.navigate(RUTAS.SEGUIMIENTO_INCIDENCIA, {
        idIncidencia,
        incidencia: typeof incidenciaOId === 'object' ? incidenciaOId : undefined,
      });

      return true;
    },
    [navigation]
  );
}
