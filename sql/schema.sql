-- Schéma attendu par le serveur d'application.
-- (Responsable : P4 base de données. À adapter ensemble si besoin.)

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    name          TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
    id   SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS subcategories (
    id          SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    UNIQUE (category_id, name)
);

CREATE TABLE IF NOT EXISTS products (
    id            SERIAL PRIMARY KEY,
    subcategory_id INTEGER NOT NULL REFERENCES subcategories(id) ON DELETE RESTRICT,
    name          TEXT NOT NULL,
    description   TEXT NOT NULL DEFAULT '',
    price         NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    stock         INTEGER NOT NULL CHECK (stock >= 0),      -- filet de sécurité : jamais négatif
    initial_stock INTEGER NOT NULL CHECK (initial_stock >= 0), -- sert au test de cohérence
    image_url     TEXT
);

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS subcategory_id INTEGER REFERENCES subcategories(id) ON DELETE RESTRICT;
ALTER TABLE products
    ADD COLUMN IF NOT EXISTS image_url TEXT;

INSERT INTO categories (name)
VALUES ('Informatique')
ON CONFLICT (name) DO NOTHING;

INSERT INTO subcategories (category_id, name)
SELECT id, 'Accessoires informatiques'
FROM categories
WHERE name = 'Informatique'
ON CONFLICT (category_id, name) DO NOTHING;

UPDATE products
SET subcategory_id = (
    SELECT s.id
    FROM subcategories s
    JOIN categories c ON c.id = s.category_id
    WHERE c.name = 'Informatique' AND s.name = 'Accessoires informatiques'
)
WHERE subcategory_id IS NULL;

ALTER TABLE products
    ALTER COLUMN subcategory_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS products_subcategory_name_uq
    ON products (subcategory_id, name);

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
