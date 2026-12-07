# Captures terminal du rapport

Les images ci-dessous sont extraites de l’annexe de tests du [rapport PDF](../report/rapport-projet-boutique-distribuee.pdf). Elles documentent l’environnement de démonstration Proxmox décrit dans le rapport; elles ne correspondent pas à une nouvelle exécution locale.

Une sélection de ces preuves est également présentée dans la section [Résultats et objectifs atteints du README](../../README.md#résultats-et-objectifs-atteints).

Les captures ont été sélectionnées pour montrer les résultats utiles sans reproduire les lignes de commande contenant les identifiants de démonstration. Les numéros indiqués sont ceux des pages du fichier PDF.

## Réplication PostgreSQL

Page 13 — le réplica est en récupération (`pg_is_in_recovery = true`) et le primaire voit une connexion en état `streaming` asynchrone.

![État de la réplication PostgreSQL](terminal/replication-streaming.pdf-page-13.png)

## Répartition de charge et disponibilité applicative

Page 17 — les réponses de santé alternent entre `s1` et `s2`, puis montrent le retrait et le retour de `s1`.

![Répartition et reprise de l’instance s1](terminal/app-failure-recovery-s1.pdf-page-17.png)

Page 17 — réponses `200 OK` alternées entre les deux instances lors du test de répartition de charge.

![Répartition des requêtes entre s1 et s2](terminal/load-balancing.pdf-page-17.png)

Page 18 — après l’arrêt de `s2`, les requêtes de santé restent servies par `s1`.

![Disponibilité après l’arrêt de l’instance s2](terminal/app-failure-s2.pdf-page-18.png)
