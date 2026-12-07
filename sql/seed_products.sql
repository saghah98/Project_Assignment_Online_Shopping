-- À exécuter après sql/schema.sql :
-- psql -d shop -f sql/seed_products.sql
-- Les images sont servies depuis le dossier product-images à la racine du dépôt.

SET client_encoding TO 'UTF8';

BEGIN;

UPDATE categories
SET name = CASE name
    WHEN 'Beaut??' THEN U&'Beaut\00E9'
    WHEN 'V??tement' THEN U&'V\00EAtement'
END
WHERE name IN ('Beaut??', 'V??tement');

UPDATE subcategories
SET name = U&'P\00E9riph\00E9riques'
WHERE name = 'P??riph??riques'
  AND category_id = (SELECT id FROM categories WHERE name = 'Informatique');

UPDATE products
SET name = CASE name
    WHEN 'Clavier m??canique AZERTY' THEN U&'Clavier m\00E9canique AZERTY'
    WHEN 'Rouge ?? l??vres satin??' THEN U&'Rouge \00E0 l\00E8vres satin\00E9'
    WHEN 'S??rum vitamine C' THEN U&'S\00E9rum vitamine C'
    WHEN 'Cr??me hydratante' THEN U&'Cr\00E8me hydratante'
    WHEN 'Veste l??g??re' THEN U&'Veste l\00E9g\00E8re'
END
WHERE name IN (
    'Clavier m??canique AZERTY',
    'Rouge ?? l??vres satin??',
    'S??rum vitamine C',
    'Cr??me hydratante',
    'Veste l??g??re'
);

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
    subcategory_id, name, description, price, stock, image_url
)
SELECT s.id, seed.name, seed.description, seed.price, seed.stock, seed.image_url
FROM (
    VALUES
        ('Beauté', 'Soins du visage', 'Crème hydratante', 'Hydratation quotidienne pour tous les types de peau.', 18.90::NUMERIC(10,2), 30, '/product-images/pexels-madalina-enache-1540051428-27393249.jpg'),
        ('Beauté', 'Soins du visage', 'Sérum vitamine C', 'Sérum éclat à la vitamine C pour la routine du matin.', 24.50::NUMERIC(10,2), 22, '/product-images/pexels-pexels-user-2148216861-29977128.jpg'),
        ('Beauté', 'Maquillage', 'Rouge à lèvres satiné', 'Rouge à lèvres confortable au fini satiné.', 12.90::NUMERIC(10,2), 40, '/product-images/pexels-kpaukshtite-3060258.jpg'),
        ('Vêtement', 'Hauts', 'T-shirt coton bio', 'T-shirt doux en coton biologique, coupe classique.', 19.90::NUMERIC(10,2), 35, '/product-images/pexels-dayong-tien-681073045-18257675.jpg'),
        ('Vêtement', 'Bas', 'Jean coupe droite', 'Jean polyvalent à coupe droite, facile à porter.', 49.90::NUMERIC(10,2), 20, '/product-images/pexels-a-darmel-8989609.jpg'),
        ('Vêtement', 'Vestes', 'Veste légère', 'Veste légère pour la mi-saison avec poches pratiques.', 69.00::NUMERIC(10,2), 12, '/product-images/pexels-jstevepham-38558343.jpg'),
        ('Informatique', 'Périphériques', 'Clavier mécanique AZERTY', 'Clavier mécanique rétroéclairé avec disposition AZERTY.', 59.90::NUMERIC(10,2), 15, '/product-images/clavier-mecanique.jpg'),
        ('Informatique', 'Périphériques', 'Souris sans fil', 'Souris sans fil ergonomique avec capteur précis.', 24.50::NUMERIC(10,2), 35, '/product-images/pexels-marcelochagas-7091930.jpg'),
        ('Informatique', 'Périphériques', 'Casque audio Bluetooth', 'Casque sans fil confortable avec microphone intégré.', 45.00::NUMERIC(10,2), 18, '/product-images/2b7b3eb8-90c5-4067-a828-ed3cd91e5567.jpg')
) AS seed(category_name, subcategory_name, name, description, price, stock, image_url)
JOIN categories c ON c.name = seed.category_name
JOIN subcategories s ON s.category_id = c.id AND s.name = seed.subcategory_name
WHERE NOT EXISTS (
   SELECT 1
     FROM products p
    WHERE p.subcategory_id = s.id
      AND p.name = seed.name
);

UPDATE products p
SET image_url = COALESCE(p.image_url, seed.image_url)
FROM (
    VALUES
       ('Clavier mécanique', '/product-images/clavier-mecanique.jpg'),
       ('Clavier mécanique AZERTY', '/product-images/clavier-mecanique.jpg'),
       ('Souris sans fil', '/product-images/souris-sans-fil.jpg'),
       ('Écran 24 pouces', '/product-images/ecran-24-pouces.jpg'),
       ('Casque audio', '/product-images/casque-audio.jpg'),
       ('Casque audio Bluetooth', '/product-images/casque-audio.jpg'),
       ('Webcam HD', '/product-images/webcam-hd.webp'),
       ('Disque SSD 512 Go', '/product-images/disque-ssd-512-go.jpg'),
       ('Clé USB 64 Go', '/product-images/cle-usb-64-go.jpg'),
       ('Veste légère', '/product-images/veste-legere.jpg'),
       ('Jean coupe droite', '/product-images/jean-coupe-droite.jpg'),
       ('T-shirt coton bio', '/product-images/t-shirt-coton-bio.webp'),
       ('Crème hydratante', '/product-images/cream-hydratante.webp'),
       ('Sérum vitamine C', '/product-images/serum-vitamine-c.webp'),
       ('Rouge à lèvres satiné', '/product-images/rouge-a-levres.webp'),
       ('Dernier article', '/product-images/pexels-marcelochagas-7091930.jpg')
) AS seed(name, image_url)
WHERE p.name = seed.name;

COMMIT;
