-- À exécuter après sql/schema.sql :
-- psql -d shop -f sql/seed_products.sql
-- Les images sont servies depuis le dossier product-images à la racine du dépôt.

BEGIN;

INSERT INTO categories (name)
VALUES ('Beauté'), ('Vêtement'), ('Informatique')
ON CONFLICT (name) DO NOTHING;

INSERT INTO subcategories (category_id, name)
SELECT c.id, seed.subcategory_name
FROM (
    VALUES
        ('Beauté', 'Soins du visage'),
        ('Beauté', 'Maquillage'),
        ('Vêtement', 'Hauts'),
        ('Vêtement', 'Bas'),
        ('Vêtement', 'Vestes'),
        ('Informatique', 'Périphériques')
) AS seed(category_name, subcategory_name)
JOIN categories c ON c.name = seed.category_name
ON CONFLICT (category_id, name) DO NOTHING;

INSERT INTO products (
    subcategory_id, name, description, price, stock, initial_stock, image_url
)
SELECT s.id, seed.name, seed.description, seed.price, seed.stock, seed.stock, seed.image_url
FROM (
    VALUES
        ('Beauté', 'Soins du visage', 'Crème hydratante', 'Hydratation quotidienne pour tous les types de peau.', 18.90::NUMERIC(10,2), 30, '/product-images/cream-hydratante.webp'),
        ('Beauté', 'Soins du visage', 'Sérum vitamine C', 'Sérum éclat à la vitamine C pour la routine du matin.', 24.50::NUMERIC(10,2), 22, '/product-images/serum-vitamine-c.webp'),
        ('Beauté', 'Maquillage', 'Rouge à lèvres satiné', 'Rouge à lèvres confortable au fini satiné.', 12.90::NUMERIC(10,2), 40, '/product-images/rouge-a-levres.webp'),
        ('Vêtement', 'Hauts', 'T-shirt coton bio', 'T-shirt doux en coton biologique, coupe classique.', 19.90::NUMERIC(10,2), 35, '/product-images/t-shirt-coton-bio.webp'),
        ('Vêtement', 'Bas', 'Jean coupe droite', 'Jean polyvalent à coupe droite, facile à porter.', 49.90::NUMERIC(10,2), 20, '/product-images/jean-coupe-droite.jpg'),
        ('Vêtement', 'Vestes', 'Veste légère', 'Veste légère pour la mi-saison avec poches pratiques.', 69.00::NUMERIC(10,2), 12, '/product-images/veste-legere.jpg'),
        ('Informatique', 'Périphériques', 'Clavier mécanique AZERTY', 'Clavier mécanique rétroéclairé avec disposition AZERTY.', 59.90::NUMERIC(10,2), 15, '/product-images/clavier-mecanique.jpg'),
        ('Informatique', 'Périphériques', 'Souris sans fil', 'Souris sans fil ergonomique avec capteur précis.', 24.50::NUMERIC(10,2), 35, '/product-images/souris-sans-fil.jpg'),
        ('Informatique', 'Périphériques', 'Casque audio Bluetooth', 'Casque sans fil confortable avec microphone intégré.', 45.00::NUMERIC(10,2), 18, '/product-images/casque-audio.jpg')
) AS seed(category_name, subcategory_name, name, description, price, stock, image_url)
JOIN categories c ON c.name = seed.category_name
JOIN subcategories s ON s.category_id = c.id AND s.name = seed.subcategory_name
ON CONFLICT (subcategory_id, name) DO UPDATE
SET description = EXCLUDED.description,
    price = EXCLUDED.price,
    image_url = COALESCE(products.image_url, EXCLUDED.image_url);

UPDATE products p
SET image_url = COALESCE(p.image_url, seed.image_url)
FROM (
    VALUES
        ('Clavier mécanique', '/product-images/clavier-mecanique.jpg'),
        ('Souris sans fil', '/product-images/souris-sans-fil.jpg'),
        ('Écran 24 pouces', '/product-images/ecran-24-pouces.jpg'),
        ('Casque audio', '/product-images/casque-audio.jpg'),
        ('Webcam HD', '/product-images/webcam-hd.webp'),
        ('Disque SSD 512 Go', '/product-images/disque-ssd-512-go.jpg'),
        ('Clé USB 64 Go', '/product-images/cle-usb-64-go.jpg')
) AS seed(name, image_url)
JOIN subcategories s ON s.name = 'Accessoires informatiques'
JOIN categories c ON c.id = s.category_id AND c.name = 'Informatique'
WHERE p.subcategory_id = s.id
  AND p.name = seed.name;

COMMIT;
