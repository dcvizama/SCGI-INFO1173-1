import { buscarActivo } from '../assetService';
import { orquestarEscaneo } from '../scanController';

jest.mock('../assetService', () => ({ buscarActivo: jest.fn() }));
jest.mock('../scanHistory', () => ({ guardarEscaneoEnMemoria: jest.fn(async () => []) }));

const codigo = 'UCT-BAJ-1006';
const activo = { id_activo: 'activo-1', estado: { nombre_estado: 'DADO_DE_BAJA' } };

it('impide reportar por QR un activo dado de baja y permite consultar su ficha técnica', async () => {
  buscarActivo.mockResolvedValue(activo);

  await expect(orquestarEscaneo(codigo, 'REPORTANTE')).resolves.toMatchObject({
    accion: 'alerta',
    titulo: 'Activo dado de baja',
  });
  await expect(orquestarEscaneo(codigo, 'TECNICO')).resolves.toMatchObject({
    accion: 'ir_a_ficha_equipo',
    activo,
  });
});

it('muestra el error de permisos de la API al consultar el QR', async () => {
  buscarActivo.mockRejectedValueOnce({ status: 403, mensaje: 'No tienes permiso.' });

  await expect(orquestarEscaneo(codigo, 'REPORTANTE')).resolves.toMatchObject({
    accion: 'alerta',
    mensaje: 'No tienes permiso.',
  });
});
