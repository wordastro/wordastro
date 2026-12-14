// Settings → Media (docs/06 §11.5): field config and defaults.
// shortcut: stored for the image service and upload storage phase; thumbnails and
// year/month folders are not generated from these values yet.
import type { SettingDef } from "./settings-page"

export const mediaFields: SettingDef[] = [
  { key: "thumbnail_size_w", label: "Thumbnail Width", type: "text", default: 150 },
  { key: "thumbnail_size_h", label: "Thumbnail Height", type: "text", default: 150 },
  {
    key: "thumbnail_crop",
    label: "Crop thumbnail to exact dimensions",
    type: "checkbox",
    default: true,
  },
  { key: "medium_size_w", label: "Medium Max Width", type: "text", default: 300 },
  { key: "medium_size_h", label: "Medium Max Height", type: "text", default: 300 },
  { key: "large_size_w", label: "Large Max Width", type: "text", default: 1024 },
  { key: "large_size_h", label: "Large Max Height", type: "text", default: 1024 },
  {
    key: "uploads_use_yearmonth_folders",
    label: "Organize uploads into month/year folders",
    type: "checkbox",
    default: true,
  },
  {
    key: "image_output_format",
    label: "Image output format",
    type: "select",
    default: "jpeg",
    options: [
      { value: "jpeg", label: "JPEG sizes for WebP uploads" },
      { value: "webp", label: "WebP sizes for WebP uploads" },
      { value: "webp_all", label: "WebP for JPEG, PNG and WebP uploads" },
      { value: "avif", label: "AVIF for all uploads" },
    ],
  },
  { key: "strip_exif", label: "Remove location and camera data", type: "checkbox", default: true },
]
