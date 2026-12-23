import {
  PDFDocument,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
  PDFButton,
  rgb,
} from "pdf-lib";
import { embedUnicodeFont, safePdfDrawText } from "../../lib/pdf-unicode-font.ts";
import type { FormFieldItem, FormFieldType } from "./formTypes";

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
        if (existing instanceof PDFTextField) {
          existing.setText(toSafeStr(String(field.value ?? "")));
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
        }
        continue;
      } catch (err) {
        console.warn("Could not update existing form field:", field.name, err);
      }
    }

    // 2. Create newly designed form field
    const { height: pageHeight } = page.getSize();
    const pdfX = field.x;
    const pdfY = pageHeight - field.y - field.h;
    const baseName = toSafeStr(field.name || "field").replace(/[^\w.-]/g, "_") || "field";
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
        if (field.required) tf.enableRequired();
        if (field.readOnly) tf.enableReadOnly();
        tf.addToPage(page, {
          x: pdfX,
          y: pdfY,
          width: field.w,
          height: field.h,
          borderWidth: 1,
          borderColor: rgb(0.55, 0.58, 0.72),
        });
        tf.updateAppearances(customFont);
        existingByName.set(uniqueName, tf);
      } else if (field.type === "checkbox") {
        const cb = form.createCheckBox(uniqueName);
        if (field.value === true) cb.check();
        if (field.required) cb.enableRequired();
        if (field.readOnly) cb.enableReadOnly();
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
        dd.addToPage(page, {
          x: pdfX,
          y: pdfY,
          width: field.w,
          height: field.h,
          borderWidth: 1,
          borderColor: rgb(0.55, 0.58, 0.72),
        });
        dd.updateAppearances(customFont);
        existingByName.set(uniqueName, dd);
      } else if (field.type === "radio") {
        const rg = form.createRadioGroup(uniqueName);
        const rawOpts = field.options && field.options.length > 0 ? field.options : ["Seçenek A", "Seçenek B"];
        const opts = rawOpts.map(toSafeStr);
        for (let oIdx = 0; oIdx < opts.length; oIdx++) {
          rg.addOptionToPage(opts[oIdx], page, {
            x: pdfX,
            y: pdfY - oIdx * 22,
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
        existingByName.set(uniqueName, rg);
      } else if (field.type === "signature") {
        const btn = form.createButton(uniqueName);
        if (field.readOnly) btn.enableReadOnly();
        btn.addToPage(toSafeStr("İmza Alanı"), page, {
          x: pdfX,
          y: pdfY,
          width: field.w,
          height: field.h,
          borderWidth: 1,
          borderColor: rgb(0.38, 0.4, 0.88),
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

        let type: FormFieldType = "text";
        let value: string | boolean = "";
        let options: string[] | undefined = undefined;

        if (f instanceof PDFTextField) {
          type = f.isMultiline() ? "multiline" : "text";
          value = f.getText() || "";
        } else if (f instanceof PDFCheckBox) {
          type = "checkbox";
          value = f.isChecked() || false;
        } else if (f instanceof PDFDropdown) {
          type = "dropdown";
          options = f.getOptions() || [];
          value = f.getSelected()?.[0] || "";
        } else if (f instanceof PDFRadioGroup) {
          type = "radio";
          options = f.getOptions() || [];
          value = f.getSelected() || "";
        } else if (f instanceof PDFButton) {
          type = "signature";
        }

        extracted.push({
          id: `acro_${f.getName()}_${wIdx}`,
          page: pageIdx,
          type,
          name: f.getName(),
          value,
          options,
          required: f.isRequired(),
          readOnly: f.isReadOnly(),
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
