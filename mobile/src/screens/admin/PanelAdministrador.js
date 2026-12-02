import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { patch, post } from '../../api/client';
import qrcode from '../../vendor/qrcode';
import Administracion from './Administracion';

const camposActivo = { nombre: 'Nombre del activo', ubicacion: 'Ubicación', modelo: 'Modelo (opcional)', numeroSerie: 'Número de serie (opcional)' };
const camposCuenta = { rut_o_id: 'RUT o identificador', nombre: 'Nombre', apellido: 'Apellido', email: 'Correo institucional', password: 'Contraseña' };
const roles = ['REPORTANTE', 'TECNICO', 'SUPERVISOR', 'ADMINISTRADOR'];
const categorias = ['AUDIOVISUAL', 'COMPUTO', 'REDES', 'ELECTRICO', 'MOBILIARIO', 'OTRO'];
const estados = ['OPERATIVO', 'EN_MANTENIMIENTO', 'EN_REVISION', 'DADO_DE_BAJA'];
const vistas = ['inicio', 'usuarios', 'crear', 'inventario', 'perfil'];

function nuevoCodigo() {
  const letra = () => String.fromCharCode(65 + Math.floor(Math.random() * 26));
  return 'UCT-' + letra() + letra() + letra() + '-' + String(Math.floor(Math.random() * 10000)).padStart(4, '0');
}

function Etiqueta({ codigo }) {
  const qr = qrcode(0, 'M');
  qr.addData(codigo, 'Alphanumeric');
  qr.make();
  const indices = Array.from({ length: qr.getModuleCount() }, (_, i) => i);
  return <View accessible accessibilityLabel={'QR del activo ' + codigo} style={s.qr}>
    {indices.map(y => <View key={y} style={s.fila}>{indices.map(x =>
      <View key={x} style={{ width: 6, height: 6, backgroundColor: qr.isDark(y, x) ? 'black' : 'white' }} />
    )}</View>)}
  </View>;
}

function Boton({ titulo, accion, bloqueado, secundario }) {
  return <Pressable accessibilityRole="button" disabled={bloqueado} onPress={accion}
    style={[s.boton, secundario && s.secundario, bloqueado && s.inactivo]}>
    <Text style={s.botonTexto}>{titulo}</Text>
  </Pressable>;
}

function Opciones({ titulo, opciones, valor, elegir, bloqueado }) {
  return <View>
    <Text style={s.etiqueta}>{titulo}</Text>
    <View style={s.opciones}>
      {opciones.map(opcion => <Pressable key={opcion} accessibilityRole="radio"
        accessibilityState={{ checked: opcion === valor }} disabled={bloqueado}
        onPress={() => elegir(opcion)} style={[s.opcion, opcion === valor && s.seleccion]}>
        <Text>{opcion}</Text>
      </Pressable>)}
    </View>
  </View>;
}

export default function PanelAdministrador({ user, signOut }) {
  const [vista, setVista] = useState('inicio');
  const [origen, setOrigen] = useState('inicio');
  const [datos, setDatos] = useState({});
  const [rol, setRol] = useState('REPORTANTE');
  const [idCuenta, setIdCuenta] = useState(null);
  const [idActivo, setIdActivo] = useState(null);
  const [cuenta, setCuenta] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const enviando = useRef(false);
  const activo = vista === 'activo';
  const campos = activo ? camposActivo : camposCuenta;

  function abrir(destino) {
    setOrigen(vista);
    setDatos(destino === 'activo' ? { categoria: 'OTRO', estado: 'OPERATIVO' } : {});
    setRol('REPORTANTE');
    setIdCuenta(null);
    setIdActivo(null);
    setCuenta(null);
    setAviso('');
    setCodigo(destino === 'activo' ? nuevoCodigo() : '');
    setVista(destino);
  }

  function editar(item, id) {
    abrir('activo');
    setIdActivo(id);
    setCodigo(item.codigoQr ?? item.codigo_qr ?? '');
    setDatos({
      nombre: item.nombre, ubicacion: item.ubicacion, modelo: item.modelo,
      numeroSerie: item.numeroSerie ?? item.numero_serie,
      categoria: item.categoria ?? 'OTRO', estado: item.estado ?? 'OPERATIVO',
    });
  }

  function gestionar(item) {
    abrir('gestionar');
    setCuenta(item);
    setRol(item.rol);
  }

  async function guardar(reactivar = false) {
    if (enviando.current) return;
    const cuerpo = Object.fromEntries(Object.keys(campos).map(k =>
      [k, k === 'password' ? datos[k] : (datos[k] || '').trim()]));
    if ((activo && (!cuerpo.nombre || !cuerpo.ubicacion)) ||
        (vista === 'cuenta' && !idCuenta && Object.values(cuerpo).some(v => !v))) {
      setAviso('Completa todos los campos.');
      return;
    }
    if (vista === 'cuenta' && !idCuenta && (!/^[^\s@]+@(?:alu\.)?uct\.cl$/i.test(cuerpo.email) || cuerpo.password.length < 6)) {
      setAviso('Usa un correo @uct.cl o @alu.uct.cl y una contraseña de al menos 6 caracteres.');
      return;
    }
    enviando.current = true;
    setOcupado(true);
    setAviso('');
    let creada = idCuenta;
    try {
      if (activo) {
        const payload = { ...cuerpo, categoria: datos.categoria, estado: datos.estado,
          modelo: cuerpo.modelo || null, numeroSerie: cuerpo.numeroSerie || null };
        if (idActivo) {
          await patch('/activos/' + encodeURIComponent(idActivo), payload);
          setCodigo('');
          setAviso('Activo actualizado.');
          setVista('resultado');
          return;
        }
        const respuesta = await post('/activos', { ...payload, codigoQr: codigo });
        const confirmado = respuesta?.datos?.codigoQr ?? respuesta?.datos?.codigo_qr;
        if (confirmado !== codigo) {
          setVista('resultado');
          setCodigo('');
          setAviso('TI2 respondió sin confirmar el código enviado. Verifica el inventario antes de repetir el registro.');
          return;
        }
        setAviso('Activo registrado');
      } else if (cuenta) {
        const ruta = '/usuarios/' + encodeURIComponent(cuenta.id_usuario);
        if (reactivar) await patch(ruta + '/reactivar');
        else await patch(ruta + '/rol', { rol });
        setAviso(reactivar ? 'Cuenta reactivada.' : 'Rol actualizado a ' + rol + '.');
      } else {
        if (!creada) {
          const respuesta = await post('/autenticacion/registro', cuerpo);
          creada = respuesta?.usuario?.id_usuario;
          setDatos(prev => ({ ...prev, password: '' }));
          if (!creada) {
            setVista('resultado');
            setAviso('TI2 respondió sin identificador de usuario. Verifica la cuenta antes de repetir el registro.');
            return;
          }
          setIdCuenta(creada);
        }
        if (rol !== 'REPORTANTE') await patch('/usuarios/' + encodeURIComponent(creada) + '/rol', { rol });
        setAviso('Cuenta registrada con rol ' + rol + '.');
      }
      setVista('resultado');
    } catch (error) {
      if (activo && error.status === 409) {
        setAviso('El código ya existe. Verifica si corresponde al activo antes de generar otro.');
      } else {
        setAviso((creada ? 'Cuenta creada. Falta confirmar el rol. ' : '') + error.message);
      }
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }

  if (vistas.includes(vista)) return <SafeAreaView style={s.pantalla}>
    <Administracion vista={vista} navegar={setVista} abrir={abrir} editar={editar} gestionar={gestionar}
      user={user} cerrarSesion={() => Alert.alert('Cerrar sesión', '¿Quieres cerrar tu sesión?', [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Cerrar sesión', style: 'destructive', onPress: signOut },
      ])} />
  </SafeAreaView>;

  return <SafeAreaView style={s.pantalla}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.panel}>
    <Text style={s.titulo}>{({
      activo: idActivo ? 'Editar activo' : 'Registrar activo fijo', cuenta: 'Crear cuenta de usuario',
      gestionar: 'Gestionar cuenta', resultado: 'Resultado',
    })[vista]}</Text>
    {vista === 'resultado' ? <>
      <Text accessibilityLiveRegion="polite">{aviso}</Text>
      {!!codigo && <><Etiqueta codigo={codigo} /><Text selectable>{codigo}</Text></>}
      <Boton titulo="Volver" accion={() => setVista(origen)} />
    </> : <>
      {!!cuenta && <Text style={s.etiqueta}>{cuenta.nombre} {cuenta.apellido} · {cuenta.correo ?? cuenta.email}</Text>}
      {!cuenta && !idCuenta && Object.entries(campos).map(([k, label]) => <View key={k}>
        <Text style={s.etiqueta}>{label}</Text>
        <TextInput accessibilityLabel={label} style={s.campo} editable={!ocupado}
          value={datos[k] || ''} secureTextEntry={k === 'password'}
          keyboardType={k === 'email' ? 'email-address' : 'default'}
          autoCapitalize={['email','password'].includes(k) ? 'none' : 'sentences'}
          onChangeText={v => setDatos(prev => ({ ...prev, [k]: v }))} />
      </View>)}
      {activo ? <>
        <Opciones titulo="Categoría" opciones={categorias} valor={datos.categoria} bloqueado={ocupado}
          elegir={categoria => setDatos(prev => ({ ...prev, categoria }))} />
        <Opciones titulo="Estado" opciones={estados} valor={datos.estado} bloqueado={ocupado}
          elegir={estado => setDatos(prev => ({ ...prev, estado }))} />
        {!!codigo && <Text>Identificador QR · {codigo}</Text>}
        {!idActivo && <Boton secundario titulo="Generar otro identificador" bloqueado={ocupado} accion={() => setCodigo(nuevoCodigo())} />}
      </> : cuenta?.estado !== 'inactivo' && <Opciones titulo="Rol de la cuenta" opciones={roles}
        valor={rol} elegir={setRol} bloqueado={ocupado || !!idCuenta} />}
      {!!aviso && <Text accessibilityLiveRegion="polite">{aviso}</Text>}
      {cuenta?.estado === 'inactivo'
        ? <Boton titulo={ocupado ? 'Reactivando…' : 'Reactivar cuenta'} bloqueado={ocupado} accion={() => guardar(true)} />
        : <Boton titulo={ocupado ? 'Guardando…' : idCuenta ? 'Reintentar asignación de rol' : 'Guardar'}
          bloqueado={ocupado || (!!cuenta && rol === cuenta.rol)} accion={() => guardar()} />}
      <Boton secundario titulo="Volver" bloqueado={ocupado} accion={() => setVista(origen)} />
    </>}
  </ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#eef3f9' },
  panel: { padding: 20, gap: 14, flexGrow: 1 },
  titulo: { fontSize: 23, fontWeight: '700', color: '#172640' },
  etiqueta: { fontWeight: '600', color: '#172640' },
  boton: { padding: 14, backgroundColor: '#2254bd', borderRadius: 9, alignItems: 'center' },
  secundario: { backgroundColor: '#475569' },
  inactivo: { opacity: 0.5 },
  botonTexto: { fontWeight: '600', color: '#fff' },
  campo: { minHeight: 44, backgroundColor: '#fff', borderWidth: 1, borderColor: '#94a3b8', borderRadius: 8, marginTop: 4, padding: 10 },
  opciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  opcion: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#fff' },
  seleccion: { backgroundColor: '#d8e7ff' },
  qr: { alignSelf: 'flex-start', padding: 24, backgroundColor: 'white' },
  fila: { flexDirection: 'row' },
});
