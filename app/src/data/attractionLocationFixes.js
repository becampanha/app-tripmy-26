// Atrações (e extras) que o ThemeParks.wiki não localiza pelo nome que usamos.
// `aliases`: nomes que a API usa; vale o primeiro que existir (nomes de Natal
// somem depois da temporada). `at`: posição fixa quando nenhum existe — tirada
// da própria API (vizinho/pavilhão) ou do Google Places em 24/12/2026.
const fix = (at, ...aliases) => ({ at: { lat: at[0], lng: at[1] }, aliases });

export const ATTRACTION_LOCATION_FIXES = {
  // Magic Kingdom
  'Buzz Lightyear Space Ranger Spin': fix([28.418287, -81.579409], 'Buzz Lightyear’s Space Ranger Spin'),
  PeopleMover: fix([28.418155, -81.579033], 'Tomorrowland Transit Authority PeopleMover'),
  'Carousel of Progress': fix([28.418031, -81.579008], "Walt Disney's Carousel of Progress"),
  'Happily Ever After': fix([28.419455, -81.581181], 'Cinderella Castle'),
  'Hall of Presidents': fix([28.419448, -81.582325], 'The Hall of Presidents'),
  'Jungle Cruise': fix([28.417978, -81.583439], 'Jingle Cruise'),
  'Enchanted Tiki Room': fix([28.418226, -81.583738], "Walt Disney's Enchanted Tiki Room"),
  // Epcot
  'Mission: SPACE (Orange)': fix([28.373927, -81.547156], 'Mission: SPACE'),
  'Mission: SPACE (Green)': fix([28.373927, -81.547156], 'Mission: SPACE'),
  '(Mexico) Gran Fiesta Tour': fix([28.371649, -81.547368], 'Gran Fiesta Tour Starring The Three Caballeros'),
  '(Norway) Frozen Ever After': fix([28.370745, -81.54653], 'Frozen Ever After'),
  '(China) Reflections of China': fix([28.369791, -81.546381], 'Reflections of China'),
  '(USA) American Adventure': fix([28.367517, -81.549446], 'The American Adventure'),
  '(France) Beauty and the Beast Sing-Along': fix([28.368864, -81.552978], 'Beauty and the Beast Sing-Along'),
  "(France) Remy's Ratatouille Adventure": fix([28.36825, -81.553097], "Remy's Ratatouille Adventure"),
  '(Canada) Canada Far and Wide': fix([28.371694, -81.55196], 'Canada Far and Wide in Circle-Vision 360'),
  'Luminous: The Symphony of Us': fix([28.371872, -81.548853]),
  '(Japan) Mitsukoshi Department Store': fix([28.367841, -81.550623]),
  '(Japan) Matsuriza, tambores taiko': fix([28.36786, -81.550389], 'Matsuriza'),
  '(Mexico) Mariachi Cobre': fix([28.371511, -81.547426], 'Mariachi Cobre'),
  '(USA) Voices of Liberty, coral a capela': fix([28.367478, -81.549395]),
  'Disney & Pixar Short Film Festival': fix([28.37263, -81.55115], 'Disney and Pixar Short Film Festival'),
  'Club Cool (Coca-Cola: prove sabores do mundo)': fix([28.373816, -81.54858]),
  'Creations Shop (a loja grande do Epcot)': fix([28.37358, -81.548854]),
  'Living with the Land': fix([28.374245, -81.552301], 'Living with the Land – Glimmering Greenhouses'),
  'Journey of Water': fix([28.374691, -81.550378], 'Journey of Water, Inspired by Moana'),
  'Behind the Seeds, tour pelas estufas': fix([28.374245, -81.552301]),
  // Hollywood Studios
  'Fantasmic!': fix([28.360712, -81.558715]),
  'Droid Depot (monte seu robô)': fix([28.354442, -81.562181]),
  "Dok-Ondar's Den of Antiquities": fix([28.354304, -81.561915]),
  "Savi's Workshop (monte seu sabre de luz)": fix([28.354412, -81.561982]),
  'The Magic of Disney Animation': fix([28.357871, -81.56106]),
  'For the First Time in Forever: A Frozen Sing-Along Celebration': fix([28.356824, -81.559694]),
  // Animal Kingdom
  'Tree of Life Awakenings (noturno)': fix([28.357994, -81.590597], 'Tree of Life'),
  'Tree of Life Awakenings': fix([28.357994, -81.590597], 'Tree of Life'),
  'Finding Nemo: The Big Blue... and Beyond!': fix([28.357372, -81.587212]),
  'Festival of the Lion King': fix([28.358337, -81.59281]),
  'Viva Gaia Street Band!': fix([28.357166, -81.589745]),
  'Affection Section (Petting Zoo)': fix([28.365197, -81.588672]),
  'Conservation Station': fix([28.36533, -81.58872], 'Animal Care at Conservation Station'),
  'Expedition Everest': fix([28.358477, -81.587378], 'Expedition Everest - Legend of the Forbidden Mountain'),
  'Feathered Friends in Flight!': fix([28.358798, -81.590089]),
  // Epic Universe
  'Donkey Kong Mine-Cart Madness': fix([28.438084, -81.448769], 'Mine-Cart Madness™'),
  'Mario & Luigi Meet & Greet': fix([28.43913, -81.44807], 'Meet Mario and Luigi'),
  'Princess Peach Meet & Greet': fix([28.439343, -81.447997], 'Meet Princess Peach'),
  'Toad Meet & Greet': fix([28.439256, -81.44808], 'Meet Toad'),
  'Donkey Kong Meet & Greet': fix([28.43844, -81.44873], 'Meet Donkey Kong'),
  'How to Train Your Dragon – Hiccup’s Wing Gliders': fix([28.44114, -81.44518], "Hiccup's Wing Gliders"),
  'The Untrainable Dragon': fix([28.440485, -81.446594]),
  'Meet Toothless and Friends': fix([28.440329, -81.44601]),
  'Le Cirque Arcanus™': fix([28.442881, -81.44757]),
  'Universal Celestial Goodnight': fix([28.440233, -81.44819], 'The Cosmos Fountain'),
  'Dark Universe Character Meet & Greet': fix([28.4405, -81.44982], 'Say Hello to the Residents of Darkmoor Village'),
  'Darkmoor Monster Makeup Experience': fix([28.44013, -81.45054]),
  // Universal
  'Hogwarts Always': fix([28.472092, -81.473557]),
  'CineSational: A Symphonic Spectacular': fix([28.4777, -81.4686]),
  'The Bourne Stuntacular': fix([28.475939, -81.467019]),
};
