// Settings → Media (docs/06 §11.5): field config and defaults.
// shortcut: stored for the image service and upload storage phase; thumbnails and
// year/month folders are not generated from these values yet.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

export const mediaFields: SettingDef[] = [
  { key: "thumbnail_size_w", label: msg("Thumbnail Width"), type: "text", default: 150 },
  { key: "thumbnail_size_h", label: msg("Thumbnail Height"), type: "text", default: 150 },
  {
    key: "thumbnail_crop",
    label: msg("Crop thumbnail to exact dimensions"),
    type: "checkbox",
    default: true,
  },
  { key: "medium_size_w", label: msg("Medium Max Width"), type: "text", default: 300 },
  { key: "medium_size_h", label: msg("Medium Max Height"), type: "text", default: 300 },
  { key: "large_size_w", label: msg("Large Max Width"), type: "text", default: 1024 },
  { key: "large_size_h", label: msg("Large Max Height"), type: "text", default: 1024 },
  {
    key: "uploads_use_yearmonth_folders",
    label: msg("Organize uploads into month/year folders"),
    type: "checkbox",
    default: true,
  },
  {
    key: "image_output_format",
    label: msg("Image output format"),
    type: "select",
    default: "jpeg",
    options: [
      { value: "jpeg", label: msg("JPEG sizes for WebP uploads") },
      { value: "webp", label: msg("WebP sizes for WebP uploads") },
      { value: "webp_all", label: msg("WebP for JPEG, PNG and WebP uploads") },
      { value: "avif", label: msg("AVIF for all uploads") },
    ],
  },
  {
    key: "strip_exif",
    label: msg("Remove location and camera data"),
    type: "checkbox",
    default: true,
  },
]
