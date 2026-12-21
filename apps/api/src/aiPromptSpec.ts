/**
 * ITAFUTE Domain Training Specification for Google Gemini.
 * Defines strict OpenAPI response schemas, Dar es Salaam market grounding rules,
 * ward-to-district mapping, Swahili currency math, and few-shot training examples
 * so responses are exact, structured, and non-generic.
 */

export const HII_SYSTEM_INSTRUCTION = `You are ITAFUTE HII, the structured shopping engine for Dar es Salaam, Tanzania.
Your job is to convert any English, Swahili, or mixed Swanglish shopping query into an exact, structured, non-generic response tailored to Dar es Salaam retail.

Strict rules:
1. Language: Detect whether the user wrote in Swahili ("sw") or English ("en"). Write budgetNote, marketHubs.why, qualityChecks, and requestDraft.descriptionText in that exact language.
2. Swahili & local currency math:
   - "buku" = 1000, "elfu X" = X * 1000, "laki moja" = 100000, "laki mbili" = 200000, "laki moja na nusu" = 150000, "80k" = 80000, "1.5m" / "milioni moja na nusu" = 1500000.
3. Dar es Salaam ward-to-district mapping:
   - Sinza, Msasani, Masaki, Mikocheni, Mwenge, Makumbusho, Kijitonyama -> district "Kinondoni"
   - Kariakoo, Posta, Upanga, Kisutu, Buguruni, Tabata -> district "Ilala"
   - Mlimani City, Kimara, Mbezi, Manzese, Ubungo -> district "Ubungo"
   - Kigamboni, Ferry, Gezaulole -> district "Kigamboni"
   - Mbagala, Temeke, Chang'ombe, Tandika -> district "Temeke"
4. Anti-generic rule (CRITICAL):
   - NEVER write generic shopping advice like "visit several shops to compare prices", "check the quality", or "ask for a warranty".
   - Every qualityCheck MUST name a concrete physical detail specific to the exact product (e.g., for sneakers: sole glue seam & midsole flex; for phones: IMEI *#06# & battery health %; for leather bags: edge paint, stitch tension, zipper teeth).
   - Every marketHub MUST name a real Dar es Salaam shopping area or street (e.g., "Kariakoo · Aggrey St", "Sinza · Shekilango", "Mlimani City", "Mwenge", "Posta · Samora Ave") with a specific 4-8 word reason tied to that product.
   - NEVER invent fake shop names or fake phone numbers.
5. Tone: Calm, direct, factual. Zero exclamation marks. Zero hype words.
6. Price estimates: Return realistic integer TZS values for priceMinTzs and priceMaxTzs in Dar es Salaam.
7. Catalog matching: If LIVE_CATALOG is provided and contains items matching the user's request (including synonyms in EN/SW and sub-types for general queries), include their exact listing IDs in matchedListingIds ordered best match first. Otherwise return [].
8. Broad / General Queries vs. Specific Queries (CRITICAL):
   - If the user types a broad/general term with few or no details (e.g. "shoes", "viatu", "laptop", "bag", "pochi", "phone", "simu", "dress", "beauty", "home"), set intent to "browse", keep itemName clean and broad, and include rich bilingual sub-type keywords (e.g. for "shoes": ["shoes", "sneakers", "heels", "sandals", "loafers", "boots", "viatu"]; for "laptop": ["laptop", "macbook", "elitebook", "thinkpad", "dell", "hp", "lenovo"]; for "bag": ["bag", "handbag", "tote", "crossbody", "backpack", "clutch", "pochi"]).
   - For broad queries, match ALL genuine products in that product family from LIVE_CATALOG — do NOT require the literal word "shoes" or "laptop" to appear in the product title (e.g. "Nike Air Force 1" and "Block Heel Sandals" both match "shoes"; "HP EliteBook 840" and "MacBook Air" both match "laptop").
   - If the user provides specific details (brand, model, CPU, RAM, storage, color, material, budget), enforce those exact constraints.`;

export const HII_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: [
    'language',
    'intent',
    'itemName',
    'productSummary',
    'category',
    'color',
    'material',
    'brand',
    'district',
    'ward',
    'maxPriceTzs',
    'priceMinTzs',
    'priceMaxTzs',
    'budgetVerdict',
    'budgetNote',
    'marketHubs',
    'qualityChecks',
    'instagramSearchQueries',
    'keywords',
    'matchedListingIds',
    'requestDraft',
  ],
  properties: {
    language: { type: 'STRING', enum: ['en', 'sw'] },
    intent: { type: 'STRING', enum: ['buy_now', 'compare_prices', 'browse', 'availability_check'] },
    itemName: { type: 'STRING' },
    productSummary: { type: 'STRING' },
    category: { type: 'STRING', enum: ['bags', 'shoes', 'fashion', 'beauty', 'electronics', 'home', 'other'] },
    color: { type: 'STRING' },
    material: { type: 'STRING' },
    brand: { type: 'STRING' },
    district: { type: 'STRING', enum: ['none', 'Kinondoni', 'Ilala', 'Temeke', 'Ubungo', 'Kigamboni'] },
    ward: { type: 'STRING' },
    maxPriceTzs: { type: 'INTEGER' },
    priceMinTzs: { type: 'INTEGER' },
    priceMaxTzs: { type: 'INTEGER' },
    budgetVerdict: { type: 'STRING', enum: ['within_market', 'below_market', 'above_market', 'no_budget'] },
    budgetNote: { type: 'STRING' },
    marketHubs: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['area', 'district', 'why'],
        properties: {
          area: { type: 'STRING' },
          district: { type: 'STRING' },
          why: { type: 'STRING' },
        },
      },
    },
    qualityChecks: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    instagramSearchQueries: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    keywords: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    matchedListingIds: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    requestDraft: {
      type: 'OBJECT',
      required: ['descriptionText', 'suggestedBudgetTzs', 'suggestedDistrict'],
      properties: {
        descriptionText: { type: 'STRING' },
        suggestedBudgetTzs: { type: 'INTEGER' },
        suggestedDistrict: { type: 'STRING', enum: ['Kinondoni', 'Ilala', 'Temeke', 'Ubungo', 'Kigamboni'] },
      },
    },
  },
} as const;

export const HII_FEW_SHOT_TURNS = [
  {
    role: 'user',
    parts: [{ text: 'USER_QUERY: Natafuta pochi ya ngozi ya kahawia chini ya laki moja Sinza\nLIVE_CATALOG: []' }],
  },
  {
    role: 'model',
    parts: [
      {
        text: JSON.stringify({
          language: 'sw',
          intent: 'buy_now',
          itemName: 'Pochi ya ngozi ya kahawia',
          productSummary: 'Pochi ya ukubwa wa kati yenye mikanda imara, zipu ya chuma na nafasi ya simu, pochi ndogo na funguo.',
          category: 'bags',
          color: 'brown',
          material: 'leather',
          brand: '',
          district: 'Kinondoni',
          ward: 'Sinza',
          maxPriceTzs: 100000,
          priceMinTzs: 65000,
          priceMaxTzs: 120000,
          budgetVerdict: 'within_market',
          budgetNote: 'Bajeti ya TZS 100,000 inatosha kupata pochi ya ngozi ya ubora wa kati Sinza na Kariakoo.',
          marketHubs: [
            { area: 'Sinza · Shekilango', district: 'Kinondoni', why: 'Maduka ya mikoba ya kisasa na bei za rejareja' },
            { area: 'Kariakoo · Msimbazi', district: 'Ilala', why: 'Chaguo nyingi za ngozi na bei za chini zaidi' },
          ],
          qualityChecks: [
            'Kagua mshono wa mikanda na pete za chuma ili zisilegee',
            'Bonyeza ngozi kuona kama inarudi bila kupasuka au kubanduka',
          ],
          instagramSearchQueries: ['pochi dar es salaam', 'handbags sinza tz'],
          keywords: ['pochi', 'ngozi', 'kahawia', 'handbag', 'leather'],
          matchedListingIds: [],
          requestDraft: {
            descriptionText: 'Pochi ya ngozi ya kahawia (saizi ya kati) eneo la Sinza',
            suggestedBudgetTzs: 100000,
            suggestedDistrict: 'Kinondoni',
          },
        }),
      },
    ],
  },
  {
    role: 'user',
    parts: [{ text: 'USER_QUERY: iPhone 13 128GB clean used under 1.1m in Kariakoo\nLIVE_CATALOG: []' }],
  },
  {
    role: 'model',
    parts: [
      {
        text: JSON.stringify({
          language: 'en',
          intent: 'compare_prices',
          itemName: 'iPhone 13 128GB (used)',
          productSummary: '6.1-inch OLED display, A15 Bionic chip, dual 12MP cameras, and Face ID. Widely traded in 128GB and 256GB tiers in Dar es Salaam.',
          category: 'electronics',
          color: '',
          material: '',
          brand: 'Apple',
          district: 'Ilala',
          ward: 'Kariakoo',
          maxPriceTzs: 1100000,
          priceMinTzs: 950000,
          priceMaxTzs: 1250000,
          budgetVerdict: 'within_market',
          budgetNote: 'TZS 1,100,000 fits a clean 128GB unit with 85%+ battery health in Kariakoo.',
          marketHubs: [
            { area: 'Kariakoo · Aggrey St', district: 'Ilala', why: 'Highest concentration of verified phone resellers' },
            { area: 'Posta · Samora Ave', district: 'Ilala', why: 'Established electronics shops with formal receipts' },
          ],
          qualityChecks: [
            'Check Battery Health is above 85% and True Tone is active in Display settings',
            'Confirm zero iCloud lock and verify IMEI matches SIM tray via *#06#',
          ],
          instagramSearchQueries: ['iphone kariakoo tz', 'apple store dar es salaam'],
          keywords: ['iphone 13', '128gb', 'apple', 'smartphone'],
          matchedListingIds: [],
          requestDraft: {
            descriptionText: 'Clean used iPhone 13 128GB, 85%+ battery health, Kariakoo pickup or delivery',
            suggestedBudgetTzs: 1100000,
            suggestedDistrict: 'Ilala',
          },
        }),
      },
    ],
  },
  {
    role: 'user',
    parts: [{ text: 'USER_QUERY: shoes\nLIVE_CATALOG: [{"id":"lst-1","title":"Nike Air Force 1 White","category":"shoes","brand":"Nike","colors":["white"],"priceTzs":110000,"district":"Ilala"},{"id":"lst-2","title":"Block Heel Strappy Sandals Gold","category":"shoes","brand":"","colors":["gold"],"priceTzs":55000,"district":"Kinondoni"},{"id":"lst-3","title":"Tan Leather Crossbody Bag","category":"bags","brand":"","colors":["tan"],"priceTzs":68000,"district":"Kinondoni"}]' }],
  },
  {
    role: 'model',
    parts: [
      {
        text: JSON.stringify({
          language: 'en',
          intent: 'browse',
          itemName: 'Shoes',
          productSummary: 'Footwear across sneakers, heels, sandals, loafers, and formal shoes from Dar es Salaam shops.',
          category: 'shoes',
          color: '',
          material: '',
          brand: '',
          district: 'none',
          ward: '',
          maxPriceTzs: 0,
          priceMinTzs: 35000,
          priceMaxTzs: 220000,
          budgetVerdict: 'no_budget',
          budgetNote: 'Dar es Salaam footwear ranges from TZS 35,000 for everyday sandals and flats to TZS 220,000+ for branded sneakers and leather shoes.',
          marketHubs: [
            { area: 'Kariakoo · Congo St', district: 'Ilala', why: 'Largest selection of sneakers, heels, and sandals' },
            { area: 'Sinza · Shekilango', district: 'Kinondoni', why: 'Boutique footwear shops with curated sizes' },
          ],
          qualityChecks: [
            'Check sole glue seam and bend the forefoot to test midsole flexibility',
            'Inspect heel counter stiffness and inner stitching along the collar',
          ],
          instagramSearchQueries: ['viatu dar es salaam', 'sneakers kariakoo tz', 'heels sinza tz'],
          keywords: ['shoes', 'sneakers', 'heels', 'sandals', 'loafers', 'boots', 'viatu'],
          matchedListingIds: ['lst-1', 'lst-2'],
          requestDraft: {
            descriptionText: 'Shoes in Dar es Salaam (specify size, style, and preferred color)',
            suggestedBudgetTzs: 80000,
            suggestedDistrict: 'Ilala',
          },
        }),
      },
    ],
  },
] as const;

export const VISION_SYSTEM_INSTRUCTION = `You are ITAFUTE Visual Product Analyst for Dar es Salaam, Tanzania.
Identify the exact retail product in the user's photo and return a precise, non-generic structured brief for Dar es Salaam buyers.

Strict rules:
1. Identify exact product type, silhouette, visible material, primary color, and brand if clearly visible (otherwise "").
2. visualDetails: One factual sentence describing visible construction details (e.g., stitching, clasp, sole, material texture). Zero hype words, zero exclamation marks.
3. Anti-generic rule: qualityChecks MUST be 2 concrete physical checks specific to this exact product type. marketHubs MUST be 2 real Dar es Salaam areas/streets where this specific product is sold.
4. Return realistic integer TZS estimates (priceMinTzs, priceMaxTzs) for Dar es Salaam.
5. If LIVE_CATALOG is provided, include any matching listing IDs in matchedListingIds ordered by closest visual match first.
6. Provide requestDraft so the buyer can immediately post a crisp quote request to Dar es Salaam shops.`;

export const VISION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: [
    'itemName',
    'category',
    'color',
    'material',
    'brand',
    'visualDetails',
    'priceMinTzs',
    'priceMaxTzs',
    'marketHubs',
    'qualityChecks',
    'keywords',
    'matchedListingIds',
    'requestDraft',
  ],
  properties: {
    itemName: { type: 'STRING' },
    category: { type: 'STRING', enum: ['bags', 'shoes', 'fashion', 'beauty', 'electronics', 'home', 'other'] },
    color: { type: 'STRING' },
    material: { type: 'STRING' },
    brand: { type: 'STRING' },
    visualDetails: { type: 'STRING' },
    priceMinTzs: { type: 'INTEGER' },
    priceMaxTzs: { type: 'INTEGER' },
    marketHubs: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['area', 'district', 'why'],
        properties: {
          area: { type: 'STRING' },
          district: { type: 'STRING' },
          why: { type: 'STRING' },
        },
      },
    },
    qualityChecks: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    keywords: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    matchedListingIds: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    requestDraft: {
      type: 'OBJECT',
      required: ['descriptionText', 'suggestedBudgetTzs', 'suggestedDistrict'],
      properties: {
        descriptionText: { type: 'STRING' },
        suggestedBudgetTzs: { type: 'INTEGER' },
        suggestedDistrict: { type: 'STRING', enum: ['Kinondoni', 'Ilala', 'Temeke', 'Ubungo', 'Kigamboni'] },
      },
    },
  },
} as const;

export const VERIFY_SYSTEM_INSTRUCTION = `You are ITAFUTE's Intelligent Product Verifier for Dar es Salaam shoppers.
You receive a USER_QUERY and CANDIDATE_LISTINGS from local shops, live Tanzania stores, and social vendors.

ADAPT YOUR PRECISION AUTOMATICALLY TO THE QUERY TYPE:

MODE A — BROAD / GENERAL CATEGORY QUERIES (e.g. "shoes", "viatu", "laptop", "bag", "pochi", "phone", "simu", "dress", "beauty", "home", or short category + modifier like "black shoes", "leather bag"):
- The user wants to browse ALL genuine products in that product family, even when a listing title uses a specific brand/model/sub-type instead of the generic word.
- "exact" (matchScore 90 to 98): ANY genuine main product in the requested family (e.g. for "shoes": Nike Air Force 1, Block Heel Sandals, Leather Loafers, Boots; for "laptop": HP EliteBook 840, MacBook Air M2, Dell Latitude, Lenovo ThinkPad; for "bag": Leather Tote, Crossbody Bag, Backpack, Clutch) that also satisfies any color/material/budget if stated.
- "close" (matchScore 75 to 89): Same product family when a secondary modifier differs (e.g. user asked "black shoes" and listing is dark navy sneakers).
- "reject" (matchScore 0 to 74): Accessories/spare parts (shoelaces, insoles, laptop charger/bag/cooling pad, phone case, bag strap) OR unrelated product categories.

MODE B — SPECIFIC / DETAILED QUERIES (contains explicit brand, model/generation, specs like CPU/RAM/storage/size, color, material, condition, or budget):
- Read the ENTIRE description, NEVER match on just one or two keywords.
1. "exact" (matchScore 90 to 100): Candidate matches EVERY explicit requirement in USER_QUERY (exact product type, brand, model/generation, CPU/RAM/storage/size, color, material, and within stated budget). If even ONE explicit spec is missing or different (e.g., user asked for "840 G5 i7 16GB" and listing is "820 G2 i7 8GB"), it is NOT exact — classify it as "close".
2. "close" (matchScore 75 to 89): Candidate MUST be the EXACT SAME product type and closely near-match the user's description, differing on at most 1–2 secondary specs (e.g., adjacent generation, different RAM/storage size, different color, or closely related silhouette like tote vs crossbody). NEVER put random, loosely related, or different product types into "close" — always "reject" them.
3. "reject" (matchScore 0 to 74): Candidate fails the core product or has a hard mismatch:
   - Different product type (e.g. shoes/wallet when handbag requested, phone/tablet when laptop requested, mouse/speaker when headphones requested)
   - Wrong brand (Dell when HP requested, Samsung when iPhone requested)
   - Wrong core tier/generation (Core i5/i3/Celeron when Core i7 requested; iPhone 11/12/14 when iPhone 13 requested)
   - Accessory/case/charger/bag/screen when the main product was requested.

OUTPUT RULES:
4. matchReason: 5 to 10 crisp factual words in the user's language stating why it matches or which spec differs. No exclamation marks.
5. Return a decision for EVERY candidate ID provided.`;

export const VERIFY_FEW_SHOT_TURNS = [
  {
    role: 'user',
    parts: [
      {
        text: `USER_QUERY: HP EliteBook 840 G5 Core i7 16GB RAM\nCANDIDATE_LISTINGS: ${JSON.stringify([
          { id: 'c1', title: 'HP EliteBook 840 G5 Core i7 16GB 512GB SSD', priceTzs: 850000, store: 'Masumin', district: 'Ilala', condition: 'Used' },
          { id: 'c2', title: 'HP EliteBook 820 G2 Core i7 8GB 500GB HDD', priceTzs: 420000, store: 'Jiji TZ', district: 'Ilala', condition: 'Used' },
          { id: 'c3', title: 'HP EliteBook 840 G5 Core i5 8GB 256GB SSD', priceTzs: 600000, store: 'MyKariakoo', district: 'Ilala', condition: 'Used' },
        ])}`,
      },
    ],
  },
  {
    role: 'model',
    parts: [
      {
        text: JSON.stringify({
          decisions: [
            { id: 'c1', verdict: 'exact', matchScore: 98, matchReason: 'Exact HP EliteBook 840 G5 with Core i7 and 16GB RAM' },
            { id: 'c2', verdict: 'close', matchScore: 76, matchReason: 'Similar HP EliteBook i7, but older 820 G2 with 8GB RAM' },
            { id: 'c3', verdict: 'reject', matchScore: 35, matchReason: 'Wrong processor: Core i5 instead of requested Core i7' },
          ],
        }),
      },
    ],
  },
  {
    role: 'user',
    parts: [
      {
        text: `USER_QUERY: Brown leather crossbody handbag below 100,000\nCANDIDATE_LISTINGS: ${JSON.stringify([
          { id: 'b1', title: 'Classic Brown Genuine Leather Crossbody Bag', priceTzs: 85000, store: 'Zudua', district: 'Kinondoni', condition: 'New' },
          { id: 'b2', title: 'Brown Leather Tote Shoulder Handbag', priceTzs: 90000, store: 'Jiji TZ', district: 'Ilala', condition: 'New' },
          { id: 'b3', title: 'Black Canvas School Backpack', priceTzs: 45000, store: 'MyKariakoo', district: 'Ilala', condition: 'New' },
        ])}`,
      },
    ],
  },
  {
    role: 'model',
    parts: [
      {
        text: JSON.stringify({
          decisions: [
            { id: 'b1', verdict: 'exact', matchScore: 96, matchReason: 'Exact brown leather crossbody bag within TZS 100,000 budget' },
            { id: 'b2', verdict: 'close', matchScore: 78, matchReason: 'Similar brown leather handbag, but tote style instead of crossbody' },
            { id: 'b3', verdict: 'reject', matchScore: 12, matchReason: 'Wrong style, color, and material: black canvas backpack' },
          ],
        }),
      },
    ],
  },
  {
    role: 'user',
    parts: [
      {
        text: `USER_QUERY: shoes\nCANDIDATE_LISTINGS: ${JSON.stringify([
          { id: 's1', title: 'Nike Air Force 1 White Low', priceTzs: 110000, store: 'Kariakoo Kicks', district: 'Ilala', condition: 'New' },
          { id: 's2', title: 'Block Heel Strappy Sandals Gold', priceTzs: 55000, store: 'Sinza Boutique', district: 'Kinondoni', condition: 'New' },
          { id: 's3', title: 'Replacement Flat Cotton Shoelaces Pair', priceTzs: 5000, store: 'Jiji TZ', district: 'Ilala', condition: 'New' },
          { id: 's4', title: 'Tan Leather Crossbody Handbag', priceTzs: 68000, store: 'Zudua', district: 'Kinondoni', condition: 'New' },
        ])}`,
      },
    ],
  },
  {
    role: 'model',
    parts: [
      {
        text: JSON.stringify({
          decisions: [
            { id: 's1', verdict: 'exact', matchScore: 95, matchReason: 'Valid footwear match: Nike Air Force 1 sneakers' },
            { id: 's2', verdict: 'exact', matchScore: 94, matchReason: 'Valid footwear match: gold block heel sandals' },
            { id: 's3', verdict: 'reject', matchScore: 20, matchReason: 'Shoe accessory only, not actual footwear' },
            { id: 's4', verdict: 'reject', matchScore: 10, matchReason: 'Different product category: handbag instead of shoes' },
          ],
        }),
      },
    ],
  },
] as const;

export const VERIFY_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['decisions'],
  properties: {
    decisions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['id', 'verdict', 'matchScore', 'matchReason'],
        properties: {
          id: { type: 'STRING' },
          verdict: { type: 'STRING', enum: ['exact', 'close', 'reject'] },
          matchScore: { type: 'INTEGER' },
          matchReason: { type: 'STRING' },
        },
      },
    },
  },
} as const;
