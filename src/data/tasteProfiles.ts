import { TesterId } from '../types.ts';

export interface SystembolagetRecommendation {
  id: string;
  name: string;
  category: string;
  articleNumber: string;
  url: string;
  imageUrl: string;
}

export interface TesterTasteProfileConfig {
  mode: 'insufficient-data' | 'recommendations' | 'none';
  headline?: string;
  description?: string;
  rhyme?: string[];
  refreshNotice?: string;
  pool: SystembolagetRecommendation[];
}

export const TASTE_PROFILE_CONFIGS: Record<TesterId, TesterTasteProfileConfig> = {
  ludwig: {
    mode: 'insufficient-data',
    headline: 'För lite data för en smakprofil',
    rhyme: [
      'För lite data för att göra din smakprofil klar,',
      'när alldeles för få luckor fått sina svar.',
      'Ska vi veta vad just du vill ha i ditt glas,',
      'får du testa fler öl på rätt dag till kalas!',
    ],
    pool: [],
  },

  emil: {
    mode: 'recommendations',
    headline: 'Ljus lager verkar vara din grej',
    rhyme: [
      'Mörka julöl med kryddor är inte din grej,',
      'håll dig borta från sådant, det råder vi dig!',
      'Nej, en krispig ljus lager är din melodi –',
      'här får du tre tips helt utan julkrydderi!',
    ],
    pool: [
      {
        id: 'emil-pripps',
        name: 'Pripps Blå',
        category: 'Ljus lager',
        articleNumber: 'Nr 11451',
        url: 'https://www.systembolaget.se/produkt/ol/pripps-bla-1145132/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/61402813/61402813_400.png',
      },
      {
        id: 'emil-norrlands',
        name: 'Norrlands Guld Export',
        category: 'Ljus lager',
        articleNumber: 'Nr 1412',
        url: 'https://www.systembolaget.se/produkt/ol/norrlands-guld-141235/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/65773381/65773381_400.png',
      },
      {
        id: 'emil-eybro',
        name: "Ey'Bro",
        category: 'Ljus lager',
        articleNumber: 'Nr 1432',
        url: 'https://www.systembolaget.se/produkt/ol/ey-bro-143235/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/66508233/66508233_400.png',
      },
      {
        id: 'emil-sofiero',
        name: 'Sofiero Original',
        category: 'Ljus lager',
        articleNumber: 'Nr 1222',
        url: 'https://www.systembolaget.se/produkt/ol/sofiero-original-122242/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/61555731/61555731_400.png',
      },
      {
        id: 'emil-kung',
        name: 'Kung',
        category: 'Ljus lager',
        articleNumber: 'Nr 1446',
        url: 'https://www.systembolaget.se/produkt/ol/kung-144632/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/66508244/66508244_400.png',
      },
      {
        id: 'emil-falcon',
        name: 'Falcon Export',
        category: 'Ljus lager',
        articleNumber: 'Nr 1433',
        url: 'https://www.systembolaget.se/produkt/ol/falcon-export-143335/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/61404201/61404201_400.png',
      },
      {
        id: 'emil-granges',
        name: 'Gränges Original Lager',
        category: 'Ljus lager',
        articleNumber: 'Nr 1475',
        url: 'https://www.systembolaget.se/produkt/ol/granges-147532/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/62098835/62098835_400.png',
      },
      {
        id: 'emil-guldkallan',
        name: 'Guldkällan',
        category: 'Ljus lager',
        articleNumber: 'Nr 1472',
        url: 'https://www.systembolaget.se/produkt/ol/guldkallan-147235/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/60741108/60741108_400.png',
      },
      {
        id: 'emil-52an',
        name: 'Fem komma tvåan',
        category: 'Ljus lager',
        articleNumber: 'Nr 1625',
        url: 'https://www.systembolaget.se/produkt/ol/fem-komma-tvaan-162535/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/66066832/66066832_400.png',
      },
      {
        id: 'emil-mariestads',
        name: 'Mariestads Export',
        category: 'Ljus lager',
        articleNumber: 'Nr 1203',
        url: 'https://www.systembolaget.se/produkt/ol/mariestads-export-120332/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/65394407/65394407_400.png',
      },
    ],
  },

  gustav: {
    mode: 'recommendations',
    headline: 'Ett litet julrim till dig',
    rhyme: [
      'Inga dyra spex eller konstigheter i glaset,',
      'bara din favorit som räddar kalaset.',
      'Käre Gustav, knäck en kall och njut av ren flärd –',
      'en guldfärgad legend som är varenda krona värd!',
    ],
    refreshNotice: 'Slumpen jobbade hårt... och landade på Guldkällan igen!',
    pool: [
      {
        id: 'gustav-guld-1',
        name: 'Guldkällan',
        category: 'Ljus lager · Klassikern',
        articleNumber: 'Nr 1499',
        url: 'https://www.systembolaget.se/produkt/ol/guldkallan-149935/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/60741096/60741096_400.png',
      },
      {
        id: 'gustav-guld-2',
        name: 'Guldkällan',
        category: 'Ljus lager · Beställning',
        articleNumber: 'Nr 88289',
        url: 'https://www.systembolaget.se/produkt/ol/guldkallan-8828901/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/953402/953402_400.png',
      },
      {
        id: 'gustav-guld-3',
        name: 'Guldkällan',
        category: 'Ljus lager · Säkert kort',
        articleNumber: 'Nr 1472',
        url: 'https://www.systembolaget.se/produkt/ol/guldkallan-147235/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/60741108/60741108_400.png',
      },
    ],
  },

  louise: {
    mode: 'recommendations',
    headline: 'Svårtolkad smakprofil (eller app-testare?)',
    rhyme: [
      'Dina betyg har spretat så hejdlöst och brett,',
      'att hitta din smakprofil var inte så lätt!',
      'Man kan tro att du mest bara testar vår app –',
      'så här kommer tre vilda öl i din julklapp!',
    ],
    pool: [
      {
        id: 'louise-nacka',
        name: 'Nacka Bryggeri XXL Dessertöl 2021',
        category: 'Hantverksöl',
        articleNumber: 'Nr 34792',
        url: 'https://www.systembolaget.se/produkt/ol/nacka-bryggeri-3479203/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/52835840/52835840_400.png',
      },
      {
        id: 'louise-alesong',
        name: 'Alesong Brewing Double Barrel Oak & Ember',
        category: 'Hantverksöl',
        articleNumber: 'Nr 10100',
        url: 'https://www.systembolaget.se/produkt/ol/alesong-brewing-1010001/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/56804268/56804268_400.png',
      },
      {
        id: 'louise-bruery',
        name: 'The Bruery Black Tuesday',
        category: 'Hantverksöl',
        articleNumber: 'Nr 10017',
        url: 'https://www.systembolaget.se/produkt/ol/the-bruery-1001702/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/68044383/68044383_400.png',
      },
      {
        id: 'louise-smedsbo',
        name: 'Smedsbo Slott Alfablót 26',
        category: 'Hantverksöl',
        articleNumber: 'Nr 33963',
        url: 'https://www.systembolaget.se/produkt/ol/smedsbo-slott-3396303/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/67311475/67311475_400.png',
      },
      {
        id: 'louise-dugges',
        name: 'Dugges DBA Mega Pastry',
        category: 'Hantverksöl',
        articleNumber: 'Nr 30736',
        url: 'https://www.systembolaget.se/produkt/ol/dugges-3073603/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/65772790/65772790_400.png',
      },
    ],
  },

  hanna: {
    mode: 'recommendations',
    headline: 'Ny i ölvärlden?',
    rhyme: [
      'Det verkar som öl är nåt nytt för din smak,',
      'då börjar vi mjukt och helt utan brak!',
      'Här har du tre snälla och lättdruckna val,',
      'som funkar perfekt utan beska och kval!',
    ],
    pool: [
      {
        id: 'hanna-pripps-extra',
        name: 'Pripps Blå Extra',
        category: 'Ljus lager',
        articleNumber: 'Nr 1298',
        url: 'https://www.systembolaget.se/produkt/ol/pripps-bla-extra-129832/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/61445998/61445998_400.png',
      },
      {
        id: 'hanna-halmstad-crush',
        name: 'Halmstad Crush Mango Passion',
        category: 'Cider & blanddryck',
        articleNumber: 'Nr 1721',
        url: 'https://www.systembolaget.se/produkt/cider-blanddrycker/halmstad-crush-172135/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/66866361/66866361_400.png',
      },
      {
        id: 'hanna-millennium',
        name: 'Millennium',
        category: 'Ljus lager',
        articleNumber: 'Nr 1138',
        url: 'https://www.systembolaget.se/produkt/ol/millennium-1138132/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/59657495/59657495_400.png',
      },
      {
        id: 'hanna-kubik',
        name: 'KUBIK Hard Seltzer Grapefrukt',
        category: 'Hard Seltzer',
        articleNumber: 'Nr 56799',
        url: 'https://www.systembolaget.se/produkt/cider-blanddrycker/kubik-hard-seltzer-5679935/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/58880161/58880161_400.png',
      },
    ],
  },

  ingrid: {
    mode: 'recommendations',
    headline: 'Smakprover av det udda slaget',
    rhyme: [
      'Från skumma tomtar till feta grisar med en twist,',
      'ett gäng burkar med namn som får en att le till sist.',
      'God jul, kära Ingrid, här får du smakprover av det udda slaget –',
      'perfekt när du vill lyfta både humöret och julstämningen!',
    ],
    pool: [
      {
        id: 'ingrid-skum-tomte',
        name: 'Nyköping Brewing Skum Tomte',
        category: 'Hantverksöl',
        articleNumber: 'Nr 34273',
        url: 'https://www.systembolaget.se/produkt/ol/nykoping-brewing-3427335/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/67518130/67518130_400.png',
      },
      {
        id: 'ingrid-omnipollo',
        name: 'Omnipollo My Other Beer Is An Omnipollo',
        category: 'Hantverksöl',
        articleNumber: 'Nr 30385',
        url: 'https://www.systembolaget.se/produkt/ol/omnipollo-3038534/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/66630895/66630895_400.png',
      },
      {
        id: 'ingrid-ingvor',
        name: 'Två Feta Grisar Ingvor',
        category: 'Hantverksöl',
        articleNumber: 'Nr 34482',
        url: 'https://www.systembolaget.se/produkt/ol/tva-feta-grisar-3448215/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/63900015/63900015_400.png',
      },
      {
        id: 'ingrid-riff-raff',
        name: 'Beerbliotek Riff Raff',
        category: 'Hantverksöl',
        articleNumber: 'Nr 32477',
        url: 'https://www.systembolaget.se/produkt/ol/beerbliotek-3247735/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/65772701/65772701_400.png',
      },
      {
        id: 'ingrid-lusse-lelle',
        name: 'Lusse Lelle',
        category: 'Säsongsöl',
        articleNumber: 'Nr 11846',
        url: 'https://www.systembolaget.se/produkt/ol/lusse-lelle-1184615/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/24610263/24610263_400.png',
      },
      {
        id: 'ingrid-thunder-juice',
        name: 'Amundsen Apocalyptic Thunder Juice NEIPA',
        category: 'NEIPA',
        articleNumber: 'Nr 32684',
        url: 'https://www.systembolaget.se/produkt/ol/amundsen-3268435/',
        imageUrl: 'https://product-cdn.systembolaget.se/productimages/61066817/61066817_400.png',
      },
    ],
  },

  isak: {
    mode: 'none',
    pool: [],
  },
};
