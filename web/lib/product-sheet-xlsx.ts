import * as XLSX from "xlsx"
import {
  emptyProductSheetRow,
  isBlankProductSheetRow,
  matchProductSheetHeaders,
  PRODUCT_SHEET_COLUMNS,
  PRODUCT_SHEET_MAX_ROWS,
  PRODUCT_SHEET_NAME,
  type ProductSheetKey,
  type ProductSheetRow,
} from "@/lib/product-sheet"
import { PRODUCT_ANIMALS } from "@/lib/product-meta"

const SAMPLE_ROW: ProductSheetRow = {
  id: "",
  title: "Reflective Nylon Dog Leash",
  description: "1.5 m padded leash with reflective stitching for night walks.",
  brand: "namma pets Club",
  animals: "Dogs",
  tags: "leash, outdoor, reflective",
  categories: "",
  price: "499",
  mrp: "699",
  stock: "25",
  loyaltyPoints: "10",
  locationName: "Main Warehouse",
  locationAddress: "",
  locationCity: "Bengaluru",
  locationCountry: "India",
}

function buildWorkbook(rows: ProductSheetRow[], categoryNames: string[]) {
  const header = PRODUCT_SHEET_COLUMNS.map((column) => column.header)
  const body = rows.map((row) =>
    PRODUCT_SHEET_COLUMNS.map((column) => {
      const value = row[column.key]
      const isNumeric =
        ["price", "mrp", "stock", "loyaltyPoints"].includes(column.key) &&
        value.trim() !== "" &&
        Number.isFinite(Number(value))
      return isNumeric ? Number(value) : value
    })
  )

  const products = XLSX.utils.aoa_to_sheet([header, ...body])
  products["!cols"] = PRODUCT_SHEET_COLUMNS.map((column) => ({
    wch: column.width,
  }))
  products["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: 0, c: PRODUCT_SHEET_COLUMNS.length - 1 },
    }),
  }

  const guide = XLSX.utils.aoa_to_sheet([
    ["Column", "How to fill it"],
    ...PRODUCT_SHEET_COLUMNS.map((column) => [column.header, column.hint]),
    [],
    ["Allowed animals", PRODUCT_ANIMALS.join(", ")],
    [
      "Your categories",
      categoryNames.length > 0
        ? categoryNames.join(", ")
        : "Create categories in the dashboard first.",
    ],
    [],
    [
      "Photos",
      "Add photos and videos from Track Products → Edit after importing.",
    ],
    ["Limit", `Up to ${PRODUCT_SHEET_MAX_ROWS} rows per upload.`],
  ])
  guide["!cols"] = [{ wch: 18 }, { wch: 90 }]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, products, PRODUCT_SHEET_NAME)
  XLSX.utils.book_append_sheet(workbook, guide, "Instructions")
  return workbook
}

export function downloadProductTemplate(categoryNames: string[]) {
  const sample = {
    ...SAMPLE_ROW,
    categories: categoryNames[0] ?? "",
  }
  XLSX.writeFile(
    buildWorkbook([sample], categoryNames),
    "product-upload-template.xlsx"
  )
}

export function downloadProductExport(
  rows: ProductSheetRow[],
  categoryNames: string[]
) {
  const stamp = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(
    buildWorkbook(rows, categoryNames),
    `my-products-${stamp}.xlsx`
  )
}

export type RawProductSheet = {
  sheetName: string
  headers: string[]
  dataRows: string[][]
  /** Suggested column → field mapping, same length as `headers`. */
  mapping: (ProductSheetKey | null)[]
}

const HEADER_SCAN_ROWS = 15

/**
 * Reads an .xlsx/.xls/.csv file and finds the most likely header row across
 * all sheets (the Instructions sheet from our template is skipped).
 */
export async function readRawProductSheet(file: File): Promise<RawProductSheet> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" })
  if (workbook.SheetNames.length === 0) throw new Error("The file has no sheets.")

  let best: (RawProductSheet & { score: number }) | null = null

  for (const sheetName of workbook.SheetNames) {
    if (sheetName === "Instructions") continue
    const grid = XLSX.utils
      .sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
        header: 1,
        raw: false,
        defval: "",
        blankrows: false,
      })
      .map((cells) => cells.map((cell) => String(cell ?? "").trim()))
      .filter((cells) => cells.some(Boolean))
    if (grid.length === 0) continue

    for (let r = 0; r < Math.min(HEADER_SCAN_ROWS, grid.length); r++) {
      const mapping = matchProductSheetHeaders(grid[r])
      const matched = mapping.filter(Boolean).length
      const score =
        matched +
        (mapping.includes("title") ? 3 : 0) +
        (sheetName === PRODUCT_SHEET_NAME ? 1 : 0)
      if (!best || score > best.score) {
        best = {
          sheetName,
          headers: grid[r],
          dataRows: grid.slice(r + 1),
          mapping,
          score,
        }
      }
    }
  }

  if (!best) throw new Error("The file is empty.")
  const found = best

  const width = Math.max(
    found.headers.length,
    ...found.dataRows.map((cells) => cells.length)
  )
  const headers = Array.from(
    { length: width },
    (_, i) => found.headers[i] || `Column ${XLSX.utils.encode_col(i)}`
  )

  return {
    sheetName: found.sheetName,
    headers,
    dataRows: found.dataRows,
    mapping: Array.from({ length: width }, (_, i) => found.mapping[i] ?? null),
  }
}

/** Builds product rows from raw sheet data using a column → field mapping. */
export function rowsFromRawSheet(
  sheet: RawProductSheet,
  mapping: (ProductSheetKey | null)[]
): ProductSheetRow[] {
  const rows = sheet.dataRows
    .map((cells) => {
      const row = emptyProductSheetRow()
      mapping.forEach((key, index) => {
        if (!key) return
        const value = String(cells[index] ?? "").trim()
        row[key] = row[key] ? `${row[key]}, ${value}` : value
      })
      return row
    })
    .filter((row) => !isBlankProductSheetRow(row))

  if (rows.length === 0) throw new Error("No product rows found under the headers.")
  if (rows.length > PRODUCT_SHEET_MAX_ROWS) {
    throw new Error(
      `This sheet has ${rows.length} rows. Upload up to ${PRODUCT_SHEET_MAX_ROWS} at a time.`
    )
  }
  return rows
}
