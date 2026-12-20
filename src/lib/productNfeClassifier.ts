export type CategoryHint = { id: number; name: string };

export type ClassifiedProduct = {
  categoryId: number | null;
  categoryLabel: string;
  unitId: number | null;
  unitLabel: string;
  suggestedSalePrice: number;
  markup: number;
  categoryReason: string;
};

const KEYWORD_GROUPS: Array<{
  keys: string[];
  categoryNames: string[];
  markup: number;
  label: string;
}> = [
  {
    keys: ["cerveja", "chopp", "vinho", "whisky", "vodka", "gin", "rum", "espumante", "cachaca", "cachaça", "licor"],
    categoryNames: ["bebidas alcoolicas", "bebidas alcoólicas", "bebidas"],
    markup: 2.2,
    label: "Bebida alcoólica",
  },
  {
    keys: ["agua", "água", "refrigerante", "suco", "energetico", "energético", "cha", "chá", "cafe", "café", "leite"],
    categoryNames: ["bebidas", "bebidas nao alcoolicas", "cozinha"],
    markup: 2.0,
    label: "Bebida",
  },
  {
    keys: ["arroz", "feijao", "feijão", "macarrao", "macarrão", "oleo", "óleo", "acucar", "açúcar", "farinha", "carne", "frango", "queijo", "pao", "pão", "salgado", "lanche", "biscoito"],
    categoryNames: ["alimentos", "cozinha", "alimentos e bebidas"],
    markup: 1.85,
    label: "Alimento",
  },
  {
    keys: ["detergente", "sabao", "sabão", "desinfetante", "amaciante", "papel higienico", "papel higiênico", "esponja", "alcool", "álcool"],
    categoryNames: ["limpeza", "higiene", "amenities"],
    markup: 1.6,
    label: "Limpeza / higiene",
  },
  {
    keys: ["geladeira", "refrigerador", "freezer", "fogao", "fogão", "microondas", "micro-ondas", "tv", "televisao", "televisão", "ar condicionado", "ventilador"],
    categoryNames: ["equipamentos", "eletrodomesticos", "eletrodomésticos", "manutencao", "manutenção"],
    markup: 1.35,
    label: "Eletrodoméstico / equipamento",
  },
  {
    keys: ["toalha", "lencol", "lençol", "travesseiro", "cobertor", "roupao", "roupão"],
    categoryNames: ["enxoval", "amenities", "rouparia"],
    markup: 1.5,
    label: "Enxoval",
  },
];

const NCM_HINTS: Array<{ prefix: string; label: string; categoryNames: string[]; markup: number }> = [
  { prefix: "2203", label: "Cerveja", categoryNames: ["bebidas alcoolicas", "bebidas alcoólicas", "bebidas"], markup: 2.2 },
  { prefix: "2204", label: "Vinho", categoryNames: ["bebidas alcoolicas", "bebidas alcoólicas", "bebidas"], markup: 2.2 },
  { prefix: "2208", label: "Destilado", categoryNames: ["bebidas alcoolicas", "bebidas alcoólicas", "bebidas"], markup: 2.2 },
  { prefix: "2201", label: "Água", categoryNames: ["bebidas", "cozinha"], markup: 2.0 },
  { prefix: "2202", label: "Refrigerante / suco", categoryNames: ["bebidas", "cozinha"], markup: 2.0 },
  { prefix: "04", label: "Laticínio", categoryNames: ["alimentos", "cozinha"], markup: 1.85 },
  { prefix: "02", label: "Carne", categoryNames: ["alimentos", "cozinha"], markup: 1.85 },
  { prefix: "19", label: "Alimento preparado", categoryNames: ["alimentos", "cozinha"], markup: 1.85 },
  { prefix: "34", label: "Limpeza", categoryNames: ["limpeza", "higiene"], markup: 1.6 },
  { prefix: "8418", label: "Refrigeração", categoryNames: ["equipamentos", "eletrodomesticos", "eletrodomésticos"], markup: 1.35 },
];

function norm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function findCategory(categories: CategoryHint[], names: string[]): CategoryHint | null {
  const wanted = names.map(norm);
  for (const cat of categories) {
    const n = norm(cat.name);
    if (wanted.some((w) => n === w || n.includes(w) || w.includes(n))) return cat;
  }
  return null;
}

function matchUnit(
  unitCode: string,
  units: Array<{ id: number; name: string; abbreviation?: string }>,
): { id: number | null; label: string } {
  const raw = norm(unitCode || "un");
  const aliases: Record<string, string[]> = {
    un: ["un", "und", "unid", "unidade", "pc", "pç", "peca", "peça"],
    kg: ["kg", "quilo", "kilo"],
    g: ["g", "gr", "grama"],
    lt: ["lt", "l", "litro"],
    ml: ["ml", "mililitro"],
    cx: ["cx", "caixa"],
    pct: ["pct", "pacote", "pack"],
    mt: ["mt", "m", "metro"],
  };

  let canonical = raw;
  for (const [key, list] of Object.entries(aliases)) {
    if (list.includes(raw)) {
      canonical = key;
      break;
    }
  }

  const found = units.find((u) => {
    const code = norm(u.abbreviation || u.name);
    return code === canonical || aliases[canonical]?.includes(code);
  });

  return found
    ? { id: found.id, label: found.abbreviation || found.name }
    : { id: units[0]?.id ?? null, label: unitCode || "UN" };
}

export function classifyNfeProduct(
  description: string,
  ncm: string | undefined,
  unit: string,
  cost: number,
  categories: CategoryHint[],
  units: Array<{ id: number; name: string; abbreviation?: string }>,
): ClassifiedProduct {
  const text = norm(description);
  let markup = 1.8;
  let categoryLabel = "Catálogo";
  let categoryReason = "Markup padrão do catálogo";
  let matched: CategoryHint | null = null;

  for (const group of KEYWORD_GROUPS) {
    if (group.keys.some((k) => text.includes(norm(k)))) {
      markup = group.markup;
      categoryLabel = group.label;
      categoryReason = `Nome contém termo de ${group.label.toLowerCase()}`;
      matched = findCategory(categories, group.categoryNames);
      break;
    }
  }

  if (!matched && ncm) {
    const digits = ncm.replace(/\D/g, "");
    const hint = NCM_HINTS.find((h) => digits.startsWith(h.prefix));
    if (hint) {
      markup = hint.markup;
      categoryLabel = hint.label;
      categoryReason = `NCM ${ncm} (${hint.label})`;
      matched = findCategory(categories, hint.categoryNames);
    }
  }

  if (!matched && categories[0]) {
    matched = categories[0];
    categoryReason = categoryReason || "Primeira categoria disponível";
  }

  const unitMatch = matchUnit(unit, units);
  const suggestedSalePrice = Math.max(0, Number((cost * markup).toFixed(2)));

  return {
    categoryId: matched?.id ?? null,
    categoryLabel: matched?.name || categoryLabel,
    unitId: unitMatch.id,
    unitLabel: unitMatch.label,
    suggestedSalePrice,
    markup,
    categoryReason,
  };
}

export function suggestSku(code: string, ean: string | undefined, index: number): string {
  const raw = (code || ean || `NF${String(index).padStart(4, "0")}`).replace(/\s+/g, "").slice(0, 50);
  return raw || `NF${String(index).padStart(4, "0")}`;
}
