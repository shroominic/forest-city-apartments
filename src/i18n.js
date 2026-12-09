// Language: English or Simplified Chinese. Chosen from the browser's language list; the small button in the
// footer overrides it (remembered in this browser only). Keys are the exact English strings used in the page.
// After you change an English string, change its key here too (the dev console lists strings with no translation).

const stored = (() => { try { return localStorage.getItem('nc.lang'); } catch { return null; } })();
const query = new URLSearchParams(location.search).get('lang');
// the first of the browser's languages that we have wins, so "en, zh" stays English and "zh-CN, en" is Chinese
const preferred = (navigator.languages?.length ? navigator.languages : [navigator.language || 'en'])
  .find((l) => /^(zh|en)\b/i.test(l)) || 'en';
export const LANG = [query, stored].find((l) => l === 'zh' || l === 'en') || (/^zh/i.test(preferred) ? 'zh' : 'en');

const ZH = {
  // ------------------------------------------------------------ page, buttons, popups
  '1 hour from Singapore Changi': '距新加坡樟宜机场约1小时',
  'Why Forest City': '为什么选森林城市',
  'Join': '加入',
  '© OpenStreetMap contributors': '© OpenStreetMap 贡献者',
  'Data credits': '数据来源',
  'Map data © OpenStreetMap contributors (ODbL). Building data: Overture Maps Foundation, Microsoft, Esri Community Maps, Google Open Buildings (CC BY 4.0), 3D-GloBFP (CC BY 4.0). Land cover © ESA WorldCover 2021 (CC BY 4.0). Canopy height: Meta and World Resources Institute (CC BY 4.0). Elevation: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA. Bathymetry: NOAA NCEI ETOPO 2022. Contains modified Copernicus Sentinel data 2025-2026. Buildings, facades and trees are an illustration, not a survey.':
    '地图数据 © OpenStreetMap 贡献者（ODbL）。建筑数据：Overture Maps Foundation、Microsoft、Esri Community Maps、Google Open Buildings（CC BY 4.0）、3D-GloBFP（CC BY 4.0）。土地覆盖 © ESA WorldCover 2021（CC BY 4.0）。树冠高度：Meta 与世界资源研究所（CC BY 4.0）。高程：Copernicus DEM GLO-30 © DLR e.V. 2010-2014 及 © Airbus Defence and Space GmbH 2014-2018，由欧盟与欧空局在 COPERNICUS 计划下提供。水深：NOAA NCEI ETOPO 2022。包含经处理的 Copernicus Sentinel 数据（2025-2026）。建筑、外立面与树木为示意效果，并非实测。',
  'Join nomads.city': '加入 nomads.city',
  'Email': '电子邮箱',
  'We use your email only to contact you about nomads.city.': '你的邮箱仅用于向你发送 nomads.city 的相关消息。',
  'Join WhatsApp group': '加入 WhatsApp 群组',
  'The 3D world is loading…': '正在加载 3D 世界…',
  'Close': '关闭',
  'soon': '即将开放',
  'Enter a valid email address.': '请输入有效的邮箱地址。',
  'Sending…': '正在提交…',
  'Too many tries. Please wait a minute.': '尝试次数过多，请一分钟后再试。',
  'You are on the list.': '提交成功，你已加入名单。',
  'That did not work. Please try again.': '提交失败，请重试。',
  'The 3D view could not load on this device. Please reload the page.': '此设备未能加载 3D 画面，请刷新页面。',
  'Show photo': '查看图片',
  'Place': '地点',

  // ------------------------------------------------------------ building and place names (official Chinese names where known)
  'Starview Bay': '星海湾',
  'Regalia Park': '观澜海',
  'Cerulean Bay': '海蓝湾',
  'Anise Pearl': '滨海别墅区',
  'Marina Hotel': '森林城市大酒店',
  'Carnelian Tower': '海之韵大厦',
  'Carnelian Podium': '海之韵大厦裙楼',
  'Sales Gallery': '销售中心',
  'Coastal Commercial Street': '滨海商业区',
  'North Court': '北苑',
  'North Pavilion': '北亭',
  'Garden Pavilion': '花园亭',
  'Beach Pavilion': '海滩亭',
  'Service Center': '服务中心',
  'Customs': '海关',
  'Longevity Clinic': '长寿健康诊所',
  'Gym & Wellness': '健身与康养中心',
  '24/7 Coworking': '24小时联合办公',
  'Transportation Hub': '交通中心',
  'Residential building': '住宅楼',
  'Industrial building': '工业建筑',
  'Commercial building': '商业建筑',
  'Hotel': '酒店',
  'Community building': '社区建筑',
  'Shelter': '遮蔽棚',
  'Building': '建筑',

  // ------------------------------------------------------------ longevity clinic
  'Klinik 1 Hope Forest City · Starview Bay, Block B4': 'Klinik 1 Hope Forest City · 星海湾 B4座',
  'Know your numbers where you live: longevity testing at Klinik 1 Hope Forest City.': '在家门口了解自己的身体指标：长寿健康检测就在 Klinik 1 Hope Forest City 诊所。',
  'Blood panels, 50+ biomarkers': '血液检测，50多项生物标志物',
  'Glucose and ketone monitors': '血糖与血酮监测仪',
  'DEXA body scan': 'DEXA 体成分与骨密度扫描',
  'CT calcium score': 'CT 冠状动脉钙化评分',
  'Ultrasound and MRI': '超声与核磁共振',
  'Multi-cancer blood test': '多癌种血液筛查',
  'VO2max test': '最大摄氧量（VO2max）测试',
  'Red light therapy': '红光理疗',
  'Peptides, only on prescription': '多肽，仅凭医生处方',
  'Some scans are done at other centres. This is not medical advice.': '部分影像检查在其他医疗机构进行。以上内容不构成医疗建议。',

  // ------------------------------------------------------------ gym
  'Marina Hotel, lower wing · Block A': '森林城市大酒店下翼 · A座',
  'Train, sweat, recover. All in one place.': '训练、出汗、恢复，一站搞定。',
  'Full gym': '全功能健身房',
  'Sauna': '桑拿',
  'Ice bath': '冰浴',
  'Yoga classes': '瑜伽课',
  'Hyrox classes': 'Hyrox 训练课',
  'Running club': '跑团',
  'Fitness coaching': '健身教练指导',

  // ------------------------------------------------------------ coworking
  'Starview Bay, Block A1': '星海湾 A1座',
  'A desk among people who build, a few minutes from your door.': '与一群做事的人并肩工作，出门几分钟就到。',
  'Open 24/7': '全天24小时开放',
  'Standing desks': '升降站立办公桌',
  '500+ Mbps Wi-Fi': '500+ Mbps 无线网络',
  'Good office chairs': '舒适的办公椅',
  'Free coffee': '免费咖啡',
  'Meeting rooms': '会议室',
  'Content studio': '内容创作工作室',
  'Maker space': '创客空间',

  // ------------------------------------------------------------ community
  'Nigella Park, Block B': '海云廷 B座',
  'The community base: meet your neighbours.': '社区据点：认识你的邻居。',
  'Planned here': '筹备中',
  'Community events': '社区活动',
  'Guest speakers': '嘉宾分享',
  'Workshops': '工作坊',
  'Tech tutorials': '技术教程',

  // ------------------------------------------------------------ transport
  'Block A · bus stop in front of KK Mart': 'A座 · 巴士站在 KK Mart 门前',
  'Singapore by taxi or bus, Kuala Lumpur by coach. Take your passport for Singapore.': '去新加坡可乘出租车或巴士，去吉隆坡可乘长途大巴。前往新加坡请携带护照。',
  'Taxi to Singapore Changi': '乘车前往新加坡樟宜机场',
  'About 1 hour, plus border queues': '约1小时，另加通关排队时间',
  'Only licensed cross-border taxis may do this trip, not private-hire cars. Book ahead.': '只有持牌跨境出租车可以接载此行程，网约私家车不可以。请提前预订。',
  'Official taxi rules (LTA)': '官方出租车规定（新加坡陆交局）',
  'Bus to Singapore (FC1)': '前往新加坡的巴士（FC1）',
  'About 20 min to the Second Link checkpoint · RM4.50': '约20分钟到第二通道关卡 · RM4.50',
  'At the checkpoint, change to CW3 or CW4 (Jurong East), CW6 (Boon Lay) or CW7 (Tuas Link). Immigration adds time.': '在关卡换乘 CW3 或 CW4（裕廊东）、CW6（文礼）或 CW7（大士连路）。出入境手续需另计时间。',
  'Timetable': '时刻表',
  'From Forest City': '森林城市出发',
  'Back from the checkpoint': '从关卡返回',
  'Coach to Kuala Lumpur (TBS)': '前往吉隆坡的长途大巴（TBS 南湖镇总站）',
  'About 4 h 40 min · from about RM60': '约4小时40分钟 · 约 RM60 起',
  'Departures change by day. Check them when you book.': '班次每日有所不同，订票时请查看。',
  'Causeway Link Express': 'Causeway Link 长途快车订票',
  'Bus to AEON Bukit Indah (FC2)': '前往 AEON Bukit Indah 购物中心的巴士（FC2）',
  'Up to RM4.30 · via Eco Botanic and NSK': '最高 RM4.30 · 途经 Eco Botanic 和 NSK',
  'Back from Bukit Indah': '从 Bukit Indah 返回',
  'Senai Airport, Johor (JHB)': '柔佛士乃国际机场（JHB）',
  'About 30 to 45 min by car': '乘车约30至45分钟',
  'No direct bus: take a Grab or a taxi.': '没有直达巴士，请叫 Grab 或出租车。',
  'Timetables from public listings, checked 27 November 2026. They change: confirm with Causeway Link before you travel.': '时刻表来自公开信息，核对日期为2026年11月27日。班次可能调整，出行前请向 Causeway Link 确认。',
  'Causeway Link: Forest City bus': 'Causeway Link：森林城市巴士',

  // ------------------------------------------------------------ home, beach, food
  'Your home base': '你的长期据点',
  'Apartment towers across the island': '遍布全岛的公寓楼',
  'Keep a permanent place near SIN, from $299 per month.': '在樟宜机场附近拥有一个固定住处，每月 299 美元起。',
  'Beach & gardens': '海滩与花园',
  'South shore': '南岸',
  'Sand, palms and sea views towards Singapore.': '沙滩、棕榈树，还能隔海眺望新加坡。',
  'Food & shops': '餐饮与购物',
  'Cafés, restaurants and duty-free shops on the island.': '岛上有咖啡馆、餐厅和免税店。',
  'Healthy meals': '健康餐食',

  // ------------------------------------------------------------ the pitch
  'Your island base, one hour from Singapore Changi.': '你的海岛据点，距新加坡樟宜机场一小时。',
  'A low-cost home for nomads in Forest City, across the water from Singapore.': '在与新加坡一水之隔的森林城市，为数字游民提供高性价比的家。',
  '~1 h': '约1小时',
  'by taxi to Changi, plus border queues': '乘出租车到樟宜机场，另加通关排队',
  'cities from Changi, on about 100 airlines': '座城市可从樟宜机场直达或通航，约100家航空公司',
  'from, per month, for your home base': '起/月（美元），你的固定住处',
  'Life here': '这里的生活',
  'The view from a balcony': '阳台外的风景',
  'The gym': '健身房',
  'Red light': '红光理疗',
  'The world from your door': '从家门口出发，通往世界',
  'Selected nonstop routes from Singapore Changi. Check airlines for current schedules.': '图为新加坡樟宜机场部分直飞航线，实际班次请以航空公司为准。',
  'Map of selected nonstop flights from Singapore Changi to Asia, Europe, Africa, Australia and North America': '新加坡樟宜机场飞往亚洲、欧洲、非洲、澳洲和北美的部分直飞航线图',
  'The Forest City skyline seen across the water': '隔海眺望森林城市天际线',
  'Everything on one island': '一座岛，应有尽有',
  'Tap a card to see it on the map.': '点击卡片，在地图上查看位置。',
  'Home': '住处',
  'From $299 per month': '每月 299 美元起',
  '500+ Mbps, studio, maker space': '500+ Mbps、工作室、创客空间',
  '50+ biomarkers, CGM, DEXA, MRI': '50多项指标、动态血糖、DEXA、核磁',
  'Sauna, ice bath, classes': '桑拿、冰浴、团课',
  'Your community': '你的社区',
  'Palms and sea views': '椰影海景',
  'Duty-free island': '免税海岛',
  'To Changi': '前往樟宜',
  'About 1 hour by taxi': '乘出租车约1小时',
  'What we are building': '我们正在筹建',
  'Planned. Join to hear when each one starts.': '以上项目筹备中。加入我们，开放时第一时间通知你。',
  'Photo credits': '图片来源',
};

const missing = new Set();
/** The text in the page's language. Strings without a translation stay as they are. */
export function t(text) {
  if (LANG !== 'zh' || text == null) return text;
  const raw = String(text);
  const arrow = raw.endsWith(' ↗') ? ' ↗' : '';
  const key = (arrow ? raw.slice(0, -2) : raw).replace(/\s+/g, ' ').trim();
  if (ZH[key] !== undefined) return ZH[key] + arrow;
  const block = /^Block (\S+)$/.exec(key);
  if (block) return block[1] + '座';
  if (import.meta.env.DEV && /[A-Za-z]{3}/.test(key) && !missing.has(key)) { missing.add(key); console.warn('[i18n] no Chinese for:', key); }
  return raw;
}

/** Translates the fixed text of index.html in place and adds the small language button to the footer. */
export function initLanguage() {
  document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
  if (LANG === 'zh') {
    for (const root of document.querySelectorAll('#brand, #dock, #footer-store, #loading')) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const key = node.nodeValue.replace(/\s+/g, ' ').trim();
        if (key && ZH[key] !== undefined) node.nodeValue = ZH[key];
      }
      for (const el of [root, ...root.querySelectorAll('[aria-label]')]) {
        const label = el.getAttribute('aria-label');
        if (label && ZH[label]) el.setAttribute('aria-label', ZH[label]);
      }
    }
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'lang';
  button.textContent = LANG === 'zh' ? 'English' : '中文';
  button.lang = LANG === 'zh' ? 'en' : 'zh-CN';
  button.addEventListener('click', () => {
    const next = LANG === 'zh' ? 'en' : 'zh';
    try { localStorage.setItem('nc.lang', next); } catch {}
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    if (url.href === location.href) location.reload(); else location.replace(url.href);
  });
  document.querySelector('#credits')?.append(button);
}
