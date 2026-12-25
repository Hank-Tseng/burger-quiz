// 抓週物品清單（18 項）。要增減或改名改這裡就好，會取代 questions.json 裡的抓週 items。
// id 對應 img/zz/<id>.webp；emoji 用在匯出的紀念冊。
export const ZZ_ITEMS = [
  { id: 'brush', name: '毛筆', emoji: '🖌️', meaning: '文學家／教育' },
  { id: 'cap', name: '博士帽', emoji: '🎓', meaning: '教育家／學者' },
  { id: 'abacus', name: '算盤', emoji: '🧮', meaning: '金融／會計' },
  { id: 'stethoscope', name: '聽診器', emoji: '🩺', meaning: '醫師／醫護人員' },
  { id: 'seal', name: '獅子印章', emoji: '🦁', meaning: '企業家' },
  { id: 'camera', name: '相機', emoji: '📷', meaning: '攝影師' },
  { id: 'goldbowl', name: '金飯碗', emoji: '🍚', meaning: '公家機關／公務員' },
  { id: 'laptop', name: '筆電', emoji: '💻', meaning: '科技業／資訊人才' },
  { id: 'astronaut', name: '太空人', emoji: '👨‍🚀', meaning: '航空業／航太' },
  { id: 'kongming', name: '孔明鎖', emoji: '🧩', meaning: '建築師' },
  { id: 'magnifier', name: '放大鏡', emoji: '🔍', meaning: '科學家' },
  { id: 'xiaolongbao', name: '小籠包', emoji: '🥟', meaning: '美食家／餐飲業' },
  { id: 'ruler', name: '尺', emoji: '📏', meaning: '設計師' },
  { id: 'gavel', name: '法槌', emoji: '⚖️', meaning: '法官／律師' },
  { id: 'chalkboard', name: '小黑板', emoji: '🎨', meaning: '藝術家' },
  { id: 'woodball', name: '木球', emoji: '🟠', meaning: '運動員' },
  { id: 'piano', name: '鋼琴', emoji: '🎹', meaning: '音樂家' },
  { id: 'comb', name: '梳子', emoji: '💇', meaning: '自由業' },
];

// 套用清單；questions.json 裡同 id 的物品如果有 photo（實物照片）就保留
export const withZZItems = (q) => (q.type !== 'zhuazhou' ? q : {
  ...q,
  items: ZZ_ITEMS.map((it) => {
    const photo = (q.items || []).find((o) => o.id === it.id)?.photo;
    return photo ? { ...it, photo } : it;
  }),
});
