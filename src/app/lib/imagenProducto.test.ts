import { describe, expect, it } from 'vitest';
import { emojiParaProducto } from './imagenProducto';

describe('emojiParaProducto en papelería y piñatería', () => {
  it.each([
    ['Cuaderno cuadriculado 100 hojas Norma', '📓'],
    ['Lápiz negro Mirado N.º 2', '✏️'],
    ['Esfero Kilométrico azul', '🖊️'],
    ['Lapicero gel negro', '🖊️'],
    ['Colores Prismacolor x 12', '🖍️'],
    ['Globo metalizado número 5', '🎈'],
    ['Piñata Spiderman', '🪅'],
    ['Vela de cumpleaños número 3', '🕯️'],
    ['Papel seda azul', '📄'],
    ['Fotocopia blanco y negro', '🖨️'],
    ['Tijeras punta roma', '✂️'],
    ['Colbón 115 g', '🧴'],
    ['Marcador borrable negro', '🖋️'],
  ])('%s → %s', (nombre, emoji) => {
    expect(emojiParaProducto(nombre)).toBe(emoji);
  });
  it('la comida sigue igual', () => {
    expect(emojiParaProducto('Café con leche')).toBe('☕');
    expect(emojiParaProducto('Empanada de pollo')).toBe('🥟');
    expect(emojiParaProducto('Sobrebarriga')).toBe('🥩');
  });
  it('sin coincidencia usa el que se indique', () => {
    expect(emojiParaProducto('Producto raro XYZ', undefined, '🛍️')).toBe('🛍️');
  });
});

describe('emojiParaProducto con el menú de una comidas rápidas', () => {
  it.each([
    ['H Sencilla combo', 'Hamburguesas', '🍔'],
    ['H Colombiana', 'Hamburguesas', '🍔'],
    ['H Ranchera combo', 'Hamburguesas', '🍔'],
    ['H Mexicana', 'Hamburguesas', '🍔'],
    ['P Ranchero combo', 'Perros', '🌭'],
    ['Perro sencillo', 'Perros', '🌭'],
    ['Salchipapotas', 'Papas artesanales', '🍟'],
    ['Colombiana', 'Papas artesanales', '🍟'],
    ['Papas x4', 'Para compartir', '🍟'],
    ['Alitas bbq', 'Para compartir', '🍗'],
    ['Mazorcada', 'Para compartir', '🌽'],
    ['Patacòn', 'Para compartir', '🍌'],
    ['Picada x6', 'Para compartir', '🍖'],
    ['Costillas bbq', 'Parrilla', '🥩'],
    ['Punta anca', 'Parrilla', '🥩'],
    ['Pechuga ranchera', 'Parrilla', '🍗'],
    ['Aros de cebolla', 'Entradas', '🧅'],
    ['Chicharrones', 'Entradas', '🥩'],
    ['Coronita', 'Bebidas', '🍺'],
    ['Gaseosa 400 ml', 'Bebidas', '🥤'],
    ['Limonada coco', 'Bebidas', '🍋'],
    ['Tocineta', 'Adiciones', '🥓'],
    ['Guacamole', 'Adiciones', '🥑'],
    ['Carne hamburguesa', 'Adiciones', '🍔'],
    ['Desechable', 'Llevar', '🥡'],
  ])('%s (%s) → %s', (nombre, categoria, emoji) => {
    expect(emojiParaProducto(nombre, categoria, '🛍️')).toBe(emoji);
  });
  it('las categorías como botón', () => {
    expect(emojiParaProducto('Hamburguesas', 'Hamburguesas', '🛍️')).toBe('🍔');
    expect(emojiParaProducto('Perros', 'Perros', '🛍️')).toBe('🌭');
    expect(emojiParaProducto('Bebidas', 'Bebidas', '🛍️')).toBe('🥤');
    expect(emojiParaProducto('Adiciones', 'Adiciones', '🛍️')).toBe('➕');
  });
  it('en una tienda de mascotas «Perros» no son perros calientes', () => {
    expect(emojiParaProducto('Collar antipulgas', 'Perros', '🛍️')).not.toBe('🌭');
    expect(emojiParaProducto('Concentrado Dog Chow 2 kg', 'Perros', '🛍️')).not.toBe('🌭');
  });
});
