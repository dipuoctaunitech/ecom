import {
  assertValidLoyaltyPoints,
  PRODUCT_ANIMALS,
} from "@/lib/product-meta"
import {
  assertValidProductAnimals,
  assertValidProductTags,
  CATEGORY_NAME_MAX,
  PRODUCT_BRAND_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_LOCATION_MAX,
  PRODUCT_TITLE_MAX,
} from "@/lib/validation"

export const PRODUCT_SHEET_MAX_ROWS = 5000
/** Rows sent to the server per import call; larger sheets are imported in batches. */
export const PRODUCT_IMPORT_BATCH_SIZE = 200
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
    hint: "Required. Comma separated category names (any case). New names are created as categories on import.",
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

/**
 * Inventory/accounting export columns that must never feed a product field,
 * even though they contain words like "price", "store" or "quantity".
 */
const IGNORED_HEADERS = new Set([
  "purchaseprice",
  "onlinestoreprice",
  "minimumstockquantity",
  "minstockquantity",
  "minimumstock",
  "itemlocation",
  "taxrate",
  "inclusiveoftax",
  "baseunitx",
  "baseunit",
])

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

  const ignored = normalized.map((header) => IGNORED_HEADERS.has(header))

  normalized.forEach((header, index) => {
    const key = header && !ignored[index] ? EXACT_LOOKUP.get(header) : undefined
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
        !ignored[i] &&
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
    .split(/[,;\n]|<>/)
    .map((part) => part.trim())
    .filter(Boolean)
}

const ANIMAL_KEYWORDS: [(typeof PRODUCT_ANIMALS)[number], RegExp][] = [
  ["Dogs", /\b(dogs?|pupp(y|ies)|canine)\b/i],
  ["Cats", /\b(cats?|kittens?|feline)\b/i],
  ["Birds", /\b(birds?|parrots?)\b/i],
  ["Small Pets", /\b(small (pets?|animals?)|rabbits?|hamsters?|guinea pigs?)\b/i],
  ["Fish", /\b(fish|aquarium)\b/i],
  ["Reptiles", /\b(reptiles?|turtles?|tortoises?)\b/i],
]

/** Animals named in free text such as a category ("Dog Dry Food" → Dogs). */
export function animalsFromText(text: string): string[] {
  return ANIMAL_KEYWORDS.filter(([, pattern]) => pattern.test(text)).map(
    ([animal]) => animal
  )
}

/**
 * Fills blank Animals and Tags from the row's categories: animals when a
 * category names one, and the category names themselves as tags.
 */
export function fillRowFromCategories(row: ProductSheetRow): ProductSheetRow {
  const categories = splitList(row.categories)
  if (categories.length === 0) return row
  const next = { ...row }
  if (!next.animals.trim()) {
    next.animals = Array.from(
      new Set(categories.flatMap(animalsFromText))
    ).join(", ")
  }
  if (!next.tags.trim()) {
    next.tags = Array.from(
      new Set(categories.map((name) => name.toLowerCase()))
    ).join(", ")
  }
  return next
}

/** Category names in the rows that don't exist yet (case-insensitive). */
export function newCategoryNames(
  rows: ProductSheetRow[],
  existingNames: string[]
): string[] {
  const known = new Set(existingNames.map((name) => name.toLowerCase()))
  const found = new Map<string, string>()
  for (const row of rows) {
    for (const name of splitList(row.categories)) {
      const key = name.toLowerCase()
      if (!known.has(key) && !found.has(key)) found.set(key, name)
    }
  }
  return Array.from(found.values())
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
 * Validates one spreadsheet row. Category names are matched case-insensitively
 * on import; names that don't exist yet are created for the seller.
 */
export function validateProductSheetRow(
  row: ProductSheetRow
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
  } else if (requestedCategories.some((name) => name.length > CATEGORY_NAME_MAX)) {
    errors.categories = `Each category must be ${CATEGORY_NAME_MAX} characters or less.`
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
