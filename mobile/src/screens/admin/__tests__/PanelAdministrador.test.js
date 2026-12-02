import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PanelAdministrador from '../PanelAdministrador';
import { get, post, patch } from '../../../api/client';

jest.setTimeout(30000);

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../api/config', () => ({ usaTi2: () => true, API_GATEWAY_TI2_DISPONIBLE: true }));
jest.mock('../../../api/client', () => ({
  get: jest.fn(async () => ({ datos: [] })),
  post: jest.fn(),
  patch: jest.fn(),
}));

test('muestra la etiqueta del código confirmado por TI2', async () => {
  post.mockImplementationOnce(async (_, body) => ({ datos: body }));
  const ui = await render(<PanelAdministrador />);
  await fireEvent.press(ui.getByLabelText('Crear'));
  await fireEvent.press(ui.getByText('Registrar activo fijo'));
  await fireEvent.changeText(ui.getByLabelText('Nombre del activo'), 'Proyector');
  await fireEvent.changeText(ui.getByLabelText('Ubicación'), 'Sala 2');
  await fireEvent.press(ui.getByText('Guardar'));
  await ui.findByText('Activo registrado');
  const body = post.mock.calls[0][1];
  expect(body.codigoQr).toMatch(/^UCT-[A-Z]{3}-\d{4}$/);
  expect(ui.getByLabelText('QR del activo ' + body.codigoQr)).toBeTruthy();
});

test('reintenta el rol sin crear una segunda cuenta', async () => {
  post.mockReset().mockResolvedValueOnce({ usuario: { id_usuario: 'abc' } });
  patch.mockRejectedValueOnce(new Error('Sin conexión')).mockResolvedValueOnce({});
  const ui = await render(<PanelAdministrador />);
  await fireEvent.press(ui.getByLabelText('Crear'));
  await fireEvent.press(ui.getByText('Crear cuenta de usuario'));
  for (const [campo, valor] of Object.entries({ 'RUT o identificador': 'prueba', Nombre: 'Ana', Apellido: 'Silva', 'Correo institucional': 'ana@alu.uct.cl', Contraseña: 'prueba123' })) {
    await fireEvent.changeText(ui.getByLabelText(campo), valor);
  }
  await fireEvent.press(ui.getByText(/TECNICO/));
  await fireEvent.press(ui.getByText('Guardar'));
  await fireEvent.press(await ui.findByText('Reintentar asignación de rol'));
  await ui.findByText('Cuenta registrada con rol TECNICO.');
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/autenticacion/registro', expect.objectContaining({ email: 'ana@alu.uct.cl' }));
  expect(patch).toHaveBeenLastCalledWith('/usuarios/abc/rol', { rol: 'TECNICO' });
});

test('edita un activo de inventario sin reemplazar su QR', async () => {
  get.mockImplementation(async ruta => ruta === '/activos' ? {
    datos: [{ id: 'activo-1', nombre: 'Proyector', ubicacion: 'Sala 2', codigoQr: 'UCT-AAA-1234' }],
  } : { datos: [] });
  patch.mockResolvedValueOnce({});
  const ui = await render(<PanelAdministrador />);
  await fireEvent.press(ui.getByLabelText('Inventario'));
  await fireEvent.press(await ui.findByText('Editar activo'));
  await fireEvent.changeText(ui.getByLabelText('Ubicación'), 'Sala 3');
  await fireEvent.press(ui.getByText('Guardar'));
  await ui.findByText('Activo actualizado.');
  expect(patch).toHaveBeenLastCalledWith('/activos/activo-1', {
    nombre: 'Proyector', ubicacion: 'Sala 3', categoria: 'OTRO', estado: 'OPERATIVO',
    modelo: null, numeroSerie: null,
  });
});
