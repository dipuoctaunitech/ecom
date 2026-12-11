'use client'

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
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
  PRODUCT_SHEET_COLUMNS,
  PRODUCT_SHEET_MAX_ROWS,
  productToSheetRow,
  validateProductSheetRow,
  type ProductSheetKey,
  type ProductSheetRow,
} from "@/lib/product-sheet"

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
  const [error, setError] = useState("")
  const [summary, setSummary] = useState<{
    created: number
    updated: number
    failed: number
  } | null>(null)
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [isReading, setIsReading] = useState(false)
  const [isImporting, startImport] = useTransition()

  const categoryNames = useMemo(
    () => categories.map((category) => category.name),
    [categories]
  )

  const validated = useMemo(
    () =>
      drafts.map((draft) => ({
        ...draft,
        errors: validateProductSheetRow(draft.row, categoryNames).errors,
      })),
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

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setError("")
    setSummary(null)
    setIsReading(true)
    try {
      const { readProductSheet } = await loadSheetTools()
      const rows = await readProductSheet(file)
      setDrafts(rows.map(toDraft))
      setFileName(file.name)
      setOnlyIssues(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.")
    } finally {
      setIsReading(false)
    }
  }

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
      try {
        const results = await importSellerProducts(drafts.map((d) => d.row))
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
            .filter((draft) => draft.serverError)
        )
        setSummary({
          created: results.filter((r) => r.status === "created").length,
          updated: results.filter((r) => r.status === "updated").length,
          failed: failed.size,
        })
        if (failed.size > 0) setOnlyIssues(true)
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

      {drafts.length === 0 ? (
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
                {visibleRows.map((draft) => {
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
                ? "Importing…"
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
