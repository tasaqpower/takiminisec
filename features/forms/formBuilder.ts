import {
  PDFDocument,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFString,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
  PDFButton,
  PDFSignature,
  rgb,
} from "pdf-lib";
import { embedUnicodeFont, pdfUnicodeString, safePdfDrawText } from "../../lib/pdf-unicode-font.ts";
import type { FormFieldItem, FormFieldType } from "./formTypes";

const DEFAULT_SIGNATURE_CAPTION = "İmza Alanı";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function decodePdfTextValue(obj: unknown): string {
  if (!obj) return "";
  if (obj instanceof PDFHexString || obj instanceof PDFString) {
    try {
      return obj.decodeText();
    } catch {
      return "";
    }
  }
  return "";
}

function isDateTextField(field: PDFTextField, value: string): boolean {
  if (field.isMultiline()) return false;
  const dict = field.acroField.dict;

  const customType = decodePdfTextValue(dict.get(PDFName.of("FormaFieldType"))).trim().toLowerCase();
  if (customType === "date") return true;

  const tooltip = decodePdfTextValue(dict.get(PDFName.of("TU")));
  if (tooltip && (/\[Tarih\]/i.test(tooltip) || /YYYY[-/.](?:AA|MM)[-/.](?:GG|DD)/i.test(tooltip))) {
    return true;
  }

  const aa = dict.lookupMaybe(PDFName.of("AA"), PDFDict);
  if (aa) {
    const aaText = aa.toString();
    if (aaText.includes("AFDate_")) return true;
  }

  if (value && ISO_DATE_RE.test(value.trim())) {
    return true;
  }

  return false;
}

function extractButtonCaption(field: PDFButton): string {
  const widgets = field.acroField.getWidgets();
  for (const w of widgets) {
    const mk = w.dict.lookupMaybe(PDFName.of("MK"), PDFDict);
    if (mk) {
      const ca = decodePdfTextValue(mk.get(PDFName.of("CA"))).trim();
      if (ca) return ca;
    }
  }
  return "";
}

function setButtonCaption(field: PDFButton, caption: string): void {
  const widgets = field.acroField.getWidgets();
  for (const w of widgets) {
    let mk = w.dict.lookupMaybe(PDFName.of("MK"), PDFDict);
    if (!mk) {
      mk = w.dict.context.obj({});
      w.dict.set(PDFName.of("MK"), mk);
    }
    mk.set(PDFName.of("CA"), pdfUnicodeString(caption));
  }
}

/**
 * Injects or updates AcroForm fields in a PDFDocument with full fontkit Unicode (Turkish) support.
 * Existing extracted fields (`id.startsWith("acro_")`) are updated in-place instead of duplicated!
 */
export async function embedFormFieldsInPdf(
  pdfBytes: Uint8Array,
  fields: FormFieldItem[],
  flatten = false
): Promise<Uint8Array> {
  if (fields.length === 0) {
    return pdfBytes;
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const { font: customFont, isUnicode } = await embedUnicodeFont(pdfDoc, "regular", false);
  const form = pdfDoc.getForm();
  const pages = pdfDoc.getPages();

  const existingByName = new Map<string, any>();
  try {
    for (const f of form.getFields()) {
      existingByName.set(f.getName(), f);
    }
  } catch {}

  const toSafeStr = (s: string) => safePdfDrawText(s || "", isUnicode);

  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const page = pages[field.page];
    if (!page) continue;

    // 1. Update existing AcroForm field in-place if it came from the loaded PDF
    if (field.id.startsWith("acro_") && existingByName.has(field.name)) {
      const existing = existingByName.get(field.name);
      try {
        if (existing instanceof PDFSignature) {
          // Do not overwrite cryptographic /FT /Sig widgets
          continue;
        } else if (existing instanceof PDFTextField) {
          existing.setText(toSafeStr(String(field.value ?? "")));
          if (field.type === "date") {
            existing.acroField.dict.set(PDFName.of("FormaFieldType"), PDFString.of("date"));
          }
          existing.updateAppearances(customFont);
        } else if (existing instanceof PDFCheckBox) {
          if (field.value === true) existing.check();
          else existing.uncheck();
        } else if (existing instanceof PDFDropdown) {
          const val = toSafeStr(String(field.value ?? ""));
          if (val && existing.getOptions().includes(val)) {
            existing.select(val);
          }
          existing.updateAppearances(customFont);
        } else if (existing instanceof PDFRadioGroup) {
          const val = toSafeStr(String(field.value ?? ""));
          if (val && existing.getOptions().includes(val)) {
            existing.select(val);
          }
        } else if (existing instanceof PDFButton) {
          const sigVal = typeof field.value === "string" ? field.value.trim() : "";
          const caption = toSafeStr(sigVal || DEFAULT_SIGNATURE_CAPTION);
          setButtonCaption(existing, caption);
          if (sigVal) {
            existing.acroField.dict.set(PDFName.of("FormaSigValue"), pdfUnicodeString(sigVal));
          } else {
            existing.acroField.dict.delete(PDFName.of("FormaSigValue"));
          }
          existing.updateAppearances(customFont);
        }
        continue;
      } catch (err) {
        console.warn("Could not update existing form field:", field.name, err);
      }
    }

    // 2. Create newly designed form field (preserving Unicode / Turkish letters)
    const { height: pageHeight } = page.getSize();
    const pdfX = field.x;
    const pdfY = pageHeight - field.y - field.h;
    const sanitized = (field.name || "field")
      .trim()
      .replace(/[^\p{L}\p{N}._-]/gu, "_")
      .replace(/^_+|_+$/g, "");
    const baseName = sanitized || "field";
    let uniqueName = baseName;
    if (existingByName.has(uniqueName)) {
      uniqueName = `${baseName}_${i}_${field.id.slice(0, 5)}`;
    }

    try {
      if (field.type === "text" || field.type === "multiline" || field.type === "date") {
        const tf = form.createTextField(uniqueName);
        if (typeof field.value === "string" && field.value) {
          tf.setText(toSafeStr(field.value));
        } else if (typeof field.defaultValue === "string" && field.defaultValue) {
          tf.setText(toSafeStr(field.defaultValue));
        }
        if (field.type === "multiline") tf.enableMultiline();
        if (field.type === "date") {
          tf.acroField.dict.set(PDFName.of("FormaFieldType"), PDFString.of("date"));
          tf.acroField.dict.set(
            PDFName.of("TU"),
            pdfUnicodeString(field.label ? `${field.label} [Tarih] (YYYY-AA-GG)` : "Tarih [Tarih] (YYYY-AA-GG)")
          );
        } else if (field.label || field.name) {
          tf.acroField.dict.set(PDFName.of("TU"), pdfUnicodeString(field.label || field.name));
        }
        if (field.required) tf.enableRequired();
        if (field.readOnly) tf.enableReadOnly();
        tf.addToPage(page, {
          x: pdfX,
          y: pdfY,
          width: field.w,
          height: field.h,
          borderWidth: 1,
          borderColor: rgb(0.55, 0.58, 0.72),
          font: customFont,
        });
        tf.updateAppearances(customFont);
        existingByName.set(uniqueName, tf);
      } else if (field.type === "checkbox") {
        const cb = form.createCheckBox(uniqueName);
        if (field.value === true) cb.check();
        if (field.required) cb.enableRequired();
        if (field.readOnly) cb.enableReadOnly();
        cb.acroField.dict.set(PDFName.of("TU"), pdfUnicodeString(field.label || field.name || "Onay Kutusu"));
        const side = Math.max(12, Math.min(field.w, field.h));
        cb.addToPage(page, {
          x: pdfX,
          y: pdfY,
          width: side,
          height: side,
          borderWidth: 1,
          borderColor: rgb(0.55, 0.58, 0.72),
        });
        existingByName.set(uniqueName, cb);
      } else if (field.type === "dropdown") {
        const dd = form.createDropdown(uniqueName);
        const rawOpts = field.options && field.options.length > 0 ? field.options : ["Seçenek 1", "Seçenek 2"];
        const opts = rawOpts.map(toSafeStr);
        dd.addOptions(opts);
        if (typeof field.value === "string") {
          const safeVal = toSafeStr(field.value);
          if (opts.includes(safeVal)) dd.select(safeVal);
        }
        if (field.required) dd.enableRequired();
        if (field.readOnly) dd.enableReadOnly();
        dd.acroField.dict.set(PDFName.of("TU"), pdfUnicodeString(field.label || field.name || "Seçim Listesi"));
        dd.addToPage(page, {
          x: pdfX,
          y: pdfY,
          width: field.w,
          height: field.h,
          borderWidth: 1,
          borderColor: rgb(0.55, 0.58, 0.72),
          font: customFont,
        });
        dd.updateAppearances(customFont);
        existingByName.set(uniqueName, dd);
      } else if (field.type === "radio") {
        const rg = form.createRadioGroup(uniqueName);
        const rawOpts = field.options && field.options.length > 0 ? field.options : ["Seçenek A", "Seçenek B"];
        const opts = rawOpts.map(toSafeStr);
        const topOptionY = pageHeight - field.y - 16;
        for (let oIdx = 0; oIdx < opts.length; oIdx++) {
          rg.addOptionToPage(opts[oIdx], page, {
            x: pdfX,
            y: Math.max(8, topOptionY - oIdx * 22),
            width: 14,
            height: 14,
            borderWidth: 1,
            borderColor: rgb(0.55, 0.58, 0.72),
          });
        }
        if (typeof field.value === "string") {
          const safeVal = toSafeStr(field.value);
          if (opts.includes(safeVal)) rg.select(safeVal);
        }
        if (field.required) rg.enableRequired();
        if (field.readOnly) rg.enableReadOnly();
        rg.acroField.dict.set(PDFName.of("TU"), pdfUnicodeString(field.label || field.name || "Seçenek Grubu"));
        existingByName.set(uniqueName, rg);
      } else if (field.type === "signature") {
        const btn = form.createButton(uniqueName);
        const sigVal = typeof field.value === "string" ? field.value.trim() : "";
        const caption = toSafeStr(sigVal || DEFAULT_SIGNATURE_CAPTION);
        if (field.required) btn.enableRequired();
        if (field.readOnly) btn.enableReadOnly();
        btn.acroField.dict.set(PDFName.of("FormaFieldType"), PDFString.of("signature"));
        btn.acroField.dict.set(PDFName.of("TU"), pdfUnicodeString(field.label || field.name || DEFAULT_SIGNATURE_CAPTION));
        if (sigVal) {
          btn.acroField.dict.set(PDFName.of("FormaSigValue"), pdfUnicodeString(sigVal));
        }
        btn.addToPage(caption, page, {
          x: pdfX,
          y: pdfY,
          width: field.w,
          height: field.h,
          borderWidth: 1,
          borderColor: rgb(0.38, 0.4, 0.88),
          font: customFont,
        });
        btn.updateAppearances(customFont);
        existingByName.set(uniqueName, btn);
      }
    } catch (err) {
      console.warn("Could not embed form field:", field.name, err);
    }
  }

  try {
    form.updateFieldAppearances(customFont);
  } catch {}

  if (flatten) {
    try {
      form.flatten();
    } catch (e) {
      console.warn("Failed to flatten form fields:", e);
    }
  }

  return await pdfDoc.save();
}

/**
 * Detects and extracts existing AcroForm fields from a PDF using minification-safe `instanceof` checks.
 */
export async function extractFormFieldsFromPdf(pdfBytes: Uint8Array): Promise<FormFieldItem[]> {
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const form = pdfDoc.getForm();
    const fields = form.getFields();
    if (!fields.length) return [];

    const pages = pdfDoc.getPages();
    const extracted: FormFieldItem[] = [];

    for (const f of fields) {
      const widgets = f.acroField.getWidgets();
      if (!widgets.length) continue;

      // Keep radio group as a single composite field item covering its widget bounds
      if (f instanceof PDFRadioGroup) {
        const firstWidget = widgets[0];
        const pRef = firstWidget.P();
        let pageIdx = pages.findIndex((p) => p.ref === pRef);
        if (pageIdx === -1) pageIdx = 0;
        const page = pages[pageIdx];
        const pageHeight = page ? page.getSize().height : 800;

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const wgt of widgets) {
          const r = wgt.getRectangle();
          const topY = pageHeight - r.y - r.height;
          minX = Math.min(minX, r.x);
          minY = Math.min(minY, topY);
          maxX = Math.max(maxX, r.x + r.width);
          maxY = Math.max(maxY, topY + r.height);
        }
        const opts = f.getOptions() || [];
        extracted.push({
          id: `acro_${f.getName()}_0`,
          page: pageIdx,
          type: "radio",
          name: f.getName(),
          label: decodePdfTextValue(f.acroField.dict.get(PDFName.of("TU"))) || undefined,
          value: f.getSelected() || "",
          options: opts,
          required: f.isRequired(),
          readOnly: f.isReadOnly(),
          x: Math.round(Number.isFinite(minX) ? minX : 0),
          y: Math.round(Number.isFinite(minY) ? minY : 0),
          w: Math.max(120, Math.round(maxX - minX)),
          h: Math.max(opts.length * 22, Math.round(maxY - minY)),
        });
        continue;
      }

      for (let wIdx = 0; wIdx < widgets.length; wIdx++) {
        const widget = widgets[wIdx];
        const pRef = widget.P();
        let pageIdx = pages.findIndex((p) => p.ref === pRef);
        if (pageIdx === -1) pageIdx = 0;

        const page = pages[pageIdx];
        const pageHeight = page ? page.getSize().height : 800;
        const rect = widget.getRectangle();
        const x = Math.round(rect.x);
        const y = Math.round(pageHeight - rect.y - rect.height);
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);

        // Skip zero-area invisible cryptographic signature widgets from interactive form fill
        if (f instanceof PDFSignature && (w <= 1 || h <= 1)) {
          continue;
        }

        let type: FormFieldType = "text";
        let value: string | boolean = "";
        let options: string[] | undefined = undefined;
        let readOnly = f.isReadOnly();
        const tooltip = decodePdfTextValue(f.acroField.dict.get(PDFName.of("TU"))) || undefined;

        if (f instanceof PDFSignature) {
          type = "signature";
          readOnly = true;
          const vDict = f.acroField.dict.lookupMaybe(PDFName.of("V"), PDFDict);
          const signerName = vDict ? decodePdfTextValue(vDict.get(PDFName.of("Name"))) : "";
          value = signerName ? `Dijital İmza: ${signerName}` : "Dijital İmza";
        } else if (f instanceof PDFTextField) {
          const textVal = f.getText() || "";
          value = textVal;
          if (f.isMultiline()) {
            type = "multiline";
          } else if (isDateTextField(f, textVal)) {
            type = "date";
          } else {
            type = "text";
          }
        } else if (f instanceof PDFCheckBox) {
          type = "checkbox";
          value = f.isChecked() || false;
        } else if (f instanceof PDFDropdown) {
          type = "dropdown";
          options = f.getOptions() || [];
          value = f.getSelected()?.[0] || "";
        } else if (f instanceof PDFButton) {
          type = "signature";
          const explicitVal = decodePdfTextValue(f.acroField.dict.get(PDFName.of("FormaSigValue"))).trim();
          if (explicitVal) {
            value = explicitVal;
          } else {
            const cap = extractButtonCaption(f);
            value =
              cap && cap !== DEFAULT_SIGNATURE_CAPTION && cap !== "Imza Alani"
                ? cap
                : "";
          }
        }

        extracted.push({
          id: `acro_${f.getName()}_${wIdx}`,
          page: pageIdx,
          type,
          name: f.getName(),
          label: tooltip,
          value,
          options,
          required: f.isRequired(),
          readOnly,
          x,
          y,
          w,
          h,
        });
      }
    }
    return extracted;
  } catch (err) {
    console.warn("Could not extract form fields:", err);
    return [];
  }
}
