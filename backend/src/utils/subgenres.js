/*
 * Divisions within each genre. Each entry is [name, Open Library query, phrase
 * for the Google Books backup]. Keys are the genre slugs in genres.js.
 */
const s = (phrase) => `subject:"${phrase}"`;
const both = (a, b) => `subject:"${a}" subject:"${b}"`;

const DIVISIONS = {
  fantasy: [['Epic Fantasy', s('epic fantasy'), 'subject:"Fiction / Fantasy / Epic"'], ['Urban Fantasy', s('urban fantasy'), 'subject:"Fiction / Fantasy / Urban"'], ['Romantasy', both('fantasy', 'romance'), 'subject:"fantasy romance"'], ['Dark Fantasy', s('dark fantasy'), 'subject:"Fiction / Fantasy / Dark Fantasy"'], ['Fairy Tales', both('fantasy', 'fairy tales'), 'subject:"Fiction / Fairy Tales"'], ['Magic & Wizards', both('fantasy', 'magic'), 'subject:"wizards" subject:fiction']],
  science_fiction: [['Dystopian', s('dystopias'), 'subject:"Fiction / Dystopian"'], ['Space Opera', s('space opera'), 'subject:"Fiction / Science Fiction / Space Opera"'], ['Time Travel', s('time travel'), 'subject:"Fiction / Science Fiction / Time Travel"'], ['Cyberpunk', s('cyberpunk'), 'subject:"Fiction / Science Fiction / Cyberpunk"'], ['Post-Apocalyptic', s('post-apocalyptic'), 'subject:"Fiction / Science Fiction / Apocalyptic & Post-Apocalyptic"'], ['First Contact', both('science fiction', 'extraterrestrial beings'), 'subject:"Fiction / Science Fiction / Alien Contact"']],
  romance: [['Contemporary', s('contemporary romance'), 'subject:"Fiction / Romance / Contemporary"'], ['Historical', s('historical romance'), 'subject:"Fiction / Romance / Historical"'], ['Romantic Suspense', s('romantic suspense'), 'subject:"Fiction / Romance / Suspense"'], ['Paranormal', s('paranormal romance'), 'subject:"Fiction / Romance / Paranormal"'], ['Romantic Comedy', s('romantic comedy'), 'subject:"Fiction / Romance / Romantic Comedy"'], ['Dark Romance', s('dark romance'), 'dark romance novel']],
  mystery_and_detective_stories: [['Cozy Mystery', s('cozy mystery'), 'subject:"Fiction / Mystery & Detective / Cozy"'], ['Detective', s('private investigators'), 'detective novel'], ['Police Procedural', s('police procedural'), 'subject:"Fiction / Mystery & Detective / Police Procedural"'], ['Noir', s('noir fiction'), 'subject:"Fiction / Noir"'], ['Amateur Sleuth', s('women detectives'), 'subject:"Fiction / Mystery & Detective / Amateur Sleuth"']],
  thriller: [['Psychological', s('psychological thriller'), 'subject:"Fiction / Thrillers / Psychological"'], ['Crime', both('thriller', 'crime'), 'subject:"Fiction / Thrillers / Crime"'], ['Legal', s('legal stories'), 'subject:"Fiction / Thrillers / Legal"'], ['Spy', s('spy stories'), 'subject:"Fiction / Thrillers / Espionage"'], ['Domestic Suspense', s('domestic fiction thriller'), 'subject:"Fiction / Thrillers / Domestic"']],
  historical_fiction: [['World War II', both('historical fiction', 'world war, 1939-1945'), 'world war II novel'], ['Ancient World', both('historical fiction', 'rome'), 'ancient rome historical novel'], ['Medieval', both('historical fiction', 'middle ages'), 'medieval historical novel'], ['Victorian', both('historical fiction', 'victorian'), 'victorian historical novel'], ['Regency', s('regency fiction'), 'regency novel']],
  literary_fiction: [['Family Saga', s('family saga'), 'family saga novel'], ['Coming of Age', s('coming of age'), 'coming of age literary novel'], ['Psychological', s('psychological fiction'), 'psychological fiction'], ['Satire', both('fiction', 'satire'), 'literary satire novel']],
  horror: [['Gothic', s('gothic fiction'), 'gothic horror novel'], ['Supernatural', s('supernatural'), 'supernatural horror'], ['Ghost Stories', s('ghost stories'), 'ghost stories'], ['Vampires', s('vampires'), 'vampire horror novel'], ['Psychological', both('horror', 'psychological'), 'psychological horror']],
  young_adult_fiction: [['YA Fantasy', both('young adult fiction', 'fantasy'), 'young adult fantasy'], ['YA Romance', both('young adult fiction', 'romance'), 'young adult romance'], ['YA Dystopian', both('young adult fiction', 'dystopias'), 'young adult dystopian'], ['YA Mystery', both('young adult fiction', 'mystery'), 'young adult mystery'], ['Coming of Age', both('young adult fiction', 'coming of age'), 'young adult coming of age']],
  classics: [['British', both('classics', 'english fiction'), 'classic english novel'], ['American', both('classics', 'american fiction'), 'classic american novel'], ['Russian', both('classics', 'russian fiction'), 'classic russian novel'], ['French', both('classics', 'french fiction'), 'classic french novel'], ['Ancient', both('classics', 'classical literature'), 'greek roman classics']],
  poetry: [['Love Poems', s('love poetry'), 'love poems'], ['Modern', s('modern poetry'), 'modern poetry'], ['Epic Poetry', s('epic poetry'), 'epic poetry'], ['Sonnets', s('sonnets'), 'sonnets'], ['Nature', s('nature poetry'), 'nature poetry']],
  biography: [['Memoir', s('memoirs'), 'memoir'], ['Historical Figures', both('biography', 'kings and rulers'), 'biography of historical leaders'], ['Artists', both('biography', 'artists'), 'artist biography'], ['Scientists', both('biography', 'scientists'), 'scientist biography'], ['Women', both('biography', 'women'), 'biography of remarkable women']],
  history: [['Ancient', s('ancient history'), 'ancient history'], ['Medieval', s('medieval history'), 'medieval history'], ['World War II', s('world war, 1939-1945'), 'world war II history'], ['Modern', s('modern history'), 'modern history'], ['India', s('india history'), 'history of India']],
  'self-help': [['Habits & Productivity', s('habit'), 'habits productivity'], ['Mindfulness', s('mindfulness'), 'mindfulness'], ['Money', s('personal finance'), 'personal finance'], ['Confidence', s('self-confidence'), 'self confidence'], ['Relationships', s('interpersonal relations'), 'relationships self help']],
  philosophy: [['Ethics', s('ethics'), 'ethics philosophy'], ['Stoicism', s('stoics'), 'stoicism'], ['Existentialism', s('existentialism'), 'existentialism'], ['Eastern', s('philosophy, indic'), 'eastern philosophy'], ['Logic', s('logic'), 'logic philosophy']],
  humor: [['Satire', s('satire'), 'satire humor'], ['Comic Novels', s('humorous fiction'), 'comic novel'], ['Essays', s('american wit and humor'), 'humorous essays'], ['Parody', s('parodies'), 'parody']],
};

const slugify = (name) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function subgenresFor(genreSlug) {
  return (DIVISIONS[genreSlug] || []).map(([name, query, google]) => ({
    slug: slugify(name),
    name,
    query,
    google: google || query.match(/"([^"]+)"/)?.[1] || name,
  }));
}
