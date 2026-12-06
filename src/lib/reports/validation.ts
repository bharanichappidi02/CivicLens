import {
  isPhotoType,
  maxPhotoBytes,
  reportCategories,
  type PhotoType,
  type ReportCategory,
  type ReportFormState,
} from "./fields";

export function photoFileError(photo: File) {
  if (photo.size === 0) return "Choose a photo that isn’t empty.";
  if (photo.size > maxPhotoBytes) return "Choose a photo that is 5 MB or smaller.";
  if (photo.type && !isPhotoType(photo.type)) return "Choose a JPEG, PNG, or WebP photo.";
}

async function detectPhotoType(file: File): Promise<PhotoType | undefined> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const startsWith = (signature: number[]) => signature.every((byte, index) => header[index] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) &&
      String.fromCharCode(...header.slice(8, 12)) === "WEBP") return "image/webp";
}

function isCategory(value: FormDataEntryValue | null): value is ReportCategory {
  return typeof value === "string" && Object.hasOwn(reportCategories, value);
}

function readText(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

export async function validateReport(form: FormData) {
  const category = form.get("category");
  const description = readText(form.get("description"));
  const location = readText(form.get("location"));
  const fields: NonNullable<ReportFormState["fields"]> = {};

  if (!isCategory(category)) fields.category = "Choose an issue category.";
  if (description.length < 10 || description.length > 2000) {
    fields.description = "Enter a description between 10 and 2,000 characters.";
  }
  if (location.length < 3 || location.length > 250) {
    fields.location = "Enter an address or landmark between 3 and 250 characters.";
  }

  const uploaded = form.get("photo");
  let photo: { file: File; type: PhotoType } | undefined;
  if (uploaded instanceof File && (uploaded.name || uploaded.size)) {
    fields.photo = photoFileError(uploaded);
    if (!fields.photo) {
      const type = await detectPhotoType(uploaded);
      if (!type) {
        fields.photo = "Choose a readable JPEG, PNG, or WebP photo.";
      } else {
        photo = { file: uploaded, type };
      }
    }
  } else if (typeof uploaded === "string") {
    fields.photo = "Choose a JPEG, PNG, or WebP photo.";
  }

  if (!isCategory(category) || fields.description || fields.location || fields.photo) {
    return { ok: false, fields } as const;
  }
  return { ok: true, category, description, location, photo } as const;
}
