import SupervisionScreen from '../../screens/incident/SupervisionScreen';
import PanelAdministrador from '../../screens/admin/PanelAdministrador';
import PanelTecnico from '../../screens/technician/PanelTecnico';
import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { normalizarRol } from '../permissions';

export default function HomeScreen() {
  const { user, signOut } = useAuth();
  const rolGlobal = normalizarRol(user?.rol?.nombre_rol ?? user?.rol) ?? 'Invitado';

  if (rolGlobal === 'Tecnico') return <PanelTecnico />;

  if (rolGlobal === 'Administrador') return <PanelAdministrador user={user} signOut={signOut} />;

  // --- VISTA: PANEL SUPERVISOR ---
  if (rolGlobal === 'Supervisor') return <SupervisionScreen />;

  // --- VISTA: TÉCNICOS Y REPORTANTES ---
  return (
    <View style={styles.containerCentro}>
      <Text style={styles.titulo}>Bienvenido, {rolGlobal}</Text>
      <Text style={styles.texto}>
        Dirígete a la pestaña Escanear en el menú inferior para operar sobre los equipos.
      </Text>
      <TouchableOpacity
        style={[styles.boton, { backgroundColor: '#d32f2f', marginTop: 20, width: '100%' }]}
        onPress={signOut}
      >
        <Text style={styles.botonTexto}>CERRAR SESIÓN</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#f5f5f5',
    padding: 20,
    paddingTop: 50,
    alignItems: 'center',
  },
  containerCentro: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titulo: { fontSize: 22, fontWeight: 'bold', marginBottom: 25, color: '#000' },
  texto: { fontSize: 16, color: '#666', textAlign: 'center', marginBottom: 20 },
  seccion: {
    width: '100%',
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 10,
    marginBottom: 15,
    elevation: 2,
  },
  boton: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    borderRadius: 6,
    marginBottom: 10,
    alignItems: 'center',
  },
  botonTexto: { color: '#ffffff', fontSize: 13, fontWeight: 'bold' },
});
