"use client";

import { useEffect, useRef, useCallback, useMemo } from "react";
import { saveDraft, deleteDraft, computeFileHash, type FormaDraft } from "./db";
import { autosaveStore, type AutosaveStatus } from "./autosaveStore";
import { toast } from "sonner";

export interface UseAutosaveProps {
  file: File | null;
  type: "pdf" | "word";
  bytes?: Uint8Array | null;
  marks?: any[];
  removals?: any[];
  wordContent?: string;
  wordRevision?: number;
  pageRotations?: Record<number, number>;
  currentPage?: number;
  formFields?: any[];
  pageImages?: any[];
  pageOrder?: number[];
  annotations?: any[];
  pdfLinks?: any[];
  pendingRedactions?: any[];
  zoom?: number;
  isDirty?: boolean;
  intent?: string;
  enabled?: boolean;
  isDragging?: boolean;
  onSaved?: () => void;
}

export { type AutosaveStatus } from "./autosaveStore";

function fastStringHash(str: string): string {
  let h = 0x811c9dc5;
  const len = str.length;
  // Full hash for text/HTML up to 100 KB; stride-sampled O(1) hash for giant base64 image blobs
  const step = len > 100_000 ? Math.max(1, Math.floor(len / 4096)) : 1;
  for (let i = 0; i < len; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${len}:${(h >>> 0).toString(36)}`;
}

function stableLightweightSerialize(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, v) => {
      if (typeof v === "string" && v.length > 256) {
        return `__h:${fastStringHash(v)}`;
      }
      if (v instanceof Uint8Array || v instanceof ArrayBuffer) {
        const byteLen = v instanceof Uint8Array ? v.byteLength : v.byteLength;
        return `__bin:${byteLen}`;
      }
      return v;
    }) ?? "";
  } catch {
    return String(Date.now());
  }
}

function filterGenuineImageEdits(pageImages?: any[]): any[] {
  if (!pageImages || pageImages.length === 0) return [];
  return pageImages.filter((img: any) => img && (img.isModified || img.deleted || !img.isOriginal));
}

function hasRealEdits(props: {
  marks?: any[];
  removals?: any[];
  wordContent?: string;
  pageRotations?: Record<number, number>;
  formFields?: any[];
  pageImages?: any[];
  pageOrder?: number[];
  annotations?: any[];
  isDirty?: boolean;
}): boolean {
  const genuineImageEdits = filterGenuineImageEdits(props.pageImages);
  const hasRotationChange = Object.values(props.pageRotations || {}).some(
    (rot) => ((Number(rot) || 0) % 360 + 360) % 360 !== 0
  );
  const hasPageOrderChange = (props.pageOrder || []).some((idx, i) => idx !== i);

  return Boolean(
    (props.marks && props.marks.length > 0) ||
      (props.removals && props.removals.length > 0) ||
      (props.wordContent && props.wordContent.trim().length > 0) ||
      (props.formFields && props.formFields.length > 0) ||
      genuineImageEdits.length > 0 ||
      hasPageOrderChange ||
      (props.annotations && props.annotations.length > 0) ||
      hasRotationChange ||
      props.isDirty
  );
}

function isDevTestDraggingActive(): boolean {
  if (
    typeof window !== "undefined" &&
    import.meta.env?.DEV &&
    process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true"
  ) {
    return Boolean((window as any).__isDraggingImage || (window as any).__isDragging);
  }
  return false;
}

export function useAutosave({
  file,
  type,
  bytes,
  marks = [],
  removals = [],
  wordContent,
  wordRevision = 0,
  pageRotations = {},
  currentPage = 1,
  formFields = [],
  pageImages = [],
  pageOrder = [],
  annotations = [],
  pdfLinks = [],
  pendingRedactions = [],
  zoom = 1,
  isDirty = false,
  intent = "edit",
  enabled = true,
  isDragging = false,
  onSaved
}: UseAutosaveProps) {
  const cachedBuffer = useRef<ArrayBuffer | null>(null);
  const currentDraftIdRef = useRef<string>("current_draft");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedSignatureRef = useRef<string | null>(null);
  const lastScheduledSignatureRef = useRef<string | null>(null);
  const missedSaveWhileLoadingRef = useRef<boolean>(false);
  const isSavingRef = useRef<boolean>(false);
  const resaveRequestedRef = useRef<boolean>(false);

  // Compute a deterministic, low-cost content fingerprint so unrelated parent re-renders
  // creating fresh object/array references (e.g. pageRotations, pageOrder, pageImages)
  // NEVER cancel and starve the 2-second debounce timer.
  const sourceKey = file
    ? `f:${file.name}:${file.size}:${file.lastModified}`
    : bytes
    ? `b:${bytes.byteLength}:${bytes[0] ?? 0}:${bytes[Math.floor(bytes.byteLength / 2)] ?? 0}:${bytes[bytes.byteLength - 1] ?? 0}`
    : "";

  const contentSignature = useMemo(() => {
    const sortedRotations = Object.keys(pageRotations || {})
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => `${k}:${pageRotations[Number(k)] ?? 0}`)
      .join(",");

    const genuineImages = filterGenuineImageEdits(pageImages);

    return [
      sourceKey,
      type,
      intent,
      isDirty ? "1" : "0",
      wordContent ? fastStringHash(wordContent) : "",
      String(wordRevision),
      sortedRotations,
      (pageOrder || []).join(","),
      stableLightweightSerialize(marks),
      stableLightweightSerialize(removals),
      stableLightweightSerialize(formFields),
      stableLightweightSerialize(genuineImages),
      stableLightweightSerialize(annotations),
      stableLightweightSerialize(pdfLinks),
      stableLightweightSerialize(pendingRedactions),
    ].join("|");
  }, [
    sourceKey,
    type,
    intent,
    isDirty,
    wordContent,
    wordRevision,
    pageRotations,
    pageOrder,
    marks,
    removals,
    formFields,
    pageImages,
    annotations,
    pdfLinks,
    pendingRedactions,
  ]);

  const latestPropsRef = useRef({
    file,
    type,
    bytes,
    marks,
    removals,
    wordContent,
    pageRotations,
    currentPage,
    formFields,
    pageImages,
    pageOrder,
    annotations,
    pdfLinks,
    pendingRedactions,
    zoom,
    isDirty,
    intent,
    enabled,
    isDragging,
    onSaved,
    contentSignature,
  });

  latestPropsRef.current = {
    file,
    type,
    bytes,
    marks,
    removals,
    wordContent,
    pageRotations,
    currentPage,
    formFields,
    pageImages,
    pageOrder,
    annotations,
    pdfLinks,
    pendingRedactions,
    zoom,
    isDirty,
    intent,
    enabled,
    isDragging,
    onSaved,
    contentSignature,
  };

  const performSave = useCallback(async () => {
    const latest = latestPropsRef.current;
    const fileName = latest.file?.name || "belge.pdf";
    if (!latest.enabled) return;

    if (!cachedBuffer.current) {
      // Buffer is still loading asynchronously from File — remember so we save as soon as it resolves.
      if (latest.file || latest.bytes) {
        missedSaveWhileLoadingRef.current = true;
      }
      return;
    }

    if (
      typeof window !== "undefined" &&
      import.meta.env?.DEV &&
      process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true"
    ) {
      if ((window as any).__isTestingDrag) return;
    }

    const dragging = latest.isDragging || isDevTestDraggingActive();
    if (dragging) return;

    if (!hasRealEdits(latest)) return;

    if (isSavingRef.current) {
      resaveRequestedRef.current = true;
      return;
    }

    missedSaveWhileLoadingRef.current = false;
    isSavingRef.current = true;
    const sigBeingSaved = latest.contentSignature;
    const genuineImageEdits = filterGenuineImageEdits(latest.pageImages);

    autosaveStore.setStatus("saving");
    try {
      const fileHash = await computeFileHash(cachedBuffer.current);
      const draftId = fileHash ? `draft_${fileHash}` : `draft_${fileName}`;
      const prevDraftId = currentDraftIdRef.current;
      if (prevDraftId && prevDraftId !== "current_draft" && prevDraftId !== draftId) {
        void deleteDraft(prevDraftId).catch(() => {});
      }
      currentDraftIdRef.current = draftId;

      const draft: FormaDraft = {
        id: draftId,
        name: fileName,
        type: latest.type,
        fileData: cachedBuffer.current,
        timestamp: Date.now(),
        intent: latest.intent,
        fileHash,
        marks: latest.marks,
        removals: latest.removals,
        wordContent: latest.wordContent,
        pageRotations: latest.pageRotations,
        currentPage: latest.currentPage,
        formFields: latest.formFields,
        pageImages: genuineImageEdits,
        pageOrder: latest.pageOrder,
        annotations: latest.annotations,
        pdfLinks: latest.pdfLinks,
        pendingRedactions: latest.pendingRedactions,
        zoom: latest.zoom,
        isDirty: latest.isDirty,
      };

      const success = await saveDraft(draft);
      if (success) {
        lastSavedSignatureRef.current = sigBeingSaved;
        autosaveStore.setStatus("saved", new Date());
        if (
          typeof window !== "undefined" &&
          import.meta.env?.DEV &&
          process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true"
        ) {
          (window as any).__lastAutosaveTimestamp = Date.now();
          (window as any).__autosaveWriteCount = ((window as any).__autosaveWriteCount || 0) + 1;
        }
        latest.onSaved?.();
      } else {
        autosaveStore.setStatus("error");
      }
    } catch (e: any) {
      console.error("Autosave error:", e);
      autosaveStore.setStatus("error");
      if (e?.name === "QuotaExceededError") {
        toast.warning("Tarayıcı depolama kotası aşıldı, taslak kaydedilemedi.");
      }
    } finally {
      isSavingRef.current = false;
      if (resaveRequestedRef.current) {
        resaveRequestedRef.current = false;
        const after = latestPropsRef.current;
        if (
          after.enabled &&
          !after.isDragging &&
          !isDevTestDraggingActive() &&
          after.contentSignature !== lastSavedSignatureRef.current
        ) {
          if (saveTimer.current) clearTimeout(saveTimer.current);
          lastScheduledSignatureRef.current = after.contentSignature;
          saveTimer.current = setTimeout(() => {
            saveTimer.current = null;
            void performSave();
          }, 2000);
        }
      }
    }
  }, []);

  const scheduleSave = useCallback(
    (delayMs = 2000) => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      lastScheduledSignatureRef.current = latestPropsRef.current.contentSignature;
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        void performSave();
      }, delayMs);
    },
    [performSave]
  );

  // Clean up pending timer ONLY on unmount
  useEffect(() => {
    return () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
    };
  }, []);

  // Reset saved tracking when switching to a completely different file/source
  const prevSourceKeyRef = useRef<string>(sourceKey);
  useEffect(() => {
    if (prevSourceKeyRef.current !== sourceKey) {
      prevSourceKeyRef.current = sourceKey;
      lastSavedSignatureRef.current = null;
      lastScheduledSignatureRef.current = null;
    }
  }, [sourceKey]);

  // Load arrayBuffer from file or direct bytes; if edits already exist when async read finishes, schedule save
  useEffect(() => {
    let cancelled = false;

    const triggerPendingAfterLoad = () => {
      const latest = latestPropsRef.current;
      if (!latest.enabled || latest.isDragging || isDevTestDraggingActive()) return;
      if (!hasRealEdits(latest)) return;
      if (latest.contentSignature === lastSavedSignatureRef.current) return;

      if (missedSaveWhileLoadingRef.current) {
        missedSaveWhileLoadingRef.current = false;
        void performSave();
      } else if (!saveTimer.current) {
        scheduleSave(2000);
      }
    };

    if (bytes) {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      cachedBuffer.current = copy.buffer;
      triggerPendingAfterLoad();
      return;
    }

    if (!file) {
      cachedBuffer.current = null;
      return;
    }

    file
      .arrayBuffer()
      .then((buf) => {
        if (cancelled) return;
        cachedBuffer.current = buf;
        triggerPendingAfterLoad();
      })
      .catch((err) => {
        console.warn("Could not read file for autosave:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [file, bytes, performSave, scheduleSave]);

  const hasSource = Boolean(file || bytes);

  // Schedule 2-second debounce ONLY when actual content fingerprint or lifecycle flags change
  useEffect(() => {
    if (!enabled || !hasSource) {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      return;
    }

    const dragging = isDragging || isDevTestDraggingActive();
    if (dragging) {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      return;
    }

    if (!hasRealEdits(latestPropsRef.current)) {
      return;
    }

    if (contentSignature === lastSavedSignatureRef.current) {
      return;
    }

    if (contentSignature !== lastScheduledSignatureRef.current || !saveTimer.current) {
      scheduleSave(2000);
    }
  }, [contentSignature, enabled, isDragging, hasSource, scheduleSave]);

  const clearCurrentDraft = useCallback(async () => {
    if (currentDraftIdRef.current) {
      await deleteDraft(currentDraftIdRef.current);
    }
    await deleteDraft("current_draft");
    lastSavedSignatureRef.current = null;
    lastScheduledSignatureRef.current = null;
    autosaveStore.reset();
  }, []);

  return {
    get status() {
      return autosaveStore.getSnapshot().status;
    },
    get lastSaved() {
      return autosaveStore.getSnapshot().lastSaved;
    },
    clearCurrentDraft,
    forceSave: performSave
  };
}
