/** Default catalog and demo accounts — mirrors the storefront seed data. */

export const INITIAL_PRODUCTS = [
  {
    id: 'espresso',
    name: 'Classic Espresso',
    category: 'Espresso',
    description: 'Bold, intense, and perfectly balanced. A great shot any time of day.',
    notes: 'Cocoa, roasted nuts',
    price: 245,
    intensity: 4,
    image:
      'https://images.unsplash.com/photo-1510707577719-ae7c14805e3a?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'americano',
    name: 'Americano',
    category: 'Espresso',
    description: 'Espresso with hot water for a clean, comforting cup.',
    notes: 'Smooth finish',
    price: 285,
    intensity: 3,
    image:
      'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'vanilla-latte',
    name: 'Vanilla Latte',
    category: 'Latte',
    description: 'Silky espresso with vanilla flavor and steamed milk.',
    notes: 'Vanilla, caramelized sweetness',
    price: 410,
    intensity: 3,
    image:
      'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'caramel-macchiato',
    name: 'Caramel Macchiato',
    category: 'Latte',
    description: 'Layered espresso and milk with caramel drizzle.',
    notes: 'Caramel, toasted sugar',
    price: 425,
    intensity: 4,
    image:
      'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'house-beans',
    name: 'House Coffee Beans (1 lb)',
    category: 'Beans',
    description: 'Our rotating blend with a smooth and aromatic finish for home brewing.',
    notes: 'Chocolate, citrus',
    price: 940,
    intensity: 3,
    image:
      'https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'dark-roast',
    name: 'Dark Roast Beans (1 lb)',
    category: 'Beans',
    description: 'Deep and smoky whole beans with rich body and a strong aftertaste.',
    notes: 'Smoky, dark cocoa',
    price: 1015,
    intensity: 5,
    image:
      'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'iced-latte',
    name: 'Iced Vanilla Latte',
    category: 'Latte',
    description: 'Chilled espresso with vanilla and creamy milk poured over ice.',
    notes: 'Refreshing, sweet aroma',
    price: 395,
    intensity: 3,
    image:
      'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=900&q=80',
  },
  {
    id: 'mocha',
    name: 'Mocha',
    category: 'Latte',
    description: 'Chocolate espresso with steamed milk for a dessert-like coffee break.',
    notes: 'Cocoa, vanilla bean',
    price: 435,
    intensity: 4,
    image:
      'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=900&q=80',
  },
];

export const ADMIN_USER = {
  name: 'Admin',
  email: 'admin@kopishop.test',
  password: 'admin1234',
  role: 'admin',
  type: 'local',
};

export function defaultCategories() {
  return Array.from(new Set(INITIAL_PRODUCTS.map((p) => p.category)));
}
