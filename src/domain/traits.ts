/**
 * What each of the 43 base dishes is typically like.
 *
 * The dataset has no texture, flavour or ingredient fields, so this is general culinary knowledge about the
 * dish, not a claim by the restaurant. It is only used to match cravings and moods. It is never used to clear a
 * dish for someone's diet or allergies; that uses the dataset fields alone (see services/guardian.ts).
 */
export const TAGS = {
  texture: ["crispy", "crunchy", "creamy", "soft", "gravy", "grilled"],
  flavour: ["sweet", "tangy", "cheesy", "buttery", "smoky", "nutty", "chocolatey", "savoury"],
  style: ["warm", "light", "filling", "comforting", "indulgent", "fried", "wholesome", "sharing", "festive", "refreshing", "handheld", "snack"],
  ingredient: ["paneer", "chicken", "mutton", "prawn", "crab", "fish", "egg", "rice", "noodles", "potato", "lentils", "chickpeas", "bread", "vegetables", "fruit", "chocolate", "peanut", "millet", "quinoa", "sprouts"],
  meal: ["breakfast", "lunch", "dinner"],
} as const;
export type TagGroup = keyof typeof TAGS;
export const ALL_TAGS: string[] = Object.values(TAGS).flat();
export const tagGroup = (tag: string) => (Object.keys(TAGS) as TagGroup[]).find((g) => (TAGS[g] as readonly string[]).includes(tag));

export interface Trait { about: string; tags: string[] }
const t = (about: string, tags: string): Trait => ({ about, tags: tags.split(" ") });

export const TRAITS: Record<string, Trait> = {
  "Masala Dosa": t("Thin, crisp rice crepe folded around spiced potato", "crispy savoury warm potato rice breakfast dinner"),
  "Mysore Masala Dosa": t("Crisp dosa spread with fiery red chutney and spiced potato", "crispy savoury warm potato rice breakfast dinner"),
  "Idli Sambar": t("Steamed rice cakes with a warm lentil and vegetable stew", "soft savoury warm light comforting wholesome lentils rice breakfast"),
  "Medu Vada": t("Lentil doughnuts fried until crisp outside and fluffy inside", "crispy savoury warm fried lentils breakfast snack"),
  "Lemon Rice": t("Rice tossed with lemon, curry leaves and peanuts", "tangy nutty savoury light rice peanut lunch"),
  "Rava Upma": t("Soft, savoury semolina cooked with vegetables", "soft savoury warm light comforting vegetables breakfast"),
  "Chettinad Chicken": t("Peppery, slow-cooked chicken curry from Tamil Nadu", "gravy savoury warm filling chicken lunch dinner"),
  "Butter Chicken": t("Tandoori chicken in a silky tomato and butter gravy", "creamy buttery gravy savoury warm filling comforting indulgent chicken festive lunch dinner"),
  "Rogan Josh": t("Slow-braised mutton in a deep Kashmiri gravy", "gravy savoury warm filling indulgent festive mutton lunch dinner"),
  "Paneer Butter Masala": t("Paneer in a creamy tomato and butter gravy", "creamy cheesy buttery gravy savoury warm filling comforting indulgent paneer festive lunch dinner"),
  "Kadai Paneer": t("Paneer tossed with peppers and freshly ground spices", "cheesy gravy savoury warm filling paneer vegetables lunch dinner"),
  "Dal Makhani": t("Black lentils simmered slowly with butter and cream", "creamy buttery gravy savoury warm filling comforting indulgent lentils lunch dinner"),
  "Chole Bhature": t("Spiced chickpeas with puffed, fried bread", "crispy tangy savoury warm fried filling indulgent chickpeas bread breakfast lunch"),
  "Aloo Paratha": t("Griddled flatbread stuffed with spiced potato", "soft buttery savoury warm filling comforting potato bread breakfast lunch"),
  "Jeera Rice": t("Fragrant rice tempered with cumin", "savoury warm light comforting rice lunch dinner"),
  "Veg Hakka Noodles": t("Wok-tossed noodles with vegetables", "savoury warm filling noodles vegetables lunch dinner"),
  "Schezwan Fried Rice": t("Fried rice in a hot, garlicky Schezwan sauce", "savoury warm filling rice vegetables lunch dinner"),
  "Egg Fried Rice": t("Wok-fried rice with scrambled egg", "savoury warm filling egg rice lunch dinner"),
  "Veg Manchurian": t("Crisp vegetable balls in a tangy Indo-Chinese sauce", "crispy tangy gravy savoury warm fried vegetables snack dinner"),
  "Chilli Paneer": t("Crisp paneer tossed with peppers and chilli sauce", "crispy cheesy tangy savoury warm fried indulgent paneer vegetables snack dinner"),
  "Kung Pao Chicken": t("Stir-fried chicken with chilli and peanuts", "crunchy nutty tangy savoury warm filling chicken peanut lunch dinner"),
  "Hyderabadi Chicken Biryani": t("Layered rice and chicken cooked together with whole spices", "savoury warm filling indulgent festive sharing chicken rice lunch dinner"),
  "Mutton Biryani": t("Layered rice and slow-cooked mutton", "savoury warm filling indulgent festive sharing mutton rice lunch dinner"),
  "Egg Biryani": t("Spiced layered rice with boiled eggs", "savoury warm filling egg rice lunch dinner"),
  "Veg Dum Biryani": t("Vegetables and rice sealed and slow-cooked", "savoury warm filling festive sharing vegetables rice lunch dinner"),
  "Paneer Biryani": t("Layered rice with spiced paneer", "cheesy savoury warm filling indulgent festive sharing paneer rice lunch dinner"),
  "Pav Bhaji": t("Buttery mashed vegetable curry with toasted rolls", "soft buttery tangy savoury warm filling comforting indulgent potato vegetables bread snack dinner"),
  "Vada Pav": t("Fried potato fritter in a soft bun with chutney", "crispy savoury warm fried handheld potato bread snack"),
  "Pani Puri": t("Crisp shells filled with tangy, spiced water", "crispy crunchy tangy refreshing light sharing potato snack"),
  "Bhel Puri": t("Puffed rice tossed with chutneys and onion", "crunchy tangy refreshing light rice peanut snack"),
  "Dabeli": t("Sweet and spicy potato in a toasted bun with peanuts", "crunchy sweet tangy nutty handheld potato bread peanut snack"),
  "Chicken Kathi Roll": t("Spiced chicken wrapped in a flaky paratha", "smoky savoury warm filling handheld chicken egg bread snack dinner"),
  "Quinoa Salad": t("Quinoa with fresh vegetables and nuts", "crunchy nutty refreshing light wholesome quinoa vegetables lunch"),
  "Grilled Chicken Bowl": t("Grilled chicken over greens and grains", "grilled smoky savoury light filling wholesome chicken vegetables lunch dinner"),
  "Millet Khichdi": t("Soft one-pot millet and lentils", "soft savoury warm light comforting wholesome millet lentils lunch dinner"),
  "Paneer Tikka Salad": t("Charred paneer tossed with crisp greens", "grilled crunchy cheesy smoky light refreshing wholesome paneer vegetables lunch"),
  "Sprouts Chaat": t("Sprouts with lemon, onion and chaat masala", "crunchy tangy refreshing light wholesome sprouts vegetables snack"),
  "Fish Fry": t("Spice-rubbed fish fried until crisp", "crispy savoury warm fried fish lunch dinner"),
  "Prawn Curry": t("Prawns simmered in a spiced coastal gravy", "gravy savoury warm filling festive prawn lunch dinner"),
  "Crab Masala": t("Crab cooked in a thick roasted-spice masala", "gravy savoury warm filling indulgent festive sharing crab lunch dinner"),
  "Veg Thali (Coastal)": t("A platter of coastal vegetables, rice and sides", "savoury warm filling festive vegetables rice lunch dinner"),
  "Gulab Jamun": t("Soft milk dumplings soaked in warm syrup", "soft sweet warm indulgent festive comforting"),
  "Rasmalai": t("Soft paneer discs in chilled saffron milk", "soft creamy sweet nutty refreshing indulgent festive"),
  "Chocolate Brownie": t("Dense, fudgy chocolate cake", "soft sweet chocolatey indulgent chocolate"),
  "Fruit Custard": t("Chilled custard with fresh fruit", "creamy sweet refreshing light fruit"),
  "Peanut Chikki": t("Snappy peanut and jaggery brittle", "crunchy sweet nutty peanut snack"),
};
