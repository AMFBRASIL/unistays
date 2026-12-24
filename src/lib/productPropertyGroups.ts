export type ProductPropertyLink = {
  inventoryItemId: number | null;
  propertyId: number;
  propertyName: string;
  stock: number;
};

export type ProductWithProperties = {
  id: number;
  propertyId?: number | null;
  stockQuantity: number;
  propertyLinks: ProductPropertyLink[];
};

export type PropertyOption = {
  id: number;
  name: string;
};

export type ProductPropertyGroup<T extends ProductWithProperties> = {
  key: string;
  propertyId: number | null;
  propertyName: string;
  products: Array<T & { propertyStock: number; inventoryItemId: number | null }>;
};

export function mapInventoryLinks(
  items: unknown[],
  properties: PropertyOption[],
): Map<number, ProductPropertyLink[]> {
  const propertyName = new Map(properties.map((property) => [property.id, property.name]));
  const links = new Map<number, ProductPropertyLink[]>();

  for (const raw of items) {
    const item = raw as Record<string, unknown>;
    const productId = Number(item.productId);
    const propertyId = Number(item.propertyId);
    const inventoryItemId = Number(item.id);
    if (!productId || !propertyId || !inventoryItemId) continue;

    const current = links.get(productId) ?? [];
    if (current.some((link) => link.propertyId === propertyId)) continue;
    current.push({
      inventoryItemId,
      propertyId,
      propertyName:
        (typeof item.propertyName === "string" && item.propertyName) ||
        propertyName.get(propertyId) ||
        `Propriedade #${propertyId}`,
      stock: Number(item.currentStock ?? 0),
    });
    links.set(productId, current);
  }

  return links;
}

export function attachPropertyLinks<T extends { id: number; propertyId?: number | null; stockQuantity: number }>(
  products: T[],
  linksByProduct: Map<number, ProductPropertyLink[]>,
  properties: PropertyOption[],
): Array<T & { propertyLinks: ProductPropertyLink[] }> {
  const propertyName = new Map(properties.map((property) => [property.id, property.name]));

  return products.map((product) => {
    const links = [...(linksByProduct.get(product.id) ?? [])];
    if (links.length === 0 && product.propertyId) {
      links.push({
        inventoryItemId: null,
        propertyId: product.propertyId,
        propertyName: propertyName.get(product.propertyId) || `Propriedade #${product.propertyId}`,
        stock: product.stockQuantity,
      });
    }
    return { ...product, propertyLinks: links };
  });
}

export function groupProductsByProperty<T extends ProductWithProperties>(
  products: T[],
  properties: PropertyOption[],
  propertyFilter: string,
): ProductPropertyGroup<T>[] {
  const groups: ProductPropertyGroup<T>[] = [];

  const visibleProperties =
    propertyFilter === "all" || propertyFilter === "none"
      ? properties
      : properties.filter((property) => String(property.id) === propertyFilter);

  for (const property of visibleProperties) {
    const grouped = products
      .filter((product) => product.propertyLinks.some((link) => link.propertyId === property.id))
      .map((product) => {
        const link = product.propertyLinks.find((item) => item.propertyId === property.id);
        return {
          ...product,
          propertyStock: link?.stock ?? 0,
          inventoryItemId: link?.inventoryItemId ?? null,
        };
      });

    if (propertyFilter !== "all" || grouped.length > 0) {
      groups.push({
        key: String(property.id),
        propertyId: property.id,
        propertyName: property.name,
        products: grouped,
      });
    }
  }

  if (propertyFilter === "all" || propertyFilter === "none") {
    const unassigned = products
      .filter((product) => product.propertyLinks.length === 0)
      .map((product) => ({
        ...product,
        propertyStock: product.stockQuantity,
        inventoryItemId: null,
      }));
    if (propertyFilter === "none" || unassigned.length > 0) {
      groups.push({
        key: "none",
        propertyId: null,
        propertyName: "Sem propriedade",
        products: unassigned,
      });
    }
  }

  return groups;
}
