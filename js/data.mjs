export const areas = [
  { id: 'meadow', name: '工房裏の草原', title: '駆け出しの錬金術師', landscape: '陽だまりに育つ、工房の最初の恵み。', materials: ['herb', 'spring_water', 'small_feather'], price: 0, cap: 10, slots: 1 },
  { id: 'forest', name: '深緑の森', title: '見習い錬金術師', landscape: '木漏れ日の奥に、淡い魔力が息づく。', materials: ['oak_leaf', 'glowcap', 'sweet_sap'], price: 6500, cap: 15, slots: 2 },
  { id: 'mine', name: '忘れられた鉱洞', title: '初級錬金術師', landscape: '岩肌に眠る、変成と増幅の鉱石。', materials: ['hard_stone', 'blue_crystal', 'cinnabar'], price: 300000, cap: 20, slots: 3 },
  { id: 'hill', name: '星降りの丘', title: '熟練の錬金術師', landscape: '夜空の光が静かに降り積もる丘。', materials: ['moon_drop', 'star_sand'], price: 12000000, cap: 25, slots: 3 },
];

export const materials = {
  herb: { name: '薬草', color: '#506c3e' },
  spring_water: { name: '湧き水', color: '#357486' },
  small_feather: { name: '小さな羽根', color: '#776954' },
  oak_leaf: { name: '大木の葉', color: '#28624a' },
  glowcap: { name: '蛍茸', color: '#785291' },
  sweet_sap: { name: '甘い樹液', color: '#9b5f28' },
  hard_stone: { name: '硬い石', color: '#6b6a70' },
  blue_crystal: { name: '青水晶', color: '#3b68a0' },
  cinnabar: { name: '辰砂', color: '#a94d44' },
  moon_drop: { name: '月の雫', color: '#606499' },
  star_sand: { name: '星の砂', color: '#956524' },
};

export const recipes = {
  healing_potion: { name: '回復薬', color: '#a14b52', stage: 0, inputs: { herb: 5, spring_water: 2 }, order: '冒険者の旅支度', lot: [2, 20, 110, 550] },
  purified_water: { name: '精製水', color: '#357486', stage: 0, inputs: { spring_water: 5 }, order: '薬屋の仕入れ', lot: [3, 28, 150, 750] },
  wind_charm: { name: '風のお守り', color: '#56774c', stage: 0, inputs: { small_feather: 5, herb: 5 }, order: '旅人への贈り物', lot: [1, 14, 75, 380] },
  glow_lantern: { name: '蛍火ランタン', color: '#99652b', stage: 1, inputs: { glowcap: 10, purified_water: 20 }, order: '夜道を照らす灯り', lot: [0, 2, 10, 45] },
  magic_extract: { name: '魔力のエキス', color: '#765295', stage: 1, inputs: { healing_potion: 20, glowcap: 20, sweet_sap: 10 }, order: '魔術師の研究材料', lot: [0, 1, 7, 30] },
  ward_talisman: { name: '守りの護符', color: '#367250', stage: 1, inputs: { oak_leaf: 30, sweet_sap: 20, wind_charm: 10 }, order: '村を守る護符', lot: [0, 1, 7, 32] },
  mana_crystal: { name: '魔力結晶', color: '#4e55a0', stage: 2, inputs: { blue_crystal: 50, magic_extract: 10 }, order: '魔法工房からの注文', lot: [0, 0, 1, 8] },
  forged_ingot: { name: '錬成インゴット', color: '#777176', stage: 2, inputs: { hard_stone: 100, cinnabar: 30, purified_water: 20 }, order: '職人の仕入れ', lot: [0, 0, 4, 22] },
  magic_ring: { name: '魔法の指輪', color: '#99642c', stage: 2, inputs: { mana_crystal: 5, forged_ingot: 5 }, order: '魔術師の装飾品', lot: [0, 0, 1, 2] },
  moon_staff: { name: '月明かりの杖', color: '#6666a5', stage: 3, inputs: { moon_drop: 100, mana_crystal: 50, glow_lantern: 10 }, order: '天体観測者の依頼', lot: [0, 0, 0, 1] },
  star_necklace: { name: '星の首飾り', color: '#926228', stage: 3, inputs: { star_sand: 100, magic_ring: 10, ward_talisman: 20 }, order: '貴族からの注文', lot: [0, 0, 0, 1] },
  golden_elixir: { name: '黄金の霊薬', color: '#936219', stage: 3, inputs: { moon_staff: 10, star_necklace: 10 } },
};

export const goal = {
  item: 'golden_elixir', quantity: 1, price: 65000000,
  order: '錬金術師ギルドの認定試験', title: '一人前の錬金術師',
};

export const balance = {
  equipment: {
    gather: { initial: 1, growth: 2, price: 100, inflation: 1.93, firstLevel: 1 },
    collect: { initial: 1, growth: 2, price: 145, inflation: 1.86, firstLevel: 0 },
    craft: { initial: 1, growth: 2, price: 120, inflation: 1.91, firstLevel: 1 },
    slot: { initial: 0.5, growth: 2, price: 850, inflation: 1.9, firstLevel: 1 },
  },
  slotPrices: [1200, 18000, 300000],
  // 各採集地の素材は、下記の重みを変えない限り同じ確率で出現する。
  materialWeights: Object.fromEntries(Object.keys(materials).map(id => [id, 1])),
  order: {
    cooldown: 25000,
    sizes: [1, 1.7, 2.6],
    bonuses: [1, 1.09, 1.19],
    payouts: [4, 15, 38, 125],
    lotGrowth: [1, 1.35, 1.9, 2.8, 4.2, 6.3, 9, 13, 19, 27],
    lotGrowthStarts: [2, 7, 11, 15],
    recipeBonus: [1, 1.35, 1.6, 1.85],
    quantitySpread: 0.16,
    // 低難易度は基礎錬金を優先。中・高難易度では現在の段階の品を多めに出す。
    preferredChance: [0.8, 0.63, 0.7],
  },
  // ページが開いている間の遅延を補う。異常に長い間隔は1回24時間まで。
  maxElapsed: 86400000,
  holdDelay: 340,
  holdInterval: 135,
};

export const items = { ...materials, ...recipes };
export const materialArea = Object.fromEntries(
  areas.flatMap((area, stage) => area.materials.map(id => [id, stage])),
);
