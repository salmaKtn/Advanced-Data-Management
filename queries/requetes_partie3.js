// =============================================================================
// Mini-projet MongoDB - Partie 3 : Analyse des donnees (requetes 1 a 19)
// Base : companiesDB   Collection : companies   (jeu de donnees companies.json)
//
// Execution (depuis le conteneur mongo1) :
//   docker cp queries/requetes_partie3.js mongo1:/tmp/requetes_partie3.js
//   docker exec -it mongo1 mongosh "mongodb://mongo1:27017,mongo2:27017,mongo3:27017/?replicaSet=rs0" --file /tmp/requetes_partie3.js
//
// Le script execute TOUTES les requetes meme si l'une echoue. Un resume final
// liste les erreurs et les requetes qui n'ont renvoye aucun resultat.
//
// Structure attendue (schema classique de companies.json) :
//   name, category_code, founded_year, blog_url, number_of_employees,
//   total_money_raised (chaine, ex. "$5.1M"), offices[{city, country_code}],
//   relationships[{is_past, title, person}], competitions[], milestones[],
//   acquisitions[], products[], funding_rounds[{raised_amount, raised_currency_code}]
// =============================================================================

db = db.getSiblingDB("companiesDB");
const c = db.companies;

const erreurs = [];      // requetes qui ont leve une erreur
const videes = [];       // requetes sans aucun resultat (champ a verifier ?)
let total = 0;

// Execute une requete dans un bloc protege.
//  - titre : nom affiche
//  - fn    : fonction qui retourne un curseur (find/aggregate) ou une valeur
//  - n     : nombre maximal de resultats affiches (augmenter pour tout voir)
function run(titre, fn, n = 10) {
  total++;
  print("\n=== " + titre + " ===");
  try {
    const r = fn();
    if (r !== null && typeof r === "object" && typeof r.toArray === "function") {
      // find() accepte .limit() ; aggregate() non : on tronque apres toArray()
      const rows = (typeof r.limit === "function")
        ? r.limit(n).toArray()
        : r.toArray().slice(0, n);
      if (rows.length === 0) {
        print("(aucun resultat)");
        videes.push(titre);
      } else {
        rows.forEach(d => printjson(d));
      }
    } else {
      printjson(r);   // valeur simple (ex. un nombre pour countDocuments)
    }
  } catch (e) {
    print("ERREUR : " + e.message);
    erreurs.push({ requete: titre, message: e.message });
  }
}

// -----------------------------------------------------------------------------
// 1. Lister l'ensemble des noms d'entreprises
// -----------------------------------------------------------------------------
run("Q1 - Noms des entreprises",
  () => c.find({}, { _id: 0, name: 1 }), 3);

// -----------------------------------------------------------------------------
// 2. Nombre total d'entreprises
// -----------------------------------------------------------------------------
run("Q2 - Nombre total d'entreprises",
  () => c.countDocuments({}));

// -----------------------------------------------------------------------------
// 3. Entreprises fondees apres une annee donnee (ici 2010) - documents complets
// -----------------------------------------------------------------------------
run("Q3 - Entreprises fondees apres 2010",
  () => c.find({ founded_year: { $gt: 2010 } }), 3);

// -----------------------------------------------------------------------------
// 4. Entreprises avec une URL de blog renseignee et non nulle
// -----------------------------------------------------------------------------
run("Q4 - Entreprises avec un blog",
  () => c.find(
    { blog_url: { $exists: true, $nin: [null, ""] } },
    { _id: 0, name: 1, blog_url: 1 }
  ));

// -----------------------------------------------------------------------------
// 5. Nombre d'entreprises par secteur (category_code), classement decroissant
// -----------------------------------------------------------------------------
run("Q5 - Entreprises par secteur",
  () => c.aggregate([
    { $group: { _id: "$category_code", total: { $sum: 1 } } },
    { $sort: { total: -1 } }
  ]), 20);

// -----------------------------------------------------------------------------
// 6. Entreprises implantees dans une ville ou un pays cible
// -----------------------------------------------------------------------------
run("Q6a - Entreprises avec un bureau a San Francisco",
  () => c.find(
    { "offices.city": "San Francisco" },
    { _id: 0, name: 1, "offices.city": 1 }
  ));

run("Q6b - Entreprises avec un bureau aux USA",
  () => c.find(
    { "offices.country_code": "USA" },
    { _id: 0, name: 1, "offices.country_code": 1 }
  ));

// -----------------------------------------------------------------------------
// 7. Entreprises dont l'effectif depasse un seuil (ici 500 employes)
// -----------------------------------------------------------------------------
run("Q7 - Entreprises de plus de 500 employes",
  () => c.find(
    { number_of_employees: { $gt: 500 } },
    { _id: 0, name: 1, number_of_employees: 1 }
  ).sort({ number_of_employees: -1 }));

// -----------------------------------------------------------------------------
// 8. Entreprises avec plusieurs fondateurs actifs (tableau relationships)
//    Fondateur actif = is_past a false et titre contenant "founder".
// -----------------------------------------------------------------------------
run("Q8 - Entreprises avec plusieurs fondateurs actifs",
  () => c.find(
    {
      $expr: {
        $gt: [
          {
            $size: {
              $filter: {
                input: { $ifNull: ["$relationships", []] },
                as: "r",
                cond: {
                  $and: [
                    { $eq: ["$$r.is_past", false] },
                    {
                      $regexMatch: {
                        input: { $ifNull: ["$$r.title", ""] },
                        regex: "founder",
                        options: "i"
                      }
                    }
                  ]
                }
              }
            }
          },
          1
        ]
      }
    },
    { _id: 0, name: 1 }
  ));

// -----------------------------------------------------------------------------
// 9. Entreprises ayant leve des fonds (total_money_raised non nul et different de $0)
// -----------------------------------------------------------------------------
run("Q9 - Entreprises avec une levee de fonds",
  () => c.find(
    { total_money_raised: { $exists: true, $nin: [null, "", "$0"] } },
    { _id: 0, name: 1, total_money_raised: 1 }
  ));

// -----------------------------------------------------------------------------
// 10. Entreprises avec des concurrents declares (tableau competitions non vide)
// -----------------------------------------------------------------------------
run("Q10 - Entreprises avec des concurrents",
  () => c.find(
    { "competitions.0": { $exists: true } },
    { _id: 0, name: 1, competitions: 1 }
  ), 3);

// -----------------------------------------------------------------------------
// 11. Historique des jalons (milestones) d'une entreprise precise (ici Zoho)
// -----------------------------------------------------------------------------
run("Q11 - Milestones de Zoho",
  () => c.find({ name: "Zoho" }, { _id: 0, name: 1, milestones: 1 }), 1);

// -----------------------------------------------------------------------------
// 12. Distribution du nombre d'entreprises par annee de fondation
// -----------------------------------------------------------------------------
run("Q12 - Entreprises par annee de fondation",
  () => c.aggregate([
    { $match: { founded_year: { $ne: null } } },
    { $group: { _id: "$founded_year", total: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]), 50);

// -----------------------------------------------------------------------------
// 13. Moyenne du nombre d'employes par categorie (pipeline d'agregation)
// -----------------------------------------------------------------------------
run("Q13 - Moyenne d'employes par categorie",
  () => c.aggregate([
    { $match: { number_of_employees: { $ne: null } } },
    {
      $group: {
        _id: "$category_code",
        moyenne_employes: { $avg: "$number_of_employees" },
        entreprises: { $sum: 1 }
      }
    },
    { $sort: { moyenne_employes: -1 } }
  ]), 20);

// -----------------------------------------------------------------------------
// 14. Entreprises ayant realise plus d'une acquisition (au moins 2 elements)
// -----------------------------------------------------------------------------
run("Q14 - Entreprises avec plus d'une acquisition",
  () => c.find(
    { "acquisitions.1": { $exists: true } },
    { _id: 0, name: 1, nb_acquisitions: { $size: "$acquisitions" } }
  ));

// -----------------------------------------------------------------------------
// 15. Entreprises dont le cumul des financements depasse un seuil
//     (ici 10 millions USD). On somme funding_rounds.raised_amount (devise USD),
//     car total_money_raised est une chaine de caracteres ("$5.1M").
// -----------------------------------------------------------------------------
run("Q15 - Financements cumules > 10 M USD",
  () => c.aggregate([
    {
      $addFields: {
        total_leve_usd: {
          $sum: {
            $map: {
              input: {
                $filter: {
                  input: { $ifNull: ["$funding_rounds", []] },
                  as: "f",
                  cond: { $eq: ["$$f.raised_currency_code", "USD"] }
                }
              },
              as: "f",
              in: { $ifNull: ["$$f.raised_amount", 0] }
            }
          }
        }
      }
    },
    { $match: { total_leve_usd: { $gt: 10000000 } } },
    { $project: { _id: 0, name: 1, total_leve_usd: 1 } },
    { $sort: { total_leve_usd: -1 } }
  ]));

// -----------------------------------------------------------------------------
// 16. Collaborateurs et fonctions d'une entreprise donnee (tableau relationships)
// -----------------------------------------------------------------------------
run("Q16 - Collaborateurs de Zoho",
  () => c.aggregate([
    { $match: { name: "Zoho" } },
    { $unwind: "$relationships" },
    {
      $project: {
        _id: 0,
        entreprise: "$name",
        prenom: "$relationships.person.first_name",
        nom: "$relationships.person.last_name",
        fonction: "$relationships.title",
        ancien: "$relationships.is_past"
      }
    }
  ]), 50);

// -----------------------------------------------------------------------------
// 17. Entreprises avec au moins un produit repertorie (products non vide)
// -----------------------------------------------------------------------------
run("Q17 - Entreprises avec au moins un produit",
  () => c.find(
    { "products.0": { $exists: true } },
    { _id: 0, name: 1, products: 1 }
  ), 3);

// -----------------------------------------------------------------------------
// 18. Entreprises avec un milestone durant une annee donnee (ici 2008)
//     Dans companies.json, le champ annee d'un milestone s'appelle "stoned_year".
//     Si le resume final signale cette requete comme vide, verifier le nom du
//     champ avec : db.companies.findOne({}, { milestones: 1 })
// -----------------------------------------------------------------------------
run("Q18 - Entreprises avec un milestone en 2008",
  () => c.find(
    { "milestones.stoned_year": 2008 },
    { _id: 0, name: 1, milestones: 1 }
  ), 3);

// -----------------------------------------------------------------------------
// 19. Audit de qualite des donnees : valeurs manquantes, types, doublons
// -----------------------------------------------------------------------------

// 19a. Valeurs manquantes ou nulles sur les champs cles
run("Q19a - Valeurs manquantes par champ",
  () => c.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        sans_name: { $sum: { $cond: [{ $in: [{ $type: "$name" }, ["missing", "null"]] }, 1, 0] } },
        sans_category: { $sum: { $cond: [{ $in: [{ $type: "$category_code" }, ["missing", "null"]] }, 1, 0] } },
        sans_founded_year: { $sum: { $cond: [{ $in: [{ $type: "$founded_year" }, ["missing", "null"]] }, 1, 0] } },
        sans_employes: { $sum: { $cond: [{ $in: [{ $type: "$number_of_employees" }, ["missing", "null"]] }, 1, 0] } },
        sans_blog: { $sum: { $cond: [{ $in: [{ $ifNull: ["$blog_url", null] }, [null, ""]] }, 1, 0] } }
      }
    },
    { $project: { _id: 0 } }
  ]));

// 19b. Types errones : attendu numerique ; tout "string" est une anomalie
run("Q19b - Types de founded_year",
  () => c.aggregate([
    { $group: { _id: { $type: "$founded_year" }, total: { $sum: 1 } } },
    { $sort: { total: -1 } }
  ]));

run("Q19b - Types de number_of_employees",
  () => c.aggregate([
    { $group: { _id: { $type: "$number_of_employees" }, total: { $sum: 1 } } },
    { $sort: { total: -1 } }
  ]));

// 19c. Doublons : noms d'entreprises presents plus d'une fois
//      (une liste vide signifie qu'il n'y a pas de doublon : c'est un bon resultat)
run("Q19c - Noms en doublon",
  () => c.aggregate([
    { $group: { _id: "$name", occurrences: { $sum: 1 }, ids: { $push: "$_id" } } },
    { $match: { occurrences: { $gt: 1 } } },
    { $sort: { occurrences: -1 } }
  ]), 20);

// =============================================================================
// RESUME FINAL
// =============================================================================
print("\n\n##############################################");
print("RESUME : " + (total - erreurs.length) + " / " + total + " requetes executees sans erreur");
print("##############################################");

if (erreurs.length > 0) {
  print("\nERREURS (" + erreurs.length + ") :");
  erreurs.forEach(e => print(" - " + e.requete + " -> " + e.message));
} else {
  print("\nAucune erreur.");
}

if (videes.length > 0) {
  print("\nREQUETES SANS RESULTAT (" + videes.length + ") - normal pour Q19c, a verifier sinon :");
  videes.forEach(t => print(" - " + t));
}

print("\n=== Fin du script ===");
