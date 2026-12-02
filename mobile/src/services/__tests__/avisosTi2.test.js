import { get } from '../../api/client';
import { listarAvisosTi2, marcarAvisoTi2 } from '../avisosTi2';

jest.mock('../../api/client', () => ({ get: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
}));

const orden = { id_orden: 'o1', id_incidencia: 'i1', incidencia: { titulo: 'Proyector' }, fecha_creacion: '2026-11-29' };
const tecnico = { usuario: 't1', rol: 'Tecnico' };
beforeEach(() => get.mockReset());

it('abre la incidencia de la orden y conserva la lectura únicamente para ese usuario', async () => {
  get.mockResolvedValue({ data: [orden] });
  const [aviso] = await listarAvisosTi2(tecnico);
  expect(aviso).toMatchObject({ id_incidencia: 'i1', titulo: 'Proyector', leida: false });
  expect(get).toHaveBeenCalledWith('/ordenes-trabajo/mis-ordenes', { params: { limit: 10 } });
  await marcarAvisoTi2('t1', aviso);
  expect((await listarAvisosTi2(tecnico))[0].leida).toBe(true);
  expect((await listarAvisosTi2({ ...tecnico, usuario: 't2' }))[0].leida).toBe(false);
});

it('combina órdenes e incidencias del supervisor y ordena las más recientes primero', async () => {
  get.mockResolvedValueOnce([{ id_incidencia:'i1', titulo:'Proyector', fecha_creacion:'2026-11-27' }])
    .mockResolvedValueOnce({ datos:[orden] });
  const lista = await listarAvisosTi2({ usuario:'s1', rol:'Supervisor', puedeListarOrdenes:true });
  expect(lista.map(n => n.id_notificacion)).toEqual(['orden-o1','incidencia-i1']);
  expect(get.mock.calls.map(([ruta]) => ruta)).toEqual(['/incidencias','/ordenes-trabajo']);
});

it('usa la ruta alternativa para el técnico si mis-ordenes devuelve 404', async () => {
  get.mockRejectedValueOnce({ status:404 }).mockResolvedValueOnce({data:[orden]});
  await listarAvisosTi2(tecnico);
  expect(get.mock.calls[1][0]).toBe('/ordenes-trabajo/tecnico/t1');
});
