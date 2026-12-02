import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { get } from '../../api/client';
import { API_GATEWAY_TI2_DISPONIBLE, usaTi2 } from '../../api/config';
import { extraerLista } from '../../api/listas';

const azul = '#1854de';
const navegacion = [
  ['inicio', 'Inicio', 'home-outline'],
  ['usuarios', 'Usuarios', 'people-outline'],
  ['crear', 'Crear', 'add'],
  ['inventario', 'Inventario', 'layers-outline'],
  ['perfil', 'Perfil', 'person-outline'],
];
const titulos = {
  inicio: 'Administración', usuarios: 'Usuarios y roles', crear: 'Crear',
  inventario: 'Inventario', perfil: 'Perfil',
};

function useConsulta(ruta, habilitada, params) {
  const [resultado, setResultado] = useState({});
  const [intento, setIntento] = useState(0);
  const consulta = JSON.stringify(params ?? {});

  useEffect(() => {
    if (!habilitada) return;
    let vigente = true;
    setResultado({ cargando: true });
    get(ruta, { params: JSON.parse(consulta) }).then(
      datos => { if (vigente) setResultado({ datos }); },
      error => { if (vigente) setResultado({ error: error.message || 'No se pudo consultar TI2.' }); }
    );
    return () => { vigente = false; };
  }, [ruta, habilitada, consulta, intento]);

  return { ...resultado, reintentar: () => setIntento(anterior => anterior + 1) };
}

function Accion({ titulo, icono, onPress, disabled }) {
  return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
    style={[s.accion, disabled && s.deshabilitado]}>
    <Ionicons name={icono} size={22} color={azul} />
    <Text style={s.accionTexto}>{titulo}</Text>
  </Pressable>;
}

function Estado({ consulta, vacio }) {
  if (consulta.cargando) return <Text accessibilityLiveRegion="polite" style={s.detalle}>Cargando…</Text>;
  if (consulta.error) return <View style={s.tarjeta}>
    <Text accessibilityLiveRegion="polite">{consulta.error}</Text>
    <Accion titulo="Reintentar" icono="refresh-outline" onPress={consulta.reintentar} />
  </View>;
  return vacio ? <Text style={s.detalle}>{vacio}</Text> : null;
}

function Inicio({ navegar }) {
  const usuarios = useConsulta('/usuarios', usaTi2('autenticacion'), { estado: 'activo', limit: 1 });
  const activos = useConsulta('/activos', usaTi2('activos'), { limit: 1 });
  const incidencias = useConsulta('/incidencias/resumen', usaTi2('incidencias'));
  const actividad = useConsulta('/auditoria', API_GATEWAY_TI2_DISPONIBLE, { limit: 5, includeHealth: false });
  const eventos = extraerLista(actividad.datos);
  const resumen = incidencias.datos;
  const tasa = resumen?.total > 0 && Number.isFinite(resumen.resueltas_totales)
    ? Math.round(100 * resumen.resueltas_totales / resumen.total) + '%' : undefined;
  const tarjetas = [
    ['Usuarios activos', usuarios.datos?.totalItems ?? usuarios.datos?.total, usuarios, '#e7f1ff', azul],
    ['Activos registrados', activos.datos?.totalItems ?? activos.datos?.total, activos, '#e5fbfc', '#087784'],
    ['Incidencias activas', resumen?.activas, incidencias, '#fff5e3', '#a45400'],
    ['Tasa de resolución', tasa, incidencias, '#e8f9ef', '#047857'],
  ];
  return <>
    <View style={s.metricas}>
      {tarjetas.map(([titulo, valor, consulta, fondo, color]) =>
        <View key={titulo} style={[s.metrica, { backgroundColor: fondo }]}>
          <Text style={[s.numero, { color }]}>{valor ?? '—'}</Text>
          <Text style={{ color }}>{titulo}</Text>
          {consulta.error && <Pressable accessibilityRole="button" onPress={consulta.reintentar}>
            <Text style={s.enlace}>Reintentar</Text>
          </Pressable>}
        </View>)}
    </View>
    <Text style={s.seccion}>Gestión rápida</Text>
    <View style={s.fila}>
      <Accion titulo="Usuarios y roles" icono="people-outline" onPress={() => navegar('usuarios')} />
      <Accion titulo="Inventario" icono="layers-outline" onPress={() => navegar('inventario')} />
    </View>
    <Text style={s.seccion}>Actividad reciente</Text>
    <Estado consulta={actividad} vacio={!API_GATEWAY_TI2_DISPONIBLE
      ? 'La auditoría requiere una conexión con el gateway de TI2.'
      : actividad.datos && !eventos.length && 'Sin actividad reciente.'} />
    {eventos.map(evento => <View key={evento.id_auditoria} style={s.evento}>
      <View style={s.punto} />
      <View style={s.flex}>
        <Text>{evento.metodo} {evento.ruta}</Text>
        <Text style={s.detalle}>{new Date(evento.timestamp).toLocaleString('es-CL')} · HTTP {evento.status_code}</Text>
      </View>
    </View>)}
  </>;
}

function Directorio({ inventario, abrir, editar, gestionar, user }) {
  const activo = usaTi2(inventario ? 'activos' : 'autenticacion');
  const [pagina, setPagina] = useState(1);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('');
  const consulta = useConsulta(inventario ? '/activos' : '/usuarios', activo, {
    page: pagina, limit: 15, ...(inventario ? { busqueda: filtro || undefined } : { estado: 'todos' }),
  });
  const estadisticas = useConsulta('/activos/estadisticas', inventario && activo);
  const inventarioTotal = estadisticas.datos?.datos;
  const filas = extraerLista(consulta.datos);
  const paginas = consulta.datos?.totalPages ?? consulta.datos?.totalPaginas ?? 1;
  const propioId = user?.id_usuario ?? user?.id;
  return <>
    {!!inventarioTotal && <View style={[s.fila, s.tarjeta]}>
      {[
        [Object.keys(inventarioTotal.porUbicacion ?? {}).length, 'Ubicaciones'],
        [inventarioTotal.totalActivos, 'Activos'],
        [inventarioTotal.porEstado?.operativos, 'Operativos'],
      ].map(([valor, etiqueta]) => <View key={etiqueta} style={s.indicador}>
        <Text style={s.enlace}>{valor ?? '—'}</Text>
        <Text style={s.detalle}>{etiqueta}</Text>
      </View>)}
    </View>}
    <Accion titulo={inventario ? 'Registrar activo fijo' : 'Crear cuenta de usuario'}
      icono="add-circle-outline" disabled={!activo} onPress={() => abrir(inventario ? 'activo' : 'cuenta')} />
    {!activo && <Text style={s.detalle}>Este servicio requiere una conexión con TI2.</Text>}
    {inventario && activo && <View style={s.fila}>
      <TextInput accessibilityLabel="Buscar activo" placeholder="Buscar activo o ubicación"
        returnKeyType="search" value={busqueda} style={[s.campo, s.flex]}
        onChangeText={setBusqueda} onSubmitEditing={() => { setPagina(1); setFiltro(busqueda.trim()); }} />
      <Pressable accessibilityRole="button" style={s.buscar} onPress={() => { setPagina(1); setFiltro(busqueda.trim()); }}>
        <Text style={s.enlace}>Buscar</Text>
      </Pressable>
    </View>}
    <Estado consulta={consulta} vacio={consulta.datos && !filas.length && 'Sin resultados.'} />
    {filas.map(item => {
      const id = inventario ? item.id_activo ?? item.id : item.id_usuario;
      const nombre = inventario ? item.nombre : [item.nombre, item.apellido].filter(Boolean).join(' ');
      return <View key={id ?? nombre} style={s.tarjeta}>
        <Text style={s.nombre}>{nombre}</Text>
        <Text style={s.detalle}>{inventario ? item.ubicacion : item.correo ?? item.email}</Text>
        <Text style={s.detalle}>{inventario
          ? [item.codigoQr ?? item.codigo_qr, item.estado].filter(Boolean).join(' · ')
          : [item.rol, item.estado].filter(Boolean).join(' · ')}</Text>
        {!!id && (inventario || id !== propioId) &&
          <Pressable accessibilityRole="button" style={s.buscar}
            onPress={() => inventario ? editar(item, id) : gestionar(item)}>
            <Text style={s.enlace}>{inventario ? 'Editar activo' : 'Gestionar cuenta'}</Text>
          </Pressable>}
      </View>;
    })}
    {(pagina > 1 || paginas > 1) && <View style={s.fila}>
      <Accion titulo="Anterior" icono="chevron-back" disabled={pagina <= 1 || consulta.cargando}
        onPress={() => setPagina(pagina - 1)} />
      <Accion titulo="Siguiente" icono="chevron-forward" disabled={pagina >= paginas || consulta.cargando}
        onPress={() => setPagina(pagina + 1)} />
    </View>}
  </>;
}

export default function Administracion({ vista, navegar, abrir, editar, gestionar, user, cerrarSesion }) {
  const iniciales = ((user?.nombre?.[0] ?? '') + (user?.apellido?.[0] ?? '')).toUpperCase() || 'A';
  const nombre = [user?.nombre, user?.apellido].filter(Boolean).join(' ');
  return <View style={s.pantalla}>
    <View style={s.cabecera}>
      <View style={s.flex}>
        <Text style={s.titulo}>{titulos[vista]}</Text>
        {vista === 'inicio' && <Text style={s.detalle}>{['Administrador', nombre].filter(Boolean).join(' · ')}</Text>}
      </View>
      {vista === 'inicio' && <Pressable accessibilityRole="button" accessibilityLabel="Abrir perfil"
        onPress={() => navegar('perfil')} style={s.avatar}><Text style={s.avatarTexto}>{iniciales}</Text></Pressable>}
    </View>
    <ScrollView contentContainerStyle={s.contenido} keyboardShouldPersistTaps="handled">
      {vista === 'inicio' && <Inicio navegar={navegar} />}
      {['inventario', 'usuarios'].includes(vista) && <Directorio key={vista}
        inventario={vista === 'inventario'} abrir={abrir} editar={editar} gestionar={gestionar} user={user} />}
      {vista === 'crear' && <>
        <Accion titulo="Registrar activo fijo" icono="layers-outline" disabled={!usaTi2('activos')} onPress={() => abrir('activo')} />
        <Accion titulo="Crear cuenta de usuario" icono="person-add-outline" disabled={!usaTi2('autenticacion')} onPress={() => abrir('cuenta')} />
        {(!usaTi2('activos') || !usaTi2('autenticacion')) && <Text style={s.detalle}>El registro requiere una conexión con TI2.</Text>}
      </>}
      {vista === 'perfil' && <>
        <View style={s.identidad}>
          <View style={s.avatarGrande}><Text style={s.avatarTexto}>{iniciales}</Text></View>
          <Text style={s.titulo}>{nombre || 'Administrador'}</Text>
          <Text style={s.detalle}>Administrador</Text>
        </View>
        <Text style={s.seccion}>Información de la cuenta</Text>
        <View style={s.tarjeta}>
          {!!user?.rut_o_id && <Text>RUT · {user.rut_o_id}</Text>}
          <Text>Correo · {user?.correo ?? user?.email ?? '—'}</Text>
          <Text>Rol · Administrador</Text>
        </View>
        <Accion titulo="Cerrar sesión" icono="log-out-outline" onPress={cerrarSesion} />
      </>}
    </ScrollView>
    <View style={s.navegacion}>
      {navegacion.map(([id, etiqueta, icono]) => <Pressable key={id} accessibilityRole="tab"
        accessibilityLabel={etiqueta} accessibilityState={{ selected: id === vista }}
        onPress={() => navegar(id)} style={s.tab}>
        <View style={id === 'crear' ? s.agregar : undefined}>
          <Ionicons name={icono} size={id === 'crear' ? 25 : 21}
            color={id === 'crear' ? '#fff' : id === vista ? azul : '#526079'} />
        </View>
        <Text style={[s.tabTexto, id === vista && s.enlace]}>{etiqueta}</Text>
      </Pressable>)}
    </View>
  </View>;
}

const s = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#eef3f9' },
  flex: { flex: 1 },
  cabecera: { flexDirection: 'row', alignItems: 'center', padding: 18, gap: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#dce5f1' },
  titulo: { color: '#12213b', fontWeight: '800', fontSize: 23 },
  detalle: { color: '#526079', fontSize: 13 },
  contenido: { padding: 16, gap: 12 },
  metricas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metrica: { flexGrow: 1, flexBasis: '47%', minHeight: 90, padding: 13, borderRadius: 13, gap: 4 },
  numero: { fontSize: 30, fontWeight: '800' },
  seccion: { fontWeight: '700', color: '#526079', fontSize: 14, marginTop: 6 },
  fila: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  indicador: { flex: 1, alignItems: 'center', gap: 4 },
  accion: { flexGrow: 1, flexBasis: 0, minHeight: 54, padding: 10, gap: 6, backgroundColor: '#fff', borderColor: '#dce5f1', borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  accionTexto: { fontSize: 13, textAlign: 'center', color: '#12213b', fontWeight: '700' },
  deshabilitado: { opacity: 0.5 },
  tarjeta: { padding: 14, borderColor: '#dce5f1', borderWidth: 1, borderRadius: 12, backgroundColor: '#fff', gap: 5 },
  nombre: { fontSize: 16, fontWeight: '700', color: '#12213b' },
  evento: { flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderColor: '#dce5f1' },
  punto: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#087784', marginTop: 6 },
  campo: { minHeight: 44, backgroundColor: '#fff', borderColor: '#dce5f1', borderWidth: 1, borderRadius: 9, paddingHorizontal: 10 },
  buscar: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 8, alignSelf: 'flex-start' },
  enlace: { color: azul, fontWeight: '700' },
  identidad: { alignItems: 'center', padding: 20, gap: 8, backgroundColor: '#fff', borderRadius: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffe6e7' },
  avatarGrande: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffe6e7' },
  avatarTexto: { fontSize: 18, fontWeight: '800', color: '#a9212a' },
  navegacion: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#dce5f1', paddingVertical: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48 },
  tabTexto: { fontSize: 11, color: '#526079' },
  agregar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: azul },
});
