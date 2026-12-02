import { render, screen, fireEvent } from '@testing-library/react-native';
import AccionesTicket from '../AccionesTicket';
import { useIncident } from '../../../context/IncidentContext';
import { listarTransiciones } from '../../../services/incidentService';

let mockRol = 'Tecnico';
jest.mock('../../../api/config', () => ({ ...jest.requireActual('../../../api/config'), usaTi2: () => true }));
jest.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ user: { rol: mockRol } }),
}));
jest.mock('../../../context/IncidentContext', () => ({ useIncident: jest.fn() }));
jest.mock('../../../services/incidentService', () => ({
  ...jest.requireActual('../../../services/incidentService'),
  listarTransiciones: jest.fn(),
}));
jest.mock('../../../storage/secureStorage', () => ({}));

it('bloquea espacios y conserva el comentario si falla el cambio sin conexión', async () => {
  const updateIncidentStatus = jest.fn(async () => null);
  useIncident.mockReturnValue({ updateIncidentStatus, errorAccion: { mensaje: 'Sin conexión' } });
  listarTransiciones.mockResolvedValue([
    { id_estado_origen: 3, id_estado_destino: 4, roles_permitidos: ['TECNICO'] },
  ]);
  await render(<AccionesTicket ticket={{ estado: { id_estado: 3 } }} />);
  const campo = await screen.findByLabelText('Comentario obligatorio');
  const boton = screen.getByText('Cambiar a en diagnostico');
  await fireEvent.changeText(campo, '  ');
  await fireEvent.press(boton);
  expect(updateIncidentStatus).not.toHaveBeenCalled();
  await fireEvent.changeText(campo, 'Revisión iniciada');
  await fireEvent.press(boton);
  expect(updateIncidentStatus).toHaveBeenCalledWith(4, 'Revisión iniciada');
  expect(screen.getByDisplayValue('Revisión iniciada')).toBeTruthy();
  expect(screen.getByText('Sin conexión')).toBeTruthy();
});

it('un supervisor solo puede asignar una incidencia clasificada en TI2', async () => {
  mockRol = 'Supervisor';
  jest.clearAllMocks();
  const assignIncident = jest.fn();
  const loadTechnicians = jest.fn();
  useIncident.mockReturnValue({
    assignIncident,
    loadTechnicians,
    tecnicos: [
      { id_usuario: 'tecnico-2', nombre: 'Ana', apellido: 'Soto', rol: { nombre_rol: 'TECNICO' } },
      { id_usuario: 'admin-1', nombre: 'Admin', rol: 'ADMINISTRADOR' },
      { id_usuario: 'reportante-1', nombre: 'Reportante', rol: 'REPORTANTE' },
      { id_usuario: 'tecnico-3', nombre: 'Inactivo', rol: 'TECNICO', estado: ' Inactivo ' },
    ],
  });
  listarTransiciones.mockResolvedValue([
    { id_estado_origen: 1, id_estado_destino: 3, roles_permitidos: ['SUPERVISOR'] },
  ]);
  try {
    const vista = await render(<AccionesTicket ticket={{ estado: { id_estado: 1 } }} />);
    await screen.findByText('No hay acciones disponibles para tu rol en este estado.');
    expect(screen.queryByText('Confirmar asignación')).toBeNull();
    expect(loadTechnicians).not.toHaveBeenCalled();

    await vista.rerender(<AccionesTicket ticket={{ estado: { id_estado: 2 } }} />);
    expect(loadTechnicians).toHaveBeenCalled();
    expect(listarTransiciones).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Ana Soto'));
    await fireEvent.press(screen.getByText('Confirmar asignación'));
    expect(assignIncident).toHaveBeenCalledWith('tecnico-2');

    assignIncident.mockClear();
    useIncident.mockReturnValue({ assignIncident, loadTechnicians, tecnicos: [] });
    await vista.rerender(<AccionesTicket ticket={{ estado: { id_estado: 2 } }} />);
    await fireEvent.press(screen.getByText('Confirmar asignación'));
    expect(assignIncident).not.toHaveBeenCalled();
  } finally {
    mockRol = 'Tecnico';
  }
});
