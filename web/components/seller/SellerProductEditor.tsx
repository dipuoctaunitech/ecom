'use client'

import { useState, useTransition } from "react"
import { X } from "lucide-react"
import {
  updateSellerProduct,
  type SellerCategory,
  type SellerProduct,
} from "@/app/actions/seller"
import { resolveProductImageUrl } from "@/lib/images"
import {
  normalizeTag,
  PRODUCT_ANIMALS,
  PRODUCT_MEDIA_MAX,
  PRODUCT_TAGS_MAX,
} from "@/lib/product-meta"
import { uploadFile } from "@/lib/upload-client"

export type ProductEdits = Pick<
  SellerProduct,
  "title" | "description" | "brand" | "animals" | "tags" | "images" | "categories"
>

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|ogg|mov)(\?|$)/i.test(url)
}

const labelClass =
  "block text-xs font-medium uppercase tracking-[0.12em] text-ink-muted"
const inputClass =
  "mt-2 w-full border border-line bg-surface-elevated px-3 py-2 text-sm focus:border-ink focus:outline-none"

function chipClass(selected: boolean) {
  return `px-3 py-1.5 text-xs font-medium uppercase tracking-wide ring-1 transition-colors ${
    selected
      ? "bg-ink text-white ring-ink"
      : "bg-surface-elevated text-ink-muted ring-line hover:text-ink"
  }`
}

export default function SellerProductEditor({
  product,
  categories,
  onSaved,
  onCancel,
}: {
  product: SellerProduct
  categories: SellerCategory[]
  onSaved: (edits: ProductEdits) => void
  onCancel: () => void
}) {
  const [title, setTitle] = useState(product.title)
  const [description, setDescription] = useState(product.description)
  const [brand, setBrand] = useState(product.brand)
  const [animals, setAnimals] = useState<string[]>(product.animals)
  const [tagsDraft, setTagsDraft] = useState(product.tags.join(", "))
  const [categoryIds, setCategoryIds] = useState<string[]>(
    product.categories.map((category) => category.id)
  )
  const [images, setImages] = useState<string[]>(product.images)
  const [isUploading, setIsUploading] = useState(false)
  const [isSaving, startSave] = useTransition()
  const [error, setError] = useState("")

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value]

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ""
    if (files.length === 0) return
    if (files.length > PRODUCT_MEDIA_MAX - images.length) {
      setError(`You can upload up to ${PRODUCT_MEDIA_MAX} photos or videos total.`)
      return
    }

    setIsUploading(true)
    setError("")
    try {
      const uploaded: string[] = []
      for (const file of files) {
        uploaded.push(await uploadFile({ file, purpose: "product" }))
      }
      setImages((current) => [...current, ...uploaded].slice(0, PRODUCT_MEDIA_MAX))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setIsUploading(false)
    }
  }

  const handleSave = () => {
    const tags = Array.from(
      new Set(tagsDraft.split(",").map(normalizeTag).filter(Boolean))
    ).slice(0, PRODUCT_TAGS_MAX)

    setError("")
    startSave(async () => {
      try {
        await updateSellerProduct(product.id, {
          title,
          description,
          brand,
          animals,
          tags,
          categoryIds,
          images,
        })
        onSaved({
          title: title.trim(),
          description: description.trim(),
          brand: brand.trim(),
          animals,
          tags,
          images,
          categories: categories
            .filter((category) => categoryIds.includes(category.id))
            .map((category) => ({ id: category.id, name: category.name })),
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save product")
      }
    })
  }

  return (
    <div className="space-y-5">
      {error && (
        <p className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass}>Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Brand</label>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} className={inputClass} />
        </div>
      </div>

      <div>
        <label className={labelClass}>Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className={inputClass}
        />
      </div>

      <div>
        <label className={labelClass}>Tags</label>
        <input
          value={tagsDraft}
          onChange={(e) => setTagsDraft(e.target.value)}
          placeholder="leash, outdoor, reflective"
          className={inputClass}
        />
        <p className="mt-1 text-xs text-ink-muted">Comma separated.</p>
      </div>

      <div>
        <label className={labelClass}>Animals</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {PRODUCT_ANIMALS.map((animal) => (
            <button
              key={animal}
              type="button"
              onClick={() => setAnimals((current) => toggle(current, animal))}
              className={chipClass(animals.includes(animal))}
            >
              {animal}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelClass}>Categories</label>
        <div className="mt-2 flex flex-wrap gap-2">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategoryIds((current) => toggle(current, category.id))}
              className={chipClass(categoryIds.includes(category.id))}
            >
              {category.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <label className={labelClass}>Photos & Videos</label>
          <span className="text-xs tabular-nums text-ink-muted">
            {images.length}/{PRODUCT_MEDIA_MAX}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-3">
          {images.map((url, index) => (
            <div
              key={`${url}-${index}`}
              className="relative h-20 w-20 overflow-hidden border border-line bg-surface-elevated"
            >
              {isVideoUrl(url) ? (
                <video
                  src={resolveProductImageUrl(url)}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolveProductImageUrl(url)}
                  alt=""
                  className="h-full w-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  setImages((current) => current.filter((_, i) => i !== index))
                }
                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center bg-ink/80 text-white hover:bg-ink"
                aria-label="Remove media"
              >
                <X className="h-3 w-3" strokeWidth={2} />
              </button>
            </div>
          ))}
          {images.length < PRODUCT_MEDIA_MAX && (
            <label className="flex h-20 w-20 cursor-pointer items-center justify-center border border-dashed border-line text-center text-[11px] text-ink-muted transition-colors hover:border-ink/40 hover:text-ink">
              {isUploading ? "Uploading…" : "+ Add"}
              <input
                type="file"
                accept="image/*,video/mp4,video/webm,video/ogg,video/quicktime"
                multiple
                onChange={handleUpload}
                disabled={isUploading || isSaving}
                className="hidden"
              />
            </label>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || isUploading}
          className="border border-ink bg-ink px-4 py-2 text-xs font-medium uppercase tracking-wide text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
        >
          {isSaving ? "Saving…" : "Save Changes"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="border border-line bg-surface px-4 py-2 text-xs font-medium uppercase tracking-wide text-ink transition-colors hover:bg-surface-elevated"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
