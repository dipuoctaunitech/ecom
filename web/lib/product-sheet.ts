import {
  assertValidLoyaltyPoints,
  PRODUCT_ANIMALS,
} from "@/lib/product-meta"
import {
  assertValidProductAnimals,
  assertValidProductTags,
  PRODUCT_BRAND_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_LOCATION_MAX,
  PRODUCT_TITLE_MAX,
} from "@/lib/validation"

export const PRODUCT_SHEET_MAX_ROWS = 500
export const PRODUCT_SHEET_NAME = "Products"

export const PRODUCT_SHEET_COLUMNS = [
  {
    key: "id",
    header: "Product ID",
    hint: "Leave blank to add a new product. Keep the exported ID to update an existing one.",
    width: 28,
  },
  { key: "title", header: "Title", hint: "Required.", width: 36 },
  { key: "description", header: "Description", hint: "Required.", width: 48 },
  { key: "brand", header: "Brand", hint: "Required.", width: 18 },
  {
    key: "animals",
    header: "Animals",
    hint: `Required. Comma separated: ${PRODUCT_ANIMALS.join(", ")}.`,
    width: 18,
  },
  {
    key: "tags",
    header: "Tags",
    hint: "Required. Comma separated keywords, e.g. leash, outdoor.",
    width: 28,
  },
  {
    key: "categories",
    header: "Categories",
    hint: "Required. Comma separated category names, exactly as shown in your dashboard.",
    width: 24,
  },
  { key: "price", header: "Price (INR)", hint: "Required. Selling price.", width: 12 },
  {
    key: "mrp",
    header: "MRP (INR)",
    hint: "Optional. Original price, must be higher than Price to show a discount.",
    width: 12,
  },
  { key: "stock", header: "Quantity", hint: "Required. Whole number.", width: 10 },
  {
    key: "loyaltyPoints",
    header: "Loyalty Points",
    hint: "Optional. Whole number, defaults to 0.",
    width: 14,
  },
  { key: "locationName", header: "Location Name", hint: "Optional.", width: 18 },
  { key: "locationAddress", header: "Address", hint: "Optional.", width: 24 },
  { key: "locationCity", header: "City", hint: "Optional.", width: 14 },
  { key: "locationCountry", header: "Country", hint: "Optional.", width: 14 },
] as const

export type ProductSheetKey = (typeof PRODUCT_SHEET_COLUMNS)[number]["key"]

export type ProductSheetRow = Record<ProductSheetKey, string>

export type ProductSheetErrors = Partial<Record<ProductSheetKey, string>>

export type ProductSheetInput = {
  id: string | null
  title: string
  description: string
  brand: string
  animals: string[]
  tags: string[]
  categoryNames: string[]
  price: number
  compareAtPrice: number | null
  stock: number
  loyaltyPoints: number
  locationName: string | null
  locationAddress: string | null
  locationCity: string | null
  locationCountry: string | null
}

export function emptyProductSheetRow(): ProductSheetRow {
  return Object.fromEntries(
    PRODUCT_SHEET_COLUMNS.map((column) => [column.key, ""])
  ) as ProductSheetRow
}

export function isBlankProductSheetRow(row: ProductSheetRow): boolean {
  return PRODUCT_SHEET_COLUMNS.every((column) => !row[column.key].trim())
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "")
}

/**
 * Other header names sellers commonly use. Order matters for partial matches:
 * more specific columns (MRP, Product ID) are checked before generic ones (Price).
 */
const HEADER_ALIASES: [ProductSheetKey, string[]][] = [
  ["id", ["productid", "id"]],
  [
    "mrp",
    ["mrp", "compareatprice", "originalprice", "listprice", "maxretailprice", "actualprice", "regularprice"],
  ],
  ["loyaltyPoints", ["loyaltypoints", "loyalty", "points", "rewardpoints"]],
  [
    "title",
    ["title", "name", "productname", "producttitle", "product", "item", "itemname", "itemtitle", "productdescriptionname"],
  ],
  [
    "description",
    ["description", "desc", "details", "productdescription", "itemdescription", "about", "productdetails"],
  ],
  ["brand", ["brand", "brandname", "manufacturer", "company", "make"]],
  ["animals", ["animals", "animal", "pet", "pets", "pettype", "animaltype", "species"]],
  ["tags", ["tags", "tag", "keywords", "keyword", "searchtags"]],
  [
    "categories",
    ["categories", "category", "categoryname", "productcategory", "subcategory"],
  ],
  [
    "price",
    ["price", "sellingprice", "saleprice", "offerprice", "sp", "rate", "unitprice", "priceinr", "cost"],
  ],
  [
    "stock",
    ["quantity", "qty", "stock", "inventory", "units", "available", "stockqty", "availableqty", "quantityinstock"],
  ],
  ["locationName", ["locationname", "warehouse", "store", "location"]],
  ["locationAddress", ["address", "locationaddress", "streetaddress"]],
  ["locationCity", ["city", "locationcity", "town"]],
  ["locationCountry", ["country", "locationcountry"]],
]

const EXACT_LOOKUP = new Map<string, ProductSheetKey>()
for (const column of PRODUCT_SHEET_COLUMNS) {
  EXACT_LOOKUP.set(normalizeHeader(column.header), column.key)
  EXACT_LOOKUP.set(normalizeHeader(column.key), column.key)
}
for (const [key, aliases] of HEADER_ALIASES) {
  for (const alias of aliases) {
    if (!EXACT_LOOKUP.has(alias)) EXACT_LOOKUP.set(alias, key)
  }
}

/**
 * Maps a header row from a spreadsheet to column keys; unknown headers map to
 * null. Each key is used at most once (the left-most matching column wins).
 */
export function matchProductSheetHeaders(
  headers: string[]
): (ProductSheetKey | null)[] {
  const normalized = headers.map((header) => normalizeHeader(String(header ?? "")))
  const result: (ProductSheetKey | null)[] = normalized.map(() => null)
  const used = new Set<ProductSheetKey>()

  normalized.forEach((header, index) => {
    const key = header ? EXACT_LOOKUP.get(header) : undefined
    if (key && !used.has(key)) {
      result[index] = key
      used.add(key)
    }
  })

  for (const [key, aliases] of HEADER_ALIASES) {
    if (used.has(key)) continue
    const index = normalized.findIndex(
      (header, i) =>
        result[i] === null &&
        header.length > 0 &&
        aliases.some((alias) => alias.length >= 3 && header.includes(alias))
    )
    if (index !== -1) {
      result[index] = key
      used.add(key)
    }
  }

  return result
}

export function splitList(value: string): string[] {
  return value
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function parseNumber(value: string): number | null {
  const cleaned = value.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "")
  if (!cleaned) return null
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

function matchAnimal(raw: string): string {
  const needle = raw.trim().toLowerCase()
  const found = PRODUCT_ANIMALS.find((animal) => {
    const name = animal.toLowerCase()
    return name === needle || name === `${needle}s`
  })
  return found ?? raw.trim()
}

function capture(fn: () => void): string | undefined {
  try {
    fn()
    return undefined
  } catch (err) {
    return err instanceof Error ? err.message : "Invalid value."
  }
}

/**
 * Validates one spreadsheet row. When `categoryNames` is given, category
 * names are also checked against what the seller can use.
 */
export function validateProductSheetRow(
  row: ProductSheetRow,
  categoryNames?: string[]
): { errors: ProductSheetErrors; value: ProductSheetInput | null } {
  const errors: ProductSheetErrors = {}

  const title = row.title.trim()
  if (!title) errors.title = "Title is required."
  else if (title.length > PRODUCT_TITLE_MAX)
    errors.title = `Max ${PRODUCT_TITLE_MAX} characters.`

  const description = row.description.trim()
  if (!description) errors.description = "Description is required."
  else if (description.length > PRODUCT_DESCRIPTION_MAX)
    errors.description = `Max ${PRODUCT_DESCRIPTION_MAX} characters.`

  const brand = row.brand.trim()
  if (!brand) errors.brand = "Brand is required."
  else if (brand.length > PRODUCT_BRAND_MAX)
    errors.brand = `Max ${PRODUCT_BRAND_MAX} characters.`

  let animals: string[] = []
  errors.animals = capture(() => {
    animals = assertValidProductAnimals(splitList(row.animals).map(matchAnimal))
  })

  let tags: string[] = []
  errors.tags = capture(() => {
    tags = assertValidProductTags(row.tags.split(/[,;\n]+/))
  })

  const requestedCategories = Array.from(
    new Map(
      splitList(row.categories).map((name) => [name.toLowerCase(), name])
    ).values()
  )
  if (requestedCategories.length === 0) {
    errors.categories = "Add at least one category."
  } else if (categoryNames) {
    const known = new Set(categoryNames.map((name) => name.toLowerCase()))
    const unknown = requestedCategories.filter(
      (name) => !known.has(name.toLowerCase())
    )
    if (unknown.length > 0) {
      errors.categories = `Unknown: ${unknown.join(", ")}.`
    }
  }

  const price = parseNumber(row.price)
  if (price === null) errors.price = "Price is required."
  else if (Number.isNaN(price) || price < 0)
    errors.price = "Enter a non-negative number."

  const mrp = parseNumber(row.mrp)
  if (mrp !== null) {
    if (Number.isNaN(mrp) || mrp < 0) errors.mrp = "Enter a non-negative number."
    else if (price !== null && !Number.isNaN(price) && mrp <= price)
      errors.mrp = "MRP must be higher than Price."
  }

  const stock = parseNumber(row.stock)
  if (stock === null) errors.stock = "Quantity is required."
  else if (Number.isNaN(stock) || !Number.isInteger(stock) || stock < 0)
    errors.stock = "Enter a whole number, 0 or more."

  const loyalty = parseNumber(row.loyaltyPoints) ?? 0
  errors.loyaltyPoints = capture(() => {
    assertValidLoyaltyPoints(loyalty)
  })

  for (const key of [
    "locationName",
    "locationAddress",
    "locationCity",
    "locationCountry",
  ] as const) {
    if (row[key].trim().length > PRODUCT_LOCATION_MAX) {
      errors[key] = `Max ${PRODUCT_LOCATION_MAX} characters.`
    }
  }

  for (const key of Object.keys(errors) as ProductSheetKey[]) {
    if (!errors[key]) delete errors[key]
  }

  if (Object.keys(errors).length > 0) {
    return { errors, value: null }
  }

  return {
    errors,
    value: {
      id: row.id.trim() || null,
      title,
      description,
      brand,
      animals,
      tags,
      categoryNames: requestedCategories,
      price: price as number,
      compareAtPrice: mrp,
      stock: stock as number,
      loyaltyPoints: loyalty,
      locationName: row.locationName.trim() || null,
      locationAddress: row.locationAddress.trim() || null,
      locationCity: row.locationCity.trim() || null,
      locationCountry: row.locationCountry.trim() || null,
    },
  }
}

export function productToSheetRow(product: {
  id: string
  title: string
  description: string
  brand: string
  animals: string[]
  tags: string[]
  categories: { name: string }[]
  price: number
  compareAtPrice: number | null
  stock: number
  loyaltyPoints: number
  locationName: string | null
  locationAddress: string | null
  locationCity: string | null
  locationCountry: string | null
}): ProductSheetRow {
  return {
    id: product.id,
    title: product.title,
    description: product.description,
    brand: product.brand,
    animals: product.animals.join(", "),
    tags: product.tags.join(", "),
    categories: product.categories.map((category) => category.name).join(", "),
    price: String(product.price),
    mrp: product.compareAtPrice != null ? String(product.compareAtPrice) : "",
    stock: String(product.stock),
    loyaltyPoints: String(product.loyaltyPoints),
    locationName: product.locationName ?? "",
    locationAddress: product.locationAddress ?? "",
    locationCity: product.locationCity ?? "",
    locationCountry: product.locationCountry ?? "",
  }
}
