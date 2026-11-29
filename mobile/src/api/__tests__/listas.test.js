import { extraerLista } from '../listas';

describe('extraerLista', () => {
  it('devuelve el arreglo tal cual cuando la API responde un arreglo (mock)', () => {
    const lista = [{ id: 1 }, { id: 2 }];

    expect(extraerLista(lista)).toBe(lista);
  });

  it('saca el arreglo de una respuesta paginada { datos } (TI2)', () => {
    const respuesta = { datos: [{ id: 1 }], totalItems: 1, currentPage: 1, limit: 15 };

    expect(extraerLista(respuesta)).toEqual([{ id: 1 }]);
  });

  it('saca el arreglo de una respuesta paginada { data }', () => {
    expect(extraerLista({ data: [{ id: 1 }], total: 1 })).toEqual([{ id: 1 }]);
  });

  it('devuelve un arreglo vacío si la respuesta no trae una lista', () => {
    expect(extraerLista(null)).toEqual([]);
    expect(extraerLista({ mensaje: 'Sin resultados.' })).toEqual([]);
  });
});