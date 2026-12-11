import * as XLSX from "xlsx"
import {
  emptyProductSheetRow,
  isBlankProductSheetRow,
  matchProductSheetHeaders,
  PRODUCT_SHEET_COLUMNS,
  PRODUCT_SHEET_MAX_ROWS,
  PRODUCT_SHEET_NAME,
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

/** Reads the Products sheet (or the first sheet) of an .xlsx/.xls/.csv file. */
export async function readProductSheet(file: File): Promise<ProductSheetRow[]> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" })
  const sheetName = workbook.SheetNames.includes(PRODUCT_SHEET_NAME)
    ? PRODUCT_SHEET_NAME
    : workbook.SheetNames[0]
  if (!sheetName) throw new Error("The file has no sheets.")

  const grid = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  })

  const [headerRow, ...dataRows] = grid
  if (!headerRow) throw new Error("The sheet is empty.")

  const keys = matchProductSheetHeaders(headerRow.map(String))
  if (!keys.includes("title")) {
    throw new Error(
      "Couldn't find a “Title” column. Start from the template so the headers match."
    )
  }

  const rows = dataRows
    .map((cells) => {
      const row = emptyProductSheetRow()
      keys.forEach((key, index) => {
        if (key) row[key] = String(cells[index] ?? "").trim()
      })
      return row
    })
    .filter((row) => !isBlankProductSheetRow(row))

  if (rows.length === 0) throw new Error("No product rows found in the sheet.")
  if (rows.length > PRODUCT_SHEET_MAX_ROWS) {
    throw new Error(
      `This sheet has ${rows.length} rows. Upload up to ${PRODUCT_SHEET_MAX_ROWS} at a time.`
    )
  }

  return rows
}
