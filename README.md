# PANTA STORE — Boutique en ligne distribuée

Application de vente en ligne conçue comme un projet de systèmes distribués. Le dépôt réunit une interface web, une API REST Node.js/Express et un modèle PostgreSQL prévu pour fonctionner avec réplication et plusieurs instances applicatives.

> **Documentation et preuves :** consultez le [rapport complet](docs/report/rapport-projet-boutique-distribuee.pdf), le [schéma d’architecture](docs/figures/architecture-distribuee.svg), le [diagramme du processus](docs/figures/processus-application.png) et les [captures des résultats](#résultats-et-objectifs-atteints).

## Sommaire

- [Aperçu](#aperçu)
- [Architecture](#architecture)
- [Scénarios de fonctionnement et de résilience](#scénarios-de-fonctionnement-et-de-résilience)
- [Énoncé et critères de réussite](#énoncé-et-critères-de-réussite)
- [Répartition des tâches](#répartition-des-tâches)
- [Fonctionnalités](#fonctionnalités)
- [Technologies](#technologies)
- [Déploiement Proxmox](#déploiement-proxmox)
- [Démarrage local](#démarrage-local)
- [API](#api)
- [Base de données et réplication](#base-de-données-et-réplication)
- [Vérifications](#vérifications)
- [Résultats et objectifs atteints](#résultats-et-objectifs-atteints)
- [Captures de l’application](#captures-de-lapplication)
- [Compétences et perspectives professionnelles](#compétences-et-perspectives-professionnelles)
- [Encadrement et remerciements](#encadrement-et-remerciements)
- [Documentation et preuves](#documentation-et-preuves)
- [Structure du dépôt](#structure-du-dépôt)
- [Sécurité et limites connues](#sécurité-et-limites-connues)

## Aperçu

PANTA STORE propose un catalogue de produits, l’authentification des clients, un panier persistant et la création de commandes. Les prix de l’interface sont affichés en dinars algériens (DA). Le serveur reste l’autorité pour les contrôles de stock, le calcul du total et l’intégrité des commandes.

## Architecture

Le schéma ci-dessous décrit les composants et les échanges entre l’interface web, l’équilibrage de charge, les instances applicatives et la base répliquée.

![Architecture distribuée de PANTA STORE : interface Nginx, HAProxy avec équilibrage et contrôles de santé, deux instances Node.js stateless et PostgreSQL primaire avec réplica asynchrone](docs/figures/architecture-distribuee.svg)

Le navigateur récupère l’interface et les images statiques via Nginx. Les appels `/api` doivent être transmis à HAProxy par le proxy inverse Nginx, commenté par défaut dans la configuration fournie. HAProxy répartit ensuite le trafic en round-robin entre les instances Node.js/Express `s1` et `s2` et vérifie leur santé avec `/health`. Les deux instances stateless lisent et écrivent sur le primaire PostgreSQL; le secondaire reçoit une réplication asynchrone. La promotion du réplica est manuelle : le schéma ne prétend pas à un failover automatique de la base.

| Couche | Composants | Responsabilité |
| --- | --- | --- |
| Interface | HTML, CSS, JavaScript servi statiquement | Affichage du catalogue et des parcours client |
| Application | Node.js, Express, une ou plusieurs instances | API REST, authentification, règles métier et transactions |
| Données | PostgreSQL primaire et réplica | Persistance, cohérence et réplication |
| Entrée du déploiement | HAProxy sur l’hôte Proxmox | Routage vers les instances applicatives et vérifications de santé |
| Interface statique | Nginx | Sert les fichiers HTML, CSS et JavaScript |

## Scénarios de fonctionnement et de résilience

Ces schémas détaillent la réaction des couches aux trois expériences demandées dans l’énoncé — répartition normale, panne d’un serveur applicatif et panne du primaire PostgreSQL — ainsi qu’au contrôle de cohérence des commandes et du stock. Ils décrivent le comportement prévu par l’architecture et le code; un schéma seul ne constitue pas une preuve d’exécution.

Les résultats historiques du rapport confirment la répartition normale et la continuité après l’arrêt d’une instance applicative. La stratégie de reprise PostgreSQL est documentée dans le code, mais le rapport ne fournit pas de preuve de panne/bascule du primaire ni de vérification de durabilité après cette bascule. De plus, la configuration HAProxy n’est pas livrée dans le dépôt et le proxy `/api` de Nginx est commenté par défaut : ces éléments doivent être configurés pour reproduire les scénarios.

### 1. Fonctionnement normal — répartition des requêtes

![Scénario normal : Nginx transmet les appels API à HAProxy, qui répartit les requêtes entre s1 et s2; les deux instances utilisent le primaire PostgreSQL](docs/figures/scenarios/scenario-normal.svg)

Quand les deux instances sont saines, HAProxy distribue les appels API en round-robin. Chaque instance peut traiter la requête indépendamment; PostgreSQL primaire reste la source de vérité et envoie les changements au réplica de manière asynchrone.

### 2. Panne d’une instance applicative

![Panne applicative : la sonde de santé détecte s2 indisponible, HAProxy l’écarte et dirige les nouvelles requêtes vers s1](docs/figures/scenarios/scenario-panne-application.svg)

Après détection de la panne, les nouvelles requêtes sont envoyées à l’instance saine. Le frontend statique et les données persistées ne dépendent pas de l’état mémoire de `s2`. Une requête déjà en cours peut toutefois échouer pendant la détection; le scénario ne garantit pas une interruption imperceptible.

### 3. Panne du primaire PostgreSQL et bascule

![Panne PostgreSQL : après l’indisponibilité du primaire, l’opérateur vérifie puis promeut manuellement le réplica; les instances redécouvrent le nouveau primaire](docs/figures/scenarios/scenario-panne-base.svg)

La promotion du réplica est une opération manuelle. Après la promotion, les instances peuvent redécouvrir le primaire via `DB_HOSTS`, reconstruire leur pool et retenter une transaction. La réplication étant asynchrone, il faut vérifier le retard de réplication et comparer les commandes et stocks : les dernières écritures peuvent ne pas avoir atteint le réplica. L’ancien primaire doit être isolé avant toute remise en service afin d’éviter deux nœuds acceptant des écritures.

### 4. Cohérence des commandes et durabilité du stock

![Cohérence : la clé d’idempotence et la transaction protègent les commandes, tandis qu’une mise à jour atomique empêche le stock négatif; la durabilité après bascule doit être vérifiée](docs/figures/scenarios/scenario-coherence.svg)

L’API utilise une clé d’idempotence unique, une transaction et une décrémentation conditionnelle du stock. Un doublon réutilise la commande existante; si le stock est insuffisant, la transaction est annulée. Après une bascule PostgreSQL, il faut néanmoins comparer les commandes et stocks avant/après : la réplication asynchrone ne garantit pas à elle seule la conservation de chaque écriture récemment validée.

## Énoncé et critères de réussite

L’énoncé du module *Systems & Network Administration* demande de concevoir une plateforme d’achat multi-couches qui reste disponible malgré la panne d’un composant et préserve la cohérence des commandes et des stocks. Il ne s’agit donc pas seulement de construire une boutique, mais de déployer, tester et expliquer une architecture distribuée.

| Exigence de l’énoncé | Ce qui doit être conçu ou démontré |
| --- | --- |
| Frontend (tier 1) | Interface sans état de session côté serveur frontal; authentification, catalogue, panier et consultation des commandes avec le stock restant. |
| Équilibrage et disponibilité | Répartir les requêtes vers plusieurs instances applicatives, vérifier leur santé et isoler une instance indisponible. |
| Serveurs applicatifs (tier 2) | Traiter les règles métier côté serveur; empêcher le stock négatif et les doublons, calculer les totaux et permettre plusieurs instances stateless. |
| Données (tier 3) | Déployer PostgreSQL avec réplication; définir une procédure de bascule et préserver les commandes et stocks. |
| Scénarios de test | Simuler la panne d’une instance applicative, celle du primaire PostgreSQL, vérifier la répartition normale et contrôler la cohérence/durabilité des commandes et stocks avant et après bascule. |
| Livrables | Code, configurations et scripts; rapport avec topologie, choix justifiés, résultats et analyse; démonstration en mode normal et dégradé. |

L’évaluation porte aussi sur la qualité de l’architecture, l’efficacité du failover, la rigueur du rapport et la capacité du groupe à expliquer ses choix. Le document de répartition des tâches mentionne un réseau Docker/Compose; le déploiement retenu dans ce dépôt est Proxmox/LXC. Cette différence est un choix d’implémentation à expliquer et à vérifier, pas une raison d’omettre les tests de réseau, de santé et de bascule.

## Répartition des tâches

La page 3 du rapport répartit le travail en quatre rôles. Le document ne nomme pas les personnes; la correspondance ci-dessous associe ces rôles aux membres et aux branches du groupe.

| Rôle | Membre et branche | Responsabilités et vérifications |
| --- | --- | --- |
| Personne 1 — réseau et équilibrage | **Manseur Adel** (`adel`) | Configurer HAProxy/Nginx en round-robin, définir les health checks et la topologie réseau; réaliser le test 1 (panne applicative) et le test 3 (répartition normale). |
| Personne 2 — frontend (tier 1) | **Mahrane Maria Sarah** (`sarah`) | Réaliser l’interface stateless (connexion, catalogue, panier, confirmation, commandes et stock), appeler l’API via le répartiteur, afficher les erreurs et préparer le scénario/vidéo de démonstration. |
| Personne 3 — serveurs applicatifs (tier 2) | **Bensaid Mouncef Farid** (`farid`) | Développer l’API et ses règles métier; protéger stock et commandes, calculer les totaux, gérer l’idempotence, permettre plusieurs instances et la reconnexion après failover; réaliser le test 4 de cohérence/durabilité. |
| Personne 4 — base et failover (tier 3) | **Lamani Nawel** (`nawel`) | Définir le schéma et les données de test, configurer PostgreSQL primaire/réplica, documenter les scripts de bascule et réaliser le test 2 de panne du primaire. |

Le rapport, les choix de configuration et la démonstration sont un travail commun : chacun documente sa couche et analyse les résultats de ses tests; la topologie et l’assemblage du rapport sont coordonnés par la personne 1.

## Fonctionnalités

- Inscription avec confirmation par e-mail, connexion JWT et réinitialisation du mot de passe.
- Catalogue public avec prix, stock, catégories, tags et URL d’image.
- Panier persistant par utilisateur.
- Création de commande transactionnelle avec contrôle atomique du stock et clé d’idempotence.
- Vérification de santé de l’API et en-tête `X-Served-By` pour identifier l’instance qui répond.
- Scripts de cohérence des commandes et d’administration de la réplication PostgreSQL.

## Technologies

- **Interface :** HTML, CSS et JavaScript.
- **Serveur :** Node.js 18+, Express 4.
- **Base de données :** PostgreSQL (le schéma du dépôt cible PostgreSQL 15/16).
- **Sécurité et accès aux données :** bcryptjs, JWT, Helmet, CORS et requêtes PostgreSQL paramétrées.
- **Courriel :** Nodemailer; un serveur SMTP peut être configuré pour les courriels de confirmation.
- **Déploiement :** Proxmox/LXC, processus Linux natifs, HAProxy et Nginx pour les fichiers statiques.

## Déploiement Proxmox

L’environnement décrit par le projet utilise des conteneurs système LXC administrés par Proxmox, et non des conteneurs Docker. Les Dockerfiles inutilisés ont donc été retirés du dépôt.

| Nœud | Rôle |
| --- | --- |
| Hôte Proxmox | HAProxy et routage des requêtes |
| CT100 | PostgreSQL primaire |
| CT101 | Réplica PostgreSQL |
| CT102 | Instance applicative `s1` |
| CT103 | Instance applicative `s2` |

Les instances Node.js s’exécutent sur les serveurs applicatifs; PostgreSQL assure la réplication entre ses nœuds. HAProxy vérifie `/health` et répartit les requêtes. Nginx sert l’interface statique et les fichiers de `product-images/`; adaptez l’`alias` correspondant dans `frontend/nginx.conf` au chemin réel sur le serveur.

Le dépôt contient les instructions et scripts de réplication, mais pas une configuration HAProxy ou une orchestration Proxmox prête à déployer. Consultez [replication_setup.md](replication_setup.md) et le [rapport du projet](docs/report/rapport-projet-boutique-distribuee.pdf), puis adaptez les adresses, versions et services à votre infrastructure.

## Démarrage local

### Prérequis

- Node.js 18 ou ultérieur et npm.
- PostgreSQL accessible depuis la machine.
- `psql` pour créer la base et appliquer le schéma.

### 1. Installer les dépendances

Depuis la racine du dépôt :

```bash
npm ci
```

### 2. Créer une base de données

Créez un utilisateur PostgreSQL et une base dédiée avec les outils de votre installation. Pour initialiser la base avec un catalogue de démonstration et ses images :

```bash
psql -U shop_app -d shop -f sql/schema.sql
```

`schema.sql` crée le schéma sans catalogue d’exemple. Après l’initialisation, exécutez le seed complémentaire pour ajouter les produits de Nawel et leurs images :

```bash
psql -U shop_app -d shop -f sql/seed_products.sql
```

Pour une base existante issue de l’ancien schéma de l’application, sauvegardez-la, puis appliquez une seule fois la migration transactionnelle :

```bash
psql -U shop_app -d shop -f migrations/20261206_nawel_schema.sql
```

Les détails sont dans [README_DB.md](README_DB.md).

### 3. Configurer l’API

Copiez `.env.example` vers `.env` (`Copy-Item .env.example .env` dans PowerShell), puis adaptez au minimum les paramètres de PostgreSQL, le nom de la base et le secret JWT. Pour une instance PostgreSQL locale, `DB_HOSTS` doit inclure son adresse, par exemple `localhost:5432`. Utilisez un secret JWT aléatoire et gardez le fichier `.env` hors du contrôle de version.

Pour le développement sans serveur de messagerie, laissez `SMTP_HOST` vide; les messages seront simulés dans la console. L’URL `APP_URL` doit correspondre à l’adresse de l’interface pour que les liens de confirmation fonctionnent.

### 4. Démarrer l’API et l’interface

Dans un terminal, démarrez l’API :

```bash
npm start
```

L’API écoute par défaut sur `http://localhost:3000`. Dans un deuxième terminal, servez les fichiers statiques de l’interface. Par exemple avec Python :

```bash
python -m http.server 5501 --directory frontend/public
```

Ouvrez ensuite `http://localhost:5501`. En développement local, l’interface appelle l’API à `http://localhost:3000`, qui sert aussi les fichiers du dossier `product-images/`.

Vérifiez que l’API répond :

```powershell
Invoke-RestMethod http://localhost:3000/health
Invoke-RestMethod http://localhost:3000/api/products
```

La configuration Nginx de l’interface est définie dans `frontend/nginx.conf`. Activez et adaptez le proxy `/api` à l’adresse du backend, puis remplacez le chemin de l’`alias` `/product-images/` par l’emplacement réel des images sur Proxmox.

## API

Les routes protégées nécessitent `Authorization: Bearer <JWT>`.

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Santé de l’instance et accès à la base |
| `POST` | `/api/auth/register` | Public | Créer un compte et demander sa confirmation |
| `POST` | `/api/auth/confirm` | Public | Confirmer le compte depuis le jeton reçu par e-mail |
| `POST` | `/api/auth/login` | Public | Ouvrir une session et obtenir un JWT |
| `GET` | `/api/auth/me` | JWT | Lire le profil courant |
| `POST` | `/api/auth/forgot-password` | Public | Demander un lien de réinitialisation |
| `POST` | `/api/auth/reset-password` | Public | Définir un nouveau mot de passe |
| `GET` | `/api/products` | Public | Lister le catalogue |
| `GET` | `/api/products/:id` | Public | Lire un produit |
| `GET`, `PUT` | `/api/cart`, `/api/cart/items` | JWT | Lire le panier et définir une quantité |
| `DELETE` | `/api/cart/items/:productId`, `/api/cart` | JWT | Retirer un article ou vider le panier |
| `POST` | `/api/orders` | JWT | Créer une commande avec un `Idempotency-Key` au format UUID |
| `GET` | `/api/orders`, `/api/orders/:id` | JWT | Consulter ses commandes |

## Base de données et réplication

Le schéma principal est dans `schema.sql`; `sql/schema.sql` fournit un catalogue informatique d’exemple avec ses images. Le script `sql/seed_products.sql`, à exécuter après le schéma, ajoute également le catalogue complémentaire et ses catégories. Les fichiers d’images correspondants sont dans `product-images/`.

Les tables couvrent les utilisateurs, catégories, produits, paniers et commandes. Les contraintes PostgreSQL complètent les validations de l’API.

Les instructions de réplication en flux se trouvent dans [replication_setup.md](replication_setup.md). Les scripts [promote.sh](promote.sh) et [demote.sh](demote.sh) documentent la promotion du réplica et la resynchronisation de l’ancien primaire. Ils sont destinés à un environnement PostgreSQL Linux : vérifiez et remplacez les paramètres d’hôte, de version et d’identifiants avant toute exécution.

## Vérifications

Après configuration de `.env` et de la base, vérifiez l’intégrité des données :

```bash
npm run check
```

Le script `scripts/check-consistency.js` signale notamment les stocks négatifs, les totaux de commandes incohérents, les commandes sans ligne et les doublons de clés d’idempotence.

Le rapport contient des captures de la réplication, de la répartition des requêtes et de la panne d’une instance applicative. Elles illustrent les résultats observés dans l’environnement de démonstration; elles ne constituent pas des mesures de performance.

## Captures de l’application

Ces captures présentent les principaux parcours de l’interface, exécutée localement depuis la branche `main` : consultation du catalogue, vérification du panier et suivi des commandes et du stock.

Les photos du catalogue sont servies localement depuis [`product-images/`](product-images/); leurs sources et licences sont recensées dans [`SOURCES.md`](product-images/SOURCES.md).

| Catalogue | Panier | Commandes et stock |
| --- | --- | --- |
| <img src="docs/screenshots/catalogue.png" alt="Catalogue PANTA STORE avec les produits, leur stock et les prix en dinars algériens" width="280"> | <img src="docs/screenshots/panier.png" alt="Panier PANTA STORE avec les quantités et le total estimé" width="280"> | <img src="docs/screenshots/commandes-stock.png" alt="Historique des commandes et état du stock dans PANTA STORE" width="280"> |

## Résultats et objectifs atteints

Les captures suivantes, extraites du [rapport PDF](docs/report/rapport-projet-boutique-distribuee.pdf), illustrent les objectifs de distribution et de tolérance aux pannes démontrés dans l’environnement Proxmox. Il s’agit de preuves historiques du rapport, pas d’une nouvelle exécution locale.

### Réplication des données

**Objectif démontré :** le nœud secondaire est en récupération et le primaire signale une connexion de réplication en état `streaming`.

![Résultat PostgreSQL : réplica en récupération et connexion de réplication streaming](docs/evidence/terminal/replication-streaming.pdf-page-13.png)

### Répartition de charge

**Objectif démontré :** les requêtes de santé reçoivent des réponses `200 OK` et sont réparties entre les instances applicatives `s1` et `s2`.

![Résultat de répartition de charge entre s1 et s2](docs/evidence/terminal/load-balancing.pdf-page-17.png)

### Continuité de service

**Objectif démontré :** l’instance restante continue de répondre lorsque l’autre instance applicative est arrêtée; les captures montrent également le retrait puis le retour de `s1`.

![Résultat après l’arrêt de l’instance s2 : s1 continue de répondre](docs/evidence/terminal/app-failure-s2.pdf-page-18.png)

![Résultat du retrait et du retour de l’instance s1](docs/evidence/terminal/app-failure-recovery-s1.pdf-page-17.png)

Pour les légendes détaillées et les limites des preuves, consultez [l’index des captures](docs/evidence/README.md). Le rapport ne fournit pas de mesures de latence ni de test de concurrence reproductible.

L’énoncé demande également un arrêt du primaire PostgreSQL, une bascule, puis des vérifications de lecture/écriture et de durabilité. Les captures affichées ici montrent la réplication en streaming, mais ne documentent pas ce scénario de panne du primaire; il reste à produire une preuve de test avant de conclure à une haute disponibilité complète de la base.

## Compétences et perspectives professionnelles

À l’issue du projet, chaque membre devrait pouvoir expliquer le chemin d’une requête entre les trois tiers, justifier le rôle du répartiteur et de la réplication, et distinguer une réplication active d’une procédure de failover. Il devrait également savoir :

- concevoir une API stateless et des transactions qui protègent l’intégrité du stock et des commandes;
- diagnostiquer une indisponibilité en suivant les health checks, les réponses HTTP et les journaux des instances;
- préparer des tests en fonctionnement normal et dégradé, conserver les preuves et analyser honnêtement les limites observées;
- collaborer via des interfaces claires entre couches, des branches de travail, une documentation partagée et une démonstration reproductible.

Pour rapprocher le projet des pratiques du marché, les prochaines étapes sont de réaliser le test de panne du primaire avec vérification des données avant/après, mesurer les temps de reprise et les pertes éventuelles, automatiser le déploiement et les tests, puis ajouter supervision (journaux, métriques, alertes), sauvegarde/restauration et gestion sûre des secrets. Le durcissement TLS, les contrôles d’accès et les tests de sécurité doivent accompagner ces évolutions.

Ces acquis constituent une base pour des parcours en administration systèmes/réseaux, développement backend, bases de données, DevOps/SRE ou sécurité. Pour un portfolio professionnel, joindre une topologie lisible, un guide de déploiement, des scénarios de reprise reproductibles et des résultats mesurés permet de montrer non seulement que l’application fonctionne, mais aussi que ses choix et ses limites sont compris.

## Encadrement et remerciements

Nous remercions le **Pr Othmane Friha** pour la conception de l’énoncé et l’orientation des objectifs d’architecture distribuée, ainsi que **Mme Lyna Ouriachi**, chargée de TP, pour son accompagnement pratique tout au long de la réalisation du projet. L’organisation de ce travail en quatre couches complémentaires reflète également l’importance de la structuration et du travail collectif dans la conception d’un système distribué.

## Documentation et preuves

- [Rapport du projet (PDF)](docs/report/rapport-projet-boutique-distribuee.pdf) — rapport complet et annexes.
- [Schéma d’architecture distribuée](docs/figures/architecture-distribuee.svg).
- [Diagramme du processus applicatif](docs/figures/processus-application.png) — parcours fonctionnel, distinct de l’architecture.
- [Captures terminal sélectionnées et légendées](docs/evidence/README.md).
- [Guide de réplication PostgreSQL](replication_setup.md).
- [Guide du schéma et de la migration](README_DB.md).

## Structure du dépôt

```text
.
├── docs/
│   ├── evidence/terminal/   # Captures de tests extraites du rapport
│   ├── figures/             # Schémas d’architecture et de processus
│   ├── report/              # Rapport PDF du projet
│   └── screenshots/         # Captures de l’interface de la boutique
├── frontend/
│   ├── public/              # Interface statique
│   └── nginx.conf
├── migrations/              # Migrations PostgreSQL
├── product-images/          # Images du catalogue
├── scripts/                 # Vérification de cohérence et tests
├── sql/                     # Schéma, catalogue et seed complémentaire
│   ├── schema.sql
│   ├── seed_products.sql
│   └── backfill_product_images.sql
├── src/
│   ├── routes/              # Routes REST
│   └── server.js            # Point d’entrée Express
├── schema.sql
├── promote.sh
└── demote.sh
```

## Sécurité et limites connues

- Ne publiez jamais de fichier `.env`, de vrai mot de passe, de jeton ou de clé privée.
- Le PDF original est conservé tel que fourni et contient des identifiants de démonstration dans certaines captures; ne réutilisez pas ces valeurs. Les captures terminal publiées séparément ont été sélectionnées pour ne pas reproduire ces lignes.
- Aucun fichier d’orchestration complet ni configuration HAProxy prête à déployer n’est fourni dans ce dépôt. Le déploiement Proxmox décrit dans le rapport dépend de l’environnement réseau et doit être adapté et vérifié avant utilisation.
- Les Dockerfiles ont été retirés : ils ne faisaient pas partie du déploiement Proxmox/LXC utilisé par le projet.
- Les captures sont des preuves historiques issues du rapport fourni, pas le résultat d’une nouvelle exécution dans l’environnement local.
