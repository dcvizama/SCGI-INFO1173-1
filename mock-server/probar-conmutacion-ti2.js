// Prueba de conmutación al backend de TI2 (SCRUM-140, RF5, RF6, RNF2).
// Recorre las rutas que usa la app (contrato v1.3.0) contra el gateway de TI2 y
// muestra, ruta por ruta, si la respuesta calza con lo que la app espera.
// No se detiene en la primera diferencia: el objetivo es el informe completo.
//
// Uso (PowerShell). Las claves se pasan por variables de entorno para no
// guardarlas en el repositorio:
//   $env:TI2_CLAVE_REPORTANTE = "..."
//   $env:TI2_CLAVE_SUPERVISOR = "..."
//   $env:TI2_CLAVE_TECNICO = "..."
//   node probar-conmutacion-ti2.js https://inframanager-api.inf.uct.cl/api
//
// Crea una incidencia de prueba en TI2, le adjunta una evidencia, la asigna al
// técnico de prueba y la pasa a Resuelta.

const RAIZ = (process.argv[2] || 'https://inframanager-api.inf.uct.cl/api').replace(/\/+$/, '');
const BASE = `${RAIZ}/v1`;

const USUARIOS = {
  reportante: { correo: 'prueba.reportante@uct.cl', clave: process.env.TI2_CLAVE_REPORTANTE },
  supervisor: { correo: 'prueba.supervisor@uct.cl', clave: process.env.TI2_CLAVE_SUPERVISOR },
  tecnico: { correo: 'prueba.tecnico@uct.cl', clave: process.env.TI2_CLAVE_TECNICO },
};

const URL_EVIDENCIA =
  'https://res.cloudinary.com/l75ago2l/image/upload/v1793412343/scgi_incidencias/czptumgwsacmqlr5vtfm.png';

// Los 8 estados del contrato v1.3.0 (Sistematización del proyecto, actividad 6).
const ESTADOS_APP = [
  'Pendiente de revision',
  'Clasificada',
  'Asignada',
  'En diagnostico',
  'En reparacion',
  'Resuelta',
  'Verificada',
  'Cerrada',
];

const resultados = [];

function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

async function pedir(metodo, ruta, { token, cuerpo, cabeceras } = {}) {
  const inicio = performance.now();

  try {
    const respuesta = await fetch(`${BASE}${ruta}`, {
      method: metodo,
      headers: {
        Accept: 'application/json',
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...cabeceras,
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const texto = await respuesta.text();
    let datos = null;

    try {
      datos = texto ? JSON.parse(texto) : null;
    } catch {
      datos = { noJson: texto.slice(0, 120) };
    }

    return { status: respuesta.status, datos, ms: Math.round(performance.now() - inicio) };
  } catch (error) {
    return { status: 0, datos: { error: error.message }, ms: Math.round(performance.now() - inicio) };
  }
}

// resultado: 'OK' (calza con la app), 'DIFERENCIA' (responde, pero distinto) o
// 'NO EXISTE' (404 o sin respuesta).
function anotar(paso, ruta, respuesta, calza, detalle = '') {
  let resultado = 'DIFERENCIA';
  if (calza) resultado = 'OK';
  else if (respuesta.status === 404 || respuesta.status === 0) resultado = 'NO EXISTE';

  resultados.push({ paso, ruta, status: respuesta.status, ms: respuesta.ms, resultado, detalle });
}

// Lista de una respuesta: la app espera un arreglo; TI2 a veces pagina ({ datos }).
function lista(datos) {
  if (Array.isArray(datos)) return datos;
  return datos?.datos ?? datos?.data ?? [];
}

function formaDe(datos) {
  if (Array.isArray(datos)) return 'arreglo';
  if (datos && typeof datos === 'object') return `objeto con ${Object.keys(datos).join(', ')}`;
  return String(datos);
}

function mensajeDe(respuesta) {
  const d = respuesta.datos ?? {};
  return d.mensaje || d.message || d.error || (d.noJson ? `respuesta no JSON: ${d.noJson}` : '');
}

async function iniciarSesion(rol) {
  const { correo, clave } = USUARIOS[rol];
  const respuesta = await pedir('POST', '/autenticacion/inicio-sesion', {
    cuerpo: { correo, contrasena: clave },
    cabeceras: { 'X-Client-Type': 'mobile' },
  });
  const { token, refreshToken, usuario } = respuesta.datos ?? {};
  const calza = respuesta.status === 200 && Boolean(token) && Boolean(usuario?.rol?.nombre_rol);

  anotar(
    `Login ${rol}`,
    'POST /autenticacion/inicio-sesion',
    respuesta,
    calza,
    calza
      ? `rol ${usuario.rol.nombre_rol}; refreshToken ${refreshToken ? 'sí' : 'no'} viene en el cuerpo`
      : mensajeDe(respuesta)
  );

  return { token, refreshToken, usuario };
}

async function principal() {
  console.log(`Probando la conmutación contra ${BASE}\n`);

  const faltan = Object.entries(USUARIOS).filter(([, u]) => !u.clave);
  if (faltan.length) {
    console.error(`Faltan las claves de: ${faltan.map(([rol]) => rol).join(', ')}.`);
    console.error('Defínelas con $env:TI2_CLAVE_<ROL> = "..." antes de ejecutar.');
    process.exit(1);
  }

  // 1. Autenticación (RF1, RNF4)
  const reportante = await iniciarSesion('reportante');
  const supervisor = await iniciarSesion('supervisor');
  const tecnico = await iniciarSesion('tecnico');

  if (!reportante.token || !supervisor.token || !tecnico.token) {
    console.log('\nSin sesión no se pueden probar las demás rutas.');
    return imprimir();
  }

  const actual = await pedir('GET', '/autenticacion/usuario-actual', { token: reportante.token });
  anotar(
    'Usuario actual',
    'GET /autenticacion/usuario-actual',
    actual,
    actual.status === 200 && Boolean(actual.datos?.rol?.nombre_rol),
    mensajeDe(actual)
  );

  if (reportante.refreshToken) {
    const renovado = await pedir('POST', '/auth/refresh', {
      cuerpo: { refreshToken: reportante.refreshToken },
    });
    anotar(
      'Renovar token (móvil)',
      'POST /auth/refresh',
      renovado,
      renovado.status === 200 && Boolean(renovado.datos?.accessToken),
      'la app aún no renueva el token: mejora futura'
    );
  }

  // 2. Catálogos
  const estados = await pedir('GET', '/estados-incidencia', { token: reportante.token });
  const listaEstados = Array.isArray(estados.datos) ? estados.datos : [];
  const nombresTi2 = listaEstados.map((e) => `${e.id_estado} ${e.nombre_estado}`);
  const comunes = listaEstados.filter((e) =>
    ESTADOS_APP.some((n) => normalizar(n) === normalizar(e.nombre_estado))
  );
  anotar(
    'Estados de incidencia',
    'GET /estados-incidencia',
    estados,
    listaEstados.length === ESTADOS_APP.length && comunes.length === ESTADOS_APP.length,
    `TI2: ${nombresTi2.join(', ') || mensajeDe(estados)}`
  );

  const tipos = await pedir('GET', '/tipos-evidencia', { token: reportante.token });
  const listaTipos = lista(tipos.datos);
  const foto = listaTipos.find((t) => /^(foto|imagen)/.test(normalizar(t.nombre_tipo)));
  anotar(
    'Tipo de evidencia para fotos',
    'GET /tipos-evidencia',
    tipos,
    foto?.id_tipo_evidencia === 1,
    `${listaTipos.map((t) => `${t.id_tipo_evidencia} ${t.nombre_tipo}`).join(', ') || mensajeDe(tipos)} (la app usa 1)`
  );

  // 3. Activos (RF2)
  const busqueda = await pedir('GET', '/activos?busqueda=a&limite=5', { token: reportante.token });
  const activos = lista(busqueda.datos);
  const primero = activos[0];
  const camposApp = Boolean(primero?.id_activo && primero?.codigo_qr);
  anotar(
    'Buscar activos',
    'GET /activos?busqueda=',
    busqueda,
    busqueda.status === 200 && Array.isArray(busqueda.datos) && camposApp,
    `${formaDe(busqueda.datos)}; ${activos.length} activos` +
      (primero && !camposApp ? `; campos ${Object.keys(primero).slice(0, 6).join(', ')}` : '')
  );

  // La app usa id_activo y codigo_qr; si TI2 usa otros nombres, se adaptan para seguir.
  const activo = primero && {
    ...primero,
    id_activo: primero.id_activo ?? primero.id,
    codigo_qr: primero.codigo_qr ?? primero.codigoQr,
  };
  if (!activo) {
    console.log('\nTI2 no devolvió activos: no se pueden probar las incidencias.');
    return imprimir();
  }

  const porQr = await pedir('GET', `/activos/codigo-qr/${encodeURIComponent(activo.codigo_qr)}`, {
    token: reportante.token,
  });
  anotar(
    'Activo por código QR',
    'GET /activos/codigo-qr/{codigo_qr}',
    porQr,
    porQr.status === 200 && porQr.datos?.id_activo === activo.id_activo,
    `QR de prueba: ${activo.codigo_qr} (${activo.nombre})`
  );

  const fallas = await pedir('GET', `/activos/${activo.id_activo}/historial-fallas`, {
    token: reportante.token,
  });
  anotar(
    'Historial de fallas',
    'GET /activos/{id}/historial-fallas',
    fallas,
    fallas.status === 200 && Array.isArray(fallas.datos?.fallas),
    'acordado con TI2: usar GET /incidencias?id_activo='
  );

  // 4. Reporte de incidencia y evidencia (RF3, RF4)
  const creada = await pedir('POST', '/incidencias', {
    token: reportante.token,
    cuerpo: {
      id_activo: activo.id_activo,
      titulo: 'Prueba TI4 conmutacion (SCRUM-140)',
      descripcion: 'Incidencia de prueba creada por probar-conmutacion-ti2.js.',
      prioridad: 'media',
    },
  });
  const incidencia = creada.datos ?? {};
  anotar(
    'Registrar incidencia',
    'POST /incidencias',
    creada,
    creada.status === 201 && Boolean(incidencia.id_incidencia),
    incidencia.estado
      ? `nace en ${incidencia.estado.id_estado} ${incidencia.estado.nombre_estado}`
      : mensajeDe(creada)
  );

  const id = incidencia.id_incidencia;
  if (!id) {
    console.log('\nNo se creó la incidencia: no se pueden probar el ciclo de vida.');
    return imprimir();
  }
  const ruta = `/incidencias/${id}`;

  const evidencia = await pedir('POST', `${ruta}/evidencias`, {
    token: reportante.token,
    cuerpo: { id_tipo_evidencia: foto?.id_tipo_evidencia ?? 1, url_evidencia: URL_EVIDENCIA },
  });
  anotar(
    'Adjuntar evidencia',
    'POST /incidencias/{id}/evidencias',
    evidencia,
    evidencia.status === 201,
    evidencia.status === 201 ? 'acepta la URL de nuestra cuenta de Cloudinary' : mensajeDe(evidencia)
  );

  const porActivo = await pedir('GET', `/incidencias?id_activo=${activo.id_activo}`, {
    token: reportante.token,
  });
  anotar(
    'Incidencias del activo',
    'GET /incidencias?id_activo=',
    porActivo,
    porActivo.status === 200 && Array.isArray(porActivo.datos),
    Array.isArray(porActivo.datos) ? `${porActivo.datos.length} incidencias` : 'no es un arreglo'
  );

  // 5. Clasificación y asignación (RF5)
  const tecnicos = await pedir('GET', '/usuarios?rol=TECNICO', { token: supervisor.token });
  const listaTecnicos = Array.isArray(tecnicos.datos) ? tecnicos.datos : tecnicos.datos?.datos ?? [];
  anotar(
    'Listar técnicos',
    'GET /usuarios?rol=TECNICO',
    tecnicos,
    tecnicos.status === 200 && Array.isArray(tecnicos.datos),
    Array.isArray(tecnicos.datos)
      ? `${listaTecnicos.length} técnicos`
      : tecnicos.datos?.datos
        ? `viene paginado ({ datos }): ${listaTecnicos.length} técnicos`
        : mensajeDe(tecnicos)
  );

  const clasificada = await pedir('PATCH', `${ruta}/clasificacion`, {
    token: supervisor.token,
    cuerpo: { prioridad: 'critica', comentario: 'Prueba de conmutacion.' },
  });
  anotar(
    'Clasificar (prioridad critica)',
    'PATCH /incidencias/{id}/clasificacion',
    clasificada,
    clasificada.status === 200 && clasificada.datos?.prioridad === 'critica',
    clasificada.datos?.estado
      ? `queda en ${clasificada.datos.estado.id_estado} ${clasificada.datos.estado.nombre_estado}`
      : mensajeDe(clasificada)
  );

  const idTecnico =
    tecnico.usuario?.id_usuario ??
    listaTecnicos.find((u) => u.correo === USUARIOS.tecnico.correo)?.id_usuario;
  const orden = await pedir('POST', '/ordenes-trabajo', {
    token: supervisor.token,
    cuerpo: { id_incidencia: id, id_tecnico: idTecnico },
  });
  anotar(
    'Asignar técnico',
    'POST /ordenes-trabajo',
    orden,
    orden.status === 201 && Boolean(orden.datos?.id_orden),
    mensajeDe(orden)
  );

  const asignada = await pedir('GET', ruta, { token: supervisor.token });
  anotar(
    'Leer incidencia asignada',
    'GET /incidencias/{id}',
    asignada,
    asignada.status === 200 && Boolean(asignada.datos?.estado),
    asignada.datos?.estado
      ? `estado ${asignada.datos.estado.id_estado} ${asignada.datos.estado.nombre_estado}`
      : mensajeDe(asignada)
  );

  // 6. Ciclo de vida (RF6)
  const transiciones = await pedir('GET', '/estados-incidencia/transiciones', {
    token: supervisor.token,
  });
  anotar(
    'Matriz de transiciones',
    'GET /estados-incidencia/transiciones',
    transiciones,
    transiciones.status === 200 && Array.isArray(transiciones.datos),
    'la app la usa para mostrar las acciones de cada rol'
  );

  const resuelta = listaEstados.find((e) => normalizar(e.nombre_estado) === 'resuelta');
  const cambio = await pedir('PATCH', `${ruta}/estado`, {
    token: tecnico.token,
    cuerpo: { id_estado: resuelta?.id_estado, comentario: 'Prueba de conmutacion: resuelta.' },
  });
  anotar(
    'Técnico marca Resuelta',
    'PATCH /incidencias/{id}/estado',
    cambio,
    cambio.status === 200,
    cambio.status === 200
      ? `id ${resuelta?.id_estado} en TI2 (en la app Resuelta es 6)`
      : mensajeDe(cambio)
  );

  const historial = await pedir('GET', `${ruta}/historial`, { token: reportante.token });
  const registros = Array.isArray(historial.datos) ? historial.datos : [];
  const conComentario = registros.some((h) => 'comentario' in h);
  const conAnterior = registros.some((h) => 'estado_anterior' in h);
  anotar(
    'Historial (trazabilidad)',
    'GET /incidencias/{id}/historial',
    historial,
    historial.status === 200 && conComentario && conAnterior,
    `${registros.map((h) => h.estado?.nombre_estado).join(' > ')}; comentario ${conComentario ? 'sí' : 'no'}, estado_anterior ${conAnterior ? 'sí' : 'no'}`
  );

  // 7. Notificaciones (RF8): la app las deja en el mock
  const notificaciones = await pedir('GET', '/notificaciones', { token: reportante.token });
  anotar(
    'Notificaciones',
    'GET /notificaciones',
    notificaciones,
    notificaciones.status === 200 && Array.isArray(notificaciones.datos),
    'acordado: siguen en el mock (mejora futura en TI2)'
  );

  console.log(`Incidencia de prueba creada en TI2: ${id}\n`);
  return imprimir();
}

function imprimir() {
  console.log('| Paso | Ruta | HTTP | Tiempo | Resultado | Detalle |');
  console.log('|---|---|---|---|---|---|');
  for (const r of resultados) {
    console.log(`| ${r.paso} | ${r.ruta} | ${r.status} | ${r.ms} ms | ${r.resultado} | ${r.detalle} |`);
  }

  const cuenta = (tipo) => resultados.filter((r) => r.resultado === tipo).length;
  console.log(
    `\nOK: ${cuenta('OK')}  DIFERENCIA: ${cuenta('DIFERENCIA')}  NO EXISTE: ${cuenta('NO EXISTE')}`
  );
  console.log(`Fecha: ${new Date().toISOString()}`);
}

principal().catch((error) => {
  console.error('Fallo la prueba:', error.message);
  process.exit(1);
});