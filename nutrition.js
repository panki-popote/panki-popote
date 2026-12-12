// Panki Popote — valeurs nutritionnelles pour 100 g (généré par outils/generer_nutrition.py)
// Source : Anses, table de composition nutritionnelle des aliments Ciqual 2025, Licence Ouverte.
// v = [kcal, protéines, glucides, dont sucres, lipides, dont AG saturés, fibres, sel] ; g = grammes par unité de l'ingrédient
const NUTRITION = {
  pates: { g: 1000, ciqual: 9810, v: [364, 12.0, 72.7, 2.6, 1.6, 0.3, 2.9, 0.02] }, // Pâtes sèches, standard, crues
  riz: { g: 1000, ciqual: 9100, v: [350, 7.0, 77.5, 0.1, 0.8, 0.2, 1.5, 0.01] }, // Riz blanc, cru
  semoule: { g: 1000, ciqual: 9610, v: [350, 11.8, 69.8, 1.0, 1.3, 0.2, 3.7, 0.0] }, // Semoule de blé dur, crue
  farine: { g: 1000, ciqual: 9435, v: [346, 10.0, 71.5, 1.5, 1.0, 0.0, 3.5, 0.03] }, // Farine de blé tendre ou froment T65
  lentilles_corail: { g: 1000, ciqual: 20535, v: [328, 27.7, 44.9, 1.3, 0.8, 0.1, 15.4, 0.01] }, // Lentille corail, sèche
  lentilles_vertes: { g: 1000, ciqual: 20585, v: [327, 25.1, 44.5, 1.1, 1.8, 0.2, 16.4, 0.01] }, // Lentille verte, sèche
  pois_chiches: { g: 1000, ciqual: 20516, v: [350, 20.5, 47.5, 2.3, 6.0, 0.6, 12.2, 0.06] }, // Pois chiche, sec
  haricots_rouges: { g: 1000, ciqual: 20525, v: [314, 22.5, 46.1, 2.1, 1.1, 0.1, 15.2, 0.03] }, // Haricot rouge, sec
  tomates_concassees: { g: 1000, ciqual: 20137, v: [22, 0.8, 3.1, 2.5, 0.2, 0.0, 1.9, 0.03] }, // Tomate, pelée, appertisée, au jus, non égouttée
  lait_coco: { g: 1010, ciqual: 18041, v: [199, 1.9, 4.3, 2.5, 19.2, 17.0, 0.8, 0.07] }, // Lait de coco
  huile_olive: { g: 915, ciqual: 17270, v: [899, 0.2, 0.0, 0.0, 99.9, 15.2, 0.0, 0.01] }, // Huile d'olive vierge extra
  thon: { g: 1000, ciqual: 26039, v: [143, 26.8, 0.0, 0.0, 3.9, 1.0, 0.0, 0.63] }, // Thon, au naturel, appertisé, égoutté
  tortillas: { g: 40, ciqual: 7815, v: [320, 8.0, 53.0, 2.1, 7.5, 1.4, 2.9, 1.62] }, // Tortilla souple (à garnir), à base de blé
  pain: { g: 250, ciqual: 7001, v: [287, 8.3, 58.3, 2.3, 1.4, 0.5, 2.7, 1.25] }, // Pain blanc (par ex. : baguette, boule…)
  oeufs: { g: 55, ciqual: 22000, v: [140, 12.8, 0.1, 0.1, 9.8, 2.6, 0.0, 0.31] }, // Oeuf cru
  lait: { g: 1030, ciqual: 19041, v: [48, 3.5, 5.0, 5.0, 1.6, 1.0, 0.0, 0.09] }, // Lait demi-écrémé, UHT
  beurre: { g: 1000, ciqual: 16400, v: [753, 0.6, 0.7, 0.7, 83.0, 60.0, 0.0, 0.04] }, // Beurre à 80% MG minimum, doux
  creme: { g: 1000, ciqual: 19410, v: [285, 2.3, 1.4, 1.4, 29.9, 19.5, 3.0, 0.07] }, // Crème 30% MG, épaisse, rayon frais
  fromage_rape: { g: 1000, ciqual: 12118, v: [368, 27.6, 0.6, 0.0, 28.2, 18.1, 0.0, 0.68] }, // Emmental ou emmenthal, râpé
  feta: { g: 1000, ciqual: 12066, v: [284, 15.1, 0.5, 0.0, 24.3, 16.8, 0.2, 2.27] }, // Feta, au lait de brebis 70% minimum et lait de chèvre 30% maximum
  yaourt: { g: 125, ciqual: 19593, v: [50, 3.8, 4.3, 4.0, 1.7, 1.1, 0.0, 0.1] }, // Yaourt ou lait fermenté, nature
  jambon: { g: 1000, ciqual: 28900, v: [113, 21.0, 0.8, 0.7, 2.8, 1.1, 0.2, 1.97] }, // Jambon cuit, supérieur
  lardons: { g: 1000, ciqual: 28501, v: [269, 16.6, 1.0, 0.8, 22.1, 7.9, 0.4, 2.83] }, // Lardon nature, cru
  poulet: { g: 1000, ciqual: 36002, v: [192, 17.3, 0.0, 0.0, 13.5, 3.9, 0.0, 0.21] }, // Poulet, cuisse, viande et peau crue
  boeuf_hache: { g: 1000, ciqual: 6254, v: [215, 20.2, 0.5, 0.0, 14.8, 6.9, 0.0, 0.1] }, // Boeuf, steak haché 15% MG cru
  pommes_de_terre: { g: 1000, ciqual: 4008, v: [80, 2.0, 16.2, 0.8, 0.1, 0.0, 2.2, 0.0] }, // Pomme de terre, sans peau, crue
  carottes: { g: 1000, ciqual: 20009, v: [30, 0.8, 5.2, 4.8, 0.5, 0.1, 2.9, 0.12] }, // Carotte, crue
  oignons: { g: 1000, ciqual: 20034, v: [39, 1.1, 6.2, 4.8, 0.6, 0.2, 1.7, 0.1] }, // Oignon, cru
  ail: { g: 40, ciqual: 11000, v: [109, 5.3, 18.6, 1.2, 0.5, 0.0, 5.8, 0.02] }, // Ail, cru
  poireaux: { g: 1000, ciqual: 20039, v: [30, 1.5, 4.5, 3.9, 0.3, 0.0, 1.8, 0.05] }, // Poireau, cru
  courgettes: { g: 1000, ciqual: 20020, v: [17, 1.2, 1.8, 1.7, 0.3, 0.1, 1.0, 0.02] }, // Courgette, chair et peau, crue
  tomates: { g: 1000, ciqual: 20276, v: [18, 0.5, 3.4, 3.0, 0.5, 0.0, 1.0, 0.01] }, // Tomate ronde, crue
  poivrons: { g: 1000, ciqual: 20087, v: [34, 1.1, 6.0, 4.8, 0.5, 0.0, 3.2, 0.01] }, // Poivron rouge, cru
  aubergines: { g: 1000, ciqual: 20053, v: [23, 1.0, 2.7, 2.7, 0.2, 0.0, 3.0, 0.01] }, // Aubergine, crue
  potiron: { g: 1000, ciqual: 20044, v: [20, 1.1, 3.5, 1.9, 0.1, 0.1, 0.5, 0.0] }, // Potiron, cru
  chou: { g: 1000, ciqual: 20069, v: [24, 1.4, 2.7, 2.7, 0.1, 0.0, 2.5, 0.05] }, // Chou vert, cru
  epinards: { g: 1000, ciqual: 20059, v: [33, 2.7, 3.1, 0.5, 0.4, 0.1, 2.6, 0.2] }, // Épinard, cru
  champignons: { g: 1000, ciqual: 20056, v: [21, 2.1, 1.8, 1.6, 0.4, 0.1, 1.0, 0.1] }, // Champignon de Paris ou champignon de couche, cru
  brocoli: { g: 1000, ciqual: 20057, v: [32, 2.9, 2.1, 1.7, 0.4, 0.1, 2.6, 0.07] }, // Brocoli, cru
  haricots_verts: { g: 1000, ciqual: 20061, v: [32, 1.8, 4.1, 3.3, 0.2, 0.1, 2.7, 0.01] }, // Haricot vert, cru
  salade: { g: 300, ciqual: 20031, v: [15, 1.4, 1.2, 0.7, 0.2, 0.0, 1.1, 0.02] }, // Laitue, crue
  citron: { g: 80, ciqual: 13009, v: [24, 0.2, 1.6, 0.8, 0.5, 0.0, 0.5, 0.01] }, // Citron, chair sans peau, sans pépins, cru
  pommes: { g: 1000, ciqual: 13039, v: [54, 0.2, 11.6, 10.6, 0.2, 0.1, 1.4, 0.0] }, // Pomme, chair et peau, crue
  tofu: { g: 1000, ciqual: 20904, v: [147, 13.4, 2.9, 0.6, 8.5, 1.4, 0.5, 0.03] }, // Tofu nature, préemballé
  pois_casses: { g: 1000, ciqual: 20515, v: [347, 23.8, 47.5, 2.6, 1.2, 0.2, 25.5, 0.04] }, // Pois cassé, sec
  boisson_vegetale: { g: 1030, ciqual: 18900, v: [42, 3.2, 1.9, 0.5, 2.1, 0.3, 0.7, 0.05] }, // Boisson au soja, nature, non enrichie, préemballée
  colin: { g: 1000, ciqual: 26047, v: [82, 19.8, 0.0, 0.0, 0.4, 0.1, 0.0, 0.2] }, // Lieu noir, surgelé, cru
  petits_pois: { g: 1000, ciqual: 20084, v: [78, 5.9, 9.5, 3.8, 0.4, 0.1, 6.5, 0.09] }, // Petits pois, surgelés, crus
  concombre: { g: 1000, ciqual: 20019, v: [17, 0.7, 2.9, 1.7, 0.1, 0.0, 0.5, 0.01] }, // Concombre, chair et peau, cru
  chou_fleur: { g: 700, ciqual: 20016, v: [25, 1.8, 2.1, 1.7, 0.7, 0.2, 2.2, 0.01] }, // Chou-fleur, cru
  patate_douce: { g: 1000, ciqual: 4101, v: [81, 1.6, 17.1, 4.2, 0.1, 0.0, 3.0, 0.14] }, // Patate douce, crue
  echalotes: { g: 1000, ciqual: 20097, v: [62, 1.8, 12.2, 3.3, 0.5, 0.0, 2.6, 0.01] }, // Échalote, crue
  betterave: { g: 1000, ciqual: 20003, v: [42, 1.4, 7.1, 6.7, 0.4, 0.1, 2.5, 0.23] }, // Betterave rouge, cuite
  navets: { g: 1000, ciqual: 20064, v: [26, 0.9, 4.4, 3.7, 0.1, 0.0, 1.8, 0.17] }, // Navet, pelé, cru
  celeri_rave: { g: 1000, ciqual: 20055, v: [26, 1.4, 4.0, 1.6, 0.5, 0.0, 4.5, 0.09] }, // Céleri-rave, cru
  panais: { g: 1000, ciqual: 20181, v: [68, 1.2, 12.6, 4.8, 0.3, 0.1, 4.9, 0.03] }, // Panais, cru
  endives: { g: 1000, ciqual: 20026, v: [17, 1.2, 2.8, 2.4, 0.5, 0.0, 1.1, 0.01] }, // Endive, crue
  fenouil: { g: 1000, ciqual: 20028, v: [18, 1.0, 2.6, 2.2, 0.5, 0.0, 2.6, 0.06] }, // Fenouil, cru
  radis: { g: 150, ciqual: 20045, v: [11, 0.9, 1.5, 1.1, 0.5, 0.0, 1.4, 0.04] }, // Radis rouge, cru
  avocat: { g: 150, ciqual: 13004, v: [203, 1.6, 0.0, 0.4, 20.6, 4.5, 3.6, 0.01] }, // Avocat, chair sans peau, sans noyau, cru
  bananes: { g: 1000, ciqual: 13005, v: [88, 1.1, 19.7, 15.6, 0.5, 0.0, 2.7, 0.01] }, // Banane, chair sans peau, crue
  oranges: { g: 1000, ciqual: 13034, v: [42, 0.8, 8.0, 7.6, 0.5, 0.0, 2.7, 0.01] }, // Orange, chair sans peau, sans pépins, crue
  clementines: { g: 1000, ciqual: 13024, v: [46, 0.8, 9.2, 8.6, 0.5, 0.0, 1.7, 0.01] }, // Clémentine ou mandarine, chair sans peau, sans pépins, crue
  poires: { g: 1000, ciqual: 13037, v: [57, 0.4, 12.3, 9.8, 0.3, 0.1, 2.9, 0.0] }, // Poire, chair et peau, crue
  kiwis: { g: 1000, ciqual: 13021, v: [61, 0.9, 11.0, 8.9, 0.6, 0.1, 2.4, 0.01] }, // Kiwi, chair sans peau, avec pépins, cru
  fraises: { g: 1000, ciqual: 13014, v: [35, 0.6, 6.0, 5.6, 0.5, 0.0, 3.8, 0.01] }, // Fraise, crue
  persil: { g: 30, ciqual: 11014, v: [42, 3.0, 4.1, 0.8, 0.6, 0.1, 4.3, 0.13] }, // Persil, frais
  basilic: { g: 25, ciqual: 11033, v: [35, 3.1, 3.4, 0.3, 0.6, 0.0, 1.6, 0.01] }, // Basilic, frais
  haricots_blancs: { g: 1000, ciqual: 20501, v: [307, 23.4, 43.9, 0.0, 0.8, 0.2, 15.2, 0.04] }, // Haricot blanc, sec
  flocons_avoine: { g: 1000, ciqual: 32140, v: [369, 10.6, 57.7, 1.0, 7.8, 1.4, 11.2, 0.01] }, // Flocons d'avoine
  sucre: { g: 1000, ciqual: 31016, v: [399, 0.0, 99.7, 99.7, 0.0, 0.0, 0.0, 0.01] }, // Sucre blanc
  sauce_soja: { g: 1150, ciqual: 11104, v: [40, 7.2, 1.7, 0.0, 0.5, 0.0, 0.9, 13.12] }, // Sauce soja, préemballée
  vinaigre: { g: 1010, ciqual: 11018, v: [22, 0.0, 0.9, 0.0, 0.1, 0.0, 0.0, 0.01] }, // Vinaigre
  huile_tournesol: { g: 920, ciqual: 17440, v: [900, 0.2, 0.0, 0.0, 100.0, 11.1, 0.0, 0.03] }, // Huile de tournesol
  moutarde: { g: 1000, ciqual: 11013, v: [151, 6.9, 4.3, 1.7, 11.2, 1.1, 1.0, 5.75] }, // Moutarde
  concentre_tomate: { g: 1000, ciqual: 20068, v: [99, 4.4, 17.1, 13.3, 0.5, 0.1, 4.2, 0.27] }, // Tomate, concentré, appertisé
  bouillon: { g: 10, ciqual: 11041, v: [287, 9.7, 26.0, 0.0, 16.0, 7.8, 0.5, 47.75] }, // Bouillon de légumes, déshydraté
  miel: { g: 1000, ciqual: 31008, v: [331, 0.7, 82.1, 81.1, 0.0, 0.0, 0.0, 0.01] }, // Miel
  chocolat_noir: { g: 1000, ciqual: 31085, v: [546, 6.4, 51.4, 41.6, 33.1, 22.0, 8.8, 0.01] }, // Chocolat noir 40% de cacao et plus, à pâtisser, tablette
  noix: { g: 1000, ciqual: 15005, v: [709, 13.3, 6.9, 3.0, 67.3, 6.5, 6.7, 0.01] }, // Noix, cerneau, séchée
  amandes: { g: 1000, ciqual: 15000, v: [615, 18.8, 9.5, 4.2, 51.3, 4.1, 12.5, 0.01] }, // Amande, avec peau, sans sel ajouté
  raisins_secs: { g: 1000, ciqual: 13046, v: [322, 3.0, 73.2, 70.3, 0.9, 0.3, 4.2, 0.01] }, // Raisin sec
  mais: { g: 1000, ciqual: 20066, v: [105, 2.7, 18.3, 2.4, 1.7, 0.3, 3.1, 0.59] }, // Maïs doux, appertisé, égoutté
  polenta: { g: 1000, ciqual: 9614, v: [350, 7.9, 74.0, 0.0, 1.8, 0.0, 3.2, 0.0] }, // Polenta ou semoule de maïs, précuite, à cuire
  nouilles: { g: 1000, ciqual: 9863, v: [371, 11.9, 71.0, 0.5, 3.0, 1.0, 4.0, 0.99] }, // Pâtes ou nouilles asiatiques sèches, au blé et aux oeufs, nature, crues
  sardines: { g: 1000, ciqual: 26034, v: [217, 23.3, 0.3, 0.0, 13.7, 3.1, 0.0, 0.75] }, // Sardine, à l'huile, appertisée, égouttée
  pain_mie: { g: 500, ciqual: 7200, v: [279, 7.1, 50.4, 6.1, 4.4, 0.5, 2.8, 1.07] }, // Pain de mie blanc, préemballé
  pate_feuilletee: { g: 230, ciqual: 23424, v: [370, 5.5, 40.0, 3.0, 20.0, 14.0, 3.0, 1.68] }, // Pâte feuilletée, pur beurre, préemballée, crue
  pate_brisee: { g: 230, ciqual: 23414, v: [390, 5.9, 45.0, 2.5, 20.0, 13.0, 2.0, 1.69] }, // Pâte brisée, pur beurre, préemballée, crue
  mozzarella: { g: 1000, ciqual: 19590, v: [227, 16.5, 0.7, 0.7, 17.7, 11.7, 0.0, 0.6] }, // Mozzarella au lait de vache
  parmesan: { g: 1000, ciqual: 12120, v: [411, 31.1, 1.1, 0.0, 31.0, 20.6, 0.0, 1.57] }, // Parmesan
  chevre: { g: 1000, ciqual: 12812, v: [285, 18.8, 0.0, 0.0, 23.3, 16.2, 0.0, 1.57] }, // Fromage de chèvre bûche
  comte: { g: 1000, ciqual: 12110, v: [413, 27.8, 0.0, 0.0, 33.8, 21.7, 0.0, 1.01] }, // Comté
  ricotta: { g: 1000, ciqual: 19585, v: [145, 8.1, 4.1, 3.7, 10.7, 7.4, 0.0, 0.2] }, // Ricotta
  dinde: { g: 1000, ciqual: 36304, v: [108, 23.7, 0.0, 0.0, 1.5, 0.3, 0.0, 0.28] }, // Dinde, escalope crue
  saucisses: { g: 1000, ciqual: 30110, v: [321, 13.3, 0.6, 0.5, 29.5, 11.3, 0.0, 1.87] }, // Saucisse de Toulouse crue
  merguez: { g: 1000, ciqual: 30151, v: [381, 12.8, 0.0, 0.0, 36.3, 0.0, 0.0, 0.0] }, // Merguez crue (aliment moyen)
  agneau: { g: 1000, ciqual: 21504, v: [170, 18.3, 0.5, 0.5, 10.6, 3.9, 0.0, 0.2] }, // Agneau, épaule crue
  chorizo: { g: 1000, ciqual: 30315, v: [425, 23.5, 1.2, 1.2, 36.1, 14.3, 0.9, 4.22] }, // Chorizo
  saumon: { g: 1000, ciqual: 26036, v: [193, 20.5, 0.0, 0.0, 12.4, 2.1, 0.2, 0.11] }, // Saumon, élevage, cru
  cabillaud: { g: 1000, ciqual: 26043, v: [77, 18.1, 0.0, 0.0, 0.6, 0.1, 0.2, 0.16] }, // Cabillaud, cru
  crevettes: { g: 1000, ciqual: 10007, v: [91, 20.5, 0.2, 0.0, 0.8, 0.2, 0.0, 1.6] }, // Crevette, cuite
  moules: { g: 1000, ciqual: 10014, v: [72, 11.2, 2.7, 0.0, 1.8, 0.4, 0.0, 0.85] }, // Moule commune, crue
  encornets: { g: 1000, ciqual: 10001, v: [77, 14.4, 2.2, 0.0, 1.2, 0.3, 0.0, 0.61] }, // Calmar ou calamar ou encornet, cru
  anchois: { g: 1000, ciqual: 26177, v: [199, 24.9, 0.0, 0.0, 11.0, 1.6, 0.0, 9.0] }, // Anchois, filets, salés, à l'huile, semi-conserve, égouttés
  porc: { g: 1000, ciqual: 28302, v: [238, 17.1, 0.1, 0.0, 18.8, 5.4, 0.0, 0.18] }, // Porc, échine crue
  boeuf_steak: { g: 1000, ciqual: 6103, v: [231, 19.4, 0.0, 0.0, 17.1, 8.1, 0.0, 0.07] }, // Boeuf, entrecôte crue
  morbier: { g: 1000, ciqual: 12743, v: [355, 22.8, 0.0, 0.0, 29.2, 19.2, 0.0, 1.41] }, // Morbier
  quinoa: { g: 1000, ciqual: 9340, v: [358, 13.2, 58.1, 0.0, 6.1, 0.7, 7.0, 0.01] }, // Quinoa, cru
  boulghour: { g: 1000, ciqual: 9690, v: [347, 11.7, 65.8, 0.4, 1.4, 0.2, 10.5, 0.04] }, // Boulgour de blé, cru
  farine_sarrasin: { g: 1000, ciqual: 9540, v: [348, 11.5, 68.4, 0.0, 2.2, 0.6, 4.2, 0.06] }, // Farine de sarrasin
  riz_gluant: { g: 1000, ciqual: 9100, v: [350, 7.0, 77.5, 0.1, 0.8, 0.2, 1.5, 0.01] }, // Riz blanc, cru
  tahini: { g: 1000, ciqual: 15203, v: [631, 17.7, 13.8, 0.5, 53.4, 7.5, 7.0, 0.19] }, // Tahin ou purée de sésame
  beurre_cacahuete: { g: 1000, ciqual: 15202, v: [643, 22.2, 17.3, 10.5, 51.4, 10.1, 5.0, 1.06] }, // Beurre de cacahuète ou pâte d'arachide
  olives: { g: 1000, ciqual: 13186, v: [182, 1.4, 0.3, 0.0, 18.0, 2.2, 6.5, 2.09] }, // Olive noire (aliment moyen)
  feuilles_brick: { g: 170, ciqual: 51550, v: [283, 7.0, 59.0, 2.0, 1.5, 0.1, 2.5, 3.25] }, // Feuille de brick ou khatfa, préemballée
  gingembre: { g: 1000, ciqual: 11074, v: [33, 1.1, 3.4, 1.0, 1.1, 0.1, 2.7, 0.02] }, // Gingembre, racine fraîche
  coriandre: { g: 30, ciqual: 11094, v: [22, 2.1, 0.9, 0.9, 0.5, 0.0, 2.8, 0.12] }, // Coriandre, fraiche
  menthe: { g: 25, ciqual: 11027, v: [58, 3.5, 5.3, 5.3, 0.8, 0.2, 7.4, 0.08] }, // Menthe, fraîche
  citron_vert: { g: 50, ciqual: 13067, v: [39, 1.1, 3.1, 2.1, 0.3, 0.0, 4.3, 0.01] }, // Citron vert ou lime, chair sans peau, sans pépins, cru
  veau: { g: 1000, ciqual: 6560, v: [124, 20.7, 0.0, 0.0, 4.6, 1.6, 0.0, 0.15] }, // Veau, épaule crue
  boudin_noir: { g: 1000, ciqual: 8703, v: [297, 12.2, 0.3, 0.2, 27.1, 9.6, 1.4, 1.44] }, // Boudin noir, à cuire
  ananas: { g: 600, ciqual: 13002, v: [52, 0.2, 11.7, 10.5, 0.5, 0.0, 1.2, 0.01] }, // Ananas, chair sans peau, cru
};
