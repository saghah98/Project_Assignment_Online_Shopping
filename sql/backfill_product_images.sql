BEGIN;

UPDATE products AS p
   SET image_url = images.image_url
  FROM (VALUES
       ('Clavier mécanique', '/product-images/clavier-mecanique.jpg'),
       ('Souris sans fil', '/product-images/souris-sans-fil.jpg'),
       ('Écran 24 pouces', '/product-images/ecran-24-pouces.jpg'),
       ('Casque audio', '/product-images/casque-audio.jpg'),
       ('Webcam HD', '/product-images/webcam-hd.webp'),
       ('Disque SSD 512 Go', '/product-images/disque-ssd-512-go.jpg'),
       ('Clé USB 64 Go', '/product-images/cle-usb-64-go.jpg'),
       ('Dernier article', '/product-images/pexels-marcelochagas-7091930.jpg')
  ) AS images(name, image_url)
 WHERE p.name = images.name
   AND (p.image_url IS NULL OR BTRIM(p.image_url) = '');

COMMIT;
