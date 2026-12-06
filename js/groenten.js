// Moestuingewassen: groenten, kruiden voor de keuken en meerjarige eetbare gewassen, met teeltgegevens.
// Namen volgens "Nederlandse namen van cultuurplanten, standaardlijst 2024" (Naktuinbouw & NVBT).
// Teeltgegevens (afstanden, maanden) zijn gangbare waarden voor de Nederlandse volle grond; de zaadzak gaat voor.
//
// Per gewas: [id, naam, Latijnse naam, familie, hoogte cm, rijafstand cm, plantafstand in de rij cm, licht,
//   zaaien binnen/onder glas, zaaien buiten, uitplanten, oogsten, kenmerken, rassen, goede buren, slechte buren]
// Maanden als '3-4' of '3-4,8'; licht 'z' (zon) of 'zh' (zon of halfschaduw).
// Kenmerken: m = meerjarig, k = liefst in de kas of op een warme plek, v = vorstgevoelig (na de ijsheiligen),
//   r = klimt of ranken (steun nodig), w = blijft in de winter staan, d = diep wortelend.

import { addPlants } from './plantdb.js';
import { ornFor } from './siergroente.js';

/** Plantenfamilies, met de groep voor wisselteelt (vier vakken). */
export const FAMILIES = {
  kool: { name: 'Koolachtigen', lat: 'Brassicaceae', rot: 'kool', color: '#5f8f55' },
  peul: { name: 'Vlinderbloemigen', lat: 'Fabaceae', rot: 'peul', color: '#8fbf6a' },
  nacht: { name: 'Nachtschadefamilie', lat: 'Solanaceae', rot: 'vrucht', color: '#c0483a' },
  komkommer: { name: 'Komkommerfamilie', lat: 'Cucurbitaceae', rot: 'vrucht', color: '#e2a93b' },
  scherm: { name: 'Schermbloemigen', lat: 'Apiaceae', rot: 'wortel', color: '#e07a2e' },
  ui: { name: 'Uiachtigen', lat: 'Amaryllidaceae', rot: 'wortel', color: '#c9b37a' },
  biet: { name: 'Amarantenfamilie', lat: 'Amaranthaceae', rot: 'blad', color: '#9c2f4f' },
  composiet: { name: 'Composieten', lat: 'Asteraceae', rot: 'blad', color: '#9cc26a' },
  overig: { name: 'Overige', lat: '', rot: 'blad', color: '#7fae5c' },
};

/** Wisselteelt in vier vakken: elk jaar schuift elke groep één vak op. */
export const ROTATION = {
  kool: { name: 'Koolgewassen', next: 'wortel' },
  peul: { name: 'Peulvruchten', next: 'kool' },
  vrucht: { name: 'Vruchtgewassen', next: 'peul' },
  wortel: { name: 'Wortel- en uigewassen', next: 'vrucht' },
  blad: { name: 'Bladgewassen (passen overal tussen)', next: null },
};

const G = [
  // ---- koolachtigen
  ['bloemkool', 'Bloemkool', 'Brassica oleracea Cauliflower Grp', 'kool', 50, 60, 50, 'z', '3-4', '', '5-6', '7-10', '', ['Neckarperle', 'Clapton F1', 'Graffiti F1'], ['selderij', 'ui', 'tuinbonen'], ['aardbei']],
  ['broccoli', 'Broccoli', 'Brassica oleracea Broccoli Grp', 'kool', 60, 60, 45, 'z', '3-5', '', '5-6', '7-10', '', ['Calabrese', 'Ironman F1', 'Rudolph'], ['selderij', 'ui'], ['aardbei']],
  ['spruitkool', 'Spruitkool', 'Brassica oleracea Brussels Sprouts Grp', 'kool', 90, 70, 60, 'z', '3-4', '', '5-6', '10-2', 'w', ['Groninger', 'Brigitte F1', 'Rubine'], ['selderij', 'ui'], ['aardbei']],
  ['boerenkool', 'Boerenkool', 'Brassica oleracea Curly Kale Grp', 'kool', 70, 60, 50, 'z', '', '4-6', '6-7', '10-3', 'w', ['Westlandse Herfst', 'Lerchenzungen', 'Nero di Toscana', 'Redbor F1'], ['selderij', 'ui'], ['aardbei']],
  ['daubenton', 'Meerjarige boerenkool', 'Brassica oleracea Ramosa Grp', 'kool', 100, 80, 70, 'zh', '', '', '4-5,9', '1-12', 'mw', ['Daubenton', 'Daubenton Variegata'], ['ui'], ['aardbei']],
  ['wittekool', 'Wittekool', 'Brassica oleracea White Cabbage Grp', 'kool', 40, 60, 50, 'z', '3-4', '5', '5-6', '7-11', '', ['Rivera', 'Langedijker Bewaar'], ['selderij', 'ui'], ['aardbei']],
  ['spitskool', 'Spitskool', 'Brassica oleracea White Cabbage Grp', 'kool', 35, 50, 40, 'z', '2-4', '', '4-5', '6-8', '', ['Duncan F1', 'Express', 'Caraflex F1'], ['selderij', 'sla'], ['aardbei']],
  ['rodekool', 'Rodekool', 'Brassica oleracea Red Cabbage Grp', 'kool', 40, 60, 50, 'z', '3-4', '', '5-6', '8-11', '', ['Rodima', 'Langedijker Bewaar'], ['selderij', 'ui'], ['aardbei']],
  ['savooiekool', 'Savooiekool', 'Brassica oleracea Savoy Cabbage Grp', 'kool', 40, 60, 50, 'z', '4-5', '', '5-6', '9-2', 'w', ['Wirosa F1', 'Vertus'], ['selderij'], ['aardbei']],
  ['koolrabi', 'Koolrabi', 'Brassica oleracea Kohlrabi Grp', 'kool', 30, 30, 25, 'zh', '3-4', '4-7', '4-8', '6-10', '', ['Lanro', 'Azur Star', 'Superschmelz'], ['sla', 'biet'], ['aardbei']],
  ['paksoi', 'Paksoi', 'Brassica rapa Pak Choi Grp', 'kool', 30, 30, 25, 'zh', '', '4-5,7-8', '', '5-6,8-10', '', ['Joi Choi F1', 'Red Choi'], ['sla'], []],
  ['chinese_kool', 'Chinese kool', 'Brassica rapa Pekinensis Grp', 'kool', 40, 40, 35, 'zh', '', '7', '', '9-11', '', ['Granaat'], ['sla'], []],
  ['raapstelen', 'Raapstelen', 'Brassica rapa Komatsuna Grp', 'kool', 25, 20, 3, 'zh', '', '3-5,8-9', '', '4-6,9-10', '', [], ['sla'], []],
  ['meiraap', 'Meiraap', 'Brassica rapa Rapifera Grp', 'kool', 30, 25, 10, 'zh', '', '3-5,7-8', '', '5-6,9-11', '', ['Milan White', 'Purple Top'], ['sla', 'erwt'], []],
  ['radijs', 'Radijs', 'Raphanus sativus Small Radish Grp', 'kool', 15, 15, 3, 'zh', '2', '3-9', '', '4-10', '', ['Cherry Belle', 'French Breakfast', 'Rudi'], ['sla', 'wortel', 'erwt'], []],
  ['rammenas', 'Rammenas', 'Raphanus sativus Black Radish Grp', 'kool', 30, 25, 10, 'zh', '', '7-8', '', '10-12', '', ['Zwarte Ronde Winter'], [], []],
  ['rucola', 'Rucola', 'Eruca vesicaria', 'kool', 30, 15, 5, 'zh', '', '3-9', '', '4-10', '', ['Rucola Coltivata', 'Wilde rucola'], ['sla'], []],
  ['tuinkers', 'Tuinkers', 'Lepidium sativum', 'kool', 15, 10, 2, 'zh', '', '3-9', '', '3-10', '', [], [], []],
  ['mosterdblad', 'Sareptamosterd', 'Brassica juncea', 'kool', 40, 25, 15, 'zh', '', '3-5,8-9', '', '4-6,9-11', '', ['Red Giant', 'Green in Snow'], [], []],
  // ---- vlinderbloemigen
  ['stamboon', 'Stamboon', 'Phaseolus vulgaris Dwarf French Bean Grp', 'peul', 45, 40, 10, 'z', '4', '5-7', '5', '7-9', 'v', ['Speedy', 'Maxi', 'Purple Teepee', 'Delinel'], ['aardbei', 'komkommer', 'bonenkruid', 'biet'], ['ui', 'knoflook', 'prei', 'venkel']],
  ['stokboon', 'Stokboon', 'Phaseolus vulgaris Climbing French Bean Grp', 'peul', 250, 80, 20, 'z', '4', '5-6', '5', '7-10', 'vr', ['Cobra', 'Blauhilde', 'Neckarkönigin', 'Helda'], ['mais', 'pompoen', 'bonenkruid'], ['ui', 'knoflook', 'venkel']],
  ['pronkboon', 'Pronkboon', 'Phaseolus coccineus', 'peul', 300, 80, 25, 'z', '4', '5-6', '5', '7-10', 'vr', ['Lady Di', 'Painted Lady', 'White Lady'], ['mais', 'pompoen'], ['ui', 'knoflook']],
  ['tuinboon', 'Tuinboon', 'Vicia faba', 'peul', 100, 50, 15, 'z', '2-3', '3-4,11', '3-4', '6-7', '', ['Witkiem', 'Driemaal Wit', 'Karmazyn', 'Aquadulce'], ['bonenkruid', 'sla', 'spinazie'], ['ui', 'knoflook']],
  ['doperwt', 'Doperwt', 'Pisum sativum (garden pea)', 'peul', 80, 50, 4, 'zh', '2-3', '3-5', '', '6-7', 'r', ['Kelvedon Wonder', 'Hurst Green Shaft', 'Rondo'], ['wortel', 'radijs', 'sla'], ['ui', 'knoflook', 'prei']],
  ['peul', 'Peul', 'Pisum sativum (snow pea)', 'peul', 120, 50, 4, 'zh', '2-3', '3-5', '', '6-7', 'r', ['Norli', 'Carouby de Maussane', 'Golden Sweet'], ['wortel', 'radijs'], ['ui', 'knoflook']],
  ['sugarsnap', 'Sugarsnap', 'Pisum sativum (sugar snap)', 'peul', 150, 50, 4, 'zh', '2-3', '3-5', '', '6-7', 'r', ['Sugar Ann', 'Cascadia', 'Sugar Snap'], ['wortel', 'radijs'], ['ui', 'knoflook']],
  // ---- nachtschade
  ['tomaat', 'Tomaat', 'Solanum lycopersicum', 'nacht', 180, 80, 60, 'z', '3-4', '', '5', '7-10', 'vkr', ['Moneymaker', 'Matina', 'Gardener\'s Delight', 'Black Cherry', 'Sungold F1', 'Coeur de Boeuf', 'San Marzano', 'Ailsa Craig'], ['basilicum', 'afrikaantje', 'peterselie', 'wortel'], ['aardappel', 'venkel', 'komkommer']],
  ['paprika', 'Paprika', 'Capsicum annuum (sweet pepper)', 'nacht', 70, 60, 50, 'z', '2-3', '', '5', '8-10', 'vk', ['California Wonder', 'Ramiro', 'Snackpaprika Lunchbox'], ['basilicum', 'ui'], ['venkel']],
  ['peper', 'Peper', 'Capsicum annuum (chilli pepper)', 'nacht', 60, 50, 40, 'z', '2-3', '', '5', '8-10', 'vk', ['Jalapeño', 'Cayenne', 'Habanero', 'Padrón'], ['basilicum'], ['venkel']],
  ['aubergine', 'Aubergine', 'Solanum melongena', 'nacht', 80, 70, 50, 'z', '2-3', '', '5', '8-10', 'vk', ['Black Beauty', 'Listada de Gandia', 'Moneymaker F1'], ['stamboon', 'basilicum'], ['venkel']],
  ['aardappel', 'Aardappel', 'Solanum tuberosum', 'nacht', 60, 70, 35, 'z', '', '4-5', '4-5', '6-9', 'v', ['Doré', 'Bintje', 'Charlotte', 'Agria', 'Ratte', 'Nicola'], ['tuinboon', 'goudsbloem', 'afrikaantje'], ['tomaat', 'pompoen', 'komkommer', 'zonnebloem']],
  ['tomatillo', 'Tomatillo', 'Physalis philadelphica', 'nacht', 100, 90, 70, 'z', '3-4', '', '5', '8-10', 'v', ['Verde', 'Purple'], [], []],
  // ---- komkommerfamilie
  ['komkommer', 'Komkommer', 'Cucumis sativus', 'komkommer', 200, 100, 50, 'z', '4', '5-6', '5-6', '7-9', 'vkr', ['Marketmore', 'La Diva', 'Tanja', 'Mini Munch F1'], ['dille', 'stamboon', 'sla', 'mais'], ['aardappel', 'tomaat', 'radijs']],
  ['augurk', 'Augurk', 'Cucumis sativus (gherkin)', 'komkommer', 100, 100, 50, 'z', '4', '5-6', '5-6', '7-9', 'vr', ['Hokus', 'Vorgebirgstrauben'], ['dille', 'stamboon'], ['aardappel']],
  ['courgette', 'Courgette', 'Cucurbita pepo (courgette)', 'komkommer', 60, 100, 100, 'z', '4-5', '5-6', '5-6', '7-10', 'v', ['Black Beauty', 'Defender F1', 'Gold Rush', 'Ronde de Nice'], ['mais', 'stokboon', 'Oost-Indische kers'], ['aardappel']],
  ['pompoen', 'Pompoen', 'Cucurbita maxima', 'komkommer', 50, 150, 120, 'z', '4-5', '5-6', '5-6', '9-10', 'v', ['Uchiki Kuri (Red Kuri)', 'Musquée de Provence', 'Blue Ballet'], ['mais', 'stokboon', 'pronkboon'], ['aardappel']],
  ['flespompoen', 'Flespompoen', 'Cucurbita moschata', 'komkommer', 50, 150, 120, 'z', '4-5', '', '5-6', '9-10', 'vk', ['Butternut', 'Waltham Butternut'], ['mais', 'stokboon'], ['aardappel']],
  ['meloen', 'Meloen', 'Cucumis melo', 'komkommer', 40, 100, 80, 'z', '4', '', '5-6', '8-9', 'vk', ['Charentais', 'Petit Gris de Rennes', 'Ogen'], [], ['aardappel']],
  // ---- schermbloemigen
  ['wortel', 'Peen', 'Daucus carota subsp. sativus', 'scherm', 30, 25, 4, 'zh', '', '3-7', '', '6-11', 'd', ['Nantaise 2', 'Amsterdamse Bak', 'Flakkee', 'Paris Market (bolletjespeen)', 'Purple Haze F1'], ['ui', 'prei', 'sla', 'radijs', 'erwt', 'tomaat'], ['dille', 'pastinaak']],
  ['pastinaak', 'Pastinaak', 'Pastinaca sativa', 'scherm', 50, 35, 10, 'zh', '', '3-5', '', '10-3', 'wd', ['Tender and True', 'Halflange Witte', 'Gladiator F1'], ['ui', 'radijs'], ['wortel']],
  ['knolselderij', 'Knolselderij', 'Apium graveolens Celeriac Grp', 'scherm', 50, 50, 40, 'zh', '2-3', '', '5-6', '9-11', '', ['Monarch', 'Prinz', 'Brilliant'], ['prei', 'kool', 'tomaat', 'stamboon'], ['aardappel', 'mais']],
  ['bleekselderij', 'Bleekselderij', 'Apium graveolens Stalk Celery Grp', 'scherm', 60, 40, 30, 'zh', '3-4', '', '5-6', '8-10', '', ['Tall Utah', 'Golden Self-Blanching'], ['prei', 'kool', 'tomaat'], ['aardappel', 'mais']],
  ['snijselderij', 'Snijselderij', 'Apium graveolens Leaf Celery Grp', 'scherm', 40, 30, 25, 'zh', '3-4', '4-6', '5-6', '6-11', '', ['Gewone Snij', 'Fijne Krul'], ['kool', 'tomaat'], []],
  ['knolvenkel', 'Knolvenkel', 'Foeniculum vulgare var. azoricum', 'scherm', 60, 40, 25, 'z', '', '6-7', '', '8-10', '', ['Zefa Fino', 'Romanesco', 'Rondo F1'], ['sla', 'andijvie'], ['tomaat', 'stamboon', 'stokboon', 'koriander']],
  ['peterselie', 'Peterselie', 'Petroselinum crispum', 'scherm', 30, 25, 15, 'zh', '2-3', '3-7', '5', '5-12', '', ['Mooskrul', 'Gewone Snij', 'Italiaanse Gigante'], ['tomaat', 'asperge', 'ui'], ['sla']],
  ['wortelpeterselie', 'Wortelpeterselie', 'Petroselinum crispum Tuberosum Grp', 'scherm', 40, 30, 10, 'zh', '', '3-5', '', '9-2', 'w', ['Halflange'], ['ui'], []],
  ['dille', 'Dille', 'Anethum graveolens', 'scherm', 80, 30, 15, 'z', '', '4-7', '', '6-9', '', ['Bouquet', 'Tetra'], ['komkommer', 'kool', 'sla'], ['wortel', 'tomaat']],
  ['koriander', 'Koriander', 'Coriandrum sativum', 'scherm', 50, 25, 10, 'zh', '', '4-8', '', '6-10', '', ['Calypso', 'Cilantro'], ['spinazie', 'erwt'], ['venkel']],
  ['kervel', 'Echte kervel', 'Anthriscus cerefolium', 'scherm', 40, 20, 10, 'h', '', '3-5,8-9', '', '4-11', '', ['Gewone', 'Gekrulde'], ['sla', 'radijs'], []],
  // ---- uiachtigen
  ['ui', 'Ui', 'Allium cepa', 'ui', 50, 25, 8, 'z', '2-3', '3-4', '3-4', '7-9', '', ['Sturon (plantui)', 'Red Baron', 'Hyduro', 'Rijnsburger'], ['wortel', 'biet', 'sla', 'aardbei', 'kool'], ['stamboon', 'stokboon', 'erwt', 'tuinboon']],
  ['sjalot', 'Sjalot', 'Allium cepa Aggregatum Grp', 'ui', 40, 25, 15, 'z', '', '3-4', '3-4', '7-8', '', ['Jermor', 'Longor', 'Red Sun'], ['wortel', 'biet', 'aardbei'], ['stamboon', 'erwt']],
  ['lenteui', 'Lente-ui', 'Allium fistulosum', 'ui', 40, 20, 3, 'zh', '', '3-8', '', '5-11', '', ['Parade', 'White Lisbon', 'Ishikura'], ['wortel', 'sla'], ['erwt', 'stamboon']],
  ['prei', 'Prei', 'Allium porrum', 'ui', 60, 40, 15, 'z', '2-4', '4', '5-7', '9-3', 'w', ['Blauwgroene Winter', 'Herfstreuzen', 'Bandit', 'Hilari'], ['wortel', 'selderij', 'aardbei'], ['stamboon', 'erwt', 'tuinboon']],
  ['knoflook', 'Knoflook', 'Allium sativum', 'ui', 60, 30, 15, 'z', '', '10-11,2-3', '10-11,2-3', '6-8', '', ['Thermidrome', 'Messidrome', 'Sprint'], ['aardbei', 'tomaat', 'wortel', 'biet'], ['stamboon', 'erwt', 'tuinboon']],
  ['daslook', 'Daslook', 'Allium ursinum', 'ui', 30, 25, 15, 'h', '', '', '3-4,9', '3-5', 'm', [], [], []],
  ['bieslook_g', 'Bieslook', 'Allium schoenoprasum', 'ui', 30, 25, 25, 'zh', '3', '4-5', '5', '4-10', 'm', ['Fijn', 'Middelfijn'], ['wortel', 'aardbei', 'tomaat'], ['stamboon', 'erwt']],
  // ---- amarantenfamilie (biet, spinazie)
  ['biet', 'Kroot', 'Beta vulgaris Conditiva Grp', 'biet', 30, 30, 10, 'zh', '3', '4-7', '', '6-11', '', ['Boltardy', 'Detroit 2', 'Chioggia', 'Burpee\'s Golden', 'Cylindra'], ['ui', 'sla', 'kool', 'stamboon'], ['spinazie']],
  ['snijbiet', 'Snijbiet', 'Beta vulgaris Cicla Grp', 'biet', 50, 40, 30, 'zh', '3-4', '4-7', '5', '6-11', '', ['Bright Lights', 'Lucullus', 'Fordhook Giant', 'Rhubarb Chard'], ['ui', 'kool', 'sla'], ['spinazie']],
  ['spinazie', 'Spinazie', 'Spinacia oleracea', 'biet', 25, 20, 5, 'zh', '', '3-5,8-9', '', '4-6,9-11', '', ['Matador', 'Securo', 'Butterflay', 'Winterreuzen'], ['aardbei', 'radijs', 'tuinboon', 'kool'], ['biet', 'snijbiet']],
  ['brave_hendrik', 'Brave hendrik', 'Blitum bonus-henricus', 'biet', 50, 40, 30, 'zh', '', '4', '4-5', '4-8', 'm', [], [], []],
  ['amsoi', 'Tuinmelde', 'Atriplex hortensis', 'biet', 150, 40, 30, 'zh', '', '4-6', '', '6-8', '', ['Rode tuinmelde'], [], []],
  // ---- composieten
  ['sla', 'Sla', 'Lactuca sativa', 'composiet', 25, 30, 30, 'zh', '2-4', '3-8', '4-8', '5-10', '', ['Meikoningin (kropsla)', 'Lollo Rossa', 'Little Gem', 'Roodborst (eikenbladsla)', 'Ijsberg Saladin', 'Romeinse Parris Island'], ['wortel', 'radijs', 'ui', 'kool', 'aardbei'], ['peterselie']],
  ['pluksla', 'Pluksla', 'Lactuca sativa (cutting lettuce)', 'composiet', 20, 25, 10, 'zh', '', '3-8', '', '4-10', '', ['Salad Bowl', 'Red Salad Bowl', 'Australische Gele'], ['wortel', 'radijs'], []],
  ['andijvie', 'Andijvie', 'Cichorium endivia', 'composiet', 30, 35, 30, 'zh', '', '6-7', '7-8', '8-11', '', ['Nuance', 'Bubikopf (krul)', 'Breedblad Volhart'], ['venkel', 'kool', 'prei'], []],
  ['witlof', 'Witlof', 'Cichorium intybus Witloof Grp', 'composiet', 50, 30, 10, 'zh', '', '5-6', '', '11-3', '', ['Zoom F1', 'Totem'], [], []],
  ['radicchio', 'Radicchio', 'Cichorium intybus (radicchio)', 'composiet', 30, 30, 25, 'zh', '', '6-7', '7-8', '9-12', 'w', ['Palla Rossa', 'Rossa di Treviso'], [], []],
  ['schorseneer', 'Schorseneer', 'Scorzonera hispanica', 'composiet', 60, 30, 8, 'z', '', '3-5', '', '10-3', 'wd', ['Hoffmanns Schwarze Pfahl', 'Duplex'], ['wortel', 'ui'], []],
  ['aardpeer', 'Aardpeer', 'Helianthus tuberosus', 'composiet', 250, 70, 40, 'zh', '', '3-4', '3-4', '10-3', 'mw', ['Topinambour', 'Fuseau'], [], ['tomaat']],
  ['artisjok', 'Artisjok', 'Cynara cardunculus Scolymus Grp', 'composiet', 150, 100, 100, 'z', '2-3', '', '5', '7-9', 'mv', ['Green Globe', 'Violetto di Romagna'], [], []],
  ['kardoen', 'Kardoen', 'Cynara cardunculus', 'composiet', 200, 120, 100, 'z', '3-4', '', '5', '9-11', 'mv', [], [], []],
  ['zonnebloem_g', 'Zonnebloem', 'Helianthus annuus', 'composiet', 200, 60, 40, 'z', '4', '5', '5', '9', '', ['Titan', 'Russian Giant'], ['komkommer', 'mais'], ['aardappel']],
  // ---- overige
  ['mais', 'Suikermais', 'Zea mays (sweet corn)', 'overig', 200, 60, 30, 'z', '4-5', '5-6', '5-6', '8-9', 'v', ['Golden Bantam', 'Incredible F1', 'Swift F1'], ['stokboon', 'pompoen', 'komkommer'], ['tomaat', 'selderij']],
  ['veldsla', 'Veldsla', 'Valerianella locusta', 'overig', 10, 15, 5, 'zh', '', '8-9', '', '10-3', 'w', ['Grote Noordhollandse', 'Vit', 'Dutch Broadleaf'], ['ui', 'prei'], []],
  ['postelein', 'Postelein', 'Portulaca oleracea', 'overig', 20, 20, 10, 'z', '', '5-8', '', '6-9', 'v', ['Groene', 'Gele'], [], []],
  ['winterpostelein', 'Winterpostelein', 'Claytonia perfoliata', 'overig', 20, 20, 10, 'zh', '', '8-9', '', '10-4', 'w', [], [], []],
  ['nieuwzeelandse_spinazie', 'Nieuw-Zeelandse spinazie', 'Tetragonia tetragonoides', 'overig', 40, 60, 50, 'z', '4', '5', '5-6', '7-10', 'v', [], [], []],
  ['basilicum', 'Basilicum', 'Ocimum basilicum', 'overig', 40, 25, 20, 'z', '3-5', '6', '5-6', '6-9', 'vk', ['Genovese', 'Dark Opal', 'Thaise basilicum', 'Citroenbasilicum'], ['tomaat', 'paprika', 'aubergine'], []],
  ['bonenkruid', 'Bonenkruid', 'Satureja hortensis', 'overig', 30, 25, 20, 'z', '', '4-6', '', '6-9', '', [], ['stamboon', 'tuinboon'], []],
  ['goudsbloem', 'Goudsbloem', 'Calendula officinalis', 'composiet', 50, 30, 30, 'z', '', '3-6', '', '6-10', '', ['Orange King', 'Indian Prince'], ['tomaat', 'kool', 'aardappel'], []],
  ['afrikaantje', 'Afrikaantje', 'Tagetes patula', 'composiet', 30, 25, 25, 'z', '3-4', '', '5', '6-10', 'v', ['Nana', 'Tagetes Minuta'], ['tomaat', 'aardappel', 'kool'], []],
  ['oostindische_kers', 'Oost-Indische kers', 'Tropaeolum majus', 'overig', 30, 50, 40, 'z', '4', '5', '5', '6-10', 'v', ['Empress of India', 'Alaska'], ['courgette', 'kool', 'tomaat'], []],
  ['bernagie', 'Bernagie', 'Borago officinalis', 'overig', 60, 40, 30, 'z', '', '4-6', '', '6-9', '', [], ['aardbei', 'tomaat', 'courgette'], []],
  // ---- meerjarige eetbare gewassen
  ['asperge', 'Asperge', 'Asparagus officinalis', 'overig', 150, 120, 40, 'z', '', '', '4', '4-6', 'md', ['Gijnlim', 'Backlim', 'Mary Washington'], ['peterselie', 'tomaat'], ['ui', 'knoflook']],
  ['rabarber', 'Rabarber', 'Rheum × hybridum', 'overig', 80, 100, 100, 'zh', '', '', '3-4,10', '4-6', 'm', ['Victoria', 'Holsteiner Blut', 'Timperley Early'], [], []],
  ['aardbei', 'Aardbei', 'Fragaria × ananassa', 'overig', 25, 60, 30, 'z', '', '', '4,8-9', '6-7', 'm', ['Elsanta', 'Honeoye', 'Mara des Bois', 'Ostara', 'Malling Centenary'], ['ui', 'prei', 'knoflook', 'spinazie', 'bernagie'], ['kool']],
  ['zuring', 'Zuring', 'Rumex acetosa', 'overig', 50, 30, 30, 'h', '', '3-5', '', '4-10', 'm', ['Blonde de Lyon', 'Bloedzuring'], [], []],
  ['mierikswortel', 'Mierikswortel', 'Armoracia rusticana', 'kool', 80, 60, 40, 'zh', '', '', '3-4', '10-3', 'md', [], [], []],
  ['zeekool', 'Zeekool', 'Crambe maritima', 'kool', 60, 60, 60, 'z', '', '', '3-4', '4-5', 'm', [], [], []],
  ['lavas', 'Lavas', 'Levisticum officinale', 'scherm', 180, 60, 60, 'zh', '', '4', '5', '5-10', 'm', [], [], []],
  ['dragon', 'Franse dragon', 'Artemisia dracunculus \'Sativa\'', 'composiet', 80, 40, 40, 'z', '', '', '5', '6-9', 'm', [], [], []],
];

const MONTHS = (s) => {
  const out = [];
  for (const part of String(s || '').split(',').filter(Boolean)) {
    const [a, b = a] = part.split('-').map(Number);
    for (let m = a; ; m = (m % 12) + 1) { out.push(m); if (m === b) break; }
  }
  return out;
};

const LIGHT = { z: ['zon'], zh: ['zon', 'half'], h: ['half', 'zon'] };
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** Zoeklink bij de zaadleverancier (tuinzaden.eu). */
export function seedLink(q) {
  return `https://tuinzaden.eu/nl/zoeken?controller=search&s=${encodeURIComponent(q)}`;
}

/** Teeltgegevens van een groente (of null). */
export function cropOf(p) {
  return p?.crop || null;
}

function toPlant(r, cv = null) {
  const [id, nl, lat, fam, h, row, inrow, light, sowIn, sowOut, plant, harvest, flags, , good, bad] = r;
  const F = FAMILIES[fam];
  const p = {
    id: cv ? `${id}__${slug(cv)}` : id,
    nl: cv ? `${nl} '${cv}'` : nl,
    lat: cv ? `${lat.replace(/\s*\(.*\)$/, '')} '${cv}'` : lat,
    type: 'groente', src: 'groente',
    h, w: Math.max(inrow, Math.min(row, 120)),
    habit: flags.includes('r') ? 'rechtop' : h > 100 ? 'rechtop' : 'kussen',
    form: 'blad', color: F.color, bloom: [], foliage: 'groen', autumn: 'geen', winter: flags.includes('w') || id === 'aardbei' ? 'groen' : 'weg', // meerjarige groenten sterven bovengronds af
    light: LIGHT[light] || ['zon'], soil: ['normaal'],
    edible: true,
    crop: {
      base: id, cv, family: fam, rot: F.rot, row, inrow,
      sowIn: MONTHS(sowIn), sowOut: MONTHS(sowOut), plant: MONTHS(plant), harvest: MONTHS(harvest),
      perennial: flags.includes('m'), glass: flags.includes('k'), frost: flags.includes('v'), climbs: flags.includes('r'), winter: flags.includes('w'),
      good, bad,
    },
    seedUrl: seedLink(cv ? `${nl} ${cv}` : nl),
  };
  // sierwaarde: als tuinplant tussen de vaste planten (bladkleur, bloei, wat er na de oogst overblijft)
  const o = ornFor(id, cv);
  if (o) {
    p.orn = o;
    if (o.foliage) p.foliage = o.foliage;
    if (o.bloom) { p.bloom = o.bloom.months; p.color = o.bloom.color; p.form = fam === 'scherm' ? 'scherm' : fam === 'composiet' ? 'schijf' : 'knop'; }
  }
  return p;
}

export const CROPS = G.map((r) => r[0]);

/** Alle groenten (en hun rassen) als planten in de database. */
export function loadGroenten() {
  const list = [];
  for (const r of G) {
    list.push(toPlant(r));
    for (const cv of r[13]) list.push(toPlant(r, cv));
  }
  addPlants(list);
  return list.length;
}

const MN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
/** Maanden als korte tekst: [3,4,5] → 'mrt–mei', [10,11,12,1,2] → 'okt–feb'. */
export function monthsText(ms) {
  if (!ms?.length) return '';
  const parts = [];
  let start = ms[0], prev = ms[0];
  for (const m of ms.slice(1)) {
    if (m === (prev % 12) + 1) { prev = m; continue; }
    parts.push(start === prev ? MN[start - 1] : `${MN[start - 1]}–${MN[prev - 1]}`);
    start = prev = m;
  }
  parts.push(start === prev ? MN[start - 1] : `${MN[start - 1]}–${MN[prev - 1]}`);
  return parts.join(', ');
}

/** Korte teelttekst voor de plantenkiezer. */
export function cropText(p) {
  const c = p.crop;
  if (!c) return '';
  const bits = [FAMILIES[c.family].name.toLowerCase(), `rijen ${c.row} cm, in de rij ${c.inrow} cm`];
  if (c.sowIn.length) bits.push(`voorzaaien ${monthsText(c.sowIn)}`);
  if (c.sowOut.length) bits.push(`zaaien ${monthsText(c.sowOut)}`);
  if (c.plant.length) bits.push(`planten ${monthsText(c.plant)}`);
  if (c.harvest.length) bits.push(`oogst ${monthsText(c.harvest)}`);
  if (c.perennial) bits.push('meerjarig');
  if (c.glass) bits.push('liefst kas of warme plek');
  if (c.climbs) bits.push('steun nodig');
  return bits.join(' · ');
}
