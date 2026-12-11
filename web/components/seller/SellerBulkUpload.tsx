'use client'

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Columns3,
  Plus,
  Trash2,
  Upload,
} from "lucide-react"
import {
  importSellerProducts,
  type SellerCategory,
  type SellerProduct,
} from "@/app/actions/seller"
import {
  emptyProductSheetRow,
  fillRowFromCategories,
  newCategoryNames,
  PRODUCT_IMPORT_BATCH_SIZE,
  PRODUCT_SHEET_COLUMNS,
  PRODUCT_SHEET_MAX_ROWS,
  productToSheetRow,
  validateProductSheetRow,
  type ProductSheetKey,
  type ProductSheetRow,
} from "@/lib/product-sheet"
import type { RawProductSheet } from "@/lib/product-sheet-xlsx"

const REQUIRED_KEYS: ProductSheetKey[] = [
  "title",
  "description",
  "brand",
  "animals",
  "tags",
  "categories",
  "price",
  "stock",
]

const DEFAULT_PLACEHOLDERS: Partial<Record<ProductSheetKey, string>> = {
  description: "Leave blank to use the product title",
  brand: "e.g. namma pets Club",
  animals: "For rows whose category names no animal, e.g. Dogs, Cats",
  tags: "Leave blank to use the category as tags",
  categories: "e.g. Food",
  price: "e.g. 499",
  stock: "e.g. 10",
}

type DraftRow = {
  key: string
  row: ProductSheetRow
  serverError?: string
}

const CELL_WIDTH: Partial<Record<ProductSheetKey, string>> = {
  title: "min-w-[220px]",
  description: "min-w-[280px]",
  tags: "min-w-[180px]",
  categories: "min-w-[160px]",
  locationAddress: "min-w-[180px]",
  price: "w-24",
  mrp: "w-24",
  stock: "w-20",
  loyaltyPoints: "w-20",
}

const EDITABLE_COLUMNS = PRODUCT_SHEET_COLUMNS.filter(
  (column) => column.key !== "id"
)

const ROW_RENDER_STEP = 100
const CATEGORY_DERIVED_KEYS: ProductSheetKey[] = ["animals", "tags"]

function applyDefaults(
  row: ProductSheetRow,
  defaults: Partial<Record<ProductSheetKey, string>>,
  keys: (key: ProductSheetKey) => boolean
): ProductSheetRow {
  const next = { ...row }
  for (const [key, value] of Object.entries(defaults) as [
    ProductSheetKey,
    string,
  ][]) {
    if (keys(key) && !next[key].trim() && value.trim()) next[key] = value.trim()
  }
  return next
}

let draftCounter = 0
function toDraft(row: ProductSheetRow): DraftRow {
  draftCounter += 1
  return { key: `row-${draftCounter}`, row }
}

function loadSheetTools() {
  return import("@/lib/product-sheet-xlsx")
}

export default function SellerBulkUpload({
  categories,
  products,
  onViewProducts,
}: {
  categories: SellerCategory[]
  products: SellerProduct[]
  onViewProducts: () => void
}) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [drafts, setDrafts] = useState<DraftRow[]>([])
  const [fileName, setFileName] = useState("")
  const [rawSheet, setRawSheet] = useState<RawProductSheet | null>(null)
  const [mapping, setMapping] = useState<(ProductSheetKey | null)[]>([])
  const [fieldDefaults, setFieldDefaults] = useState<
    Partial<Record<ProductSheetKey, string>>
  >({})
  const [isMapping, setIsMapping] = useState(false)
  const [error, setError] = useState("")
  const [summary, setSummary] = useState<{
    created: number
    updated: number
    failed: number
  } | null>(null)
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [renderLimit, setRenderLimit] = useState(ROW_RENDER_STEP)
  const [importProgress, setImportProgress] = useState<{
    done: number
    total: number
  } | null>(null)
  const [isImporting, startImport] = useTransition()

  const categoryNames = useMemo(
    () => categories.map((category) => category.name),
    [categories]
  )

  const validated = useMemo(
    () =>
      drafts.map((draft) => ({
        ...draft,
        errors: validateProductSheetRow(draft.row).errors,
      })),
    [drafts]
  )

  const categoriesToCreate = useMemo(
    () =>
      newCategoryNames(
        drafts.map((draft) => draft.row),
        categoryNames
      ),
    [drafts, categoryNames]
  )

  const issueCount = validated.filter(
    (draft) => Object.keys(draft.errors).length > 0 || draft.serverError
  ).length
  const blockingCount = validated.filter(
    (draft) => Object.keys(draft.errors).length > 0
  ).length
  const updateCount = validated.filter((draft) => draft.row.id.trim()).length
  const visibleRows = onlyIssues
    ? validated.filter(
        (draft) => Object.keys(draft.errors).length > 0 || draft.serverError
      )
    : validated

  const buildDrafts = async (
    sheet: RawProductSheet,
    columnMapping: (ProductSheetKey | null)[],
    defaults: Partial<Record<ProductSheetKey, string>>
  ) => {
    const { rowsFromRawSheet } = await loadSheetTools()
    const rows = rowsFromRawSheet(sheet, columnMapping).map((row) => {
      const isDerived = (key: ProductSheetKey) =>
        CATEGORY_DERIVED_KEYS.includes(key)
      const next = applyDefaults(
        fillRowFromCategories(
          applyDefaults(row, defaults, (key) => !isDerived(key))
        ),
        defaults,
        isDerived
      )
      if (!next.description.trim() && next.title.trim()) {
        next.description = next.title
      }
      return next
    })
    setDrafts(rows.map(toDraft))
    setOnlyIssues(false)
    setRenderLimit(ROW_RENDER_STEP)
    setIsMapping(false)
  }

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError("")
    setSummary(null)
    setIsReading(true)
    try {
      const { readRawProductSheet } = await loadSheetTools()
      const sheet = await readRawProductSheet(file)
      setRawSheet(sheet)
      setMapping(sheet.mapping)
      setFieldDefaults({})
      setFileName(file.name)
      setDrafts([])
      if (REQUIRED_KEYS.every((key) => sheet.mapping.includes(key))) {
        await buildDrafts(sheet, sheet.mapping, {})
      } else {
        setIsMapping(true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.")
    } finally {
      setIsReading(false)
    }
  }

  const applyMapping = async () => {
    if (!rawSheet) return
    setError("")
    try {
      await buildDrafts(rawSheet, mapping, fieldDefaults)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't apply columns.")
    }
  }

  const mappedKeys = new Set(mapping.filter(Boolean))
  const unmappedRequired = REQUIRED_KEYS.filter((key) => !mappedKeys.has(key))

  const updateCell = (key: string, column: ProductSheetKey, value: string) => {
    setDrafts((current) =>
      current.map((draft) =>
        draft.key === key
          ? { ...draft, row: { ...draft.row, [column]: value }, serverError: undefined }
          : draft
      )
    )
  }

  const removeRow = (key: string) => {
    setDrafts((current) => current.filter((draft) => draft.key !== key))
  }

  const addRow = () => {
    setDrafts((current) => [...current, toDraft(emptyProductSheetRow())])
    setOnlyIssues(false)
  }

  const reset = () => {
    setDrafts([])
    setRawSheet(null)
    setMapping([])
    setFieldDefaults({})
    setIsMapping(false)
    setFileName("")
    setError("")
    setOnlyIssues(false)
  }

  const handleDownloadTemplate = async () => {
    const { downloadProductTemplate } = await loadSheetTools()
    downloadProductTemplate(categoryNames)
  }

  const handleExport = async () => {
    const { downloadProductExport } = await loadSheetTools()
    downloadProductExport(products.map(productToSheetRow), categoryNames)
  }

  const handleImport = () => {
    if (drafts.length === 0 || blockingCount > 0) return
    setError("")
    startImport(async () => {
      const rows = drafts.map((d) => d.row)
      const results: Awaited<ReturnType<typeof importSellerProducts>> = []
      let processed = 0
      let batchError = ""
      setImportProgress({ done: 0, total: rows.length })
      for (let start = 0; start < rows.length; start += PRODUCT_IMPORT_BATCH_SIZE) {
        try {
          const batch = await importSellerProducts(
            rows.slice(start, start + PRODUCT_IMPORT_BATCH_SIZE)
          )
          results.push(
            ...batch.map((result) => ({ ...result, index: result.index + start }))
          )
          processed = Math.min(start + PRODUCT_IMPORT_BATCH_SIZE, rows.length)
          setImportProgress({ done: processed, total: rows.length })
        } catch (err) {
          batchError = `${
            err instanceof Error ? err.message : "Import failed."
          } Rows ${processed + 1}–${rows.length} were not imported; they are kept below.`
          break
        }
      }
      setImportProgress(null)

      try {
        const failed = new Map(
          results
            .filter((result) => result.status === "error")
            .map((result) => [result.index, result.message ?? "Failed."])
        )
        const savedIds = new Map(
          results
            .filter((result) => result.productId)
            .map((result) => [result.index, result.productId as string])
        )

        setDrafts((current) =>
          current
            .map((draft, index) => ({
              ...draft,
              row: savedIds.has(index)
                ? { ...draft.row, id: savedIds.get(index) as string }
                : draft.row,
              serverError: failed.get(index),
            }))
            .filter((draft, index) => draft.serverError || index >= processed)
        )
        setSummary({
          created: results.filter((r) => r.status === "created").length,
          updated: results.filter((r) => r.status === "updated").length,
          failed: failed.size,
        })
        if (failed.size > 0 && !batchError) setOnlyIssues(true)
        setRenderLimit(ROW_RENDER_STEP)
        setRawSheet(null)
        if (batchError) setError(batchError)
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Import failed.")
      }
    })
  }

  return (
    <div>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight text-ink">
            Bulk Upload
          </h2>
          <p className="mt-2 max-w-xl text-sm text-ink-muted">
            Add or update many products at once from an Excel sheet. Review and
            fix every row here before it goes live. Rows with a Product ID
            update that listing; blank IDs create new ones.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-2 border border-line bg-surface px-4 py-2 text-xs font-medium uppercase tracking-wide text-ink transition-colors hover:border-ink/30"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Template
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={products.length === 0}
            className="inline-flex items-center gap-2 border border-line bg-surface px-4 py-2 text-xs font-medium uppercase tracking-wide text-ink transition-colors hover:border-ink/30 disabled:cursor-not-allowed disabled:opacity-50"
            title="Download your current products in the upload format to edit in Excel"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
            Export mine
          </button>
        </div>
      </div>

      {summary && (
        <div
          className={`mb-6 flex flex-col gap-3 border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
            summary.failed > 0
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {summary.failed > 0 ? (
              <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
            )}
            {summary.created} added · {summary.updated} updated
            {summary.failed > 0 &&
              ` · ${summary.failed} need fixes (kept below)`}
          </span>
          {summary.created + summary.updated > 0 && (
            <button
              type="button"
              onClick={onViewProducts}
              className="text-xs font-medium uppercase tracking-wide underline underline-offset-4"
            >
              View products & add photos
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="mb-6 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      {isMapping && rawSheet ? (
        <div className="border border-line bg-surface p-6">
          <div className="flex flex-col gap-1">
            <h3 className="inline-flex items-center gap-2 font-display text-lg font-medium text-ink">
              <Columns3 className="h-4 w-4" strokeWidth={1.75} />
              Match your columns
            </h3>
            <p className="text-sm text-ink-muted">
              <span className="font-medium text-ink">{fileName}</span> · sheet
              “{rawSheet.sheetName}” · {rawSheet.dataRows.length} rows. Tell us
              which column holds what. Columns set to “Skip” are ignored.
            </p>
          </div>

          <div className="mt-5 overflow-x-auto border border-line bg-surface-elevated">
            <table className="min-w-full divide-y divide-line text-sm">
              <thead className="bg-surface">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
                    Your column
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
                    Example
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
                    Use as
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rawSheet.headers.map((header, index) => {
                  const sample =
                    rawSheet.dataRows
                      .map((cells) => cells[index])
                      .find((value) => value && value.trim()) ?? ""
                  return (
                    <tr key={`${header}-${index}`}>
                      <td className="px-4 py-2 font-medium text-ink">
                        {header}
                      </td>
                      <td className="max-w-[260px] truncate px-4 py-2 text-ink-muted">
                        {sample || "—"}
                      </td>
                      <td className="px-4 py-2">
                        <select
                          value={mapping[index] ?? ""}
                          onChange={(e) =>
                            setMapping((current) =>
                              current.map((key, i) =>
                                i === index
                                  ? ((e.target.value || null) as ProductSheetKey | null)
                                  : key
                              )
                            )
                          }
                          className={`w-48 border bg-surface-elevated px-2 py-1.5 text-sm focus:border-ink focus:outline-none ${
                            mapping[index] ? "border-ink/40 text-ink" : "border-line text-ink-muted"
                          }`}
                        >
                          <option value="">Skip</option>
                          {PRODUCT_SHEET_COLUMNS.map((column) => (
                            <option key={column.key} value={column.key}>
                              {column.header}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {unmappedRequired.length > 0 && (
            <div className="mt-6">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
                Not in your sheet: same value for every row (optional)
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {unmappedRequired
                  .filter((key) => key !== "title")
                  .map((key) => {
                    const column = PRODUCT_SHEET_COLUMNS.find((c) => c.key === key)
                    return (
                      <label key={key} className="block">
                        <span className="text-xs text-ink-muted">
                          {column?.header}
                        </span>
                        <input
                          value={fieldDefaults[key] ?? ""}
                          onChange={(e) =>
                            setFieldDefaults((current) => ({
                              ...current,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder={DEFAULT_PLACEHOLDERS[key]}
                          className="mt-1 w-full border border-line bg-surface-elevated px-3 py-2 text-sm focus:border-ink focus:outline-none"
                        />
                      </label>
                    )
                  })}
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                You can still change any value per row on the next screen.
                {categoryNames.length > 0 &&
                  ` Your categories: ${categoryNames.join(", ")}.`}
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-4 text-xs">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink"
              >
                Choose another file
              </button>
              <button
                type="button"
                onClick={reset}
                className="font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink"
              >
                Cancel
              </button>
            </div>
            <button
              type="button"
              onClick={() => void applyMapping()}
              disabled={!mappedKeys.has("title")}
              className="border border-ink bg-ink px-6 py-3 text-xs font-medium uppercase tracking-wide text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {mappedKeys.has("title")
                ? "Continue to review"
                : "Pick the Title column to continue"}
            </button>
          </div>
        </div>
      ) : drafts.length === 0 ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setIsDragging(false)
            void handleFile(e.dataTransfer.files?.[0])
          }}
          disabled={isReading}
          className={`flex w-full flex-col items-center justify-center gap-3 border border-dashed px-6 py-16 text-center transition-colors ${
            isDragging
              ? "border-ink bg-surface"
              : "border-line bg-surface hover:border-ink/40"
          }`}
        >
          <Upload className="h-6 w-6 text-ink-muted" strokeWidth={1.5} />
          <span className="text-sm font-medium text-ink">
            {isReading ? "Reading sheet…" : "Drop your Excel sheet here or click to browse"}
          </span>
          <span className="text-xs text-ink-muted">
            .xlsx, .xls or .csv · up to {PRODUCT_SHEET_MAX_ROWS} products · use
            the template for the right columns
          </span>
        </button>
      ) : (
        <div>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-ink-muted">
              {fileName && (
                <span className="font-medium text-ink">{fileName} · </span>
              )}
              {drafts.length} row{drafts.length === 1 ? "" : "s"}
              {updateCount > 0 && ` · ${updateCount} update existing`}
              {issueCount > 0 ? (
                <span className="text-red-700">
                  {" "}
                  · {issueCount} need fixes
                </span>
              ) : (
                <span className="text-emerald-800"> · all rows valid</span>
              )}
              {categoriesToCreate.length > 0 && (
                <p
                  className="mt-1 text-xs"
                  title={categoriesToCreate.join(", ")}
                >
                  {categoriesToCreate.length} new categor
                  {categoriesToCreate.length === 1 ? "y" : "ies"} will be
                  created: {categoriesToCreate.slice(0, 6).join(", ")}
                  {categoriesToCreate.length > 6 &&
                    ` and ${categoriesToCreate.length - 6} more`}
                </p>
              )}
            </div>
            <div className="flex items-center gap-4 text-xs">
              {issueCount > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-ink-muted">
                  <input
                    type="checkbox"
                    checked={onlyIssues}
                    onChange={(e) => setOnlyIssues(e.target.checked)}
                    className="accent-neutral-900"
                  />
                  Only rows with issues
                </label>
              )}
              {rawSheet && (
                <button
                  type="button"
                  onClick={() => setIsMapping(true)}
                  title="Change which sheet column feeds each field. Edits made below will be reset."
                  className="font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink"
                >
                  Match columns
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink"
              >
                Replace file
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-line bg-surface-elevated">
            <table className="min-w-full divide-y divide-line text-sm">
              <thead className="bg-surface">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface px-3 py-3 text-left text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
                    #
                  </th>
                  {EDITABLE_COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      title={column.hint}
                      className="whitespace-nowrap px-2 py-3 text-left text-xs font-medium uppercase tracking-[0.12em] text-ink-muted"
                    >
                      {column.header}
                    </th>
                  ))}
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleRows.slice(0, renderLimit).map((draft) => {
                  const rowNumber =
                    drafts.findIndex((d) => d.key === draft.key) + 1
                  const hasIssue =
                    Object.keys(draft.errors).length > 0 || draft.serverError
                  const isUpdate = Boolean(draft.row.id.trim())
                  return (
                    <tr key={draft.key} className="align-top">
                      <td className="sticky left-0 z-10 bg-surface-elevated px-3 py-2">
                        <div className="flex items-center gap-1.5 pt-1.5 text-xs tabular-nums text-ink-muted">
                          {hasIssue ? (
                            <AlertCircle
                              className="h-3.5 w-3.5 text-red-600"
                              strokeWidth={2}
                            />
                          ) : (
                            <CheckCircle2
                              className="h-3.5 w-3.5 text-emerald-600"
                              strokeWidth={2}
                            />
                          )}
                          {rowNumber}
                        </div>
                        <span
                          className={`mt-1 inline-block px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ring-1 ${
                            isUpdate
                              ? "text-ink ring-line"
                              : "text-emerald-800 ring-emerald-200"
                          }`}
                        >
                          {isUpdate ? "Update" : "New"}
                        </span>
                      </td>
                      {EDITABLE_COLUMNS.map((column) => {
                        const cellError = draft.errors[column.key]
                        return (
                          <td key={column.key} className="px-2 py-2">
                            <input
                              value={draft.row[column.key]}
                              onChange={(e) =>
                                updateCell(draft.key, column.key, e.target.value)
                              }
                              title={cellError ?? column.hint}
                              aria-invalid={Boolean(cellError)}
                              className={`w-full border bg-surface-elevated px-2 py-1.5 text-sm focus:border-ink focus:outline-none ${
                                CELL_WIDTH[column.key] ?? "min-w-[120px]"
                              } ${cellError ? "border-red-400 bg-red-50/60" : "border-line"}`}
                            />
                            {cellError && (
                              <p className="mt-1 max-w-[220px] text-[11px] leading-snug text-red-700">
                                {cellError}
                              </p>
                            )}
                          </td>
                        )
                      })}
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() => removeRow(draft.key)}
                          className="p-1.5 text-ink-muted transition-colors hover:text-red-700"
                          aria-label={`Remove row ${rowNumber}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                        {draft.serverError && (
                          <p className="mt-1 w-40 text-[11px] leading-snug text-red-700">
                            {draft.serverError}
                          </p>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {visibleRows.length > renderLimit && (
            <button
              type="button"
              onClick={() => setRenderLimit((limit) => limit + ROW_RENDER_STEP * 5)}
              className="mt-3 w-full border border-line bg-surface py-2.5 text-xs font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink"
            >
              Showing {renderLimit} of {visibleRows.length} rows · show more
            </button>
          )}

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-4 text-xs">
              <button
                type="button"
                onClick={addRow}
                disabled={drafts.length >= PRODUCT_SHEET_MAX_ROWS}
                className="inline-flex items-center gap-1.5 font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Add row
              </button>
              <button
                type="button"
                onClick={reset}
                className="font-medium uppercase tracking-wide text-ink-muted transition-colors hover:text-ink"
              >
                Clear
              </button>
            </div>
            <button
              type="button"
              onClick={handleImport}
              disabled={isImporting || blockingCount > 0 || drafts.length === 0}
              className="border border-ink bg-ink px-6 py-3 text-xs font-medium uppercase tracking-wide text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isImporting
                ? importProgress
                  ? `Importing ${importProgress.done} / ${importProgress.total}…`
                  : "Importing…"
                : blockingCount > 0
                  ? `Fix ${blockingCount} row${blockingCount === 1 ? "" : "s"} to import`
                  : `Import ${drafts.length} product${drafts.length === 1 ? "" : "s"}`}
            </button>
          </div>
          <p className="mt-3 text-right text-xs text-ink-muted">
            New products are listed without photos. Add them from Track
            Products → Edit.
          </p>
        </div>
      )}
    </div>
  )
}
