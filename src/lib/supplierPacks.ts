// Ready-made "What do you sell?" packs: one tap selects every sector + specialty a typical
// Saudi shop / supplier of that kind deals in. Suppliers can fine-tune afterwards.
// Keys are SUB_CATEGORIES sub_keys (they must exist in both TS and the DB taxonomy table).
import type { Sector } from '@/types'

export type SupplierPack = {
  id: string
  icon: string
  ar: string
  en: string
  ur: string
  hint: { ar: string; en: string; ur: string }
  specialties: Partial<Record<Sector, string[]>>
}

export const SUPPLIER_PACKS: SupplierPack[] = [
  {
    id: 'general_building', icon: '🧱', ar: 'مواد بناء عامة', en: 'General building materials', ur: 'عمومی تعمیراتی سامان',
    hint: { ar: 'أسمنت، بلك، حديد، رمل، عوازل', en: 'Cement, blocks, rebar, sand, insulation', ur: 'سیمنٹ، بلاک، سریا، ریت' },
    specialties: {
      civil: ['cement', 'blocks', 'rebar', 'steel_mesh', 'aggregates', 'waterproofing', 'construction_chemicals', 'chemical_anchors', 'formwork_ply'],
      architectural: ['plaster', 'tile_adhesive'],
      supply_store: ['store_fasteners', 'store_anchors', 'store_hand_tools', 'store_consumables', 'store_safety', 'store_adhesives'],
    },
  },
  {
    id: 'electrical_shop', icon: '⚡', ar: 'كهرباء وإنارة', en: 'Electrical & lighting', ur: 'بجلی اور روشنی',
    hint: { ar: 'أسلاك، أفياش، قواطع، إنارة وثريات', en: 'Wires, sockets, breakers, lighting, chandeliers', ur: 'تار، ساکٹ، بریکر، لائٹنگ، جھومر' },
    specialties: {
      electrical: ['lv_cables', 'conduits', 'panels', 'breakers', 'switches', 'wiring_devices', 'indoor_lighting', 'decor_lighting', 'led_strips', 'outdoor_lighting', 'earthing'],
      supply_store: ['store_wires', 'store_switches', 'store_lighting', 'store_elec_access', 'store_elec_consumables'],
    },
  },
  {
    id: 'plumbing_shop', icon: '🚿', ar: 'سباكة وأدوات صحية', en: 'Plumbing & sanitary', ur: 'پلمبنگ اور سینیٹری',
    hint: { ar: 'مواسير، خلاطات، سخانات، مضخات', en: 'Pipes, mixers, heaters, pumps', ur: 'پائپ، مکسر، ہیٹر، پمپ' },
    specialties: {
      mechanical: ['water_supply', 'drainage_pipes', 'pumps', 'tanks_heaters', 'faucets_mixers', 'valves_fittings', 'pipe_supports', 'traps_drains', 'flex_hoses', 'plumbing_consumables', 'shower_accessories', 'floats_tanks'],
      architectural: ['sanitary_ware', 'bath_accessories'],
      supply_store: ['store_faucets', 'store_valves', 'store_hoses'],
    },
  },
  {
    id: 'finishing', icon: '🎨', ar: 'دهانات وتشطيبات', en: 'Paints & finishing', ur: 'پینٹ اور فنشنگ',
    hint: { ar: 'دهان، جبس، بلاط، باركيه', en: 'Paint, gypsum, tiles, flooring', ur: 'پینٹ، جپسم، ٹائلز' },
    specialties: {
      architectural: ['paint', 'plaster', 'gypsum', 'drywall_metal', 'false_ceiling', 'tiles', 'marble', 'tile_adhesive', 'wood_floor', 'thermal_insulation', 'special_floor'],
      supply_store: ['store_paint', 'store_adhesives'],
    },
  },
  {
    id: 'hardware', icon: '🔩', ar: 'عدد وأدوات وخردوات', en: 'Tools & hardware', ur: 'اوزار اور ہارڈویئر',
    hint: { ar: 'عدد، مسامير، أقفال، سلامة', en: 'Tools, fasteners, locks, safety', ur: 'اوزار، پیچ، تالے' },
    specialties: {
      supply_store: ['store_hand_tools', 'store_power_tools', 'store_bits', 'store_fasteners', 'store_anchors', 'store_safety', 'store_consumables', 'store_paint', 'store_adhesives', 'store_hinges', 'store_locks', 'store_handles', 'store_closers'],
    },
  },
  {
    // fischer / Hilti review 2026-11-27: a fixings dealer picks anchors, chemical anchoring, strut and firestop in one tap
    id: 'fixings', icon: '🔩', ar: 'أنظمة التثبيت والأنكرات', en: 'Fixings & anchoring systems', ur: 'فکسنگ اور اینکرنگ سسٹمز',
    hint: { ar: 'أنكرات وخوابير، تثبيت كيميائي، براغي، سترت وعلاقات مواسير، فايرستوب', en: 'Anchors and plugs, chemical anchoring, screws, strut and pipe hangers, firestop', ur: 'اینکر اور پلگ، کیمیکل اینکرنگ، پیچ، اسٹرٹ، فائر اسٹاپ' },
    specialties: {
      supply_store: ['store_anchors', 'store_fasteners', 'store_bits'],
      civil: ['chemical_anchors', 'firestop'],
      mechanical: ['pipe_supports'],
    },
  },
  {
    id: 'concrete_blocks', icon: '🏭', ar: 'خرسانة وبلك (مصنع/مورد)', en: 'Concrete & blocks', ur: 'کنکریٹ اور بلاک',
    hint: { ar: 'خرسانة جاهزة، بلك، مسبق الصنع، إنترلوك', en: 'Ready-mix, blocks, precast, interlock', ur: 'ریڈی مکس، بلاک' },
    specialties: { civil: ['readymix', 'blocks', 'precast', 'cement', 'aggregates', 'hardscape'] },
  },
  {
    id: 'steel', icon: '🏗️', ar: 'حديد ومعادن', en: 'Steel & metals', ur: 'سریا اور دھات',
    hint: { ar: 'حديد تسليح، قطاعات، شبك، تسييج', en: 'Rebar, sections, mesh, fencing', ur: 'سریا، سیکشن، جالی' },
    specialties: { civil: ['rebar', 'structural_steel', 'steel_sections', 'steel_mesh', 'fencing'], architectural: ['metal_features'] },
  },
  {
    id: 'equipment_rental', icon: '🚜', ar: 'تأجير معدات ونقل', en: 'Equipment rental & transport', ur: 'مشینری کرایہ اور ٹرانسپورٹ',
    hint: { ar: 'حفار، شيول، كرين، وايت، قلاب', en: 'Excavator, loader, crane, tanker, tipper', ur: 'ایکسکیویٹر، کرین، ٹینکر' },
    specialties: {
      equipment: ['heavy_machinery', 'cranes', 'trucks', 'concrete_equip', 'compaction', 'generators_equip', 'pumps_equip', 'scaffolding_equip'],
      civil: ['earthworks'],
    },
  },
  {
    id: 'hvac', icon: '❄️', ar: 'تكييف وتبريد', en: 'AC & HVAC', ur: 'اے سی اور کولنگ',
    hint: { ar: 'مكيفات، دكت، مراوح، نحاس', en: 'AC units, ducts, fans, copper', ur: 'اے سی، ڈکٹ، پنکھے' },
    specialties: { mechanical: ['ac_units', 'ductwork', 'duct_insulation', 'hvac_dampers', 'ventilation_fans', 'flexible_ducts', 'chilled_water_insulation', 'copper_fittings'] },
  },
  {
    id: 'doors_windows', icon: '🚪', ar: 'أبواب وشبابيك وألمنيوم', en: 'Doors, windows & aluminium', ur: 'دروازے اور کھڑکیاں',
    hint: { ar: 'ألمنيوم، أبواب، زجاج، أقفال', en: 'Aluminium, doors, glazing, locks', ur: 'المونیم، دروازے، تالے' },
    specialties: {
      architectural: ['aluminum', 'wood_doors', 'fire_doors', 'auto_doors', 'curtain_wall', 'millwork'],
      supply_store: ['store_locks', 'store_hinges', 'store_handles', 'store_closers'],
    },
  },
  {
    id: 'fire_safety', icon: '🧯', ar: 'إطفاء وإنذار حريق', en: 'Fire fighting & alarm', ur: 'فائر سیفٹی',
    hint: { ar: 'رشاشات، صناديق حريق، مضخات، إنذار', en: 'Sprinklers, cabinets, pumps, alarm', ur: 'اسپرنکلر، فائر پمپ، الارم' },
    specialties: {
      mechanical: ['fire_fighting', 'fire_pumps', 'fire_cabinets', 'fire_connections'],
      electrical: ['fire_alarm'],
      supply_store: ['store_safety'],
    },
  },
  {
    id: 'low_current', icon: '📹', ar: 'تيار خفيف وكاميرات', en: 'Low current & CCTV', ur: 'سی سی ٹی وی اور نیٹ ورک',
    hint: { ar: 'كاميرات، شبكات، صوتيات، بوابات', en: 'CCTV, networks, sound, access', ur: 'کیمرے، نیٹ ورک، ساؤنڈ' },
    specialties: { electrical: ['cctv', 'fire_alarm', 'data_network', 'sound_systems', 'access_control', 'led_screens'] },
  },
  {
    id: 'formwork_scaffold', icon: '🪵', ar: 'شدّات وسقالات وأخشاب', en: 'Formwork, scaffolding & timber', ur: 'شٹرنگ اور اسکیفولڈنگ',
    hint: { ar: 'بليود، مرابيع، سقالات، دعامات', en: 'Plywood, timber, scaffolds, props', ur: 'پلائی، لکڑی، اسکیفولڈ' },
    specialties: { civil: ['formwork_ply', 'formwork_timber', 'formwork_steel', 'scaffold_structure', 'shoring_props'] },
  },
  {
    id: 'landscape', icon: '🌳', ar: 'تنسيق حدائق وأعمال خارجية', en: 'Landscape & external works', ur: 'لینڈ اسکیپ',
    hint: { ar: 'عشب، ري، إنترلوك، صرف خارجي', en: 'Turf, irrigation, interlock, drainage', ur: 'گھاس، آبپاشی، انٹرلاک' },
    specialties: { civil: ['turf', 'irrigation', 'fountains', 'hardscape', 'planters', 'fencing', 'drainage', 'playground'] },
  },
  {
    id: 'furniture', icon: '🛋', ar: 'أثاث ونجارة', en: 'Furniture & joinery', ur: 'فرنیچر اور بڑھئی کا سامان',
    hint: { ar: 'أثاث حسب الطلب، مطابخ، خزائن، تنجيد، ستائر', en: 'Custom furniture, kitchens, wardrobes, upholstery, curtains', ur: 'آرڈر پر فرنیچر، کچن، الماریاں، پردے' },
    specialties: {
      architectural: ['custom_furniture', 'fitted_furniture', 'millwork', 'curtains', 'wood_doors'],
      supply_store: ['store_hinges', 'store_handles'],
    },
  },
  {
    id: 'lighting_decor', icon: '💡', ar: 'إنارة وثريات', en: 'Lighting & chandeliers', ur: 'لائٹنگ اور جھومر',
    hint: { ar: 'ثريات، سبوتات، إنارة ديكور وخارجية، إضاءة ذكية', en: 'Chandeliers, spots, decor & outdoor lights, smart lighting', ur: 'جھومر، اسپاٹ، آرائشی اور بیرونی لائٹس' },
    specialties: { electrical: ['decor_lighting', 'indoor_lighting', 'outdoor_lighting', 'led_strips', 'smart_home'] },
  },
  {
    id: 'solar', icon: '☀️', ar: 'طاقة شمسية', en: 'Solar power', ur: 'سولر انرجی',
    hint: { ar: 'ألواح، انفرترات، بطاريات، سخانات شمسية', en: 'Panels, inverters, batteries, solar heaters', ur: 'پینل، انورٹر، بیٹریاں' },
    specialties: { electrical: ['solar_pv'] },
  },
  {
    id: 'kitchens_appliances', icon: '🍳', ar: 'مطابخ وأجهزة منزلية', en: 'Kitchens & home appliances', ur: 'کچن اور گھریلو آلات',
    hint: { ar: 'مطابخ حسب الطلب، أفران، شفاطات، أجهزة مدمجة', en: 'Custom kitchens, ovens, hoods, built-in appliances', ur: 'کچن، اوون، ہڈ، بلٹ اِن آلات' },
    specialties: { architectural: ['kitchen_appliances', 'fitted_furniture'] },
  },
  {
    id: 'office_furniture', icon: '🗂', ar: 'أثاث مكتبي ورفوف', en: 'Office furniture & shelving', ur: 'دفتری فرنیچر اور ریک',
    hint: { ar: 'مكاتب، كراسي، رفوف، قواطع حمامات', en: 'Desks, chairs, shelving, toilet cubicles', ur: 'میزیں، کرسیاں، ریک' },
    specialties: { architectural: ['office_furniture', 'cubicles'] },
  },
  {
    id: 'facades', icon: '🏛', ar: 'واجهات وكلادينج', en: 'Facades & cladding', ur: 'فاساد اور کلیڈنگ',
    hint: { ar: 'GRC، كسوة حجرية وألمنيوم، ألواح صوتية', en: 'GRC, stone and aluminium cladding, acoustic panels', ur: 'جی آر سی، پتھر اور ایلومینیم کلیڈنگ' },
    specialties: { architectural: ['grc_facade', 'rainscreen', 'stone_facade', 'acoustic_panels', 'acoustic_timber'] },
  },
  {
    id: 'pools_shades', icon: '🏊', ar: 'مسابح ومظلات وسواتر', en: 'Pools, shades & screens', ur: 'سوئمنگ پول اور سائبان',
    hint: { ar: 'مستلزمات المسابح، مظلات، سواتر', en: 'Pool supplies, shades, privacy screens', ur: 'پول کا سامان، سائبان' },
    specialties: { civil: ['pools', 'shades_screens'] },
  },
  {
    id: 'prefab', icon: '🏗', ar: 'مبانٍ جاهزة وساندوتش بانل', en: 'Prefab buildings & sandwich panels', ur: 'ریڈی میڈ عمارتیں',
    hint: { ar: 'هناجر، ملاحق، كبائن، ساندوتش بانل', en: 'Hangars, annexes, cabins, sandwich panels', ur: 'ہینگر، کیبن، سینڈوچ پینل' },
    specialties: { civil: ['prefab_buildings'] },
  },
  {
    id: 'water_gas', icon: '💧', ar: 'تنقية مياه وغاز مركزي', en: 'Water treatment & central gas', ur: 'پانی صاف کرنا اور سینٹرل گیس',
    hint: { ar: 'فلاتر، محطات تحلية، تمديدات غاز، صرف أمطار', en: 'Filters, RO units, gas lines, storm drainage', ur: 'فلٹر، آر او، گیس لائن' },
    specialties: { mechanical: ['water_treatment', 'central_gas', 'storm_drainage', 'silent_drainage'] },
  },
  {
    id: 'elevators', icon: '🛗', ar: 'مصاعد وسلالم كهربائية', en: 'Elevators & escalators', ur: 'لفٹ اور ایسکلیٹر',
    hint: { ar: 'مصاعد منازل وعمارات، سلالم متحركة', en: 'Home and building lifts, escalators', ur: 'گھر اور عمارت کی لفٹ' },
    specialties: { architectural: ['vertical_transport'] },
  },
]

// Added 2026-11-07 (registration review): the specialties no pack covered.
SUPPLIER_PACKS.push(
  {
    id: 'infrastructure', icon: '🏗', ar: 'بنية تحتية ومشاريع كبرى', en: 'Infrastructure & large projects', ur: 'انفراسٹرکچر اور بڑے منصوبے',
    hint: { ar: 'خوازيق، طبقات أساس، محولات، مواسير ضغط ووقود', en: 'Piles, road base, transformers, pressure and fuel pipes', ur: 'پائل، روڈ بیس، ٹرانسفارمر، پریشر پائپ' },
    specialties: {
      civil: ['piling', 'roadbase'],
      electrical: ['transformers'],
      mechanical: ['pressure_pipes', 'chilled_water_pipes', 'fuel_systems'],
    },
  },
  {
    id: 'site_equipment', icon: '🛠', ar: 'معدات وخدمات المواقع', en: 'Site equipment & services', ur: 'سائٹ کا سامان اور خدمات',
    hint: { ar: 'لحام وقص، غسالات ضغط، تشطيب خرسانة، دورات مياه متنقلة', en: 'Welding, pressure washers, concrete finishing, portable toilets', ur: 'ویلڈنگ، پریشر واشر، کنکریٹ فنشنگ' },
    specialties: { equipment: ['welding_cutting', 'pressure_wash', 'concrete_finishing', 'site_services'] },
  },
)

export function packSectors(p: SupplierPack): string[] {
  return Object.keys(p.specialties)
}
export function packSpecialties(p: SupplierPack): string[] {
  return Object.values(p.specialties).flat() as string[]
}
/** A pack counts as selected when every one of its specialties is selected. */
export function isPackSelected(p: SupplierPack, specialties: string[]): boolean {
  const set = new Set(specialties)
  return packSpecialties(p).every(k => set.has(k))
}

// ── «ما نوع محلك؟» (step 0 of «ماذا تبيع؟», supplier study 2026-11-28, P1-C) ──
// Plain shop types, one tap each, combinable. Kept apart from SUPPLIER_PACKS so the admin discovery
// pack ids (lib/discovery.ts) do not change. Keys are SUB_CATEGORIES sub_keys (checked 2026-11-28).
// `trim` narrows a broad list to what such a shop sells: materials of that list that fail `keep` (or
// match `drop`) are saved as unticked (supplier_excluded_products), same format as a manual untick.
export type ShopTypeIcon = 'hammer' | 'zap' | 'droplets' | 'plug' | 'paint' | 'bath' | 'ac' | 'brick' | 'sofa' | 'fence'
export type ShopType = {
  id: string
  line: ShopTypeIcon
  ar: string
  en: string
  ur: string
  hint: { ar: string; en: string; ur: string }
  /** the section medallions shown on the card (public/images/section-icons/<key>.webp); two = a combined type */
  art: string[]
  specialties: Partial<Record<Sector, string[]>>
  trim?: Record<string, { keep?: RegExp; drop?: RegExp }>
}

const packSpecs = (id: string): Partial<Record<Sector, string[]>> => SUPPLIER_PACKS.find(p => p.id === id)?.specialties || {}

const PLUMBING_SHOP: Partial<Record<Sector, string[]>> = {
  mechanical: ['water_supply', 'drainage_pipes', 'valves_fittings', 'traps_drains', 'flex_hoses', 'plumbing_consumables', 'floats_tanks', 'pumps', 'tanks_heaters', 'faucets_mixers', 'shower_accessories',
    'pressure_pipes', 'pipe_supports', 'storm_drainage', 'silent_drainage', 'water_treatment', 'central_gas', 'fuel_systems'],
  supply_store: ['store_faucets', 'store_valves', 'store_hoses'],
}

export const SHOP_TYPES: ShopType[] = [
  {
    id: 'hardware', line: 'hammer', art: ['tools'], ar: 'عدد وأدوات', en: 'Tools & hardware', ur: 'اوزار اور ہارڈویئر',
    hint: { ar: 'مسامير، أقفال، مفصلات، سلامة', en: 'Fasteners, locks, hinges, safety', ur: 'کیل، تالے، قبضے، حفاظت' },
    specialties: { ...packSpecs('hardware'), equipment: [...(packSpecs('hardware').equipment || []), 'welding_cutting', 'pressure_wash'] },
  },
  {
    id: 'electrical_shop', line: 'zap', art: ['electrical'], ar: 'كهرباء وإنارة', en: 'Electrical & lighting', ur: 'بجلی اور روشنی',
    hint: { ar: 'أسلاك، أفياش، قواطع، إنارة وثريات', en: 'Wires, sockets, breakers, lighting, chandeliers', ur: 'تار، ساکٹ، بریکر، لائٹنگ، جھومر' },
    specialties: packSpecs('electrical_shop'),
  },
  {
    id: 'plumbing_shop', line: 'droplets', art: ['plumbing'], ar: 'سباكة', en: 'Plumbing', ur: 'پلمبنگ',
    hint: { ar: 'مواسير، محابس، خلاطات، مضخات', en: 'Pipes, valves, mixers, pumps', ur: 'پائپ، والو، مکسر، پمپ' },
    specialties: PLUMBING_SHOP,
  },
  {
    id: 'plumbing_electrical', line: 'plug', art: ['plumbing','electrical'], ar: 'سباكة وكهرباء', en: 'Plumbing & electrical', ur: 'پلمبنگ اور بجلی',
    hint: { ar: 'لوازم السباكة والكهرباء اليومية', en: 'Everyday plumbing and electrical supplies', ur: 'روزمرہ پلمبنگ اور بجلی کا سامان' },
    specialties: {
      mechanical: PLUMBING_SHOP.mechanical,
      electrical: ['lv_cables', 'conduits', 'breakers', 'switches', 'indoor_lighting'],
      supply_store: [...(PLUMBING_SHOP.supply_store || []), 'store_wires', 'store_switches', 'store_lighting', 'store_elec_access', 'store_elec_consumables'],
    },
  },
  {
    id: 'paints', line: 'paint', art: ['finishing'], ar: 'دهانات', en: 'Paints', ur: 'پینٹ',
    hint: { ar: 'دهانات، معجون، فرش ورولات، سيليكون', en: 'Paints, filler, brushes and rollers, silicone', ur: 'پینٹ، پٹی، برش اور رولر، سلیکون' },
    specialties: { architectural: ['paint', 'plaster'], supply_store: ['store_paint', 'store_adhesives'] },
  },
  {
    id: 'tiles_sanitary', line: 'bath', art: ['all'], ar: 'بلاط وأدوات صحية', en: 'Tiles & sanitary ware', ur: 'ٹائلیں اور سینیٹری',
    hint: { ar: 'بلاط وسيراميك، غراء، مغاسل ومراحيض، خلاطات', en: 'Tiles, adhesive, basins and toilets, mixers', ur: 'ٹائلیں، گلو، واش بیسن، مکسر' },
    specialties: {
      architectural: ['tiles', 'marble', 'tile_adhesive', 'sanitary_ware', 'bath_accessories', 'wood_floor', 'special_floor', 'cubicles'],
      mechanical: ['faucets_mixers', 'shower_accessories', 'traps_drains'],
      supply_store: ['store_faucets'],
    },
  },
  {
    id: 'ac_heaters', line: 'ac', art: ['hvac_fire'], ar: 'مكيفات وسخانات', en: 'AC units & water heaters', ur: 'اے سی اور واٹر ہیٹر',
    hint: { ar: 'مكيفات سبليت وشباك، سخانات، مراوح', en: 'Split and window AC, water heaters, fans', ur: 'اسپلٹ اور ونڈو اے سی، ہیٹر، پنکھے' },
    specialties: { mechanical: ['ac_units', 'tanks_heaters', 'ventilation_fans', 'copper_fittings', 'ductwork', 'flexible_ducts', 'duct_insulation', 'hvac_dampers', 'chilled_water_pipes', 'chilled_water_insulation'] },
    trim: {
      tanks_heaters: { keep: /سخان|heater/i },                                     // heaters, not water tanks
      ac_units: { drop: /تشيلر|chiller|مركزي|VRF|VRV|AHU|FCU|مناولة|برج تبريد|cooling tower/i }, // home units, not central plant
    },
  },
  {
    id: 'general_building', line: 'brick', art: ['building'], ar: 'مواد بناء عامة', en: 'General building materials', ur: 'عمومی تعمیراتی سامان',
    hint: { ar: 'أسمنت، بلك، حديد، رمل، عوازل', en: 'Cement, blocks, rebar, sand, insulation', ur: 'سیمنٹ، بلاک، سریا، ریت' },
    specialties: { ...packSpecs('general_building'), civil: [...(packSpecs('general_building').civil || []), 'readymix', 'precast', 'piling'] },
  },
  {
    id: 'carpentry', line: 'sofa', art: ['furniture'], ar: 'أثاث وأبواب خشب', en: 'Furniture & wood doors', ur: 'فرنیچر اور لکڑی کے دروازے', // goods, not a workshop (#43; workshops are not a feature)
    hint: { ar: 'أثاث حسب الطلب، خزائن، أبواب خشب، ستائر', en: 'Custom furniture, wardrobes, wood doors, curtains', ur: 'آرڈر پر فرنیچر، الماریاں، لکڑی کے دروازے' },
    specialties: { ...packSpecs('furniture'), architectural: [...(packSpecs('furniture').architectural || []), 'kitchen_appliances', 'office_furniture'] },
  },
  {
    id: 'aluminium_metal', line: 'fence', art: ['outdoor'], ar: 'ألمنيوم وحدادة', en: 'Aluminium & metalwork', ur: 'ایلومینیم اور لوہار',
    hint: { ar: 'شبابيك ألمنيوم، أبواب حديد، درابزين، مظلات وأسوار', en: 'Aluminium windows, steel doors, railings, shades and fences', ur: 'ایلومینیم کھڑکیاں، لوہے کے دروازے، جنگلے' },
    specialties: {
      architectural: ['aluminum', 'fire_doors', 'auto_doors', 'metal_features', 'curtain_wall', 'rainscreen', 'grc_facade', 'stone_facade'],
      civil: ['steel_sections', 'fencing', 'shades_screens', 'structural_steel', 'prefab_buildings'],
      supply_store: ['store_locks', 'store_hinges', 'store_handles', 'store_closers'],
    },
  },
  // owner 2026-12-03: 375 of 1277 materials sat in no kind (e.g. «جبس بورد» was found only by search); these kinds
  // and the additions above put every list in one kind (checked with scratchpad cov.js: 0 uncovered).
  {
    id: 'gypsum_ceilings', line: 'brick', art: ['insulation'], ar: 'جبس وأسقف وعوازل', en: 'Gypsum, ceilings & insulation', ur: 'جپسم، چھت اور انسولیشن',
    hint: { ar: 'جبس بورد، قواطع، أسقف مستعارة، عزل حراري', en: 'Gypsum board, partitions, false ceilings, thermal insulation', ur: 'جپسم بورڈ، پارٹیشن، فالس سیلنگ، انسولیشن' },
    specialties: { architectural: ['gypsum', 'drywall_metal', 'false_ceiling', 'acoustic_panels', 'acoustic_timber', 'thermal_insulation'] },
  },
  {
    id: 'security_network', line: 'zap', art: ['electrical'], ar: 'كاميرات وشبكات', en: 'CCTV & networks', ur: 'کیمرے اور نیٹ ورک',
    hint: { ar: 'كاميرات مراقبة، شبكات، أنظمة دخول، منزل ذكي، صوتيات', en: 'CCTV, networks, access control, smart home, sound', ur: 'سی سی ٹی وی، نیٹ ورک، رسائی، اسمارٹ ہوم' },
    specialties: { electrical: ['cctv', 'data_network', 'access_control', 'smart_home', 'sound_systems', 'led_screens'] },
  },
  {
    id: 'fire_safety', line: 'ac', art: ['hvac_fire'], ar: 'إطفاء وإنذار حريق', en: 'Fire fighting & alarm', ur: 'فائر فائٹنگ اور الارم',
    hint: { ar: 'رشاشات، صناديق حريق، مضخات، إنذار، فايرستوب', en: 'Sprinklers, fire cabinets, pumps, alarm, firestop', ur: 'اسپرنکلر، فائر کیبنٹ، پمپ، الارم' },
    specialties: { civil: ['firestop'], mechanical: ['fire_fighting', 'fire_cabinets', 'fire_pumps', 'fire_connections'], electrical: ['fire_alarm'] },
  },
  {
    id: 'solar_power', line: 'zap', art: ['electrical'], ar: 'طاقة شمسية ومولدات', en: 'Solar power & generators', ur: 'سولر اور جنریٹر',
    hint: { ar: 'ألواح شمسية، إنفرتر، بطاريات، محولات، مولدات', en: 'Solar panels, inverters, batteries, transformers, generators', ur: 'سولر پینل، انورٹر، بیٹری، جنریٹر' },
    specialties: { electrical: ['solar_pv', 'transformers'], equipment: ['generators_equip'] },
  },
  {
    id: 'formwork_scaffold', line: 'brick', art: ['building'], ar: 'شدّات وسقالات', en: 'Formwork & scaffolding', ur: 'شٹرنگ اور اسکیفولڈنگ',
    hint: { ar: 'طوبار معدني، مرابيع خشب، سقالات، دعامات', en: 'Steel formwork, timber beams, scaffolding, props', ur: 'اسٹیل شٹرنگ، لکڑی، اسکیفولڈنگ' },
    specialties: { civil: ['formwork_steel', 'formwork_timber', 'scaffold_structure', 'shoring_props'], equipment: ['scaffolding_equip'] },
  },
  {
    id: 'outdoor_pools', line: 'fence', art: ['outdoor'], ar: 'حدائق ومسابح', en: 'Gardens & pools', ur: 'باغ اور سوئمنگ پول',
    hint: { ar: 'إنترلوك، ري، عشب، مسابح، نوافير، صرف خارجي', en: 'Interlock, irrigation, turf, pools, fountains, external drainage', ur: 'انٹرلاک، آبپاشی، گھاس، پول' },
    specialties: { civil: ['hardscape', 'irrigation', 'turf', 'planters', 'pools', 'fountains', 'playground', 'drainage', 'roadbase'] },
  },
  {
    id: 'equipment_rental', line: 'hammer', art: ['machinery'], ar: 'معدات ثقيلة ومصاعد', en: 'Heavy equipment & elevators', ur: 'بھاری مشینری اور لفٹ',
    hint: { ar: 'حفارات، رافعات، شاحنات، مضخات خرسانة، مصاعد', en: 'Excavators, cranes, trucks, concrete pumps, elevators', ur: 'کھدائی، کرین، ٹرک، لفٹ' },
    specialties: {
      equipment: ['heavy_machinery', 'cranes', 'trucks', 'compaction', 'concrete_equip', 'concrete_finishing', 'pumps_equip', 'site_services'],
      civil: ['earthworks'], architectural: ['vertical_transport'],
    },
  },
]

export function shopTypeKeys(t: ShopType): string[] {
  return Array.from(new Set(Object.values(t.specialties).flat() as string[]))
}

// ── the picker's kinds without duplicates (owner 2026-12-03) ──
// The same list (e.g. «دهانات وفرش ورولات») sat under several kinds, so choosing it under one kind ticked
// the others too and looked like a duplicate. In the picker every list now belongs to ONE kind: the first
// kind in PICKER_SHOP_TYPES that holds it, except the owners set below. «سباكة وكهرباء» is not offered (it
// was only plumbing + electrical together; a seller who sells both picks both).
// SHOP_TYPES / shopTypeKeys stay as they were for anything else that uses them.
export const PICKER_SHOP_TYPES: ShopType[] = SHOP_TYPES.filter(t => t.id !== 'plumbing_electrical')
const LIST_OWNER: Record<string, string> = { store_paint: 'paints', store_adhesives: 'paints' }
let pickerKeyCache: Record<string, string[]> | null = null
export function pickerTypeKeys(t: ShopType): string[] {
  if (!pickerKeyCache) {
    const owner: Record<string, string> = { ...LIST_OWNER }
    for (const o of PICKER_SHOP_TYPES) for (const k of shopTypeKeys(o)) if (!owner[k]) owner[k] = o.id
    pickerKeyCache = {}
    for (const o of PICKER_SHOP_TYPES) pickerKeyCache[o.id] = shopTypeKeys(o).filter(k => owner[k] === o.id)
  }
  return pickerKeyCache[t.id] || shopTypeKeys(t)
}

// ── twin lists shown as one row (owner 2026-12-03 audit) ──
// The catalog keeps an engineering list and its shop twin (e.g. «محابس ووصلات» and «محابس ووصلات (محلات
// السباكة)»), which looked like the same list twice in a kind. In the picker a twin joins its primary's
// row when both sit in the same kind: one row, one name, the materials of both. Keys are unchanged, so
// routing and the buyer side do not move.
export const PICKER_TWINS: Record<string, string> = {
  store_wires: 'lv_cables', store_switches: 'switches', store_lighting: 'indoor_lighting',
  store_faucets: 'faucets_mixers', store_valves: 'valves_fittings', store_hoses: 'flex_hoses',
}
let rowCache: Record<string, string[][]> | null = null
/** The rows of a kind in the picker: each row = [primary, ...its twins]. */
/** Group a list of keys into picker rows: each row = [primary, ...its twins present in the same list]. */
export function twinRows(keys: string[]): string[][] {
  const has = new Set(keys)
  const rows: string[][] = []
  const byPrimary: Record<string, string[]> = {}
  for (const k of keys) {
    const p = PICKER_TWINS[k]
    if (p && has.has(p)) continue
    const row = [k]; byPrimary[k] = row; rows.push(row)
  }
  for (const k of keys) { const p = PICKER_TWINS[k]; if (p && byPrimary[p]) byPrimary[p].push(k) }
  return rows
}
export function pickerRows(t: ShopType): string[][] {
  if (!rowCache) rowCache = {}
  if (rowCache[t.id]) return rowCache[t.id]
  const keys = pickerTypeKeys(t)
  const has = new Set(keys)
  const rows: string[][] = []
  const byPrimary: Record<string, string[]> = {}
  for (const k of keys) {
    const p = PICKER_TWINS[k]
    if (p && has.has(p)) continue
    const row = [k]; byPrimary[k] = row; rows.push(row)
  }
  for (const k of keys) { const p = PICKER_TWINS[k]; if (p && byPrimary[p]) byPrimary[p].push(k) }
  rowCache[t.id] = rows
  return rows
}
