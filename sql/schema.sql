-- Schéma attendu par le serveur d'application.
-- (Responsable : P4 base de données. À adapter ensemble si besoin.)

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    name          TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    description   TEXT NOT NULL DEFAULT '',
    price         NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    stock         INTEGER NOT NULL CHECK (stock >= 0),      -- filet de sécurité : jamais négatif
    initial_stock INTEGER NOT NULL CHECK (initial_stock >= 0) -- sert au test de cohérence
);

-- Le panier est en base : les serveurs d'application restent stateless
CREATE TABLE IF NOT EXISTS cart_items (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS orders (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id),
    idempotency_key UUID NOT NULL UNIQUE,                   -- anti-doublon
    total           NUMERIC(10,2) NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'CONFIRMED',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
    id         SERIAL PRIMARY KEY,
    order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);

-- Données de test
INSERT INTO products (name, description, price, stock, initial_stock) VALUES
  ('Clavier mécanique', 'Clavier AZERTY rétroéclairé',        59.90, 25, 25),
  ('Souris sans fil',   'Souris ergonomique 2.4 GHz',         24.50, 40, 40),
  ('Écran 24 pouces',   'Dalle IPS Full HD',                 189.00, 10, 10),
  ('Casque audio',      'Casque fermé avec micro',            45.00, 30, 30),
  ('Webcam HD',         'Webcam 1080p avec micro intégré',    35.00, 15, 15),
  ('Disque SSD 512 Go', 'SSD SATA 2.5 pouces',                49.99, 20, 20),
  ('Clé USB 64 Go',     'USB 3.0',                             8.90, 100, 100),
  ('Dernier article',   'Une seule pièce (test de concurrence)', 99.00, 1, 1)
ON CONFLICT DO NOTHING;
