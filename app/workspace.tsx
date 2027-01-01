"use client";
import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  Highlighter,
  Italic,
  List,
  LoaderCircle,
  MousePointer2,
  PenLine,
  Plus,
  Redo2,
  RotateCw,
  Scissors,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  Archive,
  Search,
  ScanText,
  Layers,
  ShieldCheck,
  FormInput,
  Sparkles,
  Eraser,
  Loader2,
  Stamp as StampIcon,
  Eye,
  EyeOff,
  Copy,
  Maximize2,
  Pencil,
  ImagePlus,
  Shapes,
  Lock,
  Unlock,
  ArrowUpToLine,
  ArrowDownToLine,
  Bookmark,
  Pipette,
  Printer,
  Info,
  Ruler,
  Keyboard,
  ShieldAlert,
  MessageSquare,
  Link2,
  ChevronsLeft,
  ChevronsRight,
  Upload,
  FilePlus
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { PDFDocument } from "pdf-lib";
import {
  download,
  exportPdf,
  flattenPdfPages,
  extractEmbeddedPdfFonts,
  extractPdfText,
  imagePdf,
  importWord,
  insertBlankPageIntoPdf,
  loadPdf,
  mergePdf,
  safeHtml,
  stem,
  wordDocx,
  wordPdf,
  canEncodeWinAnsi,
  type Mark,
  type PageItem
} from "@/lib/documents";
import {
  sortUnifiedLayers,
  groupRenderSlices,
  getNextZIndex,
  effectiveMarkZIndex,
  effectiveImageZIndex,
  reorderUnifiedLayer,
  getDrawBounds,
  getLineShapeBounds,
  type LayerItemType,
  type LayerReorderAction
} from "@/lib/pdf-layers";
import { editablePageText, removePdfText, removePdfImages, canRemovePdfImage, calculateSubstringGlyphMetricsSync, calculateSubstringGlyphMetrics, type EditableText, type TextRemoval, type ImageRemoval } from "@/lib/pdf-text";
import { PDF_FONTS, pdfFont, classifyPdfFontFamily, normalizePdfFontKey, isExactBundledFontMatch, resolvePreviewCssFontFamily, ensureBundledPdfFontsLoaded, type PdfFont } from "@/lib/pdf-fonts";
import { InlinePdfTextEditor } from "@/components/InlinePdfTextEditor";
import {
  sampleCanvasBackgroundColor,
  sampleCanvasPixelColor,
  computeSnapPosition,
  computeMultiAlignMarks,
  type SnapGuide,
  type MultiAlignAction
} from "@/lib/pdf-workspace-helpers";
import {
  loadCustomFonts,
  saveCustomFontFile,
  type CustomFontEntry
} from "@/lib/custom-fonts";
import {
  loadVaultAssets,
  saveVaultAsset,
  deleteVaultAsset,
  type VaultAsset
} from "@/lib/asset-vault";
import { PdfPageThumb } from "@/components/PdfPageThumb";
import { PdfDocumentPropertiesModal } from "@/components/PdfDocumentPropertiesModal";
import { PdfPasswordPromptModal } from "@/components/PdfPasswordPromptModal";
import { PdfShortcutsModal } from "@/components/PdfShortcutsModal";
import { PdfPageRulers } from "@/components/PdfPageRulers";
import { useAutosave } from "@/features/autosave/useAutosave";
import { AutosaveIndicator } from "@/features/autosave/AutosaveIndicator";
import type { FormaDraft } from "@/features/autosave/db";
import { OcrModal } from "@/features/ocr/OcrModal";
import { fitFontSizeToBox, type OcrPageResult, type OcrLine, type OcrWord } from "@/features/ocr/ocrEngine";
import { computeResizedBounds } from "@/lib/resize-geometry";
import { CompressDialog } from "@/features/compression/CompressDialog";
import { ImageOverlay } from "@/features/image-editor/ImageOverlay";
import {
  TextEditControls,
  TextAddControls,
  HighlightControls,
  DrawControls,
  SignatureControls,
  ImageControls,
  PageActionsMenu,
  WhiteoutControls,
  ShapeControls,
  MarkSelectionControls,
  MultiSelectControls,
  RedactControls,
  NoteControls,
  LinkControls,
  type ShapeKind
} from "@/features/toolbar";
import { LayersPanel } from "@/features/layers/LayersPanel";
import { AssetVaultPanel } from "@/features/vault/AssetVaultPanel";
import { ImageCropModal } from "@/features/image-editor/ImageCropModal";
import { detectImagesOnPage } from "@/features/image-editor/imageDetector";
import type { PdfImageItem, PdfDetectedImage, PdfImageEdit } from "@/features/image-editor/imageTypes";
import { FindReplaceBar } from "@/features/find-replace/FindReplaceBar";
import type { SearchMatch } from "@/features/find-replace/searchEngine";
import { PageOrganizerModal } from "@/features/page-organizer/PageOrganizerModal";
import { FormDesignerOverlay } from "@/features/forms/FormDesignerOverlay";
import { FormFieldsLayer } from "@/features/forms/FormFieldsLayer";
import { embedFormFieldsInPdf, extractFormFieldsFromPdf } from "@/features/forms/formBuilder";
import type { FormFieldItem } from "@/features/forms/formTypes";
import { SecurityDialog } from "@/features/security/SecurityDialog";
import { applyPermanentRedaction, type RedactionBox } from "@/features/security/redaction";
import { decryptPdfWithPassword } from "@/features/security/pdfEncryption";
import { ToolHubModal, type ProfessionalToolId } from "@/features/hub/ToolHubModal";
import { DocumentScannerModal } from "@/features/scanner/DocumentScannerModal";
import { PageDecorationModal } from "@/features/page-decoration/PageDecorationModal";
import { AnnotationSidePanel } from "@/features/annotations/AnnotationSidePanel";
import { writeAnnotationsToPdf, readAnnotationsFromPdf } from "@/features/annotations/annotationEngine";
import type { PdfAnnotation } from "@/features/annotations/annotationTypes";
import { PdfCompareModal } from "@/features/compare/PdfCompareModal";
import { BatchProcessingModal } from "@/features/batch/BatchProcessingModal";
import { NavigationModal } from "@/features/navigation/NavigationModal";
import { readBookmarksFromPdf, addLinksToPdf, validateLink } from "@/features/navigation/navigationEngine";
import type { PdfBookmarkItem, PdfLinkItem, LinkType } from "@/features/navigation/navigationTypes";
import { PageSizingModal } from "@/features/page-sizing/PageSizingModal";
import { AdvancedConversionModal } from "@/features/conversion/AdvancedConversionModal";
import { pdfToExcel, pdfToImagesZip } from "@/features/conversion/conversionEngine";
import { pdfToDocx } from "@/features/conversion/docxConverter";
import { DigitalSignatureModal } from "@/features/digital-signature/DigitalSignatureModal";
import { ComplianceModal } from "@/features/compliance/ComplianceModal";
import { StampGeneratorModal } from "@/features/stamp/StampGeneratorModal";
import { DocumentEnhancerModal } from "@/features/enhancer/DocumentEnhancerModal";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FormaAiCopilot } from "@/features/ai-copilot/FormaAiCopilot";
import { WatermarkRemovalModal } from "@/features/watermark-removal/WatermarkRemovalModal";

type Snapshot = {
  pages: PageItem[];
  marks: Mark[];
  removals: TextRemoval[];
  images?: PdfImageItem[];
  annotations?: PdfAnnotation[];
  formFields?: FormFieldItem[];
};
type Tool =
  | "select"
  | "text"
  | "whiteout"
  | "shape"
  | "draw"
  | "highlight"
  | "signature"
  | "redact"
  | "note"
  | "link";

const RESIZE_HANDLE_VISUAL_SIZE = 8;
const RESIZE_HANDLE_HIT_SIZE = 18;
const MAX_PDF_CANVAS_PIXELS = 16_777_216;

function computePdfCanvasScales(viewWidth: number, viewHeight: number, zoom: number) {
  const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const displayDpr = Math.min(Math.max(rawDpr, 1), 3);
  const superFactor = displayDpr < 2 ? 2 : 1;
  const area = Math.max(1, viewWidth * viewHeight);
  let targetScale = displayDpr * zoom;
  if (area * targetScale * targetScale > MAX_PDF_CANVAS_PIXELS) {
    targetScale = Math.sqrt(MAX_PDF_CANVAS_PIXELS / area);
  }
  let renderScale = targetScale * superFactor;
  if (area * renderScale * renderScale > MAX_PDF_CANVAS_PIXELS) {
    renderScale = Math.sqrt(MAX_PDF_CANVAS_PIXELS / area);
  }
  return {
    targetW: Math.max(1, Math.round(viewWidth * targetScale)),
    targetH: Math.max(1, Math.round(viewHeight * targetScale)),
    renderScale,
  };
}

let measureCanvasCtx: CanvasRenderingContext2D | null = null;
function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!measureCanvasCtx) {
    const canvas = document.createElement("canvas");
    measureCanvasCtx = canvas.getContext("2d");
  }
  return measureCanvasCtx;
}

function computePreviewScaleX(
  m: Mark,
  previewFontMap?: Map<string, string>,
  customFontCssMap?: Map<string, string>
): number {
  let effectiveScaleX =
    typeof m.scaleX === "number" && Number.isFinite(m.scaleX) && m.scaleX > 0.4 && m.scaleX < 2.2
      ? m.scaleX
      : 1;
  if (
    !m.fontOverridden &&
    !isExactBundledFontMatch(m.originalFontName, m.font) &&
    m.originalText &&
    m.originalWidth &&
    m.originalWidth > 4
  ) {
    const ctx = getMeasureContext();
    const origClean = m.originalText.trim();
    if (ctx && origClean.length >= 2) {
      const fontStyle = m.italic ? "italic " : "";
      const fontWeight = m.bold ? "bold " : "normal ";
      const customFam = m.customFontId && customFontCssMap ? customFontCssMap.get(m.customFontId) : undefined;
      const regFam = (!m.fontOverridden && m.originalFontName && previewFontMap)
        ? previewFontMap.get(normalizePdfFontKey(m.originalFontName))
        : undefined;
      const family = customFam
        ? `"${customFam}", sans-serif`
        : resolvePreviewCssFontFamily(m.font, m.originalFontName, m.fontOverridden, regFam);
      ctx.font = `${fontStyle}${fontWeight}${m.originalSize || m.size}px ${family}`;
      const measuredOrigW = ctx.measureText(origClean).width;
      if (measuredOrigW > 2) {
        const ratio = (m.originalWidth / effectiveScaleX) / measuredOrigW;
        if (Number.isFinite(ratio) && ratio > 0.75 && ratio < 1.35) {
          const clamped = Math.max(0.86, Math.min(1.16, ratio));
          if (Math.abs(clamped - 1) >= 0.015) {
            effectiveScaleX *= clamped;
          }
        }
      }
    }
  }
  return effectiveScaleX;
}

function getTextDimensions(
  m: Mark,
  previewFontMap?: Map<string, string>,
  customFontCssMap?: Map<string, string>
) {
  if (m.ocrSourceCropDataUrl && !m.ocrTextDirty && m.w && m.h) {
    return { w: m.w, h: m.h };
  }
  const lines = (m.text || "").split("\n");
  const ctx = getMeasureContext();
  const lineMult = (typeof m.lineHeight === "number" && Number.isFinite(m.lineHeight) && m.lineHeight >= 0.7 && m.lineHeight <= 4)
    ? m.lineHeight
    : 1.25;
  const letterSp = (typeof m.letterSpacing === "number" && Number.isFinite(m.letterSpacing)) ? m.letterSpacing : 0;
  const lineHeight = m.size * lineMult;
  const totalH = Math.max(Math.ceil(lines.length * lineHeight) + 4, m.size * 1.2);
  const scaleX = computePreviewScaleX(m, previewFontMap, customFontCssMap);

  if (ctx) {
    const fontStyle = m.italic ? "italic " : "";
    const fontWeight = m.bold ? "bold " : "normal ";
    const customFam = m.customFontId && customFontCssMap ? customFontCssMap.get(m.customFontId) : undefined;
    const regFam = (!m.fontOverridden && m.originalFontName && previewFontMap)
      ? previewFontMap.get(normalizePdfFontKey(m.originalFontName))
      : undefined;
    const family = customFam
      ? `"${customFam}", sans-serif`
      : resolvePreviewCssFontFamily(m.font, m.originalFontName, m.fontOverridden, regFam);
    ctx.font = `${fontStyle}${fontWeight}${m.size}px ${family}`;
    let maxW = 0;
    for (const l of lines) {
      const charCount = Array.from(l || " ").length;
      const w = ctx.measureText(l || " ").width * scaleX + Math.max(0, charCount - 1) * letterSp;
      if (w > maxW) maxW = w;
    }
    return {
      w: Math.max(20, Math.ceil(maxW + 8)),
      h: Math.ceil(totalH)
    };
  }

  const maxLen = Math.max(...lines.map(l => l.length), 1);
  const charW = (m.font === "serif" || m.font === "times" || m.font === "cambria") ? 0.50 : (m.font === "courier" ? 0.60 : 0.56);
  const textW = Math.ceil(maxLen * m.size * charW * scaleX + Math.max(0, maxLen - 1) * letterSp) + 8;
  const w = Math.max(textW, 25);
  return { w, h: Math.ceil(totalH) };
}

function renderResizeHandles(
  bx: number,
  by: number,
  bw: number,
  bh: number,
  getHandler: (corner: "nw" | "ne" | "se" | "sw") => (e: React.PointerEvent) => void
) {
  const corners: { corner: "nw" | "ne" | "se" | "sw"; x: number; y: number }[] = [
    { corner: "nw", x: bx, y: by },
    { corner: "ne", x: bx + bw, y: by },
    { corner: "se", x: bx + bw, y: by + bh },
    { corner: "sw", x: bx, y: by + bh }
  ];

  const visSize = bh < 26 ? 5.5 : RESIZE_HANDLE_VISUAL_SIZE;
  const hitSize = bh < 26 ? 12 : RESIZE_HANDLE_HIT_SIZE;
  return corners.map(({ corner, x, y }) => {
    const cursor = (corner === "nw" || corner === "se") ? "nwse-resize" : "nesw-resize";
    return (
      <g
        key={corner}
        className={`resize-handle-group ${corner}`}
        style={{ cursor }}
        onPointerDown={getHandler(corner)}
      >
        <rect
          className={`resize-handle-hit ${corner}`}
          x={x - hitSize / 2}
          y={y - hitSize / 2}
          width={hitSize}
          height={hitSize}
          fill="transparent"
          style={{ cursor, pointerEvents: "all" }}
          onPointerDown={getHandler(corner)}
        />
        <rect
          className={`resize-handle ${corner}`}
          x={x - visSize / 2}
          y={y - visSize / 2}
          width={visSize}
          height={visSize}
          rx={visSize / 2}
          fill="#ffffff"
          stroke="#6366f1"
          strokeWidth={1}
          style={{ cursor, pointerEvents: "none" }}
        />
      </g>
    );
  });
}

function splitLineIntoSegments(line: OcrLine, scaleX: number) {
  if (!line.words || line.words.length <= 1) {
    return [{ text: line.text, bbox: line.bbox }];
  }
  const segments: { text: string; bbox: { x: number; y: number; width: number; height: number } }[] = [];
  let curWords: OcrWord[] = [line.words[0]];

  for (let i = 1; i < line.words.length; i++) {
    const prev = line.words[i - 1];
    const curr = line.words[i];
    const gap = (curr.bbox.x - (prev.bbox.x + prev.bbox.width)) * scaleX;
    if (gap > 35) {
      const minX = curWords[0].bbox.x;
      const minY = Math.min(...curWords.map(w => w.bbox.y));
      const maxX = curWords[curWords.length - 1].bbox.x + curWords[curWords.length - 1].bbox.width;
      const maxY = Math.max(...curWords.map(w => w.bbox.y + w.bbox.height));
      segments.push({
        text: curWords.map(w => w.text).join(" "),
        bbox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
      });
      curWords = [curr];
    } else {
      curWords.push(curr);
    }
  }

  if (curWords.length > 0) {
    const minX = curWords[0].bbox.x;
    const minY = Math.min(...curWords.map(w => w.bbox.y));
    const maxX = curWords[curWords.length - 1].bbox.x + curWords[curWords.length - 1].bbox.width;
    const maxY = Math.max(...curWords.map(w => w.bbox.y + w.bbox.height));
    segments.push({
      text: curWords.map(w => w.text).join(" "),
      bbox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
    });
  }

  return segments;
}

function Choice({
  value,
  onChange,
  items,
  label
}: {
  value: string;
  onChange: (v: string) => void;
  items: { value: string; label: string }[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="editor-select">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(i => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function IconButton({
  label,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...props} className={`icon-button ${props.className || ""}`} aria-label={label} title={label}>
      {children}
    </button>
  );
}

function TextFields({
  value,
  onChange,
  onBlur
}: {
  value: Mark;
  onChange: (v: Partial<Mark>) => void;
  onBlur?: () => void;
}) {
  return (
    <>
      <label>
        Metin
        <textarea
          aria-label="Seçili metin"
          rows={3}
          value={value.text || ""}
          onChange={e => onChange({ text: e.target.value })}
          onBlur={onBlur}
        />
      </label>
      <label>
        Yazı tipi
        <Choice
          label="Yazı tipi"
          value={value.font || "sans"}
          onChange={v =>
            onChange({
              font: v as PdfFont,
              bold: value.bold,
              italic: value.italic
            })
          }
          items={[...PDF_FONTS]}
        />
      </label>
      <div className="text-format-row">
        <label>
          Boyut
          <input
            aria-label="Yazı boyutu"
            type="number"
            min="4"
            max="200"
            value={value.size}
            onChange={e =>
              onChange({ size: Math.max(4, Math.min(200, Number(e.target.value) || 16)) })
            }
          />
        </label>
        <IconButton
          label="Kalın yazı"
          aria-pressed={!!value.bold}
          onClick={() => onChange({ bold: !value.bold })}
        >
          <Bold size={17} />
        </IconButton>
        <IconButton
          label="İtalik yazı"
          aria-pressed={!!value.italic}
          onClick={() => onChange({ italic: !value.italic })}
        >
          <Italic size={17} />
        </IconButton>
      </div>
    </>
  );
}

export default function Workspace({
  files,
  intent,
  initialDraft,
  onClose,
  onOpen,
  onDirty
}: {
  files: File[];
  intent: string;
  initialDraft?: FormaDraft;
  onClose: () => void;
  onOpen: (s: string) => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [kind, setKind] = useState<"pdf" | "word">("pdf");
  const [name, setName] = useState(stem(files[0].name));
  const [busy, setBusy] = useState("Belgen açılıyor…");
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [exit, setExit] = useState(false);

  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showOcr, setShowOcr] = useState(intent === "ocr");
  const [showCompress, setShowCompress] = useState(intent === "compress");
  const [showPageOrganizer, setShowPageOrganizer] = useState(intent === "pages");
  const [isCleaningWatermarks, setIsCleaningWatermarks] = useState(false);
  const [showWatermarkModal, setShowWatermarkModal] = useState(intent === "watermark" || intent === "remove-watermark");
  const [showSecurity, setShowSecurity] = useState(intent === "kvkk");
  const [securityDefaultTab, setSecurityDefaultTab] = useState<"kvkk" | "metadata" | "encrypt" | "unlock">(
    intent === "unlock" ? "unlock" : intent === "encrypt" ? "encrypt" : "kvkk"
  );
  const [showStampModal, setShowStampModal] = useState(intent === "stamp");
  const [showDocProperties, setShowDocProperties] = useState(intent === "properties");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showToolHub, setShowToolHub] = useState(false);
  const [activeProfessionalTool, setActiveProfessionalTool] = useState<ProfessionalToolId | null>(
    intent === "convert"
      ? "conversion"
      : ["scanner", "decoration", "navigation", "compare", "batch", "page-sizing", "conversion", "signature", "compliance", "enhancer"].includes(intent as any)
      ? (intent as ProfessionalToolId)
      : null
  );
  const [conversionInitialTab, setConversionInitialTab] = useState<string>("pdf-to-docx");
  const [showCommentsPanel, setShowCommentsPanel] = useState(intent === "annotations");
  const [showRulers, setShowRulers] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<"pages" | "bookmarks">("pages");
  const [bookmarks, setBookmarks] = useState<PdfBookmarkItem[]>([]);
  const [pageInputVal, setPageInputVal] = useState("1");
  const [pendingEncryptedBytes, setPendingEncryptedBytes] = useState<Uint8Array | null>(null);
  const [passwordError, setPasswordError] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [modalBytes, setModalBytes] = useState<Uint8Array | null>(null);
  const [modalBytesBaked, setModalBytesBaked] = useState(false);
  const [aiCopilotOpen, setAiCopilotOpen] = useState(false);
  const [wordRevision, setWordRevision] = useState(0);
  const [wordBlockFormat, setWordBlockFormat] = useState<"p" | "h1" | "h2">("p");
  const annotationsDirtyRef = useRef(false);
  const formFieldsDirtyRef = useRef(false);
  const linksDirtyRef = useRef(false);

  // Permanent Redaction tool state
  const [pendingRedactions, setPendingRedactions] = useState<(RedactionBox & { id: string })[]>([]);
  const [redactColor, setRedactColor] = useState("#000000");
  const [redactOverlayText, setRedactOverlayText] = useState("");
  const [applyingRedactions, setApplyingRedactions] = useState(false);
  const [draftRedactBox, setDraftRedactBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Sticky Note / Comment tool state
  const [noteColor, setNoteColor] = useState("#f59e0b");
  const [noteAuthor, setNoteAuthor] = useState("Kullanıcı");
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);

  // Hyperlink tool state
  const [pdfLinks, setPdfLinks] = useState<PdfLinkItem[]>([]);
  const [linkType, setLinkType] = useState<LinkType>("external");
  const [linkTarget, setLinkTarget] = useState("https://");
  const [draftLinkBox, setDraftLinkBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Live Find & Replace highlight state
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeSearchMatchIdx, setActiveSearchMatchIdx] = useState(0);

  const [formMode, setFormMode] = useState<"none" | "design" | "fill">(intent === "forms" ? "design" : "none");
  const [formFields, setFormFields] = useState<FormFieldItem[]>([]);
  const [detectedImages, setDetectedImages] = useState<PdfDetectedImage[]>([]);
  const [imageEdits, setImageEdits] = useState<PdfImageEdit[]>([]);
  const pageImages = imageEdits;
  const setPageImages = setImageEdits;
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [pdfAnnotations, setPdfAnnotations] = useState<PdfAnnotation[]>([]);
  const pdfAnnotationsRef = useRef<PdfAnnotation[]>(pdfAnnotations);
  pdfAnnotationsRef.current = pdfAnnotations;
  const formFieldsRef = useRef<FormFieldItem[]>(formFields);
  formFieldsRef.current = formFields;
  const pdfLinksRef = useRef<PdfLinkItem[]>(pdfLinks);
  pdfLinksRef.current = pdfLinks;

  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [pdf, setPdf] = useState<any>(null);
  const [state, setState] = useState<Snapshot>({ pages: [], marks: [], removals: [] });
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);

  const [active, setActive] = useState(0);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedOriginal, setSelectedOriginal] = useState<EditableText | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginal, setEditingOriginal] = useState<EditableText | null>(null);
  const [editingOriginalDraftText, setEditingOriginalDraftText] = useState("");
  const [editingOriginalDirty, setEditingOriginalDirty] = useState(false);
  const [editingOriginalBg, setEditingOriginalBg] = useState("#ffffff");
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [dragCoords, setDragCoords] = useState<{ x: number; y: number } | null>(null);

  const [zoom, setZoom] = useState(1);
  if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
    (window as any).__setZoomForTest = (z: number) => setZoom(z);
  }
  const [color, setColor] = useState("#30294d");
  const [text, setText] = useState("Yeni metin");
  const [size, setSize] = useState(16);
  const [sig, setSig] = useState<string | null>(null);
  const [signOpen, setSignOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [format, setFormat] = useState("pdf");
  const [range, setRange] = useState("");
  const [rangeError, setRangeError] = useState("");
  const [flattenForms, setFlattenForms] = useState(false);
  const [highlightColor, setHighlightColor] = useState("#ffeb3b");
  const [highlightOpacity, setHighlightOpacity] = useState(0.35);
  const [highlightHeight, setHighlightHeight] = useState(24);
  const [drawColor, setDrawColor] = useState("#30294d");
  const [drawSize, setDrawSize] = useState(2);
  const [drawOpacity, setDrawOpacity] = useState(1);
  const [isEraser, setIsEraser] = useState(false);
  const [textAlign, setTextAlign] = useState<"left" | "center" | "right">("left");
  const [whiteoutMode, setWhiteoutMode] = useState<"auto" | "solid">("auto");
  const [whiteoutColor, setWhiteoutColor] = useState("#ffffff");
  const [whiteoutOpacity, setWhiteoutOpacity] = useState(1);
  const [whiteoutBorder, setWhiteoutBorder] = useState(false);
  const [shapeType, setShapeType] = useState<ShapeKind>("rect");
  const [shapeStrokeColor, setShapeStrokeColor] = useState("#30294d");
  const [shapeFillColor, setShapeFillColor] = useState("transparent");
  const [shapeStrokeWidth, setShapeStrokeWidth] = useState(2);
  const [shapeOpacity, setShapeOpacity] = useState(1);
  const [showLayersPanel, setShowLayersPanel] = useState(false);
  const [showVaultPanel, setShowVaultPanel] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [flattenExport, setFlattenExport] = useState(false);
  const [customFonts, setCustomFonts] = useState<CustomFontEntry[]>([]);
  const [customFontId, setCustomFontId] = useState<string | undefined>(undefined);
  const [textLineHeight, setTextLineHeight] = useState<number>(1.25);
  const [textLetterSpacing, setTextLetterSpacing] = useState<number>(0);
  const [vaultAssets, setVaultAssets] = useState<VaultAsset[]>([]);
  const [croppingImageId, setCroppingImageId] = useState<string | null>(null);
  const [eyedropperTarget, setEyedropperTarget] = useState<"selected" | "text" | "whiteout" | "shape" | "draw" | null>(null);
  const [eyedropperPreview, setEyedropperPreview] = useState<{ x: number; y: number; hex: string } | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [groupDragDelta, setGroupDragDelta] = useState<{ dx: number; dy: number } | null>(null);
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [isPanningActive, setIsPanningActive] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    targetType: "mark" | "image" | "original";
    targetId: string;
    originalItem?: EditableText;
  } | null>(null);

  const [dimensions, setDimensions] = useState({ width: 595, height: 842, baseWidth: 595, baseHeight: 842 });
  const [rendering, setRendering] = useState(false);
  if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
    (window as any).__isRendering = rendering;
  }
  const [count, setCount] = useState(0);
  const [draft, setDraft] = useState<Mark | null>(null);
  const draftRef = useRef<Mark | null>(null);
  function applyDraft(m: Mark | null) {
    draftRef.current = m;
    setDraft(m);
  }

  if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
    if ((window as any).__isTestingDrag && (window as any).__dragTestCounters) {
      (window as any).__dragTestCounters.reactRenderCount++;
      (window as any).__lastRenderReasons = (window as any).__lastRenderReasons || [];
      (window as any).__lastRenderReasons.push({
        time: Date.now(),
        state: { rendering, busy, zoom, active, selectedImageId, imageEditsCount: imageEdits.length }
      });
    }
  }

  const canvas = useRef<HTMLCanvasElement>(null);
  const bakedCanvasRef = useRef<HTMLCanvasElement>(null);
  const bakedFullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bakedRenderTask = useRef<any>(null);
  const inlineClickLocalPointRef = useRef<{ x: number; y: number } | null>(null);
  const inlineSelectAllRef = useRef(false);
  const skipToolSelectionResetRef = useRef(false);
  const bytesVersionRef = useRef(0);
  const lastBytesRef = useRef<Uint8Array | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const pageScrollRef = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const mergeInput = useRef<HTMLInputElement>(null);
  const insertImageInputRef = useRef<HTMLInputElement>(null);
  const customFontInputRef = useRef<HTMLInputElement>(null);
  const multiSelectedIdsRef = useRef<string[]>(multiSelectedIds);
  multiSelectedIdsRef.current = multiSelectedIds;
  const customFontCssMap = new Map<string, string>(customFonts.map((f) => [f.id, f.cssFamily]));
  const customFontCssMapRef = useRef<Map<string, string>>(customFontCssMap);
  customFontCssMapRef.current = customFontCssMap;
  const imageEditsRef = useRef<PdfImageEdit[]>(imageEdits);
  imageEditsRef.current = imageEdits;
  const imageDragStartRef = useRef<Snapshot | null>(null);
  const insertImageFromFileRef = useRef<(file: File, fallbackName?: string) => Promise<void>>(async () => {});
  const pasteFromInternalClipboardRef = useRef<() => void>(() => {});
  const selectedImageIdRef = useRef<string | null>(selectedImageId);
  selectedImageIdRef.current = selectedImageId;
  const clipboardItemRef = useRef<
    { type: "mark"; data: Mark } | { type: "image"; data: PdfImageItem } | null
  >(null);
  const panStateRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);
  const htmlRef = useRef("<p><br></p>");
  const selection = useRef<Range | null>(null);
  const gesture = useRef<any>(null);
  const renderTask = useRef<any>(null);
  const sessionInitialRef = useRef<Snapshot | null>(null);
  const commitTimerRef = useRef<any>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement>(null);
  const savingRef = useRef(false);

  const [textItems, setTextItems] = useState<EditableText[]>([]);
  const [ocrItemsByPage, setOcrItemsByPage] = useState<Record<number, EditableText[]>>({});
  const [allOriginalTexts, setAllOriginalTexts] = useState<EditableText[]>([]);
  const [textLoading, setTextLoading] = useState(false);
  const [font, setFont] = useState<PdfFont>("roboto");
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);

  const handleApplyOcr = useCallback(async (ocrResults: OcrPageResult[]) => {
    if (!pdf || !ocrResults.length) return;
    
    const newOcrMap: Record<number, EditableText[]> = { ...ocrItemsByPage };

    for (const res of ocrResults) {
      const pageIndex = res.pageNumber - 1;
      let baseWidth = dimensions.baseWidth;
      let baseHeight = dimensions.baseHeight;

      try {
        const page = await pdf.getPage(res.pageNumber);
        const vp = page.getViewport({ scale: 1 });
        baseWidth = vp.width;
        baseHeight = vp.height;
      } catch {}

      const scaleX = baseWidth / res.width;
      const scaleY = baseHeight / res.height;
      const pageItems: EditableText[] = [];

      res.lines.forEach((line, lineIdx) => {
        const segments = (line.segments && line.segments.length > 0)
          ? line.segments
          : splitLineIntoSegments(line, scaleX);
        
        segments.forEach((seg, segIdx) => {
          const segX = seg.bbox.x * scaleX;
          const segY = seg.bbox.y * scaleY;
          const segW = seg.bbox.width * scaleX;
          const segH = seg.bbox.height * scaleY;

          const segStyle = (seg as any).style || line.style;
          const fontCat = segStyle?.fontCategory || "sans";
          const isBold = Boolean(segStyle?.bold);
          const isItalic = Boolean(segStyle?.italic);
          const textColor = segStyle?.textColor || "#000000";
          const bgColor = (seg as any).backgroundColor || segStyle?.backgroundColor || line.style?.backgroundColor || "#ffffff";
          const cropUrl = (seg as any).cropDataUrl || segStyle?.cropDataUrl || line.style?.cropDataUrl || "";

          const fontFam = fontCat === "courier" ? "'Courier New', Courier, monospace" : fontCat === "serif" ? "Lora, Georgia, serif" : "Forma Sans, Helvetica, Arial, sans-serif";
          // Clamp skewed OCR line bbox height using word median height so tilted underlines don't inflate font size
          const wordHeights = (line.words || [])
            .map((w: any) => (w?.bbox?.height || 0) * scaleY)
            .filter((h: number) => h > 3)
            .sort((a: number, b: number) => a - b);
          const medianWordH = wordHeights.length > 0 ? wordHeights[Math.floor(wordHeights.length / 2)] : segH;
          const safeSegH = Math.min(segH, Math.max(8, medianWordH * 1.35));
          const fittedSize = Math.min(32, fitFontSizeToBox(seg.text, segW, safeSegH, fontFam, isBold));

          const quad = [
            segX, segY,
            segX + segW, segY,
            segX, segY + segH,
            segX + segW, segY + segH
          ];

          pageItems.push({
            id: `ocr-${pageIndex}-${lineIdx}-${segIdx}`,
            page: pageIndex,
            quad,
            text: seg.text,
            x: segX,
            y: segY,
            w: segW,
            h: segH,
            size: fittedSize,
            angle: 0,
            fontName: fontCat,
            fontFamily: fontCat,
            originalFontName: fontCat === "courier" ? "Courier" : fontCat === "serif" ? "Lora" : "LiberationSans",
            fontMatchQuality: "görsel eşleştirme",
            bold: isBold,
            italic: isItalic,
            color: textColor,
            isOcr: true,
            ocrSourceCropDataUrl: cropUrl,
            ocrOriginalBounds: { x: segX, y: segY, w: segW, h: segH },
            ocrTextDirty: false,
            ocrBackgroundColor: bgColor
          } as EditableText);
        });
      });

      newOcrMap[pageIndex] = pageItems;
    }

    setOcrItemsByPage(newOcrMap);
    const activePageIdx = current?.index ?? active;
    const activePageItems = newOcrMap[activePageIdx] || [];
    if (activePageItems.length > 0) {
      setTextItems(prev => [...prev.filter(p => !(p as any).isOcr), ...activePageItems]);
      setSelectedOriginal(activePageItems[0]);
    }
    setTool("select");
    setShowOcr(false);
    toast.success(`${activePageItems.length} metin bloğu sayfada düzenlemeye hazır!`);
  }, [pdf, dimensions, ocrItemsByPage, active, state.pages]);
  const [viewPdf, setViewPdf] = useState<any>(null);
  const [viewPdfBytes, setViewPdfBytes] = useState<Uint8Array | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [bakedPdfEntry, setBakedPdfEntry] = useState<{
    doc: any;
    bytesVer: number;
    pageIdx: number;
    idsKey: string;
    ids: Set<string>;
    marksMap: Map<string, Mark>;
  } | null>(null);
  const bakedPdfEntryRef = useRef(bakedPdfEntry);
  bakedPdfEntryRef.current = bakedPdfEntry;
  useEffect(() => {
    return () => {
      if (bakedPdfEntryRef.current?.doc) {
        void bakedPdfEntryRef.current.doc.loadingTask.destroy().catch(() => {});
      }
    };
  }, []);
  const [renderedBaked, setRenderedBaked] = useState<{
    pageKey: string;
    idsKey: string;
    ids: Set<string>;
    marksMap: Map<string, Mark>;
  } | null>(null);
  const [previewFontMap, setPreviewFontMap] = useState<Map<string, string>>(new Map());
  const previewFontMapRef = useRef<Map<string, string>>(new Map());
  previewFontMapRef.current = previewFontMap;
  const cleanCache = useRef(new WeakMap<TextRemoval[], { source: Uint8Array; result: Uint8Array }>());

  // Load user-uploaded custom fonts (.ttf/.otf) & Asset Vault items from IndexedDB
  useEffect(() => {
    let activeLoad = true;
    void loadCustomFonts().then((fonts) => {
      if (activeLoad) setCustomFonts(fonts);
    }).catch(() => {});
    void loadVaultAssets().then((assets) => {
      if (activeLoad) setVaultAssets(assets);
    }).catch(() => {});
    return () => {
      activeLoad = false;
    };
  }, []);

  // Register complete (non-subset) embedded PDF TrueType/OpenType fonts as live browser FontFaces.
  // Subset PDF fonts (e.g. CAAAAA+LiberationSans) frequently contain re-indexed non-Unicode cmaps
  // and broken OS/2 metrics, so bundled fonts & subsets safely use our complete static @font-face TTFs.
  useEffect(() => {
    if (!bytes || kind !== "pdf") {
      setPreviewFontMap(new Map());
      return;
    }
    void ensureBundledPdfFontsLoaded();
    let cancelled = false;
    (async () => {
      try {
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const extracted = extractEmbeddedPdfFonts(doc);
        const nextMap = new Map<string, string>();
        for (const [key, entry] of extracted.entries()) {
          if (entry.isSubset) continue;
          if (/^(?:liberationsans|notosans|tinos|carlito|caladea|cousine|roboto|couriernew)/.test(key)) continue;
          const faceName = `FormaPdf_${key}`;
          try {
            if (typeof FontFace !== "undefined" && document?.fonts) {
              const face = new FontFace(faceName, entry.bytes.slice());
              await face.load();
              if (!cancelled) {
                document.fonts.add(face);
                nextMap.set(key, faceName);
              }
            }
          } catch {}
        }
        if (!cancelled) {
          setPreviewFontMap(nextMap);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [bytes, kind]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const historyRef = useRef(history);
  historyRef.current = history;
  const futureRef = useRef(future);
  futureRef.current = future;
  const editingIdRef = useRef(editingId);
  editingIdRef.current = editingId;
  const editingOriginalRef = useRef(editingOriginal);
  editingOriginalRef.current = editingOriginal;
  const selectedOriginalRef = useRef(selectedOriginal);
  selectedOriginalRef.current = selectedOriginal;

  useEffect(() => {
    stateRef.current = state;
    if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
      (window as any).__formaEditorState = {
        state,
        active,
        dirty,
        zoom,
        formFields,
        pageImages,
        bytes
      };
    }
  }, [state, active, dirty, zoom, formFields, pageImages, bytes]);

  const autosavePageRotations = useMemo(
    () => Object.fromEntries(state.pages.map((p, i) => [i, p.rotation])),
    [state.pages]
  );
  const autosavePageImages = useMemo(
    () => imageEdits.filter(i => i.isModified || i.deleted || !i.isOriginal),
    [imageEdits]
  );
  const autosavePageOrder = useMemo(
    () => state.pages.map((p) => p.index),
    [state.pages]
  );

  const { clearCurrentDraft } = useAutosave({
    file: files[0] || null,
    type: kind,
    bytes,
    marks: state.marks,
    removals: state.removals,
    wordContent: kind === "word" ? (editor.current?.innerHTML || htmlRef.current) : undefined,
    wordRevision: kind === "word" ? wordRevision : undefined,
    pageRotations: autosavePageRotations,
    currentPage: active + 1,
    formFields,
    pageImages: autosavePageImages,
    pageOrder: autosavePageOrder,
    annotations: pdfAnnotations,
    pdfLinks,
    pendingRedactions,
    zoom,
    isDirty: dirty,
    intent,
    enabled: dirty,
    isDragging: isDraggingImage
  });

  const anyModalOpen = Boolean(
    showShortcuts ||
    showToolHub ||
    exportOpen ||
    signOpen ||
    showStampModal ||
    showPageOrganizer ||
    showCompress ||
    showSecurity ||
    showOcr ||
    showDocProperties ||
    showWatermarkModal ||
    activeProfessionalTool ||
    croppingImageId ||
    pendingEncryptedBytes ||
    aiCopilotOpen ||
    exit
  );
  const anyModalOpenRef = useRef(anyModalOpen);
  anyModalOpenRef.current = anyModalOpen;

  const fitToWidth = useCallback(() => {
    const scroller = pageScrollRef.current;
    if (!scroller || !dimensions.width) return;
    const avail = Math.max(260, scroller.clientWidth - (showRulers ? 84 : 48));
    const nextZoom = Math.max(0.4, Math.min(2.5, Math.round((avail / dimensions.width) * 20) / 20));
    setZoom(nextZoom);
  }, [dimensions.width, showRulers]);

  const fitToPage = useCallback(() => {
    const scroller = pageScrollRef.current;
    if (!scroller || !dimensions.width || !dimensions.height) return;
    const availW = Math.max(260, scroller.clientWidth - (showRulers ? 84 : 48));
    const availH = Math.max(260, scroller.clientHeight - (showRulers ? 84 : 48));
    const ratio = Math.min(availW / dimensions.width, availH / dimensions.height);
    const nextZoom = Math.max(0.4, Math.min(2.5, Math.round(ratio * 20) / 20));
    setZoom(nextZoom);
  }, [dimensions.width, dimensions.height, showRulers]);

  useEffect(() => {
    setPageInputVal(String(active + 1));
  }, [active]);

  useEffect(() => {
    const el = pageScrollRef.current;
    if (!el || kind !== "pdf") return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => Math.max(0.4, Math.min(3, Math.round((z + step) * 20) / 20)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [kind]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
      );

      // Do not leak single-key tool/navigation shortcuts when any modal/dialog is open
      const modalOpen = anyModalOpenRef.current;

      // Space-to-pan hand tool when not editing text
      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey && kind === "pdf" && !inEditable && !editingIdRef.current && !modalOpen) {
        e.preventDefault();
        setIsSpaceHeld(true);
        return;
      }

      // Backslash toggles Before / After original preview
      if (e.key === "\\" && !e.ctrlKey && !e.metaKey && !e.altKey && kind === "pdf" && !inEditable && !editingIdRef.current && !modalOpen) {
        e.preventDefault();
        setCompareOriginal((v) => !v);
        return;
      }

      // Single-key Adobe Acrobat / Figma tool & navigation shortcuts
      if (!e.ctrlKey && !e.metaKey && !e.altKey && kind === "pdf" && !inEditable && !editingIdRef.current) {
        const lower = e.key.toLowerCase();
        if (e.key === "?" && (!modalOpen || showShortcuts)) {
          e.preventDefault();
          setShowShortcuts((v) => !v);
          return;
        }
        if (modalOpen) return;
        if (e.key === "PageDown") {
          e.preventDefault();
          setActive((a) => Math.min(stateRef.current.pages.length - 1, a + 1));
          return;
        }
        if (e.key === "PageUp") {
          e.preventDefault();
          setActive((a) => Math.max(0, a - 1));
          return;
        }
        const toolMap: Record<string, Tool> = {
          v: "select",
          t: "text",
          w: "whiteout",
          r: "shape",
          h: "highlight",
          p: "draw",
          n: "note",
          x: "redact",
          l: "link",
          s: "signature",
        };
        if (toolMap[lower]) {
          e.preventDefault();
          const nextTool = toolMap[lower];
          setTool(nextTool);
          setCompareOriginal(false);
          setSelected(null);
          setSelectedOriginal(null);
          setSelectedImageId(null);
          if (nextTool === "signature" && !sig) setSignOpen(true);
          return;
        }
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (kind === "pdf" && !inEditable && !editingIdRef.current && !modalOpen && key === "a") {
        e.preventDefault();
        const curPage = stateRef.current.pages[active]?.index ?? active;
        const selectableIds = stateRef.current.marks
          .filter(
            (m) =>
              m.page === curPage &&
              !m.hidden &&
              !m.locked &&
              !m.sourceId?.startsWith("cover-") &&
              !m.id.startsWith("cover-")
          )
          .map((m) => m.id);
        if (selectableIds.length >= 2) {
          setSelected(null);
          setSelectedOriginal(null);
          setSelectedImageId(null);
          setMultiSelectedIds(selectableIds);
          toast.info(`${selectableIds.length} öğe seçildi.`);
        } else if (selectableIds.length === 1) {
          setMultiSelectedIds([]);
          setSelectedOriginal(null);
          setSelectedImageId(null);
          setSelected(selectableIds[0]);
        }
        return;
      }

      if (key === "f" && kind === "pdf") {
        e.preventDefault();
        setShowFindReplace(true);
      } else if (key === "k") {
        e.preventDefault();
        setShowToolHub((v) => !v);
      } else if (key === "s") {
        e.preventDefault();
        setExportOpen(true);
      } else if (key === "p" && kind === "pdf") {
        e.preventDefault();
        void handlePrint();
      } else if (key === "i" && kind === "pdf") {
        e.preventDefault();
        void openWithLiveBytes(() => setShowDocProperties(true));
      } else if (kind === "pdf" && !inEditable && key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (kind === "pdf" && !inEditable && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (kind === "pdf" && !inEditable && key === "c" && (selectedRef.current || selectedOriginalRef.current || selectedImageIdRef.current)) {
        const hasNativeSelection = Boolean(window.getSelection()?.toString());
        if (!hasNativeSelection) {
          e.preventDefault();
          copySelectedToClipboard();
        }
      } else if (kind === "pdf" && !inEditable && key === "d" && (multiSelectedIdsRef.current.length > 0 || selectedRef.current || selectedOriginalRef.current || selectedImageIdRef.current)) {
        e.preventDefault();
        if (multiSelectedIdsRef.current.length >= 2) duplicateMultiSelected();
        else duplicateSelected();
      } else if (kind === "pdf" && !inEditable && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        setZoom((z) => Math.min(3, Math.round((z + 0.15) * 20) / 20));
      } else if (kind === "pdf" && !inEditable && e.key === "-") {
        e.preventDefault();
        setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 20) / 20));
      } else if (kind === "pdf" && !inEditable && e.key === "0") {
        e.preventDefault();
        fitToWidth();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpaceHeld(false);
        setIsPanningActive(false);
        panStateRef.current = null;
      }
    };
    const handleBlur = () => {
      setIsSpaceHeld(false);
      setIsPanningActive(false);
      panStateRef.current = null;
    };
    window.addEventListener("keydown", handleKey);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [kind, active, showShortcuts, fitToWidth, state, history, future, pageImages, sig]);

  // Global Ctrl+V paste handler: pastes clipboard images (screenshots!) OR copied Forma marks/images across pages
  useEffect(() => {
    if (kind !== "pdf") return;
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      );
      if (inEditable || editingIdRef.current || busyRef.current) return;

      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void insertImageFromFileRef.current(file, "Pano-Görseli.png");
              return;
            }
          }
        }
      }

      if (clipboardItemRef.current) {
        e.preventDefault();
        pasteFromInternalClipboardRef.current();
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [kind]);

  // Close right-click context menu on outside click or scroll
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [contextMenu]);

  const hasPendingCanvasEdits = () => {
    const s = stateRef.current;
    return Boolean(
      s.marks.length > 0 ||
      s.removals.length > 0 ||
      imageEditsRef.current.some((i) => i.isModified || i.deleted || !i.isOriginal) ||
      annotationsDirtyRef.current ||
      formFieldsDirtyRef.current ||
      linksDirtyRef.current ||
      pdfLinksRef.current.length > 0 ||
      s.pages.some((p, idx) => p.index !== idx || p.rotation !== 0)
    );
  };

  /**
   * Maps an original page index onto ALL matching visual slots (so duplicated pages both receive notes/forms/links/redactions).
   */
  const findAllMatchingSlots = (pagesList: PageItem[], origPageIdx: number): number[] => {
    const slots: number[] = [];
    for (let sIdx = 0; sIdx < pagesList.length; sIdx++) {
      if (pagesList[sIdx].index === origPageIdx) slots.push(sIdx);
    }
    return slots;
  };

  const rotateBoxForPage = (
    box: { x: number; y: number; w: number; h: number },
    rotDeg: number,
    baseW: number,
    baseH: number
  ) => {
    const rot = ((rotDeg % 360) + 360) % 360;
    if (rot === 90) return { x: baseH - (box.y + box.h), y: box.x, w: box.h, h: box.w };
    if (rot === 180) return { x: baseW - (box.x + box.w), y: baseH - (box.y + box.h), w: box.w, h: box.h };
    if (rot === 270) return { x: box.y, y: baseW - (box.x + box.w), w: box.h, h: box.w };
    return box;
  };

  /**
   * Bakes all live canvas edits (marks, text removals, edited/inserted images, annotations,
   * form fields, hyperlinks, page reorders & rotations) into a fresh PDF byte array
   * so document-level tools (Compress, Security, Redact, Decoration, Print, etc.) NEVER lose work.
   */
  const bakeCurrentEditsIntoBytes = async (): Promise<Uint8Array | null> => {
    if (!bytes) return null;
    if (!hasPendingCanvasEdits()) return bytes;
    const s = stateRef.current;
    let out = await exportPdf(bytes, s.pages, s.marks, s.removals, imageEditsRef.current, customFonts);
    if (annotationsDirtyRef.current && pdfAnnotationsRef.current.length > 0) {
      const remappedAnnots = pdfAnnotationsRef.current.flatMap((a) =>
        findAllMatchingSlots(s.pages, a.pageIndex).map((slot, copyIdx) => ({
          ...a,
          id: copyIdx === 0 ? a.id : `${a.id}_dup_${slot}`,
          pageIndex: slot,
        }))
      );
      if (remappedAnnots.length > 0) {
        out = await writeAnnotationsToPdf(out, remappedAnnots);
      }
    }
    if (formFieldsDirtyRef.current && formFieldsRef.current.length > 0) {
      const remappedFields = formFieldsRef.current.flatMap((f) =>
        findAllMatchingSlots(s.pages, f.page).map((slot, copyIdx) => ({
          ...f,
          id: copyIdx === 0 ? f.id : `${f.id}_dup_${slot}`,
          name: copyIdx === 0 ? f.name : `${f.name}_kopya_${slot + 1}`,
          page: slot,
        }))
      );
      if (remappedFields.length > 0) {
        out = await embedFormFieldsInPdf(out, remappedFields, false);
      }
    }
    if (linksDirtyRef.current && pdfLinksRef.current.length > 0) {
      const remappedLinks = pdfLinksRef.current.flatMap((l) =>
        findAllMatchingSlots(s.pages, l.pageIndex).map((slot, copyIdx) => ({
          ...l,
          id: copyIdx === 0 ? l.id : `${l.id}_dup_${slot}`,
          pageIndex: slot,
        }))
      );
      if (remappedLinks.length > 0) {
        out = await addLinksToPdf(out, remappedLinks);
      }
    }
    return out;
  };

  const openWithLiveBytes = async (openFn: () => void) => {
    if (!bytes) {
      setModalBytesBaked(false);
      openFn();
      return;
    }
    if (!hasPendingCanvasEdits()) {
      setModalBytes(bytes);
      setModalBytesBaked(false);
      openFn();
      return;
    }
    setBusy("Düzenlemeler hazırlanıyor…");
    try {
      const baked = await bakeCurrentEditsIntoBytes();
      setModalBytes(baked || bytes);
      setModalBytesBaked(Boolean(baked && baked !== bytes));
      openFn();
    } catch {
      setModalBytes(bytes);
      setModalBytesBaked(false);
      openFn();
    } finally {
      setBusy("");
    }
  };

  const handlePrint = async () => {
    if (!bytes || kind !== "pdf") return;
    setBusy("Yazdırma için hazırlanıyor…");
    try {
      const liveBytes = (await bakeCurrentEditsIntoBytes()) || bytes;
      const blob = new Blob([liveBytes as unknown as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.src = url;
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          window.open(url, "_blank");
        }
        setTimeout(() => {
          try {
            document.body.removeChild(iframe);
            URL.revokeObjectURL(url);
          } catch {}
        }, 60_000);
      };
      document.body.appendChild(iframe);
    } catch {
      toast.error("Yazdırma başlatılamadı.");
    } finally {
      setBusy("");
    }
  };

  const handleApplyProfessionalPdf = async (newPdfBytes: Uint8Array, preservePageIndex?: number) => {
    try {
      const next = await loadPdf(newPdfBytes);
      renderTask.current?.cancel();
      setPdf((old: any) => {
        void old?.loadingTask.destroy().catch(() => {});
        return next;
      });
      setBytes(newPdfBytes);
      setModalBytes(null);
      setKind("pdf");
      const newPages = Array.from({ length: next.numPages }, (_, index) => ({
        index,
        rotation: 0
      }));
      const nextSnap: Snapshot = {
        pages: newPages,
        marks: [],
        removals: [],
        images: [],
        annotations: [],
        formFields: []
      };
      stateRef.current = nextSnap;
      setState(nextSnap);
      setHistory([]);
      historyRef.current = [];
      setFuture([]);
      futureRef.current = [];
      setOcrItemsByPage({});
      setSelected(null);
      setSelectedOriginal(null);
      setEditingId(null);
      setImageEdits([]);
      imageEditsRef.current = [];
      setDetectedImages([]);
      setSelectedImageId(null);
      cleanCanvasCache.current.clear();
      annotationsDirtyRef.current = false;
      formFieldsDirtyRef.current = false;
      linksDirtyRef.current = false;
      setModalBytesBaked(false);
      setPdfLinks([]);
      setPendingRedactions([]);
      setOpenNoteId(null);
      setActive((prev) => {
        const target = preservePageIndex !== undefined ? preservePageIndex : prev;
        return Math.max(0, Math.min(next.numPages - 1, target));
      });
      setDirty(true);
      void readBookmarksFromPdf(newPdfBytes).then((bms) => {
        if (alive.current) setBookmarks(bms);
      }).catch(() => {});
      void readAnnotationsFromPdf(newPdfBytes).then((annots) => {
        if (alive.current) setPdfAnnotations(annots);
      }).catch(() => {});
      void extractFormFieldsFromPdf(newPdfBytes).then((fields) => {
        if (alive.current) setFormFields(fields);
      }).catch(() => {});
      toast.success("Değişiklikler başarıyla uygulandı.");
    } catch (err) {
      console.error("Failed to reload PDF after applying professional tool:", err);
      setBytes(newPdfBytes);
      setModalBytes(null);
      setState((prev) => ({
        ...prev,
        marks: [],
        removals: [],
      }));
      setDirty(true);
      toast.success("Değişiklikler uygulandı.");
    }
  };

  const handleApplyRedactions = async () => {
    if (!bytes || pendingRedactions.length === 0) return;
    setApplyingRedactions(true);
    setBusy("Kalıcı sansür uygulanıyor (alttaki metin ve linkler temizleniyor)…");
    try {
      const liveBytes = (await bakeCurrentEditsIntoBytes()) || bytes;
      const curPages = stateRef.current.pages;
      const baseW = dimensions.baseWidth || 595;
      const baseH = dimensions.baseHeight || 842;
      const mappedBoxes: RedactionBox[] = pendingRedactions.flatMap((r) => {
        const rw = r.w ?? r.width ?? 0;
        const rh = r.h ?? r.height ?? 0;
        return findAllMatchingSlots(curPages, r.page).map((slot) => {
          const userRot = curPages[slot]?.rotation || 0;
          const rotBox = rotateBoxForPage({ x: r.x, y: r.y, w: rw, h: rh }, userRot, baseW, baseH);
          return { ...r, ...rotBox, page: slot };
        });
      });
      if (mappedBoxes.length === 0) {
        toast.error("Sansürlenecek geçerli alan bulunamadı.");
        return;
      }
      const redacted = await applyPermanentRedaction(liveBytes, mappedBoxes);
      await handleApplyProfessionalPdf(redacted, active);
      setPendingRedactions([]);
      setTool("select");
      toast.success(`${mappedBoxes.length} alan kalıcı olarak sansürlendi — alttaki metin ve bağlantılar tamamen silindi.`);
    } catch (err: any) {
      toast.error("Kalıcı sansür başarısız: " + (err?.message || ""));
    } finally {
      setApplyingRedactions(false);
      setBusy("");
    }
  };

  const handleInsertBlankPage = async () => {
    if (!bytes) return;
    setBusy("Boş sayfa ekleniyor…");
    try {
      const liveBytes = (await bakeCurrentEditsIntoBytes()) || bytes;
      const insertAt = Math.min(stateRef.current.pages.length, active + 1);
      const updated = await insertBlankPageIntoPdf(liveBytes, insertAt);
      await handleApplyProfessionalPdf(updated.bytes, updated.insertedPageIndex);
      toast.success(`Sayfa ${updated.insertedPageIndex + 1} olarak yeni boş sayfa eklendi.`);
    } catch (err: any) {
      toast.error("Boş sayfa eklenemedi: " + (err?.message || ""));
    } finally {
      setBusy("");
    }
  };

  const handleRotatePageAt = (slotIdx: number) => {
    change({
      ...stateRef.current,
      pages: stateRef.current.pages.map((p, idx) =>
        idx === slotIdx ? { ...p, rotation: (p.rotation + 90) % 360 } : p
      )
    });
  };

  const handleDuplicatePageAt = (slotIdx: number) => {
    const curPages = stateRef.current.pages;
    const target = curPages[slotIdx];
    if (!target) return;
    const nextPages = [
      ...curPages.slice(0, slotIdx + 1),
      { ...target },
      ...curPages.slice(slotIdx + 1)
    ];
    change({ ...stateRef.current, pages: nextPages });
    setActive(slotIdx + 1);
    toast.success(`Sayfa ${slotIdx + 1} çoğaltıldı.`);
  };

  const handleDeletePageAt = (slotIdx: number) => {
    const curPages = stateRef.current.pages;
    if (curPages.length <= 1) {
      toast.error("Belgede en az bir sayfa kalmalı.");
      return;
    }
    const nextPages = curPages.filter((_, idx) => idx !== slotIdx);
    change({ ...stateRef.current, pages: nextPages });
    setActive((a) => Math.max(0, Math.min(nextPages.length - 1, a >= slotIdx && a > 0 ? a - 1 : a)));
    setSelected(null);
    setSelectedOriginal(null);
    toast.success("Sayfa silindi.");
  };

  const handleReorderPageDrop = (fromSlot: number, toSlot: number) => {
    const curPages = [...stateRef.current.pages];
    if (fromSlot < 0 || fromSlot >= curPages.length || toSlot < 0 || toSlot >= curPages.length || fromSlot === toSlot) {
      return;
    }
    const [moved] = curPages.splice(fromSlot, 1);
    curPages.splice(toSlot, 0, moved);
    change({ ...stateRef.current, pages: curPages });
    setActive(toSlot);
    toast.success(`Sayfa ${fromSlot + 1} → ${toSlot + 1} konumuna taşındı.`);
  };

  const handleAddQuickNoteOnPage = () => {
    if (!current) return;
    const baseW = dimensions.baseWidth || dimensions.width || 595;
    const baseH = dimensions.baseHeight || dimensions.height || 842;
    const existingCount = pdfAnnotationsRef.current.filter((a) => a.pageIndex === current.index).length;
    const x = Math.min(baseW - 40, 54 + (existingCount % 5) * 32);
    const yTop = Math.min(baseH - 40, 72 + Math.floor(existingCount / 5) * 36);
    const pdfMinY = Math.max(8, baseH - yTop - 20);
    const newNote: PdfAnnotation = {
      id: `note_${crypto.randomUUID()}`,
      pageIndex: current.index,
      type: "text",
      rect: [x, pdfMinY, x + 20, pdfMinY + 20],
      author: noteAuthor.trim() || "Kullanıcı",
      date: new Date().toISOString(),
      color: noteColor,
      opacity: 0.95,
      contents: "",
      resolved: false,
    };
    setPdfAnnotations((prev) => [...prev, newNote]);
    annotationsDirtyRef.current = true;
    setOpenNoteId(newNote.id);
    setDirty(true);
  };

  const handleOneClickWatermarkRemoval = async () => {
    if (!bytes) {
      toast.error("Lütfen önce bir PDF belgesi açın.");
      return;
    }
    setShowWatermarkModal(true);
  };

  // Auto-run 1-click watermark cleaner if opened with intent: "watermark"
  const autoCleanWatermarkDone = useRef(false);
  useEffect(() => {
    if ((intent === "watermark" || intent === "remove-watermark") && bytes && !autoCleanWatermarkDone.current) {
      autoCleanWatermarkDone.current = true;
      void handleOneClickWatermarkRemoval();
    }
  }, [intent, bytes]);

  // Route sidebar/hub tool clicks from Home (app/page.tsx) to the open workspace with live PDF bytes
  useEffect(() => {
    const onOpenTool = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tool?: ProfessionalToolId; tab?: string }>).detail;
      if (!detail?.tool) return;
      if (detail.tab) setConversionInitialTab(detail.tab);
      void openWithLiveBytes(() => setActiveProfessionalTool(detail.tool!));
    };
    window.addEventListener("forma:open-workspace-tool", onOpenTool);
    return () => window.removeEventListener("forma:open-workspace-tool", onOpenTool);
  }, [bytes, state, customFonts]);

  // Detect and maintain images across pages (always in base 0-deg coordinates; ImageOverlay handles rotation)
  useEffect(() => {
    if (!pdf || kind !== "pdf") return;
    let mounted = true;
    const pageIdx = state.pages[active]?.index ?? active;
    pdf.getPage(pageIdx + 1).then((p: any) => {
      return detectImagesOnPage(p, pageIdx, 0);
    }).then((imgs: PdfImageItem[]) => {
      if (mounted) {
        setDetectedImages((prev) => {
          const existingThisPage = prev.filter((img) => img.page === pageIdx);
          if (existingThisPage.length > 0) return prev;
          const others = prev.filter((img) => img.page !== pageIdx);
          return [...others, ...(imgs as PdfDetectedImage[])];
        });
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, [pdf, active, kind, state.pages]);

  // Clean up object URLs only on unmount (never mid-session when pageImages updates)
  const pageImagesCleanupRef = useRef<PdfImageEdit[]>(pageImages);
  pageImagesCleanupRef.current = pageImages;
  useEffect(() => {
    return () => {
      pageImagesCleanupRef.current.forEach(img => {
        if (img.previewUrl?.startsWith("blob:")) {
          try { URL.revokeObjectURL(img.previewUrl); } catch {}
        }
      });
    };
  }, []);

  // Extract active pages' original text for document-wide find & replace (from viewPdf so surgical edits stay live!)
  const activePageIndexListKey = state.pages.map(p => p.index).join(",");
  useEffect(() => {
    const activeDoc = viewPdf || pdf;
    const activeBytes = viewPdfBytes || bytes || undefined;
    if (!activeDoc || kind !== "pdf") {
      setAllOriginalTexts([]);
      return;
    }
    let stopped = false;
    const activeOrigSet = new Set(stateRef.current.pages.map(p => p.index));
    (async () => {
      const all: EditableText[] = [];
      for (let i = 0; i < activeDoc.numPages; i++) {
        if (stopped) return;
        if (!activeOrigSet.has(i)) continue;
        try {
          const page = await activeDoc.getPage(i + 1);
          const items = await editablePageText(page, activeBytes);
          const ocrItems = ocrItemsByPage[i] || [];
          all.push(...items, ...ocrItems);
        } catch {
          const ocrItems = ocrItemsByPage[i] || [];
          all.push(...ocrItems);
        }
      }
      if (!stopped) setAllOriginalTexts(all);
    })();
    return () => {
      stopped = true;
    };
  }, [viewPdf, pdf, viewPdfBytes, bytes, kind, ocrItemsByPage, activePageIndexListKey]);

  const current = state.pages[active];
  const currentMark = state.marks.find(m => m.id === selected);
  const activeMark = draft && draft.id === selected ? draft : currentMark;

  const hydrated = useRef(false);
  const pdfRef = useRef<any>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    onDirty?.(dirty);
    return () => onDirty?.(false);
  }, [dirty, onDirty]);

  useEffect(() => {
    pdfRef.current = pdf;
  }, [pdf]);

  useEffect(() => {
    return () => {
      void pdfRef.current?.loadingTask.destroy().catch(() => {});
    };
  }, []);

  // Caret placement & preventScroll focus are handled cleanly inside <InlinePdfTextEditor />.

  useEffect(() => {
    const ctx = (document as any).modelContext;
    if (!ctx?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (spec: any) => {
      try {
        Promise.resolve(ctx.registerTool(spec, { signal: lifecycle.signal })).catch(() => {});
      } catch {}
    };
    register({
      name: "read_document_status",
      description: "Read the open document type, page count, current page, and unsaved-change status. Does not expose document contents.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true },
      execute: () => ({
        type: kind,
        pages: state.pages.length,
        currentPage: active + 1,
        annotations: state.marks.length,
        unsaved: dirty,
        busy: !!busy
      })
    });
    register({
      name: "add_pdf_text",
      description: "Add a visible text annotation to the currently selected PDF page. Does not download the file.",
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 300 },
          x: { type: "number", minimum: 0 },
          y: { type: "number", minimum: 0 }
        },
        required: ["text", "x", "y"],
        additionalProperties: false
      },
      annotations: { readOnlyHint: false },
      execute: async (input: any) => {
        if (kind !== "pdf" || !current || busy) throw Error("No PDF is ready.");
        if (
          typeof input?.text !== "string" ||
          !input.text.trim() ||
          input.text.length > 300 ||
          !Number.isFinite(input.x) ||
          !Number.isFinite(input.y) ||
          input.x < 0 ||
          input.y < 0 ||
          input.x > dimensions.baseWidth ||
          input.y > dimensions.baseHeight
        )
          throw Error("Invalid text or page position.");
        const mark = { ...newMark("text", input.x, input.y), text: input.text };
        addMark(mark);
        await new Promise(requestAnimationFrame);
        return { added: true, page: active + 1, id: mark.id };
      }
    });
    return () => lifecycle.abort();
  }, [kind, state, active, dirty, busy, dimensions]);

  function change(next: Snapshot) {
    const snapCurrent: Snapshot = {
      ...stateRef.current,
      images: imageEditsRef.current
    };
    setHistory(h => {
      const nextH = [...h.slice(-39), snapCurrent];
      historyRef.current = nextH;
      return nextH;
    });
    setFuture([]);
    futureRef.current = [];
    stateRef.current = next;
    setState(next);
    setDirty(true);
  }

  function commitSession(initialSnapshot: Snapshot, nextState: Snapshot) {
    const marksChanged = JSON.stringify(initialSnapshot.marks) !== JSON.stringify(nextState.marks);
    const removalsChanged = JSON.stringify(initialSnapshot.removals) !== JSON.stringify(nextState.removals);
    stateRef.current = nextState;
    if (!marksChanged && !removalsChanged) {
      setState(nextState);
      return;
    }
    setHistory(h => {
      const nextH = [...h.slice(-39), initialSnapshot];
      historyRef.current = nextH;
      return nextH;
    });
    setFuture([]);
    futureRef.current = [];
    setState(nextState);
    setDirty(true);
  }

  function undo() {
    if (!historyRef.current.length) return;
    finishInlineEdit();
    const curHistory = historyRef.current;
    if (!curHistory.length) return;
    setSelectedOriginal(null);
    const currentSnap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
    setFuture(f => {
      const nextF = [currentSnap, ...f];
      futureRef.current = nextF;
      return nextF;
    });
    const next = curHistory[curHistory.length - 1];
    stateRef.current = next;
    setState(next);
    if (next.images) {
      imageEditsRef.current = next.images;
      setPageImages(next.images);
    }
    const trimmedHistory = curHistory.slice(0, -1);
    historyRef.current = trimmedHistory;
    setHistory(trimmedHistory);
    setActive(a => Math.min(a, Math.max(0, next.pages.length - 1)));
    setSelected(null);
    setDirty(true);
  }

  function redo() {
    if (!futureRef.current.length) return;
    finishInlineEdit();
    const curFuture = futureRef.current;
    if (!curFuture.length) return;
    setSelectedOriginal(null);
    const currentSnap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
    setHistory(h => {
      const nextH = [...h.slice(-39), currentSnap];
      historyRef.current = nextH;
      return nextH;
    });
    const next = curFuture[0];
    stateRef.current = next;
    setState(next);
    if (next.images) {
      imageEditsRef.current = next.images;
      setPageImages(next.images);
    }
    setActive(a => Math.min(a, Math.max(0, next.pages.length - 1)));
    const nextFuture = curFuture.slice(1);
    futureRef.current = nextFuture;
    setFuture(nextFuture);
    setSelected(null);
    setDirty(true);
  }

  async function installPdf(data: Uint8Array) {
    const next = await loadPdf(data);
    if (!alive.current) {
      await next.loadingTask.destroy();
      return;
    }
    setPdf((old: any) => {
      void old?.loadingTask.destroy().catch(() => {});
      return next;
    });
    setBytes(data);
    setModalBytes(null);
    setPendingEncryptedBytes(null);
    setPasswordError("");
    const restoredMarks = initialDraft?.marks || [];
    const restoredRemovals = initialDraft?.removals || [];
    const initialPages = initialDraft?.pageOrder?.length
      ? initialDraft.pageOrder.map((idx, slotIdx) => ({
          index: idx,
          rotation: initialDraft?.pageRotations?.[slotIdx] ?? initialDraft?.pageRotations?.[idx] ?? 0
        }))
      : Array.from({ length: next.numPages }, (_, index) => ({
          index,
          rotation: initialDraft?.pageRotations?.[index] ?? 0
        }));
    setState({ pages: initialPages, marks: restoredMarks, removals: restoredRemovals });
    setHistory([]);
    setFuture([]);
    setActive(initialDraft?.currentPage ? Math.max(0, initialDraft.currentPage - 1) : 0);
    setSelected(null);
    setSelectedOriginal(null);
    setEditingId(null);
    setKind("pdf");
    if (initialDraft?.formFields?.length) {
      setFormFields(initialDraft.formFields);
    } else {
      void extractFormFieldsFromPdf(data).then((fields) => {
        if (alive.current && fields.length) {
          setFormFields(fields);
          toast.info(`Bu PDF'de ${fields.length} adet doldurulabilir form alanı algılandı — üst çubuktan Formlar'ı açabilirsiniz.`);
        }
      }).catch(() => {});
    }
    setDetectedImages([]);
    setSelectedImageId(null);
    cleanCanvasCache.current.clear();
    annotationsDirtyRef.current = Boolean(initialDraft?.annotations?.length);
    formFieldsDirtyRef.current = Boolean(initialDraft?.formFields?.length);
    linksDirtyRef.current = Boolean((initialDraft as any)?.pdfLinks?.length);
    setPdfLinks((initialDraft as any)?.pdfLinks || []);
    setPendingRedactions((initialDraft as any)?.pendingRedactions || []);
    setOpenNoteId(null);
    if (initialDraft?.imageEdits?.length || initialDraft?.pageImages?.length) {
      const draftImgs = (initialDraft.imageEdits || initialDraft.pageImages || []).filter(
        (img: any) => img.isModified || img.deleted || !img.isOriginal
      );
      setImageEdits(draftImgs);
    } else {
      setImageEdits([]);
    }
    if (initialDraft?.annotations?.length) {
      setPdfAnnotations(initialDraft.annotations);
    } else {
      void readAnnotationsFromPdf(data).then((annots) => {
        if (alive.current && annots.length) setPdfAnnotations(annots);
      }).catch(() => {});
    }
    void readBookmarksFromPdf(data).then((bms) => {
      if (alive.current) setBookmarks(bms);
    }).catch(() => {});
    if (initialDraft?.zoom) {
      setZoom(initialDraft.zoom);
    }
    const hasRestoredPageMutation = Boolean(
      initialDraft?.pageOrder?.some((idx, slotIdx) => idx !== slotIdx) ||
      (initialDraft?.pageRotations && Object.values(initialDraft.pageRotations).some((r) => r && r % 360 !== 0))
    );
    if (
      restoredMarks.length ||
      restoredRemovals.length ||
      initialDraft?.formFields?.length ||
      initialDraft?.pageImages?.length ||
      initialDraft?.imageEdits?.length ||
      initialDraft?.annotations?.length ||
      hasRestoredPageMutation
    ) {
      setDirty(true);
    }
  }

  const handleUnlockEncryptedPdf = async (password: string) => {
    if (!pendingEncryptedBytes) return;
    setPasswordLoading(true);
    setPasswordError("");
    try {
      const unlocked = await decryptPdfWithPassword(pendingEncryptedBytes, password);
      await installPdf(unlocked);
      toast.success("PDF kilidi açıldı — belge düzenlemeye hazır!");
    } catch (err: any) {
      setPasswordError(err?.message || "Parola hatalı veya PDF çözülemedi. Lütfen tekrar deneyin.");
    } finally {
      setPasswordLoading(false);
    }
  };

  useEffect(() => {
    let stopped = false;
    async function start() {
      let loadedPdfData: Uint8Array | null = null;
      try {
        const first = files[0];
        if (/\.(docx|txt)$/i.test(first.name)) {
          let html = await importWord(first);
          if (stopped) return;
          if (initialDraft?.wordContent) {
            html = initialDraft.wordContent;
            setDirty(true);
          }
          htmlRef.current = html;
          setKind("word");
          setCount(html.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length);
          setFormat(intent === "convert" ? "pdf" : "docx");
        } else {
          const data = /\.(png|jpe?g)$/i.test(first.name)
            ? await imagePdf(files)
            : files.length > 1
            ? await mergePdf(files)
            : new Uint8Array(await first.arrayBuffer());
          loadedPdfData = data;
          if (stopped) return;
          await installPdf(data);
          if (intent === "sign") setSignOpen(true);
          if (intent === "stamp") setShowStampModal(true);
          if (intent === "kvkk") setShowSecurity(true);
          if (intent === "forms") setFormMode("design");
          if (intent === "annotations") setShowCommentsPanel(true);
          if (intent === "properties") setShowDocProperties(true);
          if (intent === "convert" || intent === "conversion") setActiveProfessionalTool("conversion");
          else if (["scanner", "decoration", "navigation", "compare", "batch", "page-sizing", "signature", "compliance", "enhancer"].includes(intent)) {
            setActiveProfessionalTool(intent as ProfessionalToolId);
          }
        }
      } catch (e) {
        if (!stopped) {
          if (/encrypt|password/i.test(String(e)) && loadedPdfData) {
            setPendingEncryptedBytes(loadedPdfData);
            setPasswordError("");
            setError("");
          } else {
            setError(
              /encrypt|password/i.test(String(e))
                ? "Bu PDF şifreli. Kilidi açmak için parolasını girin."
                : "Bu dosya açılamadı. Dosyanın geçerli ve bozulmamış bir PDF veya DOCX olduğundan emin ol."
            );
          }
        }
      } finally {
        if (!stopped) setBusy("");
      }
    }
    void start();
    return () => {
      stopped = true;
    };
  }, [files, intent]);

  useEffect(() => {
    if (kind === "word" && !busy && editor.current && !hydrated.current) {
      editor.current.innerHTML = htmlRef.current;
      hydrated.current = true;
    }
  }, [kind, busy]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  useEffect(() => {
    return () => {
      renderTask.current?.cancel();
    };
  }, []);

  const displayPdf = compareOriginal ? pdf : viewPdf;

  useEffect(() => {
    if (!displayPdf || !current || !canvas.current || kind !== "pdf") return;
    let cancelled = false;
    const prevTask = renderTask.current;
    if (prevTask) {
      try {
        prevTask.cancel();
      } catch {}
    }
    setRendering(true);
    if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
      if ((window as any).__dragTestCounters) {
        (window as any).__dragTestCounters.canvasRenderCount++;
      }
    }
    void (async () => {
      try {
        if (prevTask) {
          try {
            await prevTask.promise;
          } catch {}
        }
        if (cancelled) return;
        const page = await displayPdf.getPage(current.index + 1);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const view = page.getViewport({ scale: 1, rotation: (page.rotate + current.rotation) % 360 });
        setDimensions({ width: view.width, height: view.height, baseWidth: base.width, baseHeight: base.height });
        const c = canvas.current;
        if (!c || cancelled) return;
        const { targetW, targetH, renderScale } = computePdfCanvasScales(view.width, view.height, zoom);
        const viewport = page.getViewport({
          scale: renderScale,
          rotation: (page.rotate + current.rotation) % 360
        });
        // Offscreen-first supersampled rendering: avoids white flash, flickering, and CSS 2x->1x crossbar drop
        const offscreen = document.createElement("canvas");
        offscreen.width = Math.max(1, Math.round(viewport.width));
        offscreen.height = Math.max(1, Math.round(viewport.height));
        const offCtx = offscreen.getContext("2d");
        if (!offCtx || cancelled) return;

        const task = page.render({ canvasContext: offCtx, canvas: offscreen, viewport });
        renderTask.current = task;
        await task.promise;
        if (cancelled) return;

        if (c.width !== targetW || c.height !== targetH) {
          c.width = targetW;
          c.height = targetH;
        }
        const visibleCtx = c.getContext("2d");
        if (visibleCtx) {
          visibleCtx.clearRect(0, 0, targetW, targetH);
          visibleCtx.imageSmoothingEnabled = true;
          visibleCtx.imageSmoothingQuality = "high";
          visibleCtx.drawImage(offscreen, 0, 0, targetW, targetH);
        }
        if (!cancelled) setRendering(false);
      } catch (e) {
        if (!cancelled && !/RenderingCancelled|cancelled/i.test(String(e))) {
          toast.error("Sayfa görüntülenemedi.");
          setRendering(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      renderTask.current?.cancel();
    };
  }, [displayPdf, current?.index, current?.rotation, zoom, kind, busy]);

  useEffect(() => {
    if (skipToolSelectionResetRef.current) {
      skipToolSelectionResetRef.current = false;
      return;
    }
    finishInlineEdit();
    setSelected(null);
    setSelectedOriginal(null);
    setMultiSelectedIds([]);
    setEyedropperTarget(null);
    setEyedropperPreview(null);
  }, [active, tool]);

  useEffect(() => {
    let stopped = false;
    const activeDoc = viewPdf || pdf;
    const activeBytes = viewPdfBytes || bytes || undefined;
    const currentOcr = ocrItemsByPage[current?.index ?? -1] || [];
    if (currentOcr.length > 0) {
      setTextItems(currentOcr);
    } else if (!activeDoc) {
      setTextItems([]);
    }
    if (!activeDoc || !current) return;
    setTextLoading(true);
    void activeDoc
      .getPage(current.index + 1)
      .then((p: any) => editablePageText(p, activeBytes))
      .then((items: EditableText[]) => {
        if (!stopped) {
          const ocrItems = ocrItemsByPage[current.index] || [];
          if (items.length === 0 && ocrItems.length > 0) {
            setTextItems(ocrItems);
          } else if (items.length > 0 && ocrItems.length > 0) {
            const existingIds = new Set(ocrItems.map(o => o.id));
            setTextItems([...items.filter(i => !existingIds.has(i.id)), ...ocrItems]);
          } else {
            setTextItems(items);
          }
        }
      })
      .catch(() => {
        if (!stopped) {
          const ocrItems = ocrItemsByPage[current.index] || [];
          if (ocrItems.length > 0) {
            setTextItems(ocrItems);
          } else {
            toast.error("Bu sayfanın metni okunamadı.");
          }
        }
      })
      .finally(() => {
        if (!stopped) setTextLoading(false);
      });
    return () => {
      stopped = true;
    };
  }, [viewPdf, pdf, viewPdfBytes, bytes, current?.index, ocrItemsByPage]);

  const modifiedImagesKey = pageImages
    .filter(
      img =>
        img.page === (current?.index ?? active) &&
        img.isOriginal &&
        Boolean(img.originalBounds) &&
        (img.deleted || img.isModified)
    )
    .map(i => `${i.id}-${i.deleted}-${i.isModified}-${i.x}-${i.y}`)
    .join(",");

  useEffect(() => {
    let stopped = false;
    let owned: Awaited<ReturnType<typeof loadPdf>> | null = null;
    if (!bytes || !pdf) {
      setViewPdf(null);
      setViewPdfBytes(null);
      return;
    }
    void (async () => {
      setPreviewError("");
      setRendering(true);
      try {
        const targetPageIdx = current?.index ?? active;
        const imageRemovals: ImageRemoval[] = pageImages
          .filter(
            img =>
              img.page === targetPageIdx &&
              img.isOriginal &&
              img.originalBounds &&
              (img.isModified || img.deleted)
          )
          .map(img => ({
            page: img.page,
            bounds: img.originalBounds,
            imageId: img.id,
            objectRef: img.objectRef,
            imageIndex: img.imageIndex,
            pixelWidth: img.pixelWidth,
            pixelHeight: img.pixelHeight,
            matrix: img.matrix
          }));

        if (!state.removals.length && !imageRemovals.length) {
          setViewPdf(pdf);
          setViewPdfBytes(bytes);
          setRendering(false);
          return;
        }
        let clean = bytes;
        if (state.removals.length) {
          const cached = cleanCache.current.get(state.removals);
          clean = cached?.source === bytes ? cached.result : await removePdfText(bytes, state.removals);
          cleanCache.current.set(state.removals, { source: bytes, result: clean });
        }
        if (imageRemovals.length) {
          clean = await removePdfImages(clean, imageRemovals);
        }
        const next = await loadPdf(clean);
        if (stopped) {
          await next.loadingTask.destroy();
          return;
        }
        owned = next;
        setViewPdfBytes(clean);
        setViewPdf(next);
      } catch (e) {
        if (!stopped) {
          const msg = (e as Error)?.message || "Metin önizlemesi güncellenemedi.";
          console.error("Preview text removal failed:", e);
          setPreviewError(msg);
          toast.error(msg);
          setRendering(false);
        }
      }
    })();
    return () => {
      stopped = true;
      renderTask.current?.cancel();
      if (owned) void owned.loadingTask.destroy().catch(() => {});
    };
  }, [bytes, pdf, state.removals, active, modifiedImagesKey]);

  const cleanCanvasCache = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const cleanRemovalsSig = state.removals
    .map(r => `${r.id}:${r.quad.map(n => Math.round(n)).join(",")}`)
    .join("|");

  // Pre-render clean canvases for detected images on the current page during idle time
  useEffect(() => {
    if (!bytes || !pdf || !canvas.current || kind !== "pdf") return;
    let cancelled = false;

    const targetPageIdx = current?.index ?? active;
    const rot = current?.rotation || 0;
    const pageDetected = detectedImages.filter(d => d.page === targetPageIdx && d.isMovable !== false);
    if (pageDetected.length === 0) return;

    const cacheKeyFor = (detId: string) =>
      `${bytesVersionRef.current}:${targetPageIdx}:${rot}:${zoom}:${cleanRemovalsSig}:${modifiedImagesKey}:${detId}`;

    const preRender = async () => {
      for (const det of pageDetected) {
        if (cancelled) break;
        const cKey = cacheKeyFor(det.id);
        if (cleanCanvasCache.current.has(cKey)) continue;
        try {
          let cleanSrc = bytes;
          if (state.removals.length) {
            const cachedText = cleanCache.current.get(state.removals);
            cleanSrc = cachedText?.source === bytes ? cachedText.result : await removePdfText(bytes, state.removals);
          }
          const existingRemovals = imageEditsRef.current
            .filter(e => e.page === targetPageIdx && e.isOriginal && (e.isModified || e.deleted) && e.originalBounds)
            .map(e => ({
              page: e.page,
              bounds: e.originalBounds!,
              imageId: e.id,
              objectRef: e.objectRef,
              imageIndex: e.imageIndex,
              pixelWidth: e.pixelWidth,
              pixelHeight: e.pixelHeight,
              matrix: e.matrix
            }));
          const removal: ImageRemoval = {
            page: det.page,
            bounds: det.originalBounds,
            imageId: det.id,
            objectRef: det.objectRef,
            imageIndex: det.imageIndex,
            pixelWidth: det.pixelWidth,
            pixelHeight: det.pixelHeight,
            matrix: det.matrix
          };
          const cleanBytes = await removePdfImages(cleanSrc, [...existingRemovals, removal]);
          if (cancelled) break;
          const cleanDoc = await loadPdf(cleanBytes);
          const p = await cleanDoc.getPage(targetPageIdx + 1);
          const c = canvas.current;
          if (!c || cancelled) {
            void cleanDoc.loadingTask.destroy().catch(() => {});
            break;
          }
          const off = document.createElement("canvas");
          off.width = c.width;
          off.height = c.height;
          const offCtx = off.getContext("2d");
          if (!offCtx) {
            void cleanDoc.loadingTask.destroy().catch(() => {});
            continue;
          }
          const viewport = p.getViewport({
            scale: Math.min(window.devicePixelRatio || 1, 2) * zoom,
            rotation: (p.rotate + rot) % 360
          });
          const task = p.render({ canvasContext: offCtx, canvas: off, viewport });
          await task.promise;
          void cleanDoc.loadingTask.destroy().catch(() => {});
          if (!cancelled) {
            if (cleanCanvasCache.current.size > 16) {
              const firstKey = cleanCanvasCache.current.keys().next().value;
              if (firstKey) cleanCanvasCache.current.delete(firstKey);
            }
            cleanCanvasCache.current.set(cKey, off);
          }
        } catch {}
      }
    };

    const timer = setTimeout(preRender, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bytes, pdf, active, kind, zoom, detectedImages, current?.index, current?.rotation, cleanRemovalsSig, modifiedImagesKey, state.removals]);

  // Function to prepare and apply clean background atomically
  const handleRequestEdit = useCallback(async (detImg: PdfDetectedImage) => {
    if (!bytes || !pdf || !canvas.current || kind !== "pdf") return;
    if (detImg.isMovable === false) {
      toast.error("Bu görsel korumalı PDF yapısı nedeniyle taşınamaz.");
      return;
    }

    const existing = imageEdits.find(e => e.id === detImg.id);
    if (existing) {
      setSelectedImageId(detImg.id);
      return;
    }

    const c = canvas.current;
    if (!c) return;

    // Check if we have an offscreen canvas ready in cache matching exact page/rotation/zoom/edits state
    const targetPageIdxForCache = current?.index ?? active;
    const cKey = `${bytesVersionRef.current}:${targetPageIdxForCache}:${current?.rotation || 0}:${zoom}:${cleanRemovalsSig}:${modifiedImagesKey}:${detImg.id}`;
    const cachedOffscreen = cleanCanvasCache.current.get(cKey);
    if (cachedOffscreen && cachedOffscreen.width === c.width && cachedOffscreen.height === c.height) {
      requestAnimationFrame(() => {
        const visibleCtx = c.getContext("2d");
        if (visibleCtx) {
          visibleCtx.drawImage(cachedOffscreen, 0, 0);
        }
        const newEdit: PdfImageEdit = {
          ...detImg,
          dataUrl: detImg.dataUrl || "",
          format: detImg.format || "png",
          opacity: detImg.opacity ?? 1,
          isOriginal: true,
          isModified: false,
          deleted: false,
          // Keep original PDF images at base layer 0 (above cover patches at -1000, below marks)
          // so live preview matches exportPdf() 1:1 until the user explicitly brings the image forward.
          zIndex: 0
        };
        setImageEdits(prev => {
          const next = [...prev.filter(e => e.id !== detImg.id), newEdit];
          imageEditsRef.current = next;
          return next;
        });
        setSelectedImageId(detImg.id);
      });
      return;
    }

    const removal: ImageRemoval = {
      page: detImg.page,
      bounds: detImg.originalBounds,
      imageId: detImg.id,
      objectRef: detImg.objectRef,
      imageIndex: detImg.imageIndex,
      pixelWidth: detImg.pixelWidth,
      pixelHeight: detImg.pixelHeight,
      matrix: detImg.matrix
    };

    const canRemove = await canRemovePdfImage(bytes, removal);
    if (!canRemove) {
      setDetectedImages(prev => prev.map(item => item.id === detImg.id ? { ...item, isMovable: false } : item));
      toast.error("Bu görsel korumalı PDF yapısı nedeniyle taşınamaz.");
      return;
    }

    try {
      let clean = bytes;
      if (state.removals.length) {
        const cached = cleanCache.current.get(state.removals);
        clean = cached?.source === bytes ? cached.result : await removePdfText(bytes, state.removals);
      }
      const targetPageIdx = current?.index ?? active;
      const existingRemovals = imageEdits
        .filter(e => e.page === targetPageIdx && e.isOriginal && (e.isModified || e.deleted) && e.originalBounds)
        .map(e => ({
          page: e.page,
          bounds: e.originalBounds!,
          imageId: e.id,
          objectRef: e.objectRef,
          imageIndex: e.imageIndex,
          pixelWidth: e.pixelWidth,
          pixelHeight: e.pixelHeight,
          matrix: e.matrix
        }));

      const allRemovals = [...existingRemovals, removal];
      const cleanBytes = await removePdfImages(clean, allRemovals);

      const cleanDoc = await loadPdf(cleanBytes);
      const page = await cleanDoc.getPage(targetPageIdx + 1);

      const offscreen = document.createElement("canvas");
      offscreen.width = c.width;
      offscreen.height = c.height;
      const offCtx = offscreen.getContext("2d");
      if (!offCtx) {
        void cleanDoc.loadingTask.destroy().catch(() => {});
        return;
      }

      const viewport = page.getViewport({
        scale: Math.min(window.devicePixelRatio || 1, 2) * zoom,
        rotation: (page.rotate + (current?.rotation || 0)) % 360
      });

      const task = page.render({ canvasContext: offCtx, canvas: offscreen, viewport });
      await task.promise;
      void cleanDoc.loadingTask.destroy().catch(() => {});

      requestAnimationFrame(() => {
        const visibleCtx = c.getContext("2d");
        if (visibleCtx) {
          visibleCtx.drawImage(offscreen, 0, 0);
        }
        const newEdit: PdfImageEdit = {
          ...detImg,
          dataUrl: detImg.dataUrl || "",
          format: detImg.format || "png",
          opacity: detImg.opacity ?? 1,
          isOriginal: true,
          isModified: false,
          deleted: false,
          // Keep original PDF images at base layer 0 to match exportPdf() 1:1 until explicitly reordered.
          zIndex: 0
        };
        setImageEdits(prev => {
          const next = [...prev.filter(e => e.id !== detImg.id), newEdit];
          imageEditsRef.current = next;
          return next;
        });
        setSelectedImageId(detImg.id);
      });
    } catch (err) {
      console.warn("Could not prepare atomic clean background:", err);
    }
  }, [bytes, pdf, kind, state.removals, imageEdits, active, zoom, current]);

  function createPaperTexturePatch(
    width: number,
    height: number,
    baseColorHex: string,
    noiseVariance: number = 4
  ): string {
    if (typeof document === "undefined" || !document.createElement) return "";
    try {
      const canvas = document.createElement("canvas");
      const scale = 2;
      const w = Math.max(8, Math.round(width * scale));
      const h = Math.max(8, Math.round(height * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return "";

      const hex = baseColorHex.replace("#", "");
      const r = parseInt(hex.slice(0, 2), 16) || 248;
      const g = parseInt(hex.slice(2, 4), 16) || 246;
      const b = parseInt(hex.slice(4, 6), 16) || 240;

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, 0, w, h);

      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      let seed = (w * 31 + h * 17) & 0xffff;
      function rnd() {
        seed = (seed * 9301 + 49297) % 233280;
        return (seed / 233280) - 0.5;
      }

      for (let i = 0; i < data.length; i += 4) {
        const n = rnd() * noiseVariance * 2;
        data[i] = Math.min(255, Math.max(0, r + n));
        data[i + 1] = Math.min(255, Math.max(0, g + n));
        data[i + 2] = Math.min(255, Math.max(0, b + n));
        // Fully opaque alpha channel to prevent underlying raster ink or scanner artifacts from bleeding through
        data[i + 3] = 255;
      }

      ctx.putImageData(imgData, 0, 0);
      return canvas.toDataURL("image/png");
    } catch {
      return "";
    }
  }

  function convertOriginalToMark(item: EditableText, updates: Partial<Mark>, isSession = false): Mark {
    const isOcr = Boolean((item as any).isOcr || item.id.startsWith("ocr-"));
    const origBounds = item.ocrOriginalBounds || { x: item.x, y: item.y, w: item.w, h: item.h };
    const fontVal: PdfFont = classifyPdfFontFamily(item.originalFontName || item.fontName || item.fontFamily);

    // Whole item is targeted unless surgical substring edit qualifies below
    let removalQuad = item.quad;
    let removalId = item.id;
    let originalTextSlice = item.text;
    let originalWidthSlice = item.originalWidth ?? item.w;

    const origNameLower = (item.originalFontName || item.fontName || "").toLowerCase();
    const hasNativeUnicodeFont = Boolean(
      origNameLower.includes("liberation") ||
      origNameLower.includes("notosans") ||
      origNameLower.includes("noto sans") ||
      origNameLower.includes("tinos") ||
      origNameLower.includes("carlito") ||
      origNameLower.includes("caladea") ||
      origNameLower.includes("cousine") ||
      origNameLower.includes("roboto") ||
      origNameLower.includes("lora") ||
      origNameLower.includes("couriernew") ||
      (item.originalFontName && previewFontMapRef.current.has(normalizePdfFontKey(item.originalFontName)))
    );
    const isUnicodeApprox = updates.text !== undefined && !canEncodeWinAnsi(updates.text) && !hasNativeUnicodeFont;
    const fontQuality = isOcr ? "görsel eşleştirme" : (isUnicodeApprox ? "yaklaşık eşleşme" : "aynı font korundu");
    const isItemBold = Boolean(
      item.bold ||
      (typeof item.fontWeight === "number" && item.fontWeight >= 600) ||
      (typeof item.fontWeight === "string" && /bold|700|800|900/i.test(item.fontWeight)) ||
      /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(item.originalFontName || "") ||
      /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(item.fontName || "")
    );
    const isItemItalic = Boolean(
      item.italic ||
      /italic|oblique|slanted|(?:-|,)it\b/i.test(item.originalFontName || "") ||
      /italic|oblique|slanted|(?:-|,)it\b/i.test(item.fontName || "")
    );

    const rawTargetText = updates.text !== undefined ? updates.text : item.text;

    let isSurgical = false;
    let surgicalMarkX = item.x;
    let surgicalMarkY = item.y;
    let surgicalMarkW = item.w;
    let surgicalMarkText = rawTargetText;
    let surgicalFontSize = Math.round(item.size * 100) / 100;
    let surgicalScaleX = item.scaleX ?? 1;
    let surgicalFont: PdfFont = fontVal;
    let surgicalBold = isItemBold;
    let surgicalItalic = isItemItalic;
    let surgicalColor = item.color || "#000000";
    let surgicalOriginalFontName = item.originalFontName || item.fontName;

    if (!isOcr && updates.text !== undefined && updates.text !== item.text) {
      let prefixLen = 0;
      while (
        prefixLen < item.text.length &&
        prefixLen < rawTargetText.length &&
        item.text[prefixLen] === rawTargetText[prefixLen]
      ) {
        prefixLen++;
      }

      let suffixLen = 0;
      while (
        suffixLen < (item.text.length - prefixLen) &&
        suffixLen < (rawTargetText.length - prefixLen) &&
        item.text[item.text.length - 1 - suffixLen] === rawTargetText[rawTargetText.length - 1 - suffixLen]
      ) {
        suffixLen++;
      }

      // Snap to token/word boundary so whole words/tokens (like dates) are replaced together
      while (prefixLen > 0 && item.text[prefixLen - 1] !== ' ' && item.text[prefixLen - 1] !== '\t') {
        prefixLen--;
      }
      while (suffixLen > 0 && item.text[item.text.length - suffixLen] !== ' ' && item.text[item.text.length - suffixLen] !== '\t') {
        suffixLen--;
      }

      const matchStart = prefixLen;
      const matchLength = item.text.length - prefixLen - suffixLen;
      const replacement = rawTargetText.slice(prefixLen, rawTargetText.length - suffixLen);

      if ((prefixLen > 0 || suffixLen > 0) && matchLength > 0) {
        const metrics = calculateSubstringGlyphMetricsSync(item, matchStart, matchLength, replacement);
        let surgicalStart = matchStart;
        let surgicalLen = matchLength;
        let surgicalRep = replacement;
        let activeMetrics = metrics;
        let useSurgical = suffixLen === 0;

        if (!useSurgical) {
          let estNewW = (replacement.length / Math.max(1, matchLength)) * metrics.width;
          if (typeof document !== "undefined" && typeof document.createElement === "function") {
            try {
              const mc = document.createElement("canvas").getContext("2d");
              if (mc) {
                const regFam = metrics.originalFontName
                  ? previewFontMapRef.current.get(normalizePdfFontKey(metrics.originalFontName))
                  : undefined;
                const fam = resolvePreviewCssFontFamily(metrics.fontFamily, metrics.originalFontName, false, regFam);
                mc.font = `${metrics.isItalic ? "italic " : ""}${metrics.isBold ? "bold " : ""}${metrics.fontSize}px ${fam}`;
                estNewW = (mc.measureText(replacement).width * (metrics.scaleX || 1)) || estNewW;
              }
            } catch {}
          }
          // Middle-of-line in-place surgical edit is ONLY visually seamless when the replacement
          // matches the original width closely (±3pt, e.g. 1500 -> 2750 or 11.09.2026 -> 22.12.2026).
          // When shorter OR longer (e.g. "Emirhan Mumcu" -> "Arda Turan"), reflow the suffix so
          // there is NEVER an ugly empty gap or text collision!
          if (Math.abs(estNewW - metrics.width) <= 3.0) {
            useSurgical = true;
          } else if (prefixLen > 0) {
            // Reflow from matchStart to end-of-line when the remaining tail shares uniform style,
            // preserving the untouched prefix in the original PDF stream!
            const tailChars = item.charBoxes && item.charBoxes.length >= item.text.length
              ? item.charBoxes.slice(matchStart).filter(c => c.char && c.char.trim().length > 0)
              : [];
            const tailUniform = tailChars.length === 0 || tailChars.every(
              c => c.isBold === tailChars[0].isBold && c.isItalic === tailChars[0].isItalic
            );
            if (tailUniform) {
              surgicalLen = item.text.length - matchStart;
              surgicalRep = rawTargetText.slice(matchStart);
              activeMetrics = calculateSubstringGlyphMetricsSync(item, surgicalStart, surgicalLen, surgicalRep);
              useSurgical = true;
            }
          }
        }

        if (useSurgical) {
          // If the user deleted trailing words leaving an empty surgical replacement, step back to
          // include the last remaining word (or full line) so we never create a ghost empty "" mark!
          if (!surgicalRep.trim() && surgicalStart > 0) {
            const trimmedPrefix = item.text.slice(0, surgicalStart).trimEnd();
            const prevSpace = trimmedPrefix.lastIndexOf(" ");
            const backStart = prevSpace >= 0 ? prevSpace + 1 : 0;
            surgicalStart = backStart;
            surgicalLen = item.text.length - backStart;
            surgicalRep = rawTargetText.slice(backStart).trimEnd();
            activeMetrics = calculateSubstringGlyphMetricsSync(item, surgicalStart, surgicalLen, surgicalRep);
          }
          if (surgicalRep.trim()) {
            removalQuad = activeMetrics.targetQuad;
            removalId = `${item.id}-sub-${surgicalStart}-${surgicalLen}-${Date.now().toString(36)}`;
            originalTextSlice = item.text.slice(surgicalStart, surgicalStart + surgicalLen);
            originalWidthSlice = activeMetrics.width;
            surgicalMarkX = activeMetrics.startX;
            surgicalMarkY = activeMetrics.startY;
            surgicalMarkW = activeMetrics.width;
            surgicalMarkText = surgicalRep;
            surgicalFontSize = Math.round(activeMetrics.fontSize * 100) / 100;
            surgicalScaleX = activeMetrics.scaleX ?? (item.scaleX ?? 1);
            surgicalFont = activeMetrics.fontFamily;
            surgicalBold = activeMetrics.isBold;
            surgicalItalic = activeMetrics.isItalic;
            surgicalColor = activeMetrics.color;
            surgicalOriginalFontName = activeMetrics.originalFontName;
            isSurgical = true;
          }
        }
      }
    }

    // Detect preserved label prefix in OCR items (e.g. "Name: ", "Adı: ", "Tarih: ")
    let preservedPrefix = "";
    let effectiveTargetText = rawTargetText;
    let prefixWidth = 0;

    if (isOcr) {
      const labelMatch = item.text.match(/^([A-Za-zÇĞİÖŞÜçğıöşü0-9_\-\.]+\s*:\s*)/);
      if (labelMatch) {
        const cand = labelMatch[1];
        if (rawTargetText.startsWith(cand)) {
          preservedPrefix = cand;
          effectiveTargetText = rawTargetText.slice(cand.length);
        } else if (!rawTargetText.includes(":") && rawTargetText !== item.text) {
          preservedPrefix = cand;
          effectiveTargetText = rawTargetText;
        }
      } else {
        let cLen = 0;
        while (cLen < item.text.length && cLen < rawTargetText.length && item.text[cLen] === rawTargetText[cLen]) {
          cLen++;
        }
        if (cLen > 0 && (item.text[cLen - 1] === " " || item.text[cLen] === " ")) {
          const cand = item.text.slice(0, cLen);
          if (cand.trim().length > 0 && cand.length < item.text.length) {
            preservedPrefix = cand;
            effectiveTargetText = rawTargetText.slice(cLen);
          }
        }
      }

      if (preservedPrefix) {
        if (typeof document !== "undefined" && typeof document.createElement === "function") {
          try {
            const mCanvas = document.createElement("canvas");
            const mCtx = mCanvas.getContext("2d");
            if (mCtx) {
              const fontFam = item.fontFamily === "courier" ? "'Courier New', Courier, monospace" : item.fontFamily === "serif" ? "Lora, Georgia, serif" : "Forma Sans, Helvetica, Arial, sans-serif";
              mCtx.font = `${isItemBold ? "bold " : ""}${item.size}px ${fontFam}`;
              prefixWidth = mCtx.measureText(preservedPrefix).width;
            }
          } catch {}
        }
        if (!prefixWidth && item.text.length > 0) {
          prefixWidth = (preservedPrefix.length / item.text.length) * item.w;
        }
      }
    }

    const markX = isSurgical ? surgicalMarkX : (isOcr && preservedPrefix ? (item.x + prefixWidth) : item.x);
    const markW = isSurgical ? surgicalMarkW : (isOcr && preservedPrefix ? Math.max(10, item.w - prefixWidth) : Math.max(10, item.w));
    const markText = isSurgical ? surgicalMarkText : (isOcr && preservedPrefix ? effectiveTargetText : rawTargetText);
    const markY = isSurgical ? surgicalMarkY : (isOcr ? (origBounds.y + origBounds.h - item.size) : item.y);
    const markSize = isSurgical ? surgicalFontSize : (updates.size ?? (Math.round(item.size * 100) / 100));
    const markScaleX = isSurgical ? surgicalScaleX : (item.scaleX ?? 1);
    const markFont = isSurgical ? surgicalFont : (updates.font ?? fontVal);
    const markBold = isSurgical ? surgicalBold : (updates.bold ?? isItemBold);
    const markItalic = isSurgical ? surgicalItalic : (updates.italic ?? isItemItalic);
    const markColor = isSurgical ? surgicalColor : (updates.color ?? item.color ?? "#000000");
    const markOrigFontName = isSurgical ? surgicalOriginalFontName : (item.originalFontName || item.fontName);

    const removals = state.removals.some(r => r.id === removalId)
      ? state.removals.map(r => r.id === removalId ? { ...r, quad: removalQuad } : r)
      : [...state.removals, { id: removalId, page: item.page, quad: removalQuad }];

    const existing = isSurgical ? undefined : state.marks.find(m => m.sourceId === item.id);
    const isTextDirty = Boolean(
      updates.ocrTextDirty ||
      (updates.text !== undefined && updates.text !== item.text) ||
      existing?.ocrTextDirty
    );

    const sampledTransientBg = item.ocrBackgroundColor || sampleCanvasBackgroundColor(
      canvas.current,
      { x: markX, y: markY, w: Math.max(10, markW), h: Math.max(10, item.h || markSize * 1.25) },
      dimensions,
      current?.rotation || 0,
      "#ffffff"
    );

    const baseMark: Mark = existing
      ? {
          ...existing,
          ...updates,
          x: updates.x ?? existing.x ?? markX,
          y: updates.y ?? existing.y ?? markY,
          w: updates.w ?? existing.w ?? markW,
          size: updates.size ?? existing.size ?? markSize,
          scaleX: existing.scaleX ?? markScaleX,
          originalWidth: existing.originalWidth ?? originalWidthSlice,
          originalX: existing.originalX ?? markX,
          originalY: existing.originalY ?? markY,
          originalSize: existing.originalSize ?? markSize,
          bold: updates.bold ?? existing.bold ?? markBold,
          italic: updates.italic ?? existing.italic ?? markItalic,
          font: updates.font ?? existing.font ?? markFont,
          color: updates.color ?? existing.color ?? markColor,
          originalFontName: existing.originalFontName || markOrigFontName,
          fontOverridden: existing.fontOverridden || Boolean(updates.font),
          fontMatchQuality: fontQuality,
          ocrTextDirty: isTextDirty,
          originalText: (existing as any).originalText || originalTextSlice,
          text: markText
        }
      : {
          id: crypto.randomUUID(),
          page: item.page,
          kind: "text",
          y: updates.y ?? markY,
          h: item.h,
          size: markSize,
          scaleX: markScaleX,
          originalWidth: originalWidthSlice,
          originalX: markX,
          originalY: markY,
          originalSize: markSize,
          color: markColor,
          font: markFont,
          bold: markBold,
          italic: markItalic,
          angle: item.angle,
          sourceId: removalId,
          bg: undefined,
          ocrSourceCropDataUrl: item.ocrSourceCropDataUrl,
          ocrOriginalBounds: origBounds,
          ocrTextDirty: isTextDirty,
          ocrBackgroundColor: isOcr ? (item.ocrBackgroundColor || "#f8f6f0") : sampledTransientBg,
          originalFontName: markOrigFontName,
          fontOverridden: Boolean(updates.font),
          fontMatchQuality: fontQuality,
          originalText: originalTextSlice,
          zIndex: getNextZIndex(state.marks, imageEditsRef.current, item.page),
          ...updates,
          x: updates.x ?? markX,
          w: updates.w ?? markW,
          text: markText
        };

    let nextMarks = [
      ...state.marks.filter(m => m.id !== baseMark.id && m.sourceId !== removalId && m.id !== `cover-${item.id}` && m.sourceId !== `cover-${item.id}`),
      baseMark
    ];
    if (isOcr) {
      const coverId = `cover-${item.id}`;
      const sampledCover = sampleCanvasBackgroundColor(
        canvas.current,
        origBounds,
        dimensions,
        current?.rotation || 0,
        item.ocrBackgroundColor || "#f8f6f0"
      );
      const coverColor = item.ocrBackgroundColor && item.ocrBackgroundColor !== "#ffffff"
        ? item.ocrBackgroundColor
        : sampledCover;
      // Ensure all ascenders, descenders, and scanner anti-aliasing pixels are fully enveloped
      const padTop = Math.max(4, Math.round(origBounds.h * 0.35));
      const padBottom = Math.max(5, Math.round(origBounds.h * 0.50));
      const padX = Math.max(4, Math.round(origBounds.w * 0.02));

      // If preservedPrefix is present, leave label's original pixels untouched!
      // Only clear the pixels of the old name:
      const covX = preservedPrefix ? (origBounds.x + prefixWidth) : (origBounds.x - padX);
      const covW = preservedPrefix
        ? Math.max(10, (origBounds.w - prefixWidth) + padX)
        : (origBounds.w + padX * 2);
      const covY = origBounds.y - padTop;
      const covH = origBounds.h + padTop + padBottom;

      const patchDataUrl = createPaperTexturePatch(covW, covH, coverColor, 4);
      const coverMark: Mark = {
        id: coverId,
        page: item.page,
        kind: "highlight",
        x: covX,
        y: covY,
        w: covW,
        h: covH,
        color: coverColor,
        size: 1,
        opacity: 1,
        zIndex: -1000,
        sourceId: item.id,
        image: patchDataUrl || undefined
      };
      nextMarks = [coverMark, ...nextMarks];
    }
    const nextState = { ...state, removals, marks: nextMarks };

    if (isSession) {
      if (!sessionInitialRef.current) sessionInitialRef.current = state;
      setState(nextState);
      setDirty(true);
    } else {
      change(nextState);
    }
    setSelectedOriginal(null);
    setSelected(baseMark.id);
    return baseMark;
  }

  function computeLocalBasePointFromClient(clientX?: number, clientY?: number): { x: number; y: number } | null {
    if (clientX == null || clientY == null || !surface.current || !Number.isFinite(zoom) || zoom <= 0) return null;
    const rect = surface.current.getBoundingClientRect();
    const vx = (clientX - rect.left) / zoom;
    const vy = (clientY - rect.top) / zoom;
    const rot = (((current?.rotation || 0) % 360) + 360) % 360;
    if (rot === 90) return { x: vy, y: dimensions.baseHeight - vx };
    if (rot === 180) return { x: dimensions.baseWidth - vx, y: dimensions.baseHeight - vy };
    if (rot === 270) return { x: dimensions.baseWidth - vy, y: vx };
    return { x: vx, y: vy };
  }

  function startInlineEditOriginal(item: EditableText, clientX?: number, clientY?: number) {
    inlineClickLocalPointRef.current = computeLocalBasePointFromClient(clientX, clientY);
    const sampledBg = item.ocrBackgroundColor || sampleCanvasBackgroundColor(
      canvas.current,
      {
        x: item.x,
        y: item.y,
        w: Math.max(12, item.w || (item.text?.length || 1) * item.size * 0.58),
        h: Math.max(12, item.h || item.size * 1.25)
      },
      dimensions,
      current?.rotation || 0,
      "#ffffff"
    );
    setEditingOriginalBg(sampledBg);
    editingOriginalRef.current = item;
    editingIdRef.current = `inline-orig-${item.id}`;
    selectedOriginalRef.current = item;
    setEditingOriginal(item);
    setEditingOriginalDraftText(item.text);
    setEditingOriginalDirty(false);
    setSelectedOriginal(item);
    setSelected(null);
    setEditingId(`inline-orig-${item.id}`);
  }

  function tryParagraphReflow(item: EditableText, rawTargetText: string): Mark | null {
    const isOcr = Boolean((item as any).isOcr || item.id.startsWith("ocr-"));
    if (isOcr || Math.abs(item.angle || 0) > 1 || rawTargetText.includes("\n")) return null;
    if (!item.text.includes(" ") || !rawTargetText.trim()) return null;

    const normKey = (name?: string) => normalizePdfFontKey(name || "").replace(/(regular|roman)$/, "");
    const itemKey = normKey(item.originalFontName || item.fontName);
    const fontVal: PdfFont = classifyPdfFontFamily(item.originalFontName || item.fontName || item.fontFamily);
    const isBold = Boolean(
      item.bold ||
      (typeof item.fontWeight === "number" && item.fontWeight >= 600) ||
      (typeof item.fontWeight === "string" && /bold|700|800|900/i.test(item.fontWeight)) ||
      /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(item.originalFontName || "") ||
      /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(item.fontName || "")
    );
    const isItalic = Boolean(
      item.italic ||
      /italic|oblique|slanted|(?:-|,)it\b/i.test(item.originalFontName || "") ||
      /italic|oblique|slanted|(?:-|,)it\b/i.test(item.fontName || "")
    );
    const effScaleX = Number.isFinite(item.scaleX) && (item.scaleX as number) > 0.4 && (item.scaleX as number) < 2.2
      ? (item.scaleX as number)
      : 1;
    const regFam = item.originalFontName
      ? previewFontMapRef.current.get(normalizePdfFontKey(item.originalFontName))
      : undefined;
    const cssFam = resolvePreviewCssFontFamily(fontVal, item.originalFontName || item.fontName, false, regFam);

    const ctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
    if (!ctx) return null;
    ctx.font = `${isItalic ? "italic " : ""}${isBold ? "bold " : ""}${item.size}px ${cssFam}`;
    const letterSp = Number.isFinite(item.letterSpacing) ? (item.letterSpacing as number) : 0;
    const measureW = (txt: string) => {
      if (!txt) return 0;
      const baseW = ctx.measureText(txt).width + Math.max(0, Array.from(txt).length - 1) * letterSp;
      return baseW * effScaleX;
    };

    const candidates = textItems
      .filter(cand => {
        if (cand.page !== item.page) return false;
        if ((cand as any).isOcr || cand.id.startsWith("ocr-")) return false;
        if (Math.abs(cand.angle || 0) > 1) return false;
        if (state.removals.some(r => r.id === cand.id || (typeof r.id === "string" && r.id.startsWith(`${cand.id}-sub-`)))) {
          if (cand.id !== item.id) return false;
        }
        if (Math.abs(cand.x - item.x) > 4.5) return false;
        if (Math.abs(cand.size - item.size) > 0.35) return false;
        if (Boolean(cand.bold) !== Boolean(item.bold)) return false;
        if (Boolean(cand.italic) !== Boolean(item.italic)) return false;
        if ((cand.color || "#000000").toLowerCase() !== (item.color || "#000000").toLowerCase()) return false;
        if (cand.fontFamily !== item.fontFamily) return false;
        return normKey(cand.originalFontName || cand.fontName) === itemKey;
      })
      .sort((a, b) => (a.y + a.size) - (b.y + b.size));

    const startIdx = candidates.findIndex(c => c.id === item.id);
    if (startIdx < 0) return null;

    const maxPageRight = Math.max(item.x + 80, dimensions.baseWidth - 18);
    const paragraphRightMargin = Math.min(
      maxPageRight,
      Math.max(...candidates.map(c => c.x + c.w))
    );
    const maxLineW = paragraphRightMargin - item.x;
    if (maxLineW < item.size * 8) return null;

    // Only reflow when the edited line genuinely exceeds the paragraph's right margin!
    if (measureW(rawTargetText) <= maxLineW + 2.5) return null;

    const paragraph: EditableText[] = [item];
    let prev = item;
    for (let k = startIdx + 1; k < candidates.length; k++) {
      const cand = candidates[k];
      const step = (cand.y + cand.size) - (prev.y + prev.size);
      if (step < item.size * 0.9 || step > item.size * 1.55) break;
      if (/^(\*|•|-|\d+[.)])\s/.test(cand.text.trim())) break;
      // Stop if the previous line already ended well short of the right margin (end of paragraph)
      if (prev.x + prev.w < paragraphRightMargin - item.size * 3.5) break;
      paragraph.push(cand);
      prev = cand;
      if (cand.x + cand.w < paragraphRightMargin - item.size * 3.5) break;
    }

    if (paragraph.length < 2) return null;

    const combinedText = [rawTargetText.trim(), ...paragraph.slice(1).map(l => l.text.trim())]
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const words = combinedText.split(" ").filter(Boolean);
    const wrappedLines: string[] = [];
    let currentLine = "";
    for (const word of words) {
      const trial = currentLine ? `${currentLine} ${word}` : word;
      if (currentLine && measureW(trial) > maxLineW + 1.0) {
        wrappedLines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = trial;
      }
    }
    if (currentLine) wrappedLines.push(currentLine);

    if (wrappedLines.length > paragraph.length) {
      toast.info("Metin paragraf alanını aşıyor; alt satırların kaymaması için metni kısaltabilir veya yazı boyutunu küçültebilirsin.");
      return null;
    }

    const removalIds = new Set(paragraph.map(p => p.id));
    const nextRemovals = [
      ...state.removals.filter(r => !removalIds.has(r.id)),
      ...paragraph.map(p => ({ id: p.id, page: p.page, quad: p.quad }))
    ];
    let zCursor = getNextZIndex(state.marks, imageEditsRef.current, item.page);
    const origNameLower = (item.originalFontName || item.fontName || "").toLowerCase();
    const hasNativeUnicode = Boolean(
      origNameLower.includes("liberation") ||
      origNameLower.includes("notosans") ||
      origNameLower.includes("noto sans") ||
      origNameLower.includes("tinos") ||
      origNameLower.includes("carlito") ||
      origNameLower.includes("caladea") ||
      origNameLower.includes("cousine") ||
      origNameLower.includes("roboto") ||
      origNameLower.includes("lora") ||
      origNameLower.includes("couriernew") ||
      (item.originalFontName && previewFontMapRef.current.has(normalizePdfFontKey(item.originalFontName)))
    );

    const createdMarks: Mark[] = wrappedLines.map((lineText, idx) => {
      const slot = paragraph[idx];
      const lineBg = slot.ocrBackgroundColor || sampleCanvasBackgroundColor(
        canvas.current,
        { x: slot.x, y: slot.y, w: Math.max(10, slot.w), h: Math.max(10, slot.h || slot.size * 1.25) },
        dimensions,
        current?.rotation || 0,
        "#ffffff"
      );
      const isUnicodeApprox = !canEncodeWinAnsi(lineText) && !hasNativeUnicode;
      return {
        id: crypto.randomUUID(),
        page: slot.page,
        kind: "text",
        x: slot.x,
        y: slot.y,
        w: Math.max(10, measureW(lineText)),
        h: slot.h,
        size: Math.round(slot.size * 100) / 100,
        scaleX: slot.scaleX ?? effScaleX,
        originalWidth: slot.originalWidth ?? slot.w,
        originalX: slot.x,
        originalY: slot.y,
        originalSize: Math.round(slot.size * 100) / 100,
        color: slot.color || "#000000",
        font: fontVal,
        bold: isBold,
        italic: isItalic,
        angle: slot.angle || 0,
        sourceId: slot.id,
        bg: undefined,
        ocrOriginalBounds: { x: slot.x, y: slot.y, w: slot.w, h: slot.h },
        ocrTextDirty: true,
        ocrBackgroundColor: lineBg,
        originalFontName: slot.originalFontName || slot.fontName,
        fontOverridden: false,
        fontMatchQuality: isUnicodeApprox ? "yaklaşık eşleşme" : "aynı font korundu",
        originalText: slot.text,
        zIndex: zCursor++,
        text: lineText
      };
    });

    const nextMarks = [
      ...state.marks.filter(m => !m.sourceId || !removalIds.has(m.sourceId)),
      ...createdMarks
    ];
    change({ ...state, removals: nextRemovals, marks: nextMarks });
    setSelectedOriginal(null);
    setSelected(createdMarks[0]?.id ?? null);
    toast.success("Paragraf sağ marja göre alt satıra hizalandı.");
    return createdMarks[0] ?? null;
  }

  function finishInlineEditOriginal() {
    const orig = editingOriginalRef.current || editingOriginal;
    const domVal = inlineTextareaRef.current?.value;
    const draftText = domVal !== undefined ? domVal : editingOriginalDraftText;
    const isDirty = Boolean((editingOriginalDirty || (domVal !== undefined && orig && domVal !== orig.text)) && orig && draftText !== orig.text);

    editingOriginalRef.current = null;
    editingIdRef.current = null;
    selectedOriginalRef.current = null;
    inlineClickLocalPointRef.current = null;
    setEditingOriginal(null);
    setEditingId(null);
    setEditingOriginalDraftText("");
    setEditingOriginalDirty(false);

    if (!orig || !isDirty) {
      return;
    }

    if (!draftText.trim()) {
      deleteOriginal(orig);
      return;
    }

    const reflowed = tryParagraphReflow(orig, draftText);
    if (reflowed) {
      return;
    }

    const mark = convertOriginalToMark(orig, {
      text: draftText,
      ocrTextDirty: true
    }, false);
    setSelected(mark.id);
    setSelectedOriginal(null);
  }

  function cancelInlineEditOriginal() {
    editingOriginalRef.current = null;
    editingIdRef.current = null;
    selectedOriginalRef.current = null;
    inlineClickLocalPointRef.current = null;
    setEditingOriginal(null);
    setEditingId(null);
    setEditingOriginalDraftText("");
    setEditingOriginalDirty(false);
  }

  function startInlineEditMark(m: Mark, clientX?: number, clientY?: number, selectAll = false) {
    if (m.kind !== "text") return;
    inlineSelectAllRef.current = selectAll;
    inlineClickLocalPointRef.current = computeLocalBasePointFromClient(clientX, clientY);
    if (!sessionInitialRef.current) {
      sessionInitialRef.current = state;
    }
    editingIdRef.current = m.id;
    selectedRef.current = m.id;
    selectedOriginalRef.current = null;
    setSelected(m.id);
    setSelectedOriginal(null);
    setEditingId(m.id);
  }

  function finishInlineEdit() {
    if (editingOriginalRef.current || editingOriginal) {
      finishInlineEditOriginal();
      return;
    }
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    const editedMarkId = editingIdRef.current;
    // Remove ghost empty text marks cleanly (preserving any text removals so deleted PDF text stays gone)
    let finalState = stateRef.current;
    if (editedMarkId) {
      const target = finalState.marks.find(m => m.id === editedMarkId);
      if (target && target.kind === "text" && !(target.text || "").trim() && !(target.ocrSourceCropDataUrl && !target.ocrTextDirty)) {
        finalState = {
          ...finalState,
          marks: finalState.marks.filter(m => m.id !== editedMarkId)
        };
        stateRef.current = finalState;
        setState(finalState);
        setSelected(null);
        selectedRef.current = null;
      }
    }
    if (sessionInitialRef.current) {
      commitSession(sessionInitialRef.current, finalState);
      sessionInitialRef.current = null;
    }
    editingIdRef.current = null;
    setEditingId(null);
  }

  function cancelInlineEdit() {
    if (editingOriginalRef.current || editingOriginal) {
      cancelInlineEditOriginal();
      return;
    }
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    if (sessionInitialRef.current) {
      setState(sessionInitialRef.current);
      stateRef.current = sessionInitialRef.current;
      sessionInitialRef.current = null;
    }
    editingIdRef.current = null;
    setEditingId(null);
  }

  if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
    (window as any).__formaTestApi = {
      getState: () => ({
        marks: stateRef.current.marks,
        removals: stateRef.current.removals,
        pages: stateRef.current.pages,
        selected: selectedRef.current,
        selectedOriginal: selectedOriginalRef.current,
        editingId: editingIdRef.current,
        editingOriginal: editingOriginalRef.current,
        editingOriginalDirty,
        historyLen: historyRef.current.length,
        futureLen: futureRef.current.length,
        dirty: dirtyRef.current,
        tool: toolRef.current,
        zoom,
        imageEdits,
        selectedImageId,
        activePage: active,
        pageCount: stateRef.current.pages.length,
        textItems,
        busy: Boolean(busyRef.current)
      }),
      addMark: (m: Mark) => {
        const cur = stateRef.current;
        change({ ...cur, marks: [...cur.marks, m] });
        setSelected(m.id);
      },
      setMarks: (newMarks: Mark[]) => {
        const cur = stateRef.current;
        change({ ...cur, marks: newMarks });
      },
      setState: (s: any) => {
        const cur = stateRef.current;
        change({ ...cur, ...s });
      },
      setSelected: (id: string | null) => {
        selectedRef.current = id;
        setSelected(id);
      },
      setSelectedOriginal: (item: EditableText | null) => {
        selectedOriginalRef.current = item;
        setSelectedOriginal(item);
      },
      setTool,
      setZoom,
      undo,
      redo,
      startInlineEditOriginal,
      finishInlineEdit,
      cancelInlineEdit,
      updateActiveText,
      convertOriginalToMark,
      rotatePage: (deg: number) => {
        change({
          ...state,
          pages: state.pages.map((p, idx) => idx === active ? { ...p, rotation: ((p.rotation || 0) + deg) % 360 } : p)
        });
      },
      exportPdfCurrent: async () => {
        return await exportPdf(bytes!, state.pages, state.marks, state.removals, pageImages, customFonts);
      },
      applyOcrResults: (res: any) => handleApplyOcr(res)
    };
  }

  function updateActiveText(newText: string, isSession = true) {
    if (editingOriginal) {
      setEditingOriginalDraftText(newText);
      if (newText !== editingOriginal.text) {
        setEditingOriginalDirty(true);
      }
      return;
    }
    if (selectedOriginal) {
      convertOriginalToMark(selectedOriginal, { text: newText, ocrTextDirty: true }, isSession);
      return;
    }
    if (selected) {
      const cur = stateRef.current;
      const targetMark = cur.marks.find(m => m.id === selected);
      if (targetMark?.locked) return;
      if (isSession) {
        if (!sessionInitialRef.current) {
          sessionInitialRef.current = cur;
        }
        const nextSnap = {
          ...cur,
          marks: cur.marks.map(m => (m.id === selected ? { ...m, text: newText, ocrTextDirty: true } : m))
        };
        stateRef.current = nextSnap;
        setState(nextSnap);
        setDirty(true);
        if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
        commitTimerRef.current = setTimeout(() => {
          if (sessionInitialRef.current) {
            commitSession(sessionInitialRef.current, stateRef.current);
            sessionInitialRef.current = null;
          }
        }, 700);
      } else {
        change({
          ...cur,
          marks: cur.marks.map(m => (m.id === selected ? { ...m, text: newText, ocrTextDirty: true } : m))
        });
      }
    }
  }

  function updateActiveFormat(updates: Partial<Mark>) {
    const withOverride: Partial<Mark> = updates.font !== undefined
      ? { ...updates, fontOverridden: true }
      : updates;
    if (editingOriginal) {
      const targetOrig = editingOriginalRef.current || editingOriginal;
      const domVal = inlineTextareaRef.current?.value;
      const draftVal = domVal !== undefined ? domVal : editingOriginalDraftText;
      // Clear refs BEFORE unmount so textarea onBlur never fires a duplicate conversion!
      editingOriginalRef.current = null;
      editingIdRef.current = null;
      selectedOriginalRef.current = null;
      const sizeDelta = withOverride.size !== undefined ? (targetOrig.size - withOverride.size) : 0;
      const mark = convertOriginalToMark(targetOrig, {
        text: draftVal,
        ocrTextDirty: true,
        ...withOverride,
        ...(sizeDelta !== 0 ? { y: targetOrig.y + sizeDelta } : {}),
      }, false);
      setEditingOriginal(null);
      setEditingId(null);
      setEditingOriginalDraftText("");
      setEditingOriginalDirty(false);
      setSelected(mark.id);
      return;
    }
    if (selectedOriginal) {
      const sizeDelta = withOverride.size !== undefined ? (selectedOriginal.size - withOverride.size) : 0;
      convertOriginalToMark(selectedOriginal, {
        ...withOverride,
        ocrTextDirty: true,
        ...(sizeDelta !== 0 ? { y: selectedOriginal.y + sizeDelta } : {}),
      }, false);
      return;
    }
    if (selected) {
      const cur = stateRef.current;
      const targetMark = cur.marks.find(m => m.id === selected);
      if (targetMark?.locked) {
        toast.info("Bu öğe kilitli. Düzenlemek için önce kilidi açın.");
        return;
      }
      change({
        ...cur,
        marks: cur.marks.map(m => {
          if (m.id !== selected) return m;
          const sizeDelta = (withOverride.size !== undefined && withOverride.y === undefined)
            ? (m.size - withOverride.size)
            : 0;
          return {
            ...m,
            ...withOverride,
            ...(sizeDelta !== 0 ? { y: m.y + sizeDelta } : {}),
            ocrTextDirty: true,
          };
        })
      });
    } else {
      if (updates.text !== undefined) setText(updates.text);
      if (updates.font) setFont(updates.font);
      if (updates.bold !== undefined) setBold(updates.bold);
      if (updates.italic !== undefined) setItalic(updates.italic);
      if (updates.size !== undefined) setSize(updates.size);
      if (updates.color !== undefined) setColor(updates.color);
    }
  }

  function deleteOriginal(item: EditableText) {
    const removals = state.removals.some(r => r.id === item.id)
      ? state.removals
      : [...state.removals, { id: item.id, page: item.page, quad: item.quad }];
    let nextMarks = state.marks.filter(m => m.sourceId !== item.id);
    const isOcr = Boolean((item as any).isOcr || item.id.startsWith("ocr-"));
    if (isOcr) {
      const coverId = `cover-${item.id}`;
      const sampledBg = item.ocrBackgroundColor && item.ocrBackgroundColor !== "#ffffff"
        ? item.ocrBackgroundColor
        : sampleCanvasBackgroundColor(
            canvas.current,
            { x: item.x, y: item.y, w: item.w, h: Math.max(item.h, item.size * 1.25) },
            dimensions,
            current?.rotation || 0,
            "#ffffff"
          );
      const coverMark: Mark = {
        id: coverId,
        page: item.page,
        kind: "highlight",
        x: item.x - 2,
        y: item.y - 1,
        w: item.w + 4,
        h: Math.max(item.h, item.size * 1.25) + 2,
        color: sampledBg,
        size: 1,
        opacity: 1,
        zIndex: -1000,
        sourceId: coverId
      };
      nextMarks = [coverMark, ...nextMarks.filter(m => m.id !== coverId)];
    }
    change({ ...state, removals, marks: nextMarks });
    setSelectedOriginal(null);
    setSelected(null);
    setEditingId(null);
    toast.success("Mevcut metin silindi.");
  }

  function deleteSelected() {
    if (editingId) return;
    if (selectedImageIdRef.current) {
      handleDeleteLayer(selectedImageIdRef.current, "image");
      return;
    }
    if (selectedOriginal) {
      deleteOriginal(selectedOriginal);
    } else if (selected) {
      const targetMark = state.marks.find(m => m.id === selected);
      if (targetMark?.locked) {
        toast.info("Bu öğe kilitli. Silmek için önce kilidi açın.");
        return;
      }
      const isOcrMark = Boolean(targetMark?.sourceId?.startsWith("ocr-"));
      let nextMarks = state.marks.filter(m => m.id !== selected);
      if (isOcrMark && targetMark) {
        const coverId = `cover-${targetMark.sourceId}`;
        const box = getTextDimensions(targetMark);
        if (!nextMarks.some(m => m.id === coverId || m.sourceId === coverId)) {
          const sampledBg = targetMark.ocrBackgroundColor || sampleCanvasBackgroundColor(
            canvas.current,
            { x: targetMark.x, y: targetMark.y, w: box.w, h: box.h },
            dimensions,
            current?.rotation || 0,
            "#ffffff"
          );
          const coverMark: Mark = {
            id: coverId,
            page: targetMark.page,
            kind: "highlight",
            x: targetMark.x - 2,
            y: targetMark.y - 1,
            w: box.w + 4,
            h: box.h + 2,
            color: sampledBg,
            size: 1,
            opacity: 1,
            zIndex: -1000,
            sourceId: coverId
          };
          nextMarks = [coverMark, ...nextMarks];
        }
      }
      change({ ...state, marks: nextMarks });
      setSelected(null);
      setEditingId(null);
      toast.success("Öğe silindi.");
    }
  }

  function handleReorderLayer(targetId: string, targetType: LayerItemType, action: LayerReorderAction) {
    const pageIdx = current?.index ?? active;
    const res = reorderUnifiedLayer({
      marks: stateRef.current.marks,
      images: imageEditsRef.current,
      page: pageIdx,
      targetId,
      targetType,
      action
    });
    if (!res.changed) return;
    setHistory(h => [...h.slice(-39), { ...stateRef.current, images: imageEditsRef.current }]);
    setFuture([]);
    const nextSnap: Snapshot = { ...stateRef.current, marks: res.marks };
    stateRef.current = nextSnap;
    setState(nextSnap);
    imageEditsRef.current = res.images;
    setImageEdits(res.images);
    setDirty(true);
  }

  function handleToggleLayerHidden(targetId: string, targetType: LayerItemType) {
    if (targetType === "mark") {
      const cur = stateRef.current;
      change({
        ...cur,
        marks: cur.marks.map(m => (m.id === targetId ? { ...m, hidden: !m.hidden } : m))
      });
    } else {
      const snap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
      setHistory(h => {
        const nextH = [...h.slice(-39), snap];
        historyRef.current = nextH;
        return nextH;
      });
      setFuture([]);
      futureRef.current = [];
      setImageEdits(prev => {
        const next = prev.map(img => (img.id === targetId ? { ...img, hidden: !img.hidden, isModified: true } : img));
        imageEditsRef.current = next;
        return next;
      });
      setDirty(true);
    }
  }

  function handleToggleLayerLock(targetId: string, targetType: LayerItemType) {
    if (targetType === "mark") {
      const cur = stateRef.current;
      change({
        ...cur,
        marks: cur.marks.map(m => (m.id === targetId ? { ...m, locked: !m.locked } : m))
      });
    } else {
      const snap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
      setHistory(h => {
        const nextH = [...h.slice(-39), snap];
        historyRef.current = nextH;
        return nextH;
      });
      setFuture([]);
      futureRef.current = [];
      setImageEdits(prev => {
        // Do NOT set isModified: true when merely toggling lock on an unmodified original image
        const next = prev.map(img => (img.id === targetId ? { ...img, locked: !img.locked } : img));
        imageEditsRef.current = next;
        return next;
      });
      setDirty(true);
    }
  }

  function handleDeleteLayer(targetId: string, targetType: LayerItemType) {
    if (targetType === "mark") {
      const cur = stateRef.current;
      const targetMark = cur.marks.find(m => m.id === targetId);
      if (targetMark?.locked) {
        toast.info("Kilitli öğe silinemez. Önce kilidi açın.");
        return;
      }
      change({
        ...cur,
        marks: cur.marks.filter(m => m.id !== targetId)
      });
      if (selectedRef.current === targetId) setSelected(null);
      if (editingIdRef.current === targetId) setEditingId(null);
      toast.success("Öğe silindi.");
    } else {
      const targetImg = imageEditsRef.current.find(img => img.id === targetId);
      if (targetImg?.locked) {
        toast.info("Kilitli görsel silinemez. Önce kilidi açın.");
        return;
      }
      const snap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
      setHistory(h => {
        const nextH = [...h.slice(-39), snap];
        historyRef.current = nextH;
        return nextH;
      });
      setFuture([]);
      futureRef.current = [];
      setImageEdits(prev => {
        const next = prev.map(img => (img.id === targetId ? { ...img, deleted: true } : img));
        imageEditsRef.current = next;
        return next;
      });
      if (selectedImageIdRef.current === targetId) setSelectedImageId(null);
      setDirty(true);
      toast.success("Görsel kaldırıldı.");
    }
  }

  async function insertImageFromFile(file: File, fallbackName?: string) {
    if (!current || kind !== "pdf") return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error("Görsel en fazla 25 MB olabilir.");
      return;
    }
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Okunamadı")));
        reader.onerror = () => reject(new Error("Görsel okunamadı."));
        reader.readAsDataURL(file);
      });
      const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Geçersiz görsel dosyası."));
        el.src = rawDataUrl;
      });

      const isJpg = file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
      const isPng = file.type === "image/png" || /\.png$/i.test(file.name);
      let finalDataUrl = rawDataUrl;
      let finalFormat: "png" | "jpeg" = isJpg ? "jpeg" : "png";

      // Convert WebP/GIF/other formats cleanly to PNG so pdf-lib embeds natively
      if (!isJpg && !isPng) {
        const c = document.createElement("canvas");
        c.width = imgEl.naturalWidth || 400;
        c.height = imgEl.naturalHeight || 300;
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.drawImage(imgEl, 0, 0);
          finalDataUrl = c.toDataURL("image/png");
          finalFormat = "png";
        }
      }

      const baseW = dimensions.baseWidth || dimensions.width || 595;
      const baseH = dimensions.baseHeight || dimensions.height || 842;
      const natW = Math.max(16, imgEl.naturalWidth || 200);
      const natH = Math.max(16, imgEl.naturalHeight || 150);
      const maxW = Math.min(280, baseW * 0.48);
      const maxH = Math.min(280, baseH * 0.42);
      const scaleFit = Math.min(1, maxW / natW, maxH / natH);
      const drawW = Math.max(24, Math.round(natW * scaleFit));
      const drawH = Math.max(24, Math.round(natH * scaleFit));

      const pageIdx = current.index;
      const newImg: PdfImageEdit = {
        id: `img_${crypto.randomUUID()}`,
        page: pageIdx,
        x: Math.max(16, Math.round((baseW - drawW) / 2)),
        y: Math.max(16, Math.round((baseH - drawH) / 2)),
        w: drawW,
        h: drawH,
        rotation: 0,
        opacity: 1,
        dataUrl: finalDataUrl,
        previewUrl: finalDataUrl,
        format: finalFormat,
        name: file.name || fallbackName || "Görsel",
        isOriginal: false,
        isModified: true,
        deleted: false,
        isMovable: true,
        pixelWidth: natW,
        pixelHeight: natH,
        zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, pageIdx)
      };

      setHistory(h => [...h.slice(-39), { ...stateRef.current, images: imageEditsRef.current }]);
      setFuture([]);
      const nextImages = [...imageEditsRef.current, newImg];
      imageEditsRef.current = nextImages;
      setImageEdits(nextImages);
      setDirty(true);
      setTool("select");
      setSelected(null);
      setSelectedOriginal(null);
      setMultiSelectedIds([]);
      setSelectedImageId(newImg.id);
      toast.success("Görsel sayfaya eklendi.");
    } catch {
      toast.error("Görsel eklenemedi. PNG, JPG veya WebP seçebilirsin.");
    }
  }

  function copySelectedToClipboard() {
    if (selectedImageIdRef.current) {
      const img = imageEditsRef.current.find(i => i.id === selectedImageIdRef.current && !i.deleted);
      if (img) {
        clipboardItemRef.current = { type: "image", data: { ...img } };
        toast.success("Görsel kopyalandı (Ctrl+V ile yapıştır).");
      }
      return;
    }
    const selOrig = selectedOriginalRef.current || selectedOriginal;
    if (selOrig) {
      clipboardItemRef.current = {
        type: "mark",
        data: {
          id: crypto.randomUUID(),
          page: selOrig.page,
          kind: "text",
          x: selOrig.x,
          y: selOrig.y,
          w: selOrig.w,
          h: selOrig.h,
          size: Math.round(selOrig.size * 100) / 100,
          scaleX: selOrig.scaleX ?? 1,
          originalWidth: selOrig.originalWidth ?? selOrig.w,
          color: selOrig.color || "#000000",
          text: selOrig.text,
          font: classifyPdfFontFamily(selOrig.originalFontName || selOrig.fontName || selOrig.fontFamily),
          originalFontName: selOrig.originalFontName || selOrig.fontName,
          originalText: selOrig.text,
          bold: Boolean(selOrig.bold),
          italic: Boolean(selOrig.italic),
          angle: selOrig.angle,
          opacity: 1
        }
      };
      toast.success("Metin kopyalandı (Ctrl+V ile yapıştır).");
      return;
    }
    const selId = selectedRef.current || selected;
    if (selId) {
      const orig = stateRef.current.marks.find(m => m.id === selId);
      if (orig) {
        clipboardItemRef.current = { type: "mark", data: { ...orig } };
        toast.success("Öğe kopyalandı (Ctrl+V ile yapıştır).");
      }
    }
  }

  function pasteFromInternalClipboard() {
    const clip = clipboardItemRef.current;
    if (!clip || !current) return;
    const baseW = dimensions.baseWidth || dimensions.width || 595;
    const baseH = dimensions.baseHeight || dimensions.height || 842;
    const pageIdx = current.index;

    if (clip.type === "image") {
      const samePage = clip.data.page === pageIdx;
      const offset = samePage ? 16 : 0;
      const cloned: PdfImageEdit = {
        ...clip.data,
        id: `img_${crypto.randomUUID()}`,
        page: pageIdx,
        x: Math.min(Math.max(0, baseW - 24), clip.data.x + offset),
        y: Math.min(Math.max(0, baseH - 24), clip.data.y + offset),
        isOriginal: false,
        isModified: true,
        deleted: false,
        locked: false,
        hidden: false,
        zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, pageIdx)
      };
      setHistory(h => [...h.slice(-39), { ...stateRef.current, images: imageEditsRef.current }]);
      setFuture([]);
      const nextImages = [...imageEditsRef.current, cloned];
      imageEditsRef.current = nextImages;
      setImageEdits(nextImages);
      setDirty(true);
      setTool("select");
      setSelected(null);
      setSelectedOriginal(null);
      setSelectedImageId(cloned.id);
      toast.success("Görsel yapıştırıldı.");
      return;
    }

    const orig = clip.data;
    const samePage = orig.page === pageIdx;
    const offset = samePage ? 16 : 0;
    const cloned: Mark = {
      ...orig,
      id: crypto.randomUUID(),
      page: pageIdx,
      sourceId: undefined,
      locked: false,
      hidden: false,
      x: Math.min(Math.max(0, baseW - 24), orig.x + offset),
      y: Math.min(Math.max(0, baseH - 24), orig.y + offset),
      x2: orig.x2 !== undefined ? Math.min(Math.max(0, baseW), orig.x2 + offset) : undefined,
      y2: orig.y2 !== undefined ? Math.min(Math.max(0, baseH), orig.y2 + offset) : undefined,
      points: orig.points?.map(pt => ({ x: pt.x + offset, y: pt.y + offset })),
      zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, pageIdx)
    };
    addMark(cloned);
    setTool("select");
    toast.success("Öğe yapıştırıldı.");
  }

  insertImageFromFileRef.current = insertImageFromFile;
  pasteFromInternalClipboardRef.current = pasteFromInternalClipboard;

  function insertQuickStamp(stampKind: "check" | "cross" | "date") {
    if (!current) return;
    const baseW = dimensions.baseWidth || dimensions.width || 595;
    const baseH = dimensions.baseHeight || dimensions.height || 842;
    const todayStr = new Date().toLocaleDateString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
    const isDate = stampKind === "date";
    const mark: Mark = {
      id: crypto.randomUUID(),
      page: current.index,
      kind: "text",
      x: Math.round(baseW * 0.44),
      y: Math.round(baseH * 0.44),
      w: isDate ? 96 : 26,
      h: isDate ? 20 : 28,
      color: stampKind === "check" ? "#16a34a" : stampKind === "cross" ? "#dc2626" : "#1e293b",
      size: isDate ? 13 : 22,
      text: stampKind === "check" ? "✓" : stampKind === "cross" ? "✗" : todayStr,
      font: "sans",
      bold: true,
      italic: false,
      opacity: 1,
      zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, current.index),
      name: stampKind === "check" ? "Onay (✓)" : stampKind === "cross" ? "Çarpı (✗)" : `Tarih (${todayStr})`
    };
    addMark(mark);
    setTool("select");
    toast.success(isDate ? "Tarih damgası eklendi." : "Form işareti eklendi — sürükleyip yerleştir.");
  }

  function duplicateSelected() {
    if (editingIdRef.current) return;
    const baseW = dimensions.baseWidth || dimensions.width || 595;
    const baseH = dimensions.baseHeight || dimensions.height || 842;
    if (selectedImageIdRef.current) {
      const origImg = imageEditsRef.current.find(i => i.id === selectedImageIdRef.current && !i.deleted);
      if (origImg) {
        const cloned: PdfImageEdit = {
          ...origImg,
          id: `img_${crypto.randomUUID()}`,
          x: Math.min(Math.max(0, baseW - 24), origImg.x + 14),
          y: Math.min(Math.max(0, baseH - 24), origImg.y + 14),
          isOriginal: false,
          isModified: true,
          deleted: false,
          locked: false,
          zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, origImg.page)
        };
        setHistory(h => [...h.slice(-39), { ...stateRef.current, images: imageEditsRef.current }]);
        setFuture([]);
        const nextImages = [...imageEditsRef.current, cloned];
        imageEditsRef.current = nextImages;
        setImageEdits(nextImages);
        setSelectedImageId(cloned.id);
        setDirty(true);
        toast.success("Görsel çoğaltıldı.");
      }
      return;
    }
    const selOrig = selectedOriginalRef.current || selectedOriginal;
    if (selOrig) {
      const cloned: Mark = {
        id: crypto.randomUUID(),
        page: selOrig.page,
        kind: "text",
        x: Math.min(Math.max(0, baseW - 24), selOrig.x + 14),
        y: Math.min(Math.max(0, baseH - 24), selOrig.y + 14),
        w: selOrig.w,
        h: selOrig.h,
        size: Math.round(selOrig.size * 100) / 100,
        scaleX: selOrig.scaleX ?? 1,
        originalWidth: selOrig.originalWidth ?? selOrig.w,
        color: selOrig.color || "#000000",
        text: selOrig.text,
        font: classifyPdfFontFamily(selOrig.originalFontName || selOrig.fontName || selOrig.fontFamily),
        originalFontName: selOrig.originalFontName || selOrig.fontName,
        originalText: selOrig.text,
        bold: Boolean(selOrig.bold),
        italic: Boolean(selOrig.italic),
        angle: selOrig.angle,
        opacity: 1,
        zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, selOrig.page)
      };
      change({ ...stateRef.current, marks: [...stateRef.current.marks, cloned] });
      setSelectedOriginal(null);
      setSelected(cloned.id);
      toast.success("Metin kopyalandı.");
      return;
    }
    const selId = selectedRef.current || selected;
    if (selId) {
      const cur = stateRef.current;
      const orig = cur.marks.find(m => m.id === selId);
      if (!orig) return;
      const cloned: Mark = {
        ...orig,
        id: crypto.randomUUID(),
        sourceId: undefined,
        locked: false,
        x: Math.min(Math.max(0, baseW - 24), orig.x + 14),
        y: Math.min(Math.max(0, baseH - 24), orig.y + 14),
        x2: orig.x2 !== undefined ? Math.min(Math.max(0, baseW), orig.x2 + 14) : undefined,
        y2: orig.y2 !== undefined ? Math.min(Math.max(0, baseH), orig.y2 + 14) : undefined,
        points: orig.points?.map(pt => ({ x: pt.x + 14, y: pt.y + 14 })),
        zIndex: getNextZIndex(cur.marks, imageEditsRef.current, orig.page)
      };
      change({ ...cur, marks: [...cur.marks, cloned] });
      setSelected(cloned.id);
      toast.success("Öğe çoğaltıldı.");
    }
  }

  async function handleUploadCustomFontFile(file: File) {
    try {
      const entry = await saveCustomFontFile(file);
      setCustomFonts((prev) => [...prev, entry]);
      if (selectedRef.current || selectedOriginalRef.current || editingOriginalRef.current) {
        updateActiveFormat({ customFontId: entry.id, fontOverridden: true });
      } else {
        setCustomFontId(entry.id);
      }
      toast.success(`Özel yazı tipi yüklendi: ${entry.name}`);
    } catch (err) {
      toast.error((err as Error).message || "Yazı tipi yüklenemedi.");
    }
  }

  function applyEyedropperColor(hex: string) {
    const target = eyedropperTarget;
    setEyedropperTarget(null);
    setEyedropperPreview(null);
    if (!target) return;
    if (target === "selected") {
      updateActiveFormat({ color: hex });
    } else if (target === "text") {
      setColor(hex);
    } else if (target === "whiteout") {
      setWhiteoutMode("solid");
      setWhiteoutColor(hex);
    } else if (target === "shape") {
      setShapeStrokeColor(hex);
    } else if (target === "draw") {
      setDrawColor(hex);
    }
    toast.success(`Renk alındı: ${hex.toUpperCase()}`);
  }

  async function handleSaveSelectedImageToVault() {
    const img = activeSelectedImage;
    if (!img) return;
    const saved = await saveVaultAsset({
      kind: "logo",
      name: img.name || "Kayıtlı Logo",
      dataUrl: img.dataUrl || img.previewUrl,
      format: img.format || "png",
      width: img.w,
      height: img.h
    });
    setVaultAssets((prev) => [saved, ...prev]);
    toast.success("Görsel Kasaya kaydedildi.");
  }

  async function handleSaveSelectedSignatureToVault() {
    const m = panelMark;
    if (!m || !m.image) return;
    const saved = await saveVaultAsset({
      kind: "signature",
      name: m.name || `İmza (${new Date().toLocaleDateString("tr-TR")})`,
      dataUrl: m.image,
      format: "png",
      width: m.w,
      height: m.h
    });
    setVaultAssets((prev) => [saved, ...prev]);
    toast.success("İmza Kasaya kaydedildi.");
  }

  async function handleUploadLogoToVault(file: File) {
    if (file.size > 15 * 1024 * 1024) {
      toast.error("Görsel en fazla 15 MB olabilir.");
      return;
    }
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Okunamadı")));
        reader.onerror = () => reject(new Error("Okunamadı"));
        reader.readAsDataURL(file);
      });
      const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Geçersiz görsel"));
        el.src = rawDataUrl;
      });
      let finalUrl = rawDataUrl;
      let fmt: "png" | "jpeg" = file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name) ? "jpeg" : "png";
      if (fmt !== "jpeg" && file.type !== "image/png") {
        const c = document.createElement("canvas");
        c.width = imgEl.naturalWidth || 300;
        c.height = imgEl.naturalHeight || 200;
        c.getContext("2d")?.drawImage(imgEl, 0, 0);
        finalUrl = c.toDataURL("image/png");
        fmt = "png";
      }
      const saved = await saveVaultAsset({
        kind: "logo",
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "Logo",
        dataUrl: finalUrl,
        format: fmt,
        width: imgEl.naturalWidth || 160,
        height: imgEl.naturalHeight || 100
      });
      setVaultAssets((prev) => [saved, ...prev]);
      toast.success("Logo Kasaya eklendi.");
    } catch {
      toast.error("Logo Kasaya eklenemedi.");
    }
  }

  async function handleSaveTextToVault(title: string, textBody: string) {
    const saved = await saveVaultAsset({
      kind: "text",
      name: title,
      text: textBody,
      fontSize: size,
      color,
      bold
    });
    setVaultAssets((prev) => [saved, ...prev]);
    toast.success("Hazır metin Kasaya kaydedildi.");
  }

  async function handleDeleteVaultAsset(id: string) {
    await deleteVaultAsset(id);
    setVaultAssets((prev) => prev.filter((a) => a.id !== id));
    toast.success("Öğe Kasadan silindi.");
  }

  function handleInsertVaultAsset(asset: VaultAsset) {
    if (!current || kind !== "pdf") return;
    const baseW = dimensions.baseWidth || dimensions.width || 595;
    const baseH = dimensions.baseHeight || dimensions.height || 842;
    const pageIdx = current.index;

    if (asset.kind === "text" && asset.text) {
      const m: Mark = {
        id: crypto.randomUUID(),
        page: pageIdx,
        kind: "text",
        x: Math.round(baseW * 0.25),
        y: Math.round(baseH * 0.35),
        w: 220,
        h: 28,
        color: asset.color || color,
        size: asset.fontSize || size,
        text: asset.text,
        font,
        customFontId,
        bold: Boolean(asset.bold),
        italic: false,
        lineHeight: textLineHeight,
        letterSpacing: textLetterSpacing,
        opacity: 1,
        zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, pageIdx),
        name: asset.name
      };
      addMark(m);
      setTool("select");
      toast.success("Hazır metin sayfaya eklendi.");
      return;
    }

    if (asset.kind === "signature" && asset.dataUrl) {
      const w = Math.min(200, asset.width || 160);
      const h = asset.width && asset.height ? Math.round((w / asset.width) * asset.height) : 64;
      const m: Mark = {
        id: crypto.randomUUID(),
        page: pageIdx,
        kind: "signature",
        x: Math.max(20, Math.round((baseW - w) / 2)),
        y: Math.max(20, Math.round((baseH - h) / 2)),
        w,
        h,
        color: "#1e293b",
        size: 16,
        image: asset.dataUrl,
        opacity: 1,
        zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, pageIdx),
        name: asset.name
      };
      addMark(m);
      setTool("select");
      toast.success("Kayıtlı imza sayfaya eklendi.");
      return;
    }

    if (asset.dataUrl) {
      const natW = Math.max(24, asset.width || 180);
      const natH = Math.max(24, asset.height || 120);
      const maxW = Math.min(240, baseW * 0.42);
      const maxH = Math.min(220, baseH * 0.35);
      const sc = Math.min(1, maxW / natW, maxH / natH);
      const drawW = Math.max(24, Math.round(natW * sc));
      const drawH = Math.max(24, Math.round(natH * sc));
      const newImg: PdfImageEdit = {
        id: `img_${crypto.randomUUID()}`,
        page: pageIdx,
        x: Math.max(16, Math.round((baseW - drawW) / 2)),
        y: Math.max(16, Math.round((baseH - drawH) / 2)),
        w: drawW,
        h: drawH,
        rotation: 0,
        opacity: 1,
        dataUrl: asset.dataUrl,
        previewUrl: asset.dataUrl,
        format: asset.format || "png",
        name: asset.name,
        isOriginal: false,
        isModified: true,
        deleted: false,
        isMovable: true,
        pixelWidth: natW,
        pixelHeight: natH,
        zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, pageIdx)
      };
      setHistory((h) => [...h.slice(-39), { ...stateRef.current, images: imageEditsRef.current }]);
      setFuture([]);
      const nextImages = [...imageEditsRef.current, newImg];
      imageEditsRef.current = nextImages;
      setImageEdits(nextImages);
      setDirty(true);
      setTool("select");
      setSelected(null);
      setSelectedOriginal(null);
      setMultiSelectedIds([]);
      setSelectedImageId(newImg.id);
      toast.success("Kayıtlı logo sayfaya eklendi.");
    }
  }

  function handleMultiAlign(action: MultiAlignAction) {
    const ids = multiSelectedIdsRef.current;
    if (ids.length < 2) return;
    const cur = stateRef.current;
    const nextMarks = computeMultiAlignMarks(cur.marks, ids, getMarkBounds, action);
    change({ ...cur, marks: nextMarks });
    toast.success("Seçili öğeler hizalandı.");
  }

  function duplicateMultiSelected() {
    const ids = multiSelectedIdsRef.current;
    if (ids.length < 2) return;
    const cur = stateRef.current;
    const baseW = dimensions.baseWidth || dimensions.width || 595;
    const baseH = dimensions.baseHeight || dimensions.height || 842;
    let nextZ = getNextZIndex(cur.marks, imageEditsRef.current, current?.index ?? active);
    const clones: Mark[] = [];
    for (const id of ids) {
      const orig = cur.marks.find((m) => m.id === id);
      if (!orig) continue;
      clones.push({
        ...orig,
        id: crypto.randomUUID(),
        sourceId: undefined,
        locked: false,
        x: Math.min(Math.max(0, baseW - 24), orig.x + 16),
        y: Math.min(Math.max(0, baseH - 24), orig.y + 16),
        x2: orig.x2 !== undefined ? Math.min(Math.max(0, baseW), orig.x2 + 16) : undefined,
        y2: orig.y2 !== undefined ? Math.min(Math.max(0, baseH), orig.y2 + 16) : undefined,
        points: orig.points?.map((pt) => ({ x: pt.x + 16, y: pt.y + 16 })),
        zIndex: nextZ
      });
      nextZ += 10;
    }
    if (!clones.length) return;
    change({ ...cur, marks: [...cur.marks, ...clones] });
    setMultiSelectedIds(clones.map((c) => c.id));
    setSelected(null);
    toast.success(`${clones.length} öğe çoğaltıldı.`);
  }

  function deleteMultiSelected() {
    const ids = multiSelectedIdsRef.current;
    if (!ids.length) return;
    const idSet = new Set(ids);
    const cur = stateRef.current;
    const deletableCount = cur.marks.filter((m) => idSet.has(m.id) && !m.locked).length;
    if (deletableCount === 0) {
      toast.info("Seçili öğeler kilitli olduğu için silinemedi.");
      return;
    }
    change({ ...cur, marks: cur.marks.filter((m) => !(idSet.has(m.id) && !m.locked)) });
    setMultiSelectedIds([]);
    setSelected(null);
    toast.success(`${deletableCount} öğe silindi.`);
  }

  function clearPageDrawings() {
    const pageIdx = current?.index ?? active;
    const nextMarks = state.marks.filter(m => !(m.page === pageIdx && m.kind === "draw" && !m.locked && !m.hidden));
    if (nextMarks.length !== state.marks.length) {
      change({ ...state, marks: nextMarks });
      toast.success("Bu sayfadaki çizimler temizlendi.");
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const isEditingInline = editingId !== null;
      const isInput = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      if (isInput && !target.classList.contains("inline-text-editor")) {
        return;
      }

      if (e.key === "Escape") {
        if (eyedropperTarget) {
          setEyedropperTarget(null);
          setEyedropperPreview(null);
          return;
        }
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (isEditingInline) {
          e.preventDefault();
          cancelInlineEdit();
        } else if (multiSelectedIds.length > 0 || selected || selectedOriginal || selectedImageId) {
          setMultiSelectedIds([]);
          setSelected(null);
          setSelectedOriginal(null);
          setSelectedImageId(null);
        }
        return;
      }

      if (isEditingInline || anyModalOpenRef.current) {
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && (multiSelectedIds.length > 0 || selected || selectedOriginal || selectedImageId)) {
        e.preventDefault();
        if (multiSelectedIds.length >= 2) deleteMultiSelected();
        else deleteSelected();
        return;
      }

      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) && (multiSelectedIds.length > 0 || selected || selectedOriginal || selectedImageId)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        let dx = 0;
        let dy = 0;
        if (e.key === "ArrowUp") dy = -step;
        if (e.key === "ArrowDown") dy = step;
        if (e.key === "ArrowLeft") dx = -step;
        if (e.key === "ArrowRight") dx = step;

        const nudgeMark = (item: Mark): Mark => {
          const bw = dimensions.baseWidth || 595;
          const bh = dimensions.baseHeight || 842;
          if (item.kind === "draw" && item.points?.length) {
            const xs = item.points.map(p => p.x);
            const ys = item.points.map(p => p.y);
            const minX = Math.min(...xs), maxX = Math.max(...xs);
            const minY = Math.min(...ys), maxY = Math.max(...ys);
            const cdx = Math.max(-minX, Math.min(bw - maxX, dx));
            const cdy = Math.max(-minY, Math.min(bh - maxY, dy));
            return {
              ...item,
              x: Math.max(0, Math.min(bw, item.x + cdx)),
              y: Math.max(0, Math.min(bh, item.y + cdy)),
              points: item.points.map(p => ({ x: p.x + cdx, y: p.y + cdy }))
            };
          }
          const maxW = Math.max(0, item.w || 0);
          const maxH = Math.max(0, item.h || 0);
          const nx = Math.max(0, Math.min(Math.max(0, bw - maxW), item.x + dx));
          const ny = Math.max(0, Math.min(Math.max(0, bh - maxH), item.y + dy));
          const adx = nx - item.x;
          const ady = ny - item.y;
          return {
            ...item,
            x: nx,
            y: ny,
            x2: item.x2 !== undefined ? Math.max(0, Math.min(bw, item.x2 + adx)) : item.x2,
            y2: item.y2 !== undefined ? Math.max(0, Math.min(bh, item.y2 + ady)) : item.y2,
          };
        };

        if (multiSelectedIds.length >= 2) {
          const idSet = new Set(multiSelectedIds);
          change({
            ...state,
            marks: state.marks.map(item =>
              idSet.has(item.id) && !item.locked ? nudgeMark(item) : item
            )
          });
        } else if (selectedImageId) {
          const img = imageEditsRef.current.find(item => item.id === selectedImageId && !item.deleted);
          if (img && !img.locked && img.isMovable !== false) {
            const nextX = Math.max(0, Math.min(Math.max(0, dimensions.baseWidth - img.w), img.x + dx));
            const nextY = Math.max(0, Math.min(Math.max(0, dimensions.baseHeight - img.h), img.y + dy));
            const snap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
            setHistory(h => {
              const nextH = [...h.slice(-39), snap];
              historyRef.current = nextH;
              return nextH;
            });
            setFuture([]);
            futureRef.current = [];
            setImageEdits(prev => {
              const next = prev.map(item => item.id === selectedImageId ? { ...item, x: nextX, y: nextY, isModified: true } : item);
              imageEditsRef.current = next;
              return next;
            });
            setDirty(true);
          }
        } else if (selected) {
          const m = state.marks.find(item => item.id === selected);
          if (m && !m.locked) {
            change({
              ...state,
              marks: state.marks.map(item => (item.id === selected ? nudgeMark(item) : item))
            });
          }
        } else if (selectedOriginal) {
          const nextX = Math.max(0, Math.min(Math.max(0, dimensions.baseWidth - (selectedOriginal.w || 0)), selectedOriginal.x + dx));
          const nextY = Math.max(0, Math.min(Math.max(0, dimensions.baseHeight - (selectedOriginal.h || 0)), selectedOriginal.y + dy));
          convertOriginalToMark(selectedOriginal, { x: nextX, y: nextY }, false);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, selectedOriginal, selectedImageId, multiSelectedIds, eyedropperTarget, editingId, contextMenu, state, dimensions]);

  function addMark(mark: Mark) {
    const withZ: Mark =
      typeof mark.zIndex === "number"
        ? mark
        : { ...mark, zIndex: getNextZIndex(stateRef.current.marks, imageEditsRef.current, mark.page) };
    change({ ...stateRef.current, marks: [...stateRef.current.marks, withZ] });
    setSelectedImageId(null);
    setSelectedOriginal(null);
    setSelected(withZ.id);
  }

  const handleApplyStamp = (
    stampDataUrl: string,
    stampW: number,
    stampH: number,
    meta?: { angle?: number; opacity?: number; color?: string }
  ) => {
    const stampMark: Mark = {
      id: crypto.randomUUID(),
      page: current?.index ?? active,
      kind: "stamp",
      x: Math.max(50, Math.round((dimensions.baseWidth - stampW) / 2)),
      y: Math.max(50, Math.round((dimensions.baseHeight - stampH) / 2)),
      w: stampW,
      h: stampH,
      color: meta?.color || "#dc2626",
      size: 16,
      image: stampDataUrl,
      opacity: meta?.opacity ?? 0.95,
      angle: meta?.angle ?? -3.5
    };
    addMark(stampMark);
    setTool("select");
  };

  function newMark(kind: Mark["kind"], x: number, y: number): Mark {
    const nextZ = getNextZIndex(stateRef.current.marks, imageEditsRef.current, current.index);
    return {
      id: crypto.randomUUID(),
      page: current.index,
      kind,
      x,
      y,
      w: kind === "signature" ? 180 : 150,
      h: kind === "signature" ? 67.5 : kind === "highlight" ? highlightHeight : 24,
      color:
        kind === "highlight"
          ? highlightColor
          : kind === "draw"
          ? drawColor
          : kind === "whiteout"
          ? (whiteoutMode === "solid" ? whiteoutColor : "#ffffff")
          : kind === "shape"
          ? shapeStrokeColor
          : color,
      size: kind === "draw" ? drawSize : kind === "shape" ? shapeStrokeWidth : size,
      text,
      font,
      customFontId: kind === "text" ? customFontId : undefined,
      bold,
      italic,
      lineHeight: kind === "text" ? textLineHeight : undefined,
      letterSpacing: kind === "text" ? textLetterSpacing : undefined,
      image: kind === "signature" ? (sig || undefined) : undefined,
      opacity:
        kind === "highlight"
          ? highlightOpacity
          : kind === "draw"
          ? drawOpacity
          : kind === "whiteout"
          ? whiteoutOpacity
          : kind === "shape"
          ? shapeOpacity
          : 1,
      align: textAlign,
      zIndex: nextZ,
      shapeType: kind === "shape" ? shapeType : undefined,
      fillColor: kind === "shape" ? shapeFillColor : undefined,
      strokeWidth:
        kind === "shape"
          ? shapeStrokeWidth
          : kind === "whiteout"
          ? (whiteoutBorder ? 1 : 0)
          : undefined,
      borderColor: kind === "whiteout" && whiteoutBorder ? "#cbd5e1" : undefined,
      x2: kind === "shape" ? x : undefined,
      y2: kind === "shape" ? y : undefined,
      points: []
    };
  }

  function basePoint(e: React.PointerEvent) {
    if (!surface.current) return { x: 0, y: 0 };
    const box = surface.current.getBoundingClientRect();
    if (!box.width || !box.height) return { x: 0, y: 0 };
    const clientX = Number.isFinite(e.clientX) ? e.clientX : box.left;
    const clientY = Number.isFinite(e.clientY) ? e.clientY : box.top;
    const x = ((clientX - box.left) / box.width) * (dimensions.width || box.width);
    const y = ((clientY - box.top) / box.height) * (dimensions.height || box.height);
    const r = current?.rotation || 0;
    const baseW = dimensions.baseWidth || dimensions.width || box.width;
    const baseH = dimensions.baseHeight || dimensions.height || box.height;
    const p =
      r === 90
        ? { x: y, y: baseH - x }
        : r === 180
        ? { x: baseW - x, y: baseH - y }
        : r === 270
        ? { x: baseW - y, y: x }
        : { x, y };
    const px = Number.isFinite(p.x) ? p.x : 0;
    const py = Number.isFinite(p.y) ? p.y : 0;
    return { x: Math.max(0, Math.min(baseW, px)), y: Math.max(0, Math.min(baseH, py)) };
  }

  function startDragOriginal(item: EditableText, e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const initial = sessionInitialRef.current || state;
    sessionInitialRef.current = initial;
    // DEFER conversion until actual pointer movement occurs
    gesture.current = {
      pendingOriginal: item,
      move: true,
      start: basePoint(e),
      initialSnapshot: initial
    };
  }

  function startResizeOriginal(item: EditableText, corner: "nw" | "ne" | "se" | "sw", e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const initial = sessionInitialRef.current || state;
    sessionInitialRef.current = initial;
    const startW = item.w || 24;
    const startH = item.h || 24;
    // DEFER conversion until actual pointer movement occurs
    gesture.current = {
      pendingOriginal: item,
      resize: corner,
      startPoint: basePoint(e),
      startX: item.x,
      startY: item.y,
      startW,
      startH,
      startFontSize: item.size || 14,
      corner,
      aspectRatio: startW / Math.max(1, startH),
      initialSnapshot: initial
    };
  }

  function startResizeMark(m: Mark, corner: "nw" | "ne" | "se" | "sw", e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const box = getTextDimensions(m);
    const startW = m.kind === "text" ? box.w : (m.w || box.w || 24);
    const startH = m.kind === "text" ? box.h : (m.h || box.h || 24);
    gesture.current = {
      resize: corner,
      mark: m,
      startPoint: basePoint(e),
      startX: m.x,
      startY: m.y,
      startW,
      startH,
      startFontSize: m.size || 14,
      corner,
      aspectRatio: startW / Math.max(1, startH),
      initialSnapshot: sessionInitialRef.current || stateRef.current
    };
    applyDraft(m);
  }

  function pointerDown(e: React.PointerEvent) {
    if (busy || rendering || !current || compareOriginal || isSpaceHeld) return;
    if (e.button === 2) return;
    if (eyedropperTarget) {
      e.preventDefault();
      e.stopPropagation();
      const box = surface.current?.getBoundingClientRect();
      if (box && box.width && box.height) {
        const vx = e.clientX - box.left;
        const vy = e.clientY - box.top;
        const hex = sampleCanvasPixelColor(canvas.current, vx, vy, box.width, box.height);
        if (hex) {
          applyEyedropperColor(hex);
          return;
        }
      }
      setEyedropperTarget(null);
      setEyedropperPreview(null);
      return;
    }
    setContextMenu(null);
    if (tool === "select") {
      if (editingId) finishInlineEdit();
      setSelected(null);
      setSelectedOriginal(null);
      setSelectedImageId(null);
      setMultiSelectedIds([]);
      const p = basePoint(e);
      gesture.current = { marquee: true, start: p };
      return;
    }
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const p = basePoint(e);
    if (tool === "draw" && isEraser) {
      const hitRadius = Math.max(12, drawSize * 2);
      const remainingMarks = state.marks.filter(m => {
        if (m.page !== current.index || m.kind !== "draw" || !m.points || m.locked || m.hidden) return true;
        return !m.points.some(pt => Math.hypot(pt.x - p.x, pt.y - p.y) <= hitRadius);
      });
      if (remainingMarks.length !== state.marks.length) {
        change({ ...state, marks: remainingMarks });
      }
      return;
    }
    if (tool === "text") {
      const created = newMark("text", p.x, p.y);
      addMark(created);
      skipToolSelectionResetRef.current = true;
      setTool("select");
      startInlineEditMark(created, undefined, undefined, true);
    } else if (tool === "signature") {
      if (!sig) {
        setSignOpen(true);
        return;
      }
      addMark(newMark("signature", p.x, p.y));
      setTool("select");
    } else if (tool === "note") {
      const baseH = dimensions.baseHeight || dimensions.height || 842;
      const pdfMinY = Math.max(4, baseH - p.y - 20);
      const newNote: PdfAnnotation = {
        id: `note_${crypto.randomUUID()}`,
        pageIndex: current.index,
        type: "text",
        rect: [p.x, pdfMinY, p.x + 20, pdfMinY + 20],
        author: noteAuthor.trim() || "Kullanıcı",
        date: new Date().toISOString(),
        color: noteColor,
        opacity: 0.95,
        contents: "",
        resolved: false
      };
      setPdfAnnotations((prev) => [...prev, newNote]);
      setOpenNoteId(newNote.id);
      setDirty(true);
    } else if (tool === "redact") {
      gesture.current = { redact: true, start: p };
      setDraftRedactBox({ x: p.x, y: p.y, w: 0, h: 0 });
    } else if (tool === "link") {
      gesture.current = { link: true, start: p };
      setDraftLinkBox({ x: p.x, y: p.y, w: 0, h: 0 });
    } else {
      const m = newMark(tool, p.x, p.y);
      m.points = [p];
      m.w = 0;
      m.h = 0;
      if (tool === "shape" && (shapeType === "line" || shapeType === "arrow")) {
        m.x2 = p.x;
        m.y2 = p.y;
      }
      gesture.current = { mark: m, start: p };
      applyDraft(m);
    }
  }

  function pointerMove(e: React.PointerEvent) {
    if (eyedropperTarget) {
      const box = surface.current?.getBoundingClientRect();
      if (box && box.width && box.height) {
        const vx = e.clientX - box.left;
        const vy = e.clientY - box.top;
        if (vx >= 0 && vy >= 0 && vx <= box.width && vy <= box.height) {
          const hex = sampleCanvasPixelColor(canvas.current, vx, vy, box.width, box.height);
          if (hex) {
            setEyedropperPreview({ x: vx, y: vy, hex });
          }
        }
      }
      return;
    }
    if (tool === "draw" && isEraser && e.buttons === 1) {
      const p = basePoint(e);
      const hitRadius = Math.max(12, drawSize * 2);
      const remainingMarks = state.marks.filter(m => {
        if (m.page !== current.index || m.kind !== "draw" || !m.points || m.locked || m.hidden) return true;
        return !m.points.some(pt => Math.hypot(pt.x - p.x, pt.y - p.y) <= hitRadius);
      });
      if (remainingMarks.length !== state.marks.length) {
        change({ ...state, marks: remainingMarks });
      }
      return;
    }
    const g = gesture.current;
    if (!g) return;
    const p = basePoint(e);

    if (g.redact) {
      const rect = {
        x: Math.min(p.x, g.start.x),
        y: Math.min(p.y, g.start.y),
        w: Math.abs(p.x - g.start.x),
        h: Math.abs(p.y - g.start.y)
      };
      g.rect = rect;
      setDraftRedactBox(rect);
      return;
    }

    if (g.link) {
      const rect = {
        x: Math.min(p.x, g.start.x),
        y: Math.min(p.y, g.start.y),
        w: Math.abs(p.x - g.start.x),
        h: Math.abs(p.y - g.start.y)
      };
      g.rect = rect;
      setDraftLinkBox(rect);
      return;
    }

    if (g.marquee) {
      const rx = Math.min(p.x, g.start.x);
      const ry = Math.min(p.y, g.start.y);
      const rw = Math.abs(p.x - g.start.x);
      const rh = Math.abs(p.y - g.start.y);
      if (rw > 4 || rh > 4) {
        const rect = { x: rx, y: ry, w: rw, h: rh };
        g.rect = rect;
        setMarqueeRect(rect);
      }
      return;
    }

    if (g.groupMove) {
      const dx = Math.round((p.x - g.start.x) * 10) / 10;
      const dy = Math.round((p.y - g.start.y) * 10) / 10;
      g.dx = dx;
      g.dy = dy;
      setGroupDragDelta({ dx, dy });
      return;
    }

    // If pending conversion of original text, check if movement threshold exceeded!
    if (g.pendingOriginal) {
      const startPt = g.startPoint || g.start;
      const dist = Math.hypot(p.x - startPt.x, p.y - startPt.y);
      if (dist < 2) {
        return;
      }
      const mark = convertOriginalToMark(g.pendingOriginal, {}, true);
      g.mark = mark;
      delete g.pendingOriginal;
    }

    if (g.resize && g.corner) {
      const { startX, startY, startW, startH, startFontSize, corner } = g;
      const isText = g.mark.kind === "text";
      const pageW = dimensions.baseWidth || dimensions.width || 600;
      const pageH = dimensions.baseHeight || dimensions.height || 800;

      const dx = p.x - g.startPoint.x;
      const dy = p.y - g.startPoint.y;

      const resized = computeResizedBounds({
        kind: g.mark.kind,
        corner: g.corner,
        startRect: { x: startX, y: startY, w: startW, h: startH },
        dx,
        dy,
        pageWidth: pageW,
        pageHeight: pageH,
        minSize: 12
      });

      let newSize = startFontSize;
      if (isText) {
        newSize = Math.max(6, Math.min(160, Math.round(startFontSize * resized.scale * 10) / 10));
      }

      applyDraft({
        ...g.mark,
        x: Math.round(resized.x * 10) / 10,
        y: Math.round(resized.y * 10) / 10,
        w: Math.round(resized.w * 10) / 10,
        h: Math.round(resized.h * 10) / 10,
        size: newSize
      });
      return;
    }

    if (g.move) {
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      if (g.mark.kind === "draw") {
        setSnapGuides([]);
        setDragCoords(null);
        applyDraft({
          ...g.mark,
          x: Math.max(0, g.mark.x + dx),
          y: Math.max(0, g.mark.y + dy),
          points: g.mark.points?.map((pt: { x: number; y: number }) => ({ x: pt.x + dx, y: pt.y + dy }))
        });
        return;
      }
      if (g.mark.kind === "shape" && (g.mark.shapeType === "line" || g.mark.shapeType === "arrow")) {
        setSnapGuides([]);
        const baseX2 = g.mark.x2 ?? (g.mark.x + g.mark.w);
        const baseY2 = g.mark.y2 ?? (g.mark.y + g.mark.h);
        const nextX = Math.round((g.mark.x + dx) * 10) / 10;
        const nextY = Math.round((g.mark.y + dy) * 10) / 10;
        setDragCoords({ x: Math.round(nextX), y: Math.round(nextY) });
        applyDraft({
          ...g.mark,
          x: nextX,
          y: nextY,
          x2: Math.round((baseX2 + dx) * 10) / 10,
          y2: Math.round((baseY2 + dy) * 10) / 10
        });
        return;
      }
      const box = g.mark.kind === "text" ? getTextDimensions(g.mark, previewFontMapRef.current) : { w: g.mark.w || 40, h: g.mark.h || 24 };
      const pageW = dimensions.baseWidth || dimensions.width || 595;
      const pageH = dimensions.baseHeight || dimensions.height || 842;
      const curPageMarks = stateRef.current.marks.filter(m => m.page === current?.index);
      const activeTextItems = textItems.filter(
        t => !stateRef.current.removals.some(r => r.id === t.id || (typeof r.id === "string" && r.id.startsWith(`${t.id}-sub-`)))
      );
      const snapped = computeSnapPosition({
        targetX: g.mark.x + dx,
        targetY: g.mark.y + dy,
        targetW: box.w,
        targetH: box.h,
        pageWidth: pageW,
        pageHeight: pageH,
        otherMarks: curPageMarks,
        otherTexts: activeTextItems,
        ignoreMarkId: g.mark.id,
        ignoreSourceId: g.mark.sourceId,
        disabled: Boolean(e.altKey)
      });
      setSnapGuides(snapped.guides);
      setDragCoords({ x: Math.round(snapped.x), y: Math.round(snapped.y) });
      applyDraft({
        ...g.mark,
        x: snapped.x,
        y: snapped.y
      });
      return;
    }

    if (g.mark.kind === "draw") {
      g.mark = { ...g.mark, points: [...g.mark.points, p] };
    } else if (g.mark.kind === "shape" && (g.mark.shapeType === "line" || g.mark.shapeType === "arrow")) {
      g.mark = {
        ...g.mark,
        x: g.start.x,
        y: g.start.y,
        x2: p.x,
        y2: p.y,
        w: Math.abs(p.x - g.start.x),
        h: Math.abs(p.y - g.start.y)
      };
    } else {
      g.mark = {
        ...g.mark,
        x: Math.min(p.x, g.start.x),
        y: Math.min(p.y, g.start.y),
        w: Math.abs(p.x - g.start.x),
        h: Math.abs(p.y - g.start.y)
      };
    }
    applyDraft(g.mark);
  }

  function pointerUp() {
    const g = gesture.current;
    if (!g) return;
    if (g.redact) {
      const r = g.rect as { x: number; y: number; w: number; h: number } | undefined;
      if (r && r.w > 4 && r.h > 4 && current) {
        const newRedact: RedactionBox & { id: string } = {
          id: `redact_${crypto.randomUUID()}`,
          page: current.index,
          x: Math.round(r.x * 10) / 10,
          y: Math.round(r.y * 10) / 10,
          w: Math.round(r.w * 10) / 10,
          h: Math.round(r.h * 10) / 10,
          color: redactColor,
          overlayText: redactOverlayText.trim() || undefined
        };
        setPendingRedactions((prev) => [...prev, newRedact]);
        setDirty(true);
        toast.info("Sansür alanı işaretlendi — üst çubuktan 'Kalıcı Uygula' ile kalıcı silin.");
      }
      setDraftRedactBox(null);
      gesture.current = null;
      return;
    }
    if (g.link) {
      const r = g.rect as { x: number; y: number; w: number; h: number } | undefined;
      if (r && r.w > 6 && r.h > 6 && current) {
        const check = validateLink(linkTarget, linkType);
        if (!check.isValid || check.isDangerous) {
          toast.error(
            check.isDangerous
              ? "Güvensiz bağlantı protokolü engellendi."
              : "Lütfen üst çubukta geçerli bir hedef (URL, e-posta veya sayfa no) girin."
          );
        } else {
          const baseH = dimensions.baseHeight || dimensions.height || 842;
          const newLink: PdfLinkItem = {
            id: `link_${crypto.randomUUID()}`,
            pageIndex: current.index,
            rect: [
              Math.round(r.x * 10) / 10,
              Math.max(0, Math.round((baseH - (r.y + r.h)) * 10) / 10),
              Math.round((r.x + r.w) * 10) / 10,
              Math.max(0, Math.round((baseH - r.y) * 10) / 10)
            ],
            type: linkType,
            target: check.sanitized
          };
          setPdfLinks((prev) => [...prev, newLink]);
          linksDirtyRef.current = true;
          setDirty(true);
          toast.success("Tıklanabilir bağlantı eklendi (dışa aktarımda PDF'e gömülecek).");
        }
      }
      setDraftLinkBox(null);
      gesture.current = null;
      return;
    }
    if (g.marquee) {
      const r = g.rect as { x: number; y: number; w: number; h: number } | undefined;
      if (r && r.w > 6 && r.h > 6) {
        const pageIdx = current?.index ?? active;
        const hits = stateRef.current.marks
          .filter((m) => m.page === pageIdx && !m.hidden && !m.locked && !m.sourceId?.startsWith("cover-") && !m.id.startsWith("cover-"))
          .filter((m) => {
            const b = getMarkBounds(m);
            return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
          })
          .map((m) => m.id);
        if (hits.length >= 2) {
          setMultiSelectedIds(hits);
          setSelected(null);
        } else if (hits.length === 1) {
          setSelected(hits[0]);
          setMultiSelectedIds([]);
        }
      }
      setMarqueeRect(null);
      gesture.current = null;
      return;
    }
    if (g.groupMove) {
      const dx = g.dx || 0;
      const dy = g.dy || 0;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        const idSet = new Set<string>(g.ids || []);
        const cur = stateRef.current;
        const pageW = dimensions.baseWidth || dimensions.width || 595;
        const pageH = dimensions.baseHeight || dimensions.height || 842;
        commitSession(g.initialSnapshot, {
          ...cur,
          marks: cur.marks.map((item) =>
            idSet.has(item.id) && !item.locked
              ? {
                  ...item,
                  x: Math.max(0, Math.min(pageW, Math.round((item.x + dx) * 10) / 10)),
                  y: Math.max(0, Math.min(pageH, Math.round((item.y + dy) * 10) / 10)),
                  x2: item.x2 !== undefined ? Math.max(0, Math.min(pageW, Math.round((item.x2 + dx) * 10) / 10)) : item.x2,
                  y2: item.y2 !== undefined ? Math.max(0, Math.min(pageH, Math.round((item.y2 + dy) * 10) / 10)) : item.y2,
                  points: item.kind === "draw" ? item.points?.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) : item.points
                }
              : item
          )
        });
      }
      setGroupDragDelta(null);
      gesture.current = null;
      return;
    }
    if (g.pendingOriginal) {
      applyDraft(null);
      gesture.current = null;
      return;
    }
    const m = draftRef.current || g.mark;
    if (m) {
      const cur = stateRef.current;
      if (g.resize) {
        if (
          m.x !== g.startX ||
          m.y !== g.startY ||
          m.w !== g.startW ||
          m.h !== g.startH ||
          m.size !== g.startFontSize
        ) {
          commitSession(g.initialSnapshot, {
            ...cur,
            marks: cur.marks.map(item => (item.id === m.id ? m : item))
          });
        }
      } else if (g.move) {
        if (m.x !== g.mark.x || m.y !== g.mark.y) {
          commitSession(g.initialSnapshot, {
            ...cur,
            marks: cur.marks.map(item => (item.id === m.id ? m : item))
          });
        }
      } else if (m.kind === "draw") {
        if ((m.points?.length || 0) > 1) {
          addMark(m);
        }
      } else if (m.kind === "shape" && (m.shapeType === "line" || m.shapeType === "arrow")) {
        const len = Math.hypot((m.x2 ?? m.x) - m.x, (m.y2 ?? m.y) - m.y);
        if (len > 4) {
          addMark(m);
        }
      } else if (m.w > 2 && m.h > 2) {
        if (m.kind === "whiteout" && whiteoutMode === "auto") {
          const sampled = sampleCanvasBackgroundColor(
            canvas.current,
            { x: m.x, y: m.y, w: m.w, h: m.h },
            dimensions,
            current?.rotation || 0,
            "#ffffff"
          );
          addMark({ ...m, color: sampled });
        } else {
          addMark(m);
        }
      }
    }
    setSnapGuides([]);
    setDragCoords(null);
    applyDraft(null);
    gesture.current = null;
  }

  const pointerMoveRef = useRef(pointerMove);
  pointerMoveRef.current = pointerMove;
  const pointerUpRef = useRef(pointerUp);
  pointerUpRef.current = pointerUp;

  useEffect(() => {
    function onWinMove(e: PointerEvent) {
      if (gesture.current) {
        pointerMoveRef.current(e as any);
      }
    }
    function onWinUp() {
      if (gesture.current) {
        pointerUpRef.current();
      }
    }
    window.addEventListener("pointermove", onWinMove);
    window.addEventListener("pointerup", onWinUp);
    window.addEventListener("pointercancel", onWinUp);
    window.addEventListener("blur", onWinUp);
    return () => {
      window.removeEventListener("pointermove", onWinMove);
      window.removeEventListener("pointerup", onWinUp);
      window.removeEventListener("pointercancel", onWinUp);
      window.removeEventListener("blur", onWinUp);
    };
  }, []);

  function rotate() {
    change({
      ...state,
      pages: state.pages.map((p, i) => (i === active ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    });
  }

  function removePage() {
    if (state.pages.length === 1) {
      toast.error("Belgede en az bir sayfa kalmalı.");
      return;
    }
    change({ ...state, pages: state.pages.filter((_, i) => i !== active) });
    setActive(Math.max(0, active - 1));
    setSelected(null);
    setSelectedOriginal(null);
  }

  function movePage(direction: number) {
    const to = active + direction;
    if (to < 0 || to >= state.pages.length) return;
    const pages = [...state.pages];
    [pages[active], pages[to]] = [pages[to], pages[active]];
    change({ ...state, pages });
    setActive(to);
  }

  async function append(appendedFiles: File[]) {
    if (!bytes || !appendedFiles.length) return;
    if (appendedFiles.some(f => !/\.pdf$/i.test(f.name) || f.size > 50 * 1024 * 1024)) {
      toast.error("En fazla 50 MB olan PDF dosyaları seç.");
      return;
    }
    setBusy("PDF’ler birleştiriliyor…");
    try {
      const data = await mergePdf([new File([bytes as BlobPart], "mevcut.pdf"), ...appendedFiles]);
      const next = await loadPdf(data);
      const added = Array.from({ length: next.numPages - pdf.numPages }, (_, i) => ({
        index: pdf.numPages + i,
        rotation: 0
      }));
      renderTask.current?.cancel();
      setPdf(next);
      setBytes(data);
      change({ ...state, pages: [...state.pages, ...added] });
      void pdf.loadingTask.destroy().catch(() => {});
      toast.success("Sayfalar belgenin sonuna eklendi.");
    } catch {
      toast.error("PDF birleştirilemedi. Dosya şifreli veya bozuk olabilir.");
    } finally {
      setBusy("");
    }
  }

  function selectedPages() {
    if (!range.trim()) return state.pages;
    const indices: number[] = [];
    for (const part of range.split(",")) {
      const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!match) throw Error("Sayfaları 1, 3-5 biçiminde yaz.");
      const from = Number(match[1]);
      const to = Number(match[2] || match[1]);
      if (from < 1 || to > state.pages.length || from > to)
        throw Error(`1 ile ${state.pages.length} arasında sayfalar seç.`);
      for (let n = from; n <= to; n++) if (!indices.includes(n - 1)) indices.push(n - 1);
    }
    return indices.map(i => state.pages[i]);
  }

  async function save() {
    if (busy || savingRef.current) return;
    savingRef.current = true;
    setRangeError("");
    if (previewError) {
      toast.error(previewError);
      savingRef.current = false;
      return;
    }
    setBusy("Dosyan hazırlanıyor…");
    try {
      if (kind === "word") {
        const html = editor.current?.innerHTML || htmlRef.current;
        const result =
          format === "pdf"
            ? await wordPdf(html)
            : format === "docx"
            ? await wordDocx(html)
            : new Blob([editor.current?.innerText || ""], { type: "text/plain;charset=utf-8" });
        download(result, `${name || "belge"}.${format}`);
      } else if (bytes) {
        let pages: PageItem[];
        try {
          pages = selectedPages();
        } catch (e) {
          setRangeError((e as Error).message);
          return;
        }
        if (format === "pdf") {
          let finalPdf = await exportPdf(bytes, pages, state.marks, state.removals, pageImages, customFonts);
          if (annotationsDirtyRef.current && pdfAnnotations.length > 0) {
            const remappedAnnots = pdfAnnotations.flatMap((a) =>
              findAllMatchingSlots(pages, a.pageIndex).map((slot, copyIdx) => ({
                ...a,
                id: copyIdx === 0 ? a.id : `${a.id}_dup_${slot}`,
                pageIndex: slot,
              }))
            );
            if (remappedAnnots.length > 0) {
              finalPdf = await writeAnnotationsToPdf(finalPdf, remappedAnnots);
            }
          }
          if ((formFieldsDirtyRef.current || flattenForms) && formFields.length > 0) {
            const remappedFields = formFields.flatMap((f) =>
              findAllMatchingSlots(pages, f.page).map((slot, copyIdx) => ({
                ...f,
                id: copyIdx === 0 ? f.id : `${f.id}_dup_${slot}`,
                name: copyIdx === 0 ? f.name : `${f.name}_kopya_${slot + 1}`,
                page: slot,
              }))
            );
            if (remappedFields.length > 0) {
              finalPdf = await embedFormFieldsInPdf(finalPdf, remappedFields, flattenForms);
            }
          }
          if (linksDirtyRef.current && pdfLinks.length > 0) {
            const remappedLinks = pdfLinks.flatMap((l) =>
              findAllMatchingSlots(pages, l.pageIndex).map((slot, copyIdx) => ({
                ...l,
                id: copyIdx === 0 ? l.id : `${l.id}_dup_${slot}`,
                pageIndex: slot,
              }))
            );
            if (remappedLinks.length > 0) {
              finalPdf = await addLinksToPdf(finalPdf, remappedLinks);
            }
          }
          if (flattenExport) {
            setBusy("Sayfalar tek katmana düzleştiriliyor…");
            finalPdf = await flattenPdfPages(finalPdf, 2.25);
          }
          if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
            (window as any).__lastExportedPdf = finalPdf;
          }
          download(finalPdf, `${name || "belge"}.pdf`);
          if (!range.trim()) {
            void clearCurrentDraft();
          }
        } else {
          let edited = await exportPdf(bytes, pages, state.marks, state.removals, pageImages, customFonts);
          if (annotationsDirtyRef.current && pdfAnnotations.length > 0) {
            const remappedAnnots = pdfAnnotations.flatMap((a) =>
              findAllMatchingSlots(pages, a.pageIndex).map((slot, copyIdx) => ({
                ...a,
                id: copyIdx === 0 ? a.id : `${a.id}_dup_${slot}`,
                pageIndex: slot,
              }))
            );
            if (remappedAnnots.length > 0) edited = await writeAnnotationsToPdf(edited, remappedAnnots);
          }
          if (formFieldsDirtyRef.current && formFields.length > 0) {
            const remappedFields = formFields.flatMap((f) =>
              findAllMatchingSlots(pages, f.page).map((slot, copyIdx) => ({
                ...f,
                id: copyIdx === 0 ? f.id : `${f.id}_dup_${slot}`,
                name: copyIdx === 0 ? f.name : `${f.name}_kopya_${slot + 1}`,
                page: slot,
              }))
            );
            if (remappedFields.length > 0) edited = await embedFormFieldsInPdf(edited, remappedFields, true);
          }
          if (format === "txt") {
            const extracted = await extractPdfText(edited);
            if (!extracted.trim()) throw Error("Bu PDF’de seçilebilir metin bulunamadı. Taranmış belgeler için OCR gerekir.");
            download(new Blob([extracted], { type: "text/plain;charset=utf-8" }), `${name || "belge"}.txt`);
          } else if (format === "xlsx") {
            const xlsxBytes = await pdfToExcel(edited, { sheetName: "Sayfa 1" });
            download(xlsxBytes, `${name || "belge"}.xlsx`);
          } else if (format === "png" || format === "jpg") {
            const imgFmt = format === "jpg" ? "jpeg" : "png";
            if (pages.length === 1) {
              const singleDoc = await loadPdf(edited);
              try {
                const pg = await singleDoc.getPage(1);
                const vp = pg.getViewport({ scale: 2.5 });
                const cv = document.createElement("canvas");
                cv.width = Math.max(1, Math.round(vp.width));
                cv.height = Math.max(1, Math.round(vp.height));
                const ctx = cv.getContext("2d", { alpha: false });
                if (!ctx) throw Error("Görsel oluşturulamadı.");
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, cv.width, cv.height);
                await pg.render({ canvasContext: ctx, viewport: vp, canvas: cv }).promise;
                const mime = imgFmt === "jpeg" ? "image/jpeg" : "image/png";
                const imgBlob = await new Promise<Blob>((res, rej) =>
                  cv.toBlob(b => (b ? res(b) : rej(new Error("Görsel kodlanamadı."))), mime, 0.94)
                );
                download(imgBlob, `${name || "belge"}.${format}`);
              } finally {
                void singleDoc.loadingTask?.destroy?.().catch(() => {});
              }
            } else {
              const zipBytes = await pdfToImagesZip(edited, { format: imgFmt, dpi: 180, quality: 0.92 });
              download(zipBytes, `${name || "belge"}-${format}.zip`);
            }
          } else {
            const docxBytes = await pdfToDocx(edited, { title: name || "belge" });
            download(docxBytes, `${name || "belge"}.docx`);
          }
        }
      }
      setExportOpen(false);
      if ((kind === "word" && (format === "docx" || format === "pdf")) || (kind === "pdf" && format === "pdf" && !range.trim())) {
        setDirty(false);
        void clearCurrentDraft();
      }
      toast.success("Dosyan hazır, indirme başlatıldı.");
    } catch (e) {
      toast.error((e as Error).message || "Dosya oluşturulamadı.");
    } finally {
      savingRef.current = false;
      setBusy("");
    }
  }

  function rememberSelection() {
    const s = window.getSelection();
    if (s?.rangeCount && editor.current?.contains(s.anchorNode)) selection.current = s.getRangeAt(0).cloneRange();
  }

  function command(cmd: string, val?: string) {
    editor.current?.focus();
    if (selection.current) {
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(selection.current);
    }
    document.execCommand(cmd, false, val);
    if (editor.current) {
      htmlRef.current = editor.current.innerHTML;
      setCount(editor.current.innerText.trim().split(/\s+/).filter(Boolean).length);
      setWordRevision(r => r + 1);
    }
    if (cmd === "formatBlock" && (val === "p" || val === "h1" || val === "h2")) {
      setWordBlockFormat(val);
    }
    setDirty(true);
    rememberSelection();
  }

  const transform =
    current?.rotation === 90
      ? `translate(${dimensions.baseHeight} 0) rotate(90)`
      : current?.rotation === 180
      ? `translate(${dimensions.baseWidth} ${dimensions.baseHeight}) rotate(180)`
      : current?.rotation === 270
      ? `translate(0 ${dimensions.baseWidth}) rotate(270)`
      : undefined;

  const currentPageIdx = current?.index ?? active;
  if (bytes !== lastBytesRef.current) {
    lastBytesRef.current = bytes;
    bytesVersionRef.current += 1;
  }
  const currentBytesVer = bytesVersionRef.current;

  // Determine which committed text marks on the active page can be baked directly into the
  // PDF.js preview canvas so edited text matches original PDF text pixel-for-pixel (WYSIWYG).
  const bakePlan = useMemo(() => {
    const empty = { marks: [] as Mark[], ids: new Set<string>(), idsKey: "" };
    if (!bytes || !pdf || kind !== "pdf" || compareOriginal) return empty;

    const pMarks = state.marks.filter(m => m.page === currentPageIdx && !m.hidden);
    const pImages = pageImages.filter(img => img.page === currentPageIdx && !img.deleted && !img.hidden);
    if (!pMarks.some(m => m.kind === "text")) return empty;

    const roughBox = (m: Mark): { l: number; t: number; r: number; b: number } => {
      if (m.kind === "text") {
        const lines = (m.text || "").split("\n");
        const maxLen = Math.max(...lines.map(l => l.length), 1);
        const estW = Math.max(m.w || 0, maxLen * m.size * 0.65 + 6);
        const estH = Math.max(m.h || 0, lines.length * m.size * (m.lineHeight ?? 1.25) + 4);
        return { l: m.x - 2, t: m.y - 2, r: m.x + estW + 2, b: m.y + estH + 2 };
      }
      if (m.kind === "draw") {
        const b = getDrawBounds(m);
        return { l: b.x, t: b.y, r: b.x + b.w, b: b.y + b.h };
      }
      if (m.kind === "shape" && (m.shapeType === "line" || m.shapeType === "arrow")) {
        const b = getLineShapeBounds(m);
        return { l: b.x, t: b.y, r: b.x + b.w, b: b.y + b.h };
      }
      return { l: m.x - 2, t: m.y - 2, r: m.x + (m.w || 20) + 2, b: m.y + (m.h || 20) + 2 };
    };
    const boxesOverlap = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }) =>
      a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

    const coverBySource = new Map<string, Mark>();
    for (const m of pMarks) {
      if (m.sourceId && m.id.startsWith("cover-")) {
        coverBySource.set(m.sourceId, m);
      }
    }

    const nonTextBlockers: Array<{ z: number; box: { l: number; t: number; r: number; b: number }; id: string }> = [];
    for (const m of pMarks) {
      if (m.kind === "text") continue;
      if (m.id.startsWith("cover-") || m.sourceId?.startsWith("cover-")) continue;
      nonTextBlockers.push({ z: effectiveMarkZIndex(m), box: roughBox(m), id: m.id });
    }
    for (const img of pImages) {
      nonTextBlockers.push({
        z: effectiveImageZIndex(img),
        box: { l: img.x - 2, t: img.y - 2, r: img.x + img.w + 2, b: img.y + img.h + 2 },
        id: img.id
      });
    }

    const chosen: Mark[] = [];
    const chosenIds = new Set<string>();
    for (const m of pMarks) {
      if (m.kind !== "text") continue;
      if (m.ocrSourceCropDataUrl && !m.ocrTextDirty) continue;
      const mb = roughBox(m);
      const mz = effectiveMarkZIndex(m);
      // Keep text in SVG only if a non-text layer (whiteout/highlight/shape/image) sits underneath it and overlaps it.
      const hasUnderlyingNonText = nonTextBlockers.some(bl => bl.z <= mz && boxesOverlap(mb, bl.box));
      if (hasUnderlyingNonText) continue;
      // For edited OCR text marks, bake the matching cover patch directly underneath inside the same PDF pass!
      if (m.sourceId?.startsWith("ocr-")) {
        const cov = coverBySource.get(m.sourceId);
        if (cov && !chosenIds.has(cov.id)) {
          chosen.push(cov);
          chosenIds.add(cov.id);
        }
      }
      chosen.push(m);
      chosenIds.add(m.id);
    }

    if (!chosen.some(m => m.kind === "text")) return empty;

    const pRemovalsKey = state.removals
      .filter(r => r.page === currentPageIdx && !r.id.startsWith("ocr-"))
      .map(r => `${r.id}:${r.quad.map(n => Math.round(n * 10)).join(",")}`)
      .join("|");
    const customFontsKey = customFonts.map(f => f.id).join(",");
    const marksSig = chosen
      .map(m =>
        [
          m.id,
          m.kind,
          m.x.toFixed(2),
          m.y.toFixed(2),
          (m.w || 0).toFixed(2),
          (m.h || 0).toFixed(2),
          (m.size || 0).toFixed(2),
          m.text || "",
          m.color || "",
          m.bg || "",
          m.bold ? 1 : 0,
          m.italic ? 1 : 0,
          m.underline ? 1 : 0,
          m.strikethrough ? 1 : 0,
          m.font || "",
          m.fontOverridden ? 1 : 0,
          m.customFontId || "",
          m.originalFontName || "",
          m.align || "",
          (m.angle || 0).toFixed(2),
          (m.lineHeight ?? 1.25).toFixed(2),
          (m.letterSpacing ?? 0).toFixed(2),
          (m.scaleX ?? 1).toFixed(3),
          (m.opacity ?? 1).toFixed(2),
          m.zIndex ?? 0,
          m.sourceId || "",
          m.image ? m.image.length : 0
        ].join("~")
      )
      .join(";;");
    const idsKey = `${currentBytesVer}#${currentPageIdx}#${modifiedImagesKey}#${customFontsKey}#${pRemovalsKey}#${marksSig}`;
    return { marks: chosen, ids: chosenIds, idsKey };
  }, [bytes, pdf, kind, compareOriginal, state.marks, state.removals, pageImages, currentPageIdx, currentBytesVer, modifiedImagesKey, customFonts]);

  // Bake active page committed text marks into a single-page preview PDF (cached until marks/page/images change).
  useEffect(() => {
    if (!bytes || !pdf || kind !== "pdf" || compareOriginal || !bakePlan.marks.length) {
      bakedFullCanvasRef.current = null;
      setBakedPdfEntry(prev => {
        if (prev?.doc) void prev.doc.loadingTask.destroy().catch(() => {});
        return null;
      });
      setRenderedBaked(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const pageRemovals = state.removals.filter(r => r.page === currentPageIdx && !r.id.startsWith("ocr-"));
          const pageImageRemovals = pageImages.filter(
            img =>
              img.page === currentPageIdx &&
              img.isOriginal &&
              img.originalBounds &&
              (img.isModified || img.deleted)
          );
          const bakedBytes = await exportPdf(
            bytes,
            [{ index: currentPageIdx, rotation: 0 }],
            bakePlan.marks,
            pageRemovals,
            pageImageRemovals,
            customFonts
          );
          if (cancelled) return;
          const nextDoc = await loadPdf(bakedBytes);
          if (cancelled) {
            await nextDoc.loadingTask.destroy().catch(() => {});
            return;
          }
          setBakedPdfEntry(prev => {
            if (prev?.doc) void prev.doc.loadingTask.destroy().catch(() => {});
            return {
              doc: nextDoc,
              bytesVer: currentBytesVer,
              pageIdx: currentPageIdx,
              idsKey: bakePlan.idsKey,
              ids: bakePlan.ids,
              marksMap: new Map(bakePlan.marks.map(m => [m.id, m]))
            };
          });
        } catch (err) {
          console.warn("Live WYSIWYG text bake skipped, falling back to SVG:", err);
        }
      })();
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bytes, pdf, kind, compareOriginal, bakePlan.idsKey, currentPageIdx, currentBytesVer]);

  // Render the baked single-page PDF onto bakedCanvasRef at the exact same DPR/viewport as the base canvas.
  const currentPageRenderKey = `${currentBytesVer}:${current?.index ?? active}:${current?.rotation ?? 0}:${zoom}`;
  useEffect(() => {
    const c = bakedCanvasRef.current;
    if (!bakedPdfEntry || !current || !c || kind !== "pdf" || compareOriginal || bakedPdfEntry.pageIdx !== current.index) {
      return;
    }
    let cancelled = false;
    const prevTask = bakedRenderTask.current;
    if (prevTask) {
      try { prevTask.cancel(); } catch {}
    }
    void (async () => {
      try {
        if (prevTask) {
          try { await prevTask.promise; } catch {}
        }
        if (cancelled) return;
        const page = await bakedPdfEntry.doc.getPage(1);
        if (cancelled) return;
        const view = page.getViewport({ scale: 1, rotation: (page.rotate + current.rotation) % 360 });
        const { targetW, targetH, renderScale } = computePdfCanvasScales(view.width, view.height, zoom);
        const viewport = page.getViewport({
          scale: renderScale,
          rotation: (page.rotate + current.rotation) % 360
        });
        const offscreen = document.createElement("canvas");
        offscreen.width = Math.max(1, Math.round(viewport.width));
        offscreen.height = Math.max(1, Math.round(viewport.height));
        const offCtx = offscreen.getContext("2d");
        if (!offCtx || cancelled) return;

        const task = page.render({ canvasContext: offCtx, canvas: offscreen, viewport });
        bakedRenderTask.current = task;
        await task.promise;
        if (cancelled) return;

        const fullCanvas = document.createElement("canvas");
        fullCanvas.width = targetW;
        fullCanvas.height = targetH;
        const fullCtx = fullCanvas.getContext("2d");
        if (fullCtx) {
          fullCtx.clearRect(0, 0, targetW, targetH);
          fullCtx.imageSmoothingEnabled = true;
          fullCtx.imageSmoothingQuality = "high";
          fullCtx.drawImage(offscreen, 0, 0, targetW, targetH);
          bakedFullCanvasRef.current = fullCanvas;
        }
        if (c.width !== targetW || c.height !== targetH) {
          c.width = targetW;
          c.height = targetH;
        }
        const visibleCtx = c.getContext("2d");
        if (visibleCtx) {
          visibleCtx.clearRect(0, 0, targetW, targetH);
          visibleCtx.drawImage(fullCanvas, 0, 0);
        }
        if (!cancelled) {
          setRenderedBaked({
            pageKey: currentPageRenderKey,
            idsKey: bakedPdfEntry.idsKey,
            ids: bakedPdfEntry.ids,
            marksMap: bakedPdfEntry.marksMap
          });
        }
      } catch (e) {
        if (!cancelled && !/RenderingCancelled|cancelled/i.test(String(e))) {
          console.warn("Live WYSIWYG baked canvas render failed:", e);
        }
      }
    })();
    return () => {
      cancelled = true;
      bakedRenderTask.current?.cancel();
    };
  }, [bakedPdfEntry, current?.index, current?.rotation, zoom, kind, compareOriginal, currentPageRenderKey]);

  const bakedCutoutState = useMemo(() => {
    const empty = { ids: new Set<string>(), rects: [] as Array<{ x: number; y: number; w: number; h: number }>, fallbackHideAll: false };
    if (!renderedBaked || compareOriginal || rendering || previewError) return empty;
    if (bakePlan.marks.length === 0 || renderedBaked.pageKey !== currentPageRenderKey || renderedBaked.idsKey !== bakePlan.idsKey) return empty;

    const interacted = new Set<string>();
    if (editingId && renderedBaked.ids.has(editingId)) interacted.add(editingId);
    if (draft && renderedBaked.ids.has(draft.id)) interacted.add(draft.id);
    if (groupDragDelta) {
      for (const id of multiSelectedIds) {
        if (renderedBaked.ids.has(id)) interacted.add(id);
      }
    }
    if (interacted.size === 0) return empty;

    const rot = (((current?.rotation || 0) % 360) + 360) % 360;
    const baseW = dimensions.baseWidth || 595;
    const baseH = dimensions.baseHeight || 842;
    const toViewportRect = (bx: number, by: number, bw: number, bh: number) => {
      const pts: Array<[number, number]> = [
        [bx, by],
        [bx + bw, by],
        [bx, by + bh],
        [bx + bw, by + bh],
      ].map(([px, py]) => {
        if (rot === 90) return [baseH - py, px];
        if (rot === 180) return [baseW - px, baseH - py];
        if (rot === 270) return [py, baseW - px];
        return [px, py];
      });
      const minX = Math.min(...pts.map(p => p[0]));
      const maxX = Math.max(...pts.map(p => p[0]));
      const minY = Math.min(...pts.map(p => p[1]));
      const maxY = Math.max(...pts.map(p => p[1]));
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    };

    const getTightMarkRect = (mk: Mark) => {
      const b = mk.kind === "text" ? getTextDimensions(mk, previewFontMap, customFontCssMap) : { w: mk.w || 40, h: mk.h || 24 };
      const padX = Math.max(3, (mk.size || 10) * 0.25);
      const padY = Math.max(3, (mk.size || 10) * 0.35);
      const rx = mk.x - padX;
      const ry = mk.y - padY;
      const rw = Math.max(b.w, mk.originalWidth || 0) + padX * 2;
      const rh = b.h + padY * 2;
      if (Math.abs(mk.angle || 0) > 0.1) {
        const rad = ((mk.angle || 0) * Math.PI) / 180;
        const cx = mk.x;
        const cy = mk.y + mk.size;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const corners = [
          [rx, ry], [rx + rw, ry], [rx, ry + rh], [rx + rw, ry + rh]
        ].map(([px, py]) => {
          const dx = px - cx, dy = py - cy;
          return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
        });
        const lx = Math.min(...corners.map(p => p[0]));
        const hx = Math.max(...corners.map(p => p[0]));
        const ly = Math.min(...corners.map(p => p[1]));
        const hy = Math.max(...corners.map(p => p[1]));
        return { x: lx, y: ly, w: hx - lx, h: hy - ly };
      }
      return { x: rx, y: ry, w: rw, h: rh };
    };

    const cutoutRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    for (const id of interacted) {
      const mk = renderedBaked.marksMap.get(id);
      if (!mk) return { ids: interacted, rects: [], fallbackHideAll: true };
      const rBase = getTightMarkRect(mk);
      cutoutRects.push(toViewportRect(rBase.x, rBase.y, rBase.w, rBase.h));
    }

    for (const [otherId, otherMk] of renderedBaked.marksMap.entries()) {
      if (interacted.has(otherId)) continue;
      if (otherMk.sourceId?.startsWith("cover-") || otherMk.id.startsWith("cover-")) continue;
      const oBase = getTightMarkRect(otherMk);
      const oRect = toViewportRect(oBase.x, oBase.y, oBase.w, oBase.h);
      for (const cRect of cutoutRects) {
        const ovW = Math.min(cRect.x + cRect.w, oRect.x + oRect.w) - Math.max(cRect.x, oRect.x);
        const ovH = Math.min(cRect.y + cRect.h, oRect.y + oRect.h) - Math.max(cRect.y, oRect.y);
        if (ovW > 0 && ovH > 0) {
          return { ids: interacted, rects: [], fallbackHideAll: true };
        }
      }
    }
    return { ids: interacted, rects: cutoutRects, fallbackHideAll: false };
  }, [renderedBaked, compareOriginal, rendering, previewError, bakePlan.marks.length, bakePlan.idsKey, currentPageRenderKey, editingId, draft, groupDragDelta, multiSelectedIds, current?.rotation, dimensions.baseWidth, dimensions.baseHeight, previewFontMap, customFontCssMap]);

  useLayoutEffect(() => {
    const c = bakedCanvasRef.current;
    const full = bakedFullCanvasRef.current;
    if (!c || !full || !renderedBaked || renderedBaked.pageKey !== currentPageRenderKey) return;
    if (c.width !== full.width || c.height !== full.height) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(full, 0, 0);
    if (!bakedCutoutState.fallbackHideAll && bakedCutoutState.rects.length > 0 && dimensions.width > 0 && dimensions.height > 0) {
      const sx = c.width / dimensions.width;
      const sy = c.height / dimensions.height;
      for (const r of bakedCutoutState.rects) {
        ctx.clearRect(Math.floor(r.x * sx), Math.floor(r.y * sy), Math.ceil(r.w * sx), Math.ceil(r.h * sy));
      }
    }
  }, [renderedBaked, currentPageRenderKey, bakedCutoutState, dimensions.width, dimensions.height]);

  function bakedPlanReadyMatches() {
    return Boolean(
      renderedBaked &&
      bakePlan.marks.length > 0 &&
      renderedBaked.pageKey === currentPageRenderKey &&
      renderedBaked.idsKey === bakePlan.idsKey
    );
  }
  const bakedCanvasActive = Boolean(
    !compareOriginal &&
    !rendering &&
    !previewError &&
    !bakedCutoutState.fallbackHideAll &&
    bakedPlanReadyMatches()
  );
  const activeBakedIds = useMemo(() => {
    if (!bakedCanvasActive || !renderedBaked) return null;
    if (bakedCutoutState.ids.size === 0) return renderedBaked.ids;
    const kept = new Set<string>();
    for (const id of renderedBaked.ids) {
      if (!bakedCutoutState.ids.has(id)) kept.add(id);
    }
    return kept;
  }, [bakedCanvasActive, renderedBaked, bakedCutoutState.ids]);

  const pageEditedImages = imageEdits.filter(img => img.page === currentPageIdx && !img.deleted);
  const unmodifiedDetectedImages = detectedImages.filter(
    det => det.page === currentPageIdx && !imageEdits.some(ed => ed.page === currentPageIdx && ed.id === det.id)
  );
  const isNewDraftMark = Boolean(draft && !state.marks.some(m => m.id === draft.id));
  const visibleMarks = [
    ...state.marks
      .filter(m => m.page === currentPageIdx)
      .map(m => (draft && draft.id === m.id ? draft : m))
  ];
  const sortedPageLayers = sortUnifiedLayers(visibleMarks, pageEditedImages);
  const panelLayers = sortedPageLayers.filter(
    item => !(item.itemType === "mark" && (item.mark.sourceId?.startsWith("cover-") || item.mark.id.startsWith("cover-")))
  );
  const renderSlices = groupRenderSlices(sortedPageLayers);

  function getMarkBounds(m: Mark): { x: number; y: number; w: number; h: number } {
    if (m.kind === "text") {
      const d = getTextDimensions(m, previewFontMap, customFontCssMap);
      return { x: m.x, y: m.y, w: d.w, h: d.h };
    }
    if (m.kind === "draw") {
      return getDrawBounds(m);
    }
    if (m.kind === "shape" && (m.shapeType === "line" || m.shapeType === "arrow")) {
      return getLineShapeBounds(m);
    }
    return { x: m.x, y: m.y, w: m.w || 40, h: m.h || 24 };
  }

  function drawMark(m: Mark) {
    if (m.hidden) return null;
    const isBakedOnCanvas = Boolean(activeBakedIds && activeBakedIds.has(m.id));
    const isCover = Boolean(m.sourceId?.startsWith("cover-") || m.id.startsWith("cover-"));
    if (isCover && isBakedOnCanvas) return null;
    const isSelected = selected === m.id;
    const isMultiSelected = multiSelectedIds.includes(m.id);
    const isEditing = editingId === m.id;
    const isText = m.kind === "text";
    const isLineOrArrow = m.kind === "shape" && (m.shapeType === "line" || m.shapeType === "arrow");
    const box = getMarkBounds(m);
    const isLocked = Boolean(m.locked);
    const customFam = m.customFontId ? customFontCssMap.get(m.customFontId) : undefined;
    const regFace = (!m.fontOverridden && m.originalFontName)
      ? previewFontMap.get(normalizePdfFontKey(m.originalFontName))
      : undefined;
    const markFontFamily = customFam
      ? `"${customFam}", sans-serif`
      : resolvePreviewCssFontFamily(m.font, m.originalFontName, m.fontOverridden, regFace);
    const lineMult = (typeof m.lineHeight === "number" && Number.isFinite(m.lineHeight) && m.lineHeight >= 0.7 && m.lineHeight <= 4)
      ? m.lineHeight
      : 1.25;
    const letterSp = (typeof m.letterSpacing === "number" && Number.isFinite(m.letterSpacing)) ? m.letterSpacing : 0;

    const handleMarkPointerDown = (e: React.PointerEvent) => {
      if (eyedropperTarget) return;
      if (tool !== "select" || isEditing || isCover || e.button === 2) return;
      e.stopPropagation();
      e.preventDefault();
      setContextMenu(null);
      setSelectedOriginal(null);
      setSelectedImageId(null);

      // Shift+Click toggles item in multi-selection
      if (e.shiftKey && !isLocked) {
        setMultiSelectedIds((prev) => {
          const base = prev.length > 0 ? prev : (selectedRef.current && selectedRef.current !== m.id ? [selectedRef.current] : []);
          const next = base.includes(m.id) ? base.filter((id) => id !== m.id) : [...base, m.id];
          if (next.length === 1) {
            setSelected(next[0]);
            return [];
          }
          setSelected(null);
          return next;
        });
        return;
      }

      // Dragging any item inside an active multi-selection moves the entire group together
      if (multiSelectedIdsRef.current.length >= 2 && multiSelectedIdsRef.current.includes(m.id)) {
        if (isLocked) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        gesture.current = {
          groupMove: true,
          ids: multiSelectedIdsRef.current,
          start: basePoint(e),
          initialSnapshot: stateRef.current,
          dx: 0,
          dy: 0
        };
        return;
      }

      setMultiSelectedIds([]);
      setSelected(m.id);
      if (isLocked) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      gesture.current = {
        move: true,
        mark: m,
        start: basePoint(e),
        initialSnapshot: stateRef.current
      };
      applyDraft(m);
    };

    const handleMarkContextMenu = (e: React.MouseEvent) => {
      if (tool !== "select" || isCover || isEditing) return;
      e.preventDefault();
      e.stopPropagation();
      setMultiSelectedIds([]);
      setSelected(m.id);
      setSelectedOriginal(null);
      setSelectedImageId(null);
      setContextMenu({ x: e.clientX, y: e.clientY, targetType: "mark", targetId: m.id });
    };

    const renderShapeVisual = () => {
      const st = m.shapeType || "rect";
      const sw = m.strokeWidth ?? m.size ?? 2;
      const op = m.opacity ?? 1;
      const hasFill = Boolean(m.fillColor && m.fillColor !== "transparent" && m.fillColor !== "none");
      if (st === "ellipse") {
        return (
          <ellipse
            cx={m.x + m.w / 2}
            cy={m.y + m.h / 2}
            rx={Math.max(1, m.w / 2)}
            ry={Math.max(1, m.h / 2)}
            fill={hasFill ? m.fillColor : "transparent"}
            stroke={m.color || "#30294d"}
            strokeWidth={sw}
            opacity={op}
          />
        );
      }
      if (st === "line" || st === "arrow") {
        const x1 = m.x;
        const y1 = m.y;
        const x2 = m.x2 ?? (m.x + m.w);
        const y2 = m.y2 ?? (m.y + m.h);
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(8, sw * 4.2);
        const spread = Math.PI / 6.5;
        const ax1 = x2 - headLen * Math.cos(ang - spread);
        const ay1 = y2 - headLen * Math.sin(ang - spread);
        const ax2 = x2 - headLen * Math.cos(ang + spread);
        const ay2 = y2 - headLen * Math.sin(ang + spread);
        return (
          <>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="transparent"
              strokeWidth={Math.max(14, sw + 10)}
              strokeLinecap="round"
            />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={m.color || "#30294d"}
              strokeWidth={sw}
              strokeLinecap="round"
              opacity={op}
            />
            {st === "arrow" && (
              <polygon
                points={`${x2},${y2} ${ax1},${ay1} ${ax2},${ay2}`}
                fill={m.color || "#30294d"}
                opacity={op}
              />
            )}
          </>
        );
      }
      return (
        <rect
          x={m.x}
          y={m.y}
          width={m.w}
          height={m.h}
          fill={hasFill ? m.fillColor : "transparent"}
          stroke={m.color || "#30294d"}
          strokeWidth={sw}
          opacity={op}
        />
      );
    };

    const groupShift = isMultiSelected && groupDragDelta
      ? `translate(${groupDragDelta.dx} ${groupDragDelta.dy})`
      : "";
    const rotTransform = isText && m.angle ? `rotate(${m.angle} ${m.x} ${m.y + m.size})` : "";
    const gTransform = [groupShift, rotTransform].filter(Boolean).join(" ") || undefined;

    return (
      <g
        key={m.id}
        transform={gTransform}
        className={tool === "select" && !isCover ? "selectable-mark" : ""}
        style={isLocked ? { cursor: "default" } : undefined}
        pointerEvents={isCover || eyedropperTarget ? "none" : undefined}
        onPointerDown={handleMarkPointerDown}
        onContextMenu={handleMarkContextMenu}
        onDoubleClick={e => {
          if (tool !== "select" || !isText || isCover || isLocked) return;
          e.stopPropagation();
          startInlineEditMark(m, e.clientX, e.clientY);
        }}
      >
        {isText ? (
          isEditing ? null : isBakedOnCanvas ? (
            <rect
              x={m.x}
              y={m.y}
              width={box.w}
              height={box.h}
              fill="transparent"
              stroke="none"
            />
          ) : (
            <>
              {(m.bg || (rendering && m.sourceId && !m.ocrSourceCropDataUrl)) && (
                <rect
                  x={m.x - 1}
                  y={m.y - 1}
                  width={Math.max(box.w, m.originalWidth || 0) + 2}
                  height={box.h + 2}
                  fill={m.bg || m.ocrBackgroundColor || "#ffffff"}
                />
              )}
              {m.ocrSourceCropDataUrl && !m.ocrTextDirty ? (
                <image
                  href={m.ocrSourceCropDataUrl}
                  x={m.x}
                  y={m.y}
                  width={m.w}
                  height={m.h}
                  preserveAspectRatio="none"
                />
              ) : (() => {
                const textAnchorX = m.align === "center" ? m.x + box.w / 2 : m.align === "right" ? m.x + box.w : m.x;
                const textBaselineY = m.y + m.size;
                const effScaleX = computePreviewScaleX(m, previewFontMap, customFontCssMap);
                // Mild 2x superscale only below 12pt to prevent Chrome minimumFontSize inflation while
                // keeping fallback transition text soft (committed text renders natively via PDF.js canvas).
                const SVG_SUPERSCALE = m.size < 12 ? 2 : 1;
                const scaleTransform = (SVG_SUPERSCALE > 1 || Math.abs(effScaleX - 1) >= 0.015)
                  ? `translate(${textAnchorX} ${textBaselineY}) scale(${effScaleX / SVG_SUPERSCALE} ${1 / SVG_SUPERSCALE}) translate(${-textAnchorX} ${-textBaselineY})`
                  : undefined;
                return (
                  <text
                    x={textAnchorX}
                    textAnchor={m.align === "center" ? "middle" : m.align === "right" ? "end" : "start"}
                    y={textBaselineY}
                    transform={scaleTransform}
                    fontSize={m.size * SVG_SUPERSCALE}
                    fontFamily={markFontFamily}
                    fontWeight={m.bold ? 700 : 400}
                    fontStyle={m.italic ? "italic" : "normal"}
                    textDecoration={[m.underline ? "underline" : "", m.strikethrough ? "line-through" : ""].filter(Boolean).join(" ") || undefined}
                    letterSpacing={letterSp ? `${letterSp * SVG_SUPERSCALE}px` : undefined}
                    textRendering="geometricPrecision"
                    fill={m.color}
                    opacity={m.opacity ?? 1}
                  >
                    {(m.text || "").split("\n").map((line, i) => (
                      <tspan
                        key={i}
                        x={textAnchorX}
                        dy={i ? m.size * lineMult * SVG_SUPERSCALE : 0}
                      >
                        {line || " "}
                      </tspan>
                    ))}
                  </text>
                );
              })()}
            </>
          )
        ) : m.kind === "whiteout" ? (
          <rect
            x={m.x}
            y={m.y}
            width={m.w}
            height={m.h}
            fill={m.color || "#ffffff"}
            opacity={m.opacity ?? 1}
            stroke={m.strokeWidth ? (m.borderColor || "#cbd5e1") : "none"}
            strokeWidth={m.strokeWidth || 0}
          />
        ) : m.kind === "shape" ? (
          renderShapeVisual()
        ) : m.kind === "highlight" ? (
          m.image ? (
            <image href={m.image} x={m.x} y={m.y} width={m.w} height={m.h} opacity={m.opacity ?? 1} preserveAspectRatio="none" />
          ) : (
            <rect
              x={m.x}
              y={m.y}
              width={m.w}
              height={m.h}
              fill={m.color}
              opacity={m.opacity ?? 0.35}
              style={isCover || m.kind === "highlight" ? undefined : { mixBlendMode: "multiply" }}
            />
          )
        ) : m.kind === "signature" || m.kind === "stamp" ? (
          <image
            href={m.image}
            x={m.x}
            y={m.y}
            width={m.w}
            height={m.h}
            opacity={m.opacity ?? 1}
            transform={m.angle ? `rotate(${m.angle} ${m.x + m.w / 2} ${m.y + m.h / 2})` : undefined}
          />
        ) : (
          <>
            <polyline
              points={m.points?.map(p => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="transparent"
              strokeWidth={Math.max(14, (m.size || 2) + 10)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={m.points?.map(p => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={m.color}
              strokeWidth={m.size}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={m.opacity ?? 1}
            />
          </>
        )}

        {(isSelected || isMultiSelected) && !isCover && !isEditing && (
          <>
            <rect
              className={`selection-frame ${isLocked ? "is-locked" : ""} ${isMultiSelected && !isSelected ? "is-multi" : ""}`}
              x={box.x - 4}
              y={box.y - 2}
              width={box.w + 8}
              height={box.h + 4}
              rx={2}
              pointerEvents="all"
              onPointerDown={handleMarkPointerDown}
              onContextMenu={handleMarkContextMenu}
              onDoubleClick={e => {
                if (isText && !isLocked && !isMultiSelected) {
                  e.stopPropagation();
                  startInlineEditMark(m, e.clientX, e.clientY);
                }
              }}
            />
            {isSelected && !isMultiSelected && !isEditing && !isLocked && m.kind !== "draw" && !isLineOrArrow &&
              renderResizeHandles(
                box.x - 4,
                box.y - 2,
                box.w + 8,
                box.h + 4,
                corner => e => startResizeMark(m, corner, e)
              )}
          </>
        )}
      </g>
    );
  }

  const selectedOriginalAsMark: Mark | null = selectedOriginal
    ? {
        id: selectedOriginal.id,
        page: selectedOriginal.page,
        kind: "text",
        x: selectedOriginal.x,
        y: selectedOriginal.y,
        w: selectedOriginal.w,
        h: selectedOriginal.h,
        size: Math.round(selectedOriginal.size * 100) / 100,
        scaleX: selectedOriginal.scaleX ?? 1,
        originalWidth: selectedOriginal.originalWidth ?? selectedOriginal.w,
        color: selectedOriginal.color || "#000000",
        text: selectedOriginal.text,
        font: classifyPdfFontFamily(selectedOriginal.originalFontName || selectedOriginal.fontName || selectedOriginal.fontFamily),
        originalFontName: selectedOriginal.originalFontName || selectedOriginal.fontName,
        bold: Boolean(selectedOriginal.bold),
        italic: Boolean(selectedOriginal.italic),
        angle: selectedOriginal.angle
      }
    : null;

  const panelMark = activeMark || selectedOriginalAsMark;
  const activeSelectedImage = selectedImageId ? (imageEdits.find(i => i.id === selectedImageId && !i.deleted) || null) : null;

  if (error)
    return (
      <div className="editor-error">
        <FileText size={38} />
        <h2>Dosyayı açamadık</h2>
        <p>{error}</p>
        <div style={{ display: "flex", gap: "12px" }}>
          <button className="secondary" onClick={onClose}>
            Araçlara dön
          </button>
          <button className="primary" onClick={() => onOpen?.(intent)}>
            Başka dosya seç
          </button>
        </div>
      </div>
    );

  return (
    <div className="editor-shell">
      <div className="editor-heading">
        <IconButton label="Araçlara dön" onClick={() => (dirty ? setExit(true) : onClose())}>
          <ArrowLeft size={19} />
        </IconButton>
        <span className={`tool-icon ${kind === "pdf" ? "violet" : "blue"}`}>
          <FileText size={22} />
        </span>
        <div className="editor-title">
          <input aria-label="Belge adı" value={name} onChange={e => setName(e.target.value)} />
          <span>
            {kind === "pdf" ? `${state.pages.length} sayfa · PDF` : `${count} kelime · Word`}
            <i /> {dirty ? "İndirilmemiş değişiklikler" : "Cihazında açık"}
          </span>
        </div>
        <AutosaveIndicator />
        {kind === "pdf" && (
          <div style={{ display: "flex", gap: "6px", alignItems: "center", flexShrink: 0 }}>
            <button
              type="button"
              className="secondary whitespace-nowrap"
              style={{ minHeight: "34px", padding: "0 10px", fontSize: "12px", gap: "6px" }}
              onClick={() => setShowFindReplace(prev => !prev)}
              title="Metin / Fiyat Değiştir (Bul ve Değiştir - Ctrl+F)"
            >
              <Search size={14} className="text-amber-400" />
              <span className="hidden xl:inline">Metin Değiştir</span>
              <span className="xl:hidden">Bul</span>
            </button>
            <button
              type="button"
              className="secondary group whitespace-nowrap hover:border-violet-300 hover:bg-violet-50/50"
              style={{ minHeight: "34px", padding: "0 10px", fontSize: "12px", gap: "6px" }}
              onClick={() => void openWithLiveBytes(() => setActiveProfessionalTool('enhancer'))}
              title="Bulanık Yazıları ve Görselleri Kristal Netliğe Kavuştur"
            >
              <Sparkles size={14} className="text-violet-500 group-hover:scale-110 transition-transform" />
              <span className="hidden lg:inline">Netleştir</span>
            </button>
            <button
              type="button"
              className="secondary whitespace-nowrap"
              style={{ minHeight: "34px", padding: "0 10px", fontSize: "12px", gap: "6px" }}
              onClick={() => void openWithLiveBytes(() => setShowPageOrganizer(true))}
              title="Gelişmiş Sayfa Düzenleyici (Ayır, Döndür, Sil, Sırala)"
            >
              <Layers size={14} />
              <span className="hidden lg:inline">Sayfalar</span>
            </button>
            <button
              type="button"
              className="secondary whitespace-nowrap"
              style={{ minHeight: "34px", padding: "0 10px", fontSize: "12px", gap: "6px" }}
              onClick={() => void openWithLiveBytes(() => setShowCompress(true))}
              title="PDF Boyutunu Sıkıştır"
            >
              <Archive size={14} />
              <span className="hidden xl:inline">Sıkıştır</span>
            </button>
            <button
              type="button"
              className="secondary whitespace-nowrap bg-blue-500/10 border-blue-400/40 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
              style={{ minHeight: "34px", padding: "0 10px", fontSize: "12px", gap: "6px" }}
              onClick={() => setShowToolHub(true)}
              title="Tüm Atölye Araçları: Kaşe, Güvenlik, Filigran, OCR, Formlar (Ctrl+K)"
            >
              <Sparkles size={14} />
              <span>Araçlar</span>
            </button>
            <IconButton label="Yazdır (Ctrl+P)" onClick={() => void handlePrint()}>
              <Printer size={16} />
            </IconButton>
            <IconButton
              label="Belge Özellikleri & Metadata (Ctrl+I)"
              onClick={() => void openWithLiveBytes(() => setShowDocProperties(true))}
            >
              <Info size={16} />
            </IconButton>
            <IconButton label="Klavye Kısayolları (?)" onClick={() => setShowShortcuts(true)}>
              <Keyboard size={16} />
            </IconButton>
          </div>
        )}
        <button className="primary whitespace-nowrap shrink-0" disabled={!!busy} onClick={() => setExportOpen(true)}>
          <Download size={16} />
          <span>Dışa aktar</span>
        </button>
      </div>

      {kind === "pdf" ? (
        <>
          <fieldset disabled={!!busy} className="editor-toolbar">
            <div className="tool-buttons shrink-0">
              {[
                { id: "select", label: "Seç", icon: MousePointer2 },
                { id: "text", label: "Metin", icon: Type },
                { id: "whiteout", label: "Kapat", icon: Eraser },
                { id: "redact", label: "Sansür", icon: ShieldAlert },
                { id: "note", label: "Not", icon: MessageSquare },
                { id: "link", label: "Link", icon: Link2 },
                { id: "insert-image", label: "Görsel", icon: ImagePlus },
                { id: "shape", label: "Şekil", icon: Shapes },
                { id: "highlight", label: "Vurgula", icon: Highlighter },
                { id: "draw", label: "Çiz", icon: PenLine },
                { id: "signature", label: "İmza", icon: PenLine },
                { id: "stamp", label: "Kaşe", icon: StampIcon }
              ].map(t => (
                <button
                  key={t.id}
                  className={tool === t.id ? "active" : ""}
                  aria-pressed={tool === t.id}
                  title={
                    t.id === "select"
                      ? "Seç / Düzenle (V)"
                      : t.id === "text"
                      ? "Metin ekle (T)"
                      : t.id === "whiteout"
                      ? "Kapat / Beyazlat — görsel örtme (W)"
                      : t.id === "redact"
                      ? "Kalıcı Sansür — alttaki metin ve linkleri tamamen siler (X)"
                      : t.id === "note"
                      ? "Yapışkan Not / Yorum bırak (N)"
                      : t.id === "link"
                      ? "Tıklanabilir Web / Sayfa / E-posta bağlantısı çiz (L)"
                      : t.id === "insert-image"
                      ? "Sayfaya PNG / JPG / WebP görsel ekle (veya Ctrl+V ile ekran görüntüsü yapıştır)"
                      : t.id === "shape"
                      ? "Dikdörtgen, daire, çizgi, ok ve form işaretleri (R)"
                      : t.id === "highlight"
                      ? "Fosforlu vurgu (H)"
                      : t.id === "draw"
                      ? "Serbest çizim kalemi (P)"
                      : t.id === "signature"
                      ? "Görsel imza yerleştir (S)"
                      : t.label
                  }
                  onClick={() => {
                    if (t.id === "stamp") {
                      setShowStampModal(true);
                      return;
                    }
                    if (t.id === "insert-image") {
                      insertImageInputRef.current?.click();
                      return;
                    }
                    setTool(t.id as Tool);
                    setCompareOriginal(false);
                    finishInlineEdit();
                    setSelected(null);
                    setSelectedOriginal(null);
                    setSelectedImageId(null);
                    if (t.id === "signature" && !sig) {
                      setSignOpen(true);
                    }
                  }}
                >
                  <t.icon size={15} />
                  <span>{t.label}</span>
                  {t.id === "redact" && pendingRedactions.length > 0 && (
                    <span className="layers-count-pill" style={{ background: "#fee2e2", color: "#b91c1c" }}>
                      {pendingRedactions.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="toolbar-spacer" />

            {/* AcroForm Designer / Filler Mode Toggle */}
            <button
              type="button"
              className={`toolbar-chip-btn ${formMode !== "none" ? "active" : ""}`}
              aria-label="PDF Formları (Tasarla veya Doldur)"
              aria-pressed={formMode !== "none"}
              title={
                formMode === "none"
                  ? "PDF Form Modu (Doldur / Tasarla)"
                  : formMode === "fill"
                  ? "Form Doldurma aktif — Tasarım moduna geçmek için tıkla"
                  : "Form Tasarımı aktif — Kapatmak için tıkla"
              }
              onClick={() => {
                setFormMode((m) => (m === "none" ? (formFields.length > 0 ? "fill" : "design") : m === "fill" ? "design" : "none"));
              }}
            >
              <FormInput size={14} />
              <span className="hidden 2xl:inline">
                {formMode === "fill" ? "Form: Doldur" : formMode === "design" ? "Form: Tasarla" : "Formlar"}
              </span>
              {formFields.length > 0 && (
                <span className="layers-count-pill">{formFields.length}</span>
              )}
            </button>

            {/* Precision cm Rulers & Grid Toggle */}
            <button
              type="button"
              className={`toolbar-chip-btn ${showRulers ? "active" : ""}`}
              aria-pressed={showRulers}
              title="Hassas cm Cetveli ve Hizalama Izgarası"
              onClick={() => setShowRulers((v) => !v)}
            >
              <Ruler size={14} />
              <span className="hidden 2xl:inline">Cetvel</span>
            </button>

            {/* Before/After Original Preview */}
            <button
              type="button"
              className={`toolbar-chip-btn ${compareOriginal ? "active" : ""}`}
              aria-pressed={compareOriginal}
              title="Orijinal PDF ile karşılaştır (Kısayol: \\)"
              onClick={() => setCompareOriginal(v => !v)}
            >
              {compareOriginal ? <EyeOff size={14} /> : <Eye size={14} />}
              <span className="hidden 2xl:inline">Orijinal</span>
            </button>

            {/* Docked Comments / Annotations Side Panel Toggle */}
            <button
              type="button"
              className={`toolbar-chip-btn ${showCommentsPanel ? "active" : ""}`}
              aria-pressed={showCommentsPanel}
              title="Yorumlar & İnceleme Paneli"
              onClick={() => {
                setShowCommentsPanel(v => {
                  const next = !v;
                  if (next) {
                    setShowLayersPanel(false);
                    setShowVaultPanel(false);
                  }
                  return next;
                });
              }}
            >
              <MessageSquare size={14} />
              <span className="hidden 2xl:inline">Yorumlar</span>
              {pdfAnnotations.length > 0 && (
                <span className="layers-count-pill">{pdfAnnotations.length}</span>
              )}
            </button>

            {/* Unified Layers Panel Toggle */}
            <button
              type="button"
              className={`toolbar-chip-btn ${showLayersPanel ? "active" : ""}`}
              aria-pressed={showLayersPanel}
              title="Sayfa Katmanları Paneli (Öne Getir / Arkaya Gönder / Kilitle / Gizle)"
              onClick={() => {
                setShowLayersPanel(v => {
                  const next = !v;
                  if (next) {
                    setShowVaultPanel(false);
                    setShowCommentsPanel(false);
                  }
                  return next;
                });
              }}
            >
              <Layers size={14} />
              <span className="hidden 2xl:inline">Katmanlar</span>
              {panelLayers.length > 0 && (
                <span className="layers-count-pill">{panelLayers.length}</span>
              )}
            </button>

            {/* Saved Signature, Logo & Snippet Vault Toggle */}
            <button
              type="button"
              className={`toolbar-chip-btn ${showVaultPanel ? "active" : ""}`}
              aria-pressed={showVaultPanel}
              title="Kayıtlı İmza, Logo ve Hazır Metin Kasası"
              onClick={() => {
                setShowVaultPanel(v => {
                  const next = !v;
                  if (next) {
                    setShowLayersPanel(false);
                    setShowCommentsPanel(false);
                  }
                  return next;
                });
              }}
            >
              <Bookmark size={14} />
              <span className="hidden 2xl:inline">Kasa</span>
              {vaultAssets.length > 0 && (
                <span className="layers-count-pill">{vaultAssets.length}</span>
              )}
            </button>

            <div className="toolbar-divider shrink-0" />

            {/* Page Actions dropdown */}
            <PageActionsMenu
              activePage={active}
              pageCount={state.pages.length}
              onRotate={rotate}
              onMovePage={movePage}
              onSeparatePage={() => {
                setRange(String(active + 1));
                setFormat("pdf");
                setExportOpen(true);
              }}
              onDeletePage={removePage}
              disabled={!current || !!busy}
            />

            <div className="toolbar-divider shrink-0" />

            {/* Undo / Redo */}
            <IconButton label="Geri al (Ctrl+Z)" onClick={undo} disabled={!history.length}>
              <Undo2 size={16} />
            </IconButton>
            <IconButton label="Yinele (Ctrl+Y)" onClick={redo} disabled={!future.length}>
              <Redo2 size={16} />
            </IconButton>
          </fieldset>

          {/* Dedicated full-width Contextual Formatting Ribbon (zero clipping!) */}
          <fieldset disabled={!!busy} className="editor-subbar">
            {activeSelectedImage ? (
              <ImageControls
                image={activeSelectedImage}
                onUpdate={(up) => {
                  const isUnlockOnly = Object.keys(up).length === 1 && up.locked === false;
                  if (activeSelectedImage.locked && !isUnlockOnly) {
                    toast.info("Bu görsel kilitli. Düzenlemek için önce kilidi açın.");
                    return;
                  }
                  const isOpacityOnly = Object.keys(up).length === 1 && "opacity" in up;
                  const isLockOnly = Object.keys(up).length === 1 && "locked" in up;
                  if (!isOpacityOnly) {
                    const snap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
                    setHistory(h => {
                      const nextH = [...h.slice(-39), snap];
                      historyRef.current = nextH;
                      return nextH;
                    });
                    setFuture([]);
                    futureRef.current = [];
                  }
                  setImageEdits(prev => {
                    const next = prev.map(i =>
                      i.id === activeSelectedImage.id
                        ? { ...i, ...up, ...(isLockOnly ? {} : { isModified: true }) }
                        : i
                    );
                    imageEditsRef.current = next;
                    return next;
                  });
                  setDirty(true);
                }}
                onBringForward={() => handleReorderLayer(activeSelectedImage.id, "image", "forward")}
                onSendBackward={() => handleReorderLayer(activeSelectedImage.id, "image", "backward")}
                onCrop={() => setCroppingImageId(activeSelectedImage.id)}
                onSaveToVault={() => void handleSaveSelectedImageToVault()}
                onDuplicate={duplicateSelected}
                onDelete={(id) => handleDeleteLayer(id, "image")}
                onDeselect={() => setSelectedImageId(null)}
              />
            ) : multiSelectedIds.length >= 2 ? (
              <MultiSelectControls
                count={multiSelectedIds.length}
                onAlign={handleMultiAlign}
                onDuplicateAll={duplicateMultiSelected}
                onDeleteAll={deleteMultiSelected}
                onClear={() => setMultiSelectedIds([])}
              />
            ) : tool === "select" ? (
              panelMark?.kind === "signature" || panelMark?.kind === "stamp" ? (
                <SignatureControls
                  hasSignature={!!sig}
                  selectedSignatureMark={panelMark}
                  onOpenSignDialog={() => setSignOpen(true)}
                  onUpdateFormat={updateActiveFormat}
                  onBringForward={() => handleReorderLayer(panelMark.id, "mark", "forward")}
                  onSendBackward={() => handleReorderLayer(panelMark.id, "mark", "backward")}
                  onToggleLock={() => handleToggleLayerLock(panelMark.id, "mark")}
                  onSaveToVault={() => void handleSaveSelectedSignatureToVault()}
                  onDeleteSignature={deleteSelected}
                  onDone={() => {
                    finishInlineEdit();
                    setSelected(null);
                    setSelectedOriginal(null);
                  }}
                />
              ) : panelMark?.kind === "whiteout" ? (
                <WhiteoutControls
                  mode={whiteoutMode}
                  onModeChange={setWhiteoutMode}
                  color={whiteoutColor}
                  onColorChange={setWhiteoutColor}
                  opacity={whiteoutOpacity}
                  onOpacityChange={setWhiteoutOpacity}
                  withBorder={whiteoutBorder}
                  onWithBorderChange={setWhiteoutBorder}
                  onPickEyedropper={() => setEyedropperTarget(t => (t === "selected" ? null : "selected"))}
                  eyedropperActive={eyedropperTarget === "selected"}
                  selectedMark={panelMark}
                  onUpdateMark={updateActiveFormat}
                  onBringForward={() => handleReorderLayer(panelMark.id, "mark", "forward")}
                  onSendBackward={() => handleReorderLayer(panelMark.id, "mark", "backward")}
                  onToggleLock={() => handleToggleLayerLock(panelMark.id, "mark")}
                  onDuplicate={duplicateSelected}
                  onDelete={deleteSelected}
                  onDone={() => {
                    setSelected(null);
                    setSelectedOriginal(null);
                  }}
                />
              ) : panelMark?.kind === "shape" ? (
                <ShapeControls
                  shapeType={shapeType}
                  onShapeTypeChange={setShapeType}
                  strokeColor={shapeStrokeColor}
                  onStrokeColorChange={setShapeStrokeColor}
                  fillColor={shapeFillColor}
                  onFillColorChange={setShapeFillColor}
                  strokeWidth={shapeStrokeWidth}
                  onStrokeWidthChange={setShapeStrokeWidth}
                  opacity={shapeOpacity}
                  onOpacityChange={setShapeOpacity}
                  onPickEyedropper={() => setEyedropperTarget(t => (t === "selected" ? null : "selected"))}
                  eyedropperActive={eyedropperTarget === "selected"}
                  selectedMark={panelMark}
                  onUpdateMark={updateActiveFormat}
                  onBringForward={() => handleReorderLayer(panelMark.id, "mark", "forward")}
                  onSendBackward={() => handleReorderLayer(panelMark.id, "mark", "backward")}
                  onToggleLock={() => handleToggleLayerLock(panelMark.id, "mark")}
                  onDuplicate={duplicateSelected}
                  onDelete={deleteSelected}
                  onDone={() => {
                    setSelected(null);
                    setSelectedOriginal(null);
                  }}
                />
              ) : panelMark && (panelMark.kind === "draw" || panelMark.kind === "highlight") ? (
                <MarkSelectionControls
                  mark={panelMark}
                  onUpdate={updateActiveFormat}
                  onBringForward={() => handleReorderLayer(panelMark.id, "mark", "forward")}
                  onSendBackward={() => handleReorderLayer(panelMark.id, "mark", "backward")}
                  onToggleLock={() => handleToggleLayerLock(panelMark.id, "mark")}
                  onDuplicate={duplicateSelected}
                  onDelete={deleteSelected}
                  onDone={() => {
                    setSelected(null);
                    setSelectedOriginal(null);
                  }}
                />
              ) : (
                <TextEditControls
                  selectedMark={panelMark}
                  onUpdateFormat={updateActiveFormat}
                  onDuplicate={duplicateSelected}
                  onBringForward={activeMark ? () => handleReorderLayer(activeMark.id, "mark", "forward") : undefined}
                  onSendBackward={activeMark ? () => handleReorderLayer(activeMark.id, "mark", "backward") : undefined}
                  onToggleLock={activeMark ? () => handleToggleLayerLock(activeMark.id, "mark") : undefined}
                  customFonts={customFonts}
                  onUploadCustomFont={() => customFontInputRef.current?.click()}
                  onPickEyedropper={() => setEyedropperTarget(t => (t === "selected" ? null : "selected"))}
                  eyedropperActive={eyedropperTarget === "selected"}
                  onDelete={deleteSelected}
                  onDone={() => {
                    finishInlineEdit();
                    setSelected(null);
                    setSelectedOriginal(null);
                  }}
                  hasSelectableText={textLoading || rendering || Boolean(pendingEncryptedBytes) || !pdf ? true : textItems.length > 0}
                  onStartOcr={() => setShowOcr(true)}
                />
              )
            ) : tool === "text" ? (
              <TextAddControls
                font={font}
                onFontChange={setFont}
                customFontId={customFontId}
                onCustomFontChange={setCustomFontId}
                customFonts={customFonts}
                onUploadCustomFont={() => customFontInputRef.current?.click()}
                size={size}
                onSizeChange={setSize}
                lineHeight={textLineHeight}
                onLineHeightChange={setTextLineHeight}
                letterSpacing={textLetterSpacing}
                onLetterSpacingChange={setTextLetterSpacing}
                bold={bold}
                onBoldChange={setBold}
                italic={italic}
                onItalicChange={setItalic}
                color={color}
                onColorChange={setColor}
                onPickEyedropper={() => setEyedropperTarget(t => (t === "text" ? null : "text"))}
                eyedropperActive={eyedropperTarget === "text"}
                align={textAlign}
                onAlignChange={setTextAlign}
                onQuickAdd={() => {
                  const created = newMark("text", 50, 80);
                  addMark(created);
                  skipToolSelectionResetRef.current = true;
                  setTool("select");
                  startInlineEditMark(created, undefined, undefined, true);
                }}
              />
            ) : tool === "whiteout" ? (
              <WhiteoutControls
                mode={whiteoutMode}
                onModeChange={setWhiteoutMode}
                color={whiteoutColor}
                onColorChange={setWhiteoutColor}
                opacity={whiteoutOpacity}
                onOpacityChange={setWhiteoutOpacity}
                withBorder={whiteoutBorder}
                onWithBorderChange={setWhiteoutBorder}
                onPickEyedropper={() => setEyedropperTarget(t => (t === "whiteout" ? null : "whiteout"))}
                eyedropperActive={eyedropperTarget === "whiteout"}
              />
            ) : tool === "shape" ? (
              <ShapeControls
                shapeType={shapeType}
                onShapeTypeChange={setShapeType}
                strokeColor={shapeStrokeColor}
                onStrokeColorChange={setShapeStrokeColor}
                fillColor={shapeFillColor}
                onFillColorChange={setShapeFillColor}
                strokeWidth={shapeStrokeWidth}
                onStrokeWidthChange={setShapeStrokeWidth}
                opacity={shapeOpacity}
                onOpacityChange={setShapeOpacity}
                onPickEyedropper={() => setEyedropperTarget(t => (t === "shape" ? null : "shape"))}
                eyedropperActive={eyedropperTarget === "shape"}
                onInsertQuickStamp={insertQuickStamp}
              />
            ) : tool === "highlight" ? (
              <HighlightControls
                color={highlightColor}
                onColorChange={setHighlightColor}
                opacity={highlightOpacity}
                onOpacityChange={setHighlightOpacity}
                height={highlightHeight}
                onHeightChange={setHighlightHeight}
              />
            ) : tool === "draw" ? (
              <DrawControls
                color={drawColor}
                onColorChange={setDrawColor}
                size={drawSize}
                onSizeChange={setDrawSize}
                opacity={drawOpacity}
                onOpacityChange={setDrawOpacity}
                isEraser={isEraser}
                onToggleEraser={() => setIsEraser(e => !e)}
                onClearPageDrawings={clearPageDrawings}
                onPickEyedropper={() => setEyedropperTarget(t => (t === "draw" ? null : "draw"))}
                eyedropperActive={eyedropperTarget === "draw"}
                hasDrawings={state.marks.some(m => m.page === currentPageIdx && m.kind === "draw")}
              />
            ) : tool === "redact" ? (
              <RedactControls
                pendingCount={pendingRedactions.length}
                overlayText={redactOverlayText}
                onOverlayTextChange={setRedactOverlayText}
                color={redactColor}
                onColorChange={setRedactColor}
                applying={applyingRedactions}
                onApplyAll={() => void handleApplyRedactions()}
                onClearAll={() => {
                  setPendingRedactions([]);
                  toast.info("Bekleyen sansür işaretleri temizlendi.");
                }}
              />
            ) : tool === "note" ? (
              <NoteControls
                color={noteColor}
                onColorChange={setNoteColor}
                author={noteAuthor}
                onAuthorChange={setNoteAuthor}
                noteCount={pdfAnnotations.length}
                onOpenCommentsPanel={() => {
                  setShowCommentsPanel(true);
                  setShowLayersPanel(false);
                  setShowVaultPanel(false);
                }}
              />
            ) : tool === "link" ? (
              <LinkControls
                linkType={linkType}
                onLinkTypeChange={setLinkType}
                target={linkTarget}
                onTargetChange={setLinkTarget}
                linkCount={pdfLinks.filter((l) => l.pageIndex === currentPageIdx).length}
                onClearPageLinks={() => {
                  setPdfLinks((prev) => prev.filter((l) => l.pageIndex !== currentPageIdx));
                  toast.info("Bu sayfadaki bağlantılar temizlendi.");
                }}
              />
            ) : tool === "signature" ? (
              <SignatureControls
                hasSignature={!!sig}
                selectedSignatureMark={panelMark?.kind === "signature" ? panelMark : null}
                onOpenSignDialog={() => setSignOpen(true)}
                onUpdateFormat={updateActiveFormat}
                onSaveToVault={panelMark?.image ? () => void handleSaveSelectedSignatureToVault() : undefined}
                onDeleteSignature={deleteSelected}
                onDone={() => {
                  finishInlineEdit();
                  setSelected(null);
                  setSelectedOriginal(null);
                }}
              />
            ) : null}
          </fieldset>

          <div className={`pdf-workarea ${showLayersPanel || showVaultPanel || showCommentsPanel ? "has-layers-panel" : ""}`}>
            <aside className="page-panel">
              <div className="sidebar-mode-tabs">
                <button
                  type="button"
                  className={sidebarTab === "pages" ? "active" : ""}
                  onClick={() => setSidebarTab("pages")}
                >
                  Sayfalar ({state.pages.length})
                </button>
                <button
                  type="button"
                  className={sidebarTab === "bookmarks" ? "active" : ""}
                  onClick={() => setSidebarTab("bookmarks")}
                >
                  Yer İmleri ({bookmarks.length})
                </button>
              </div>
              {sidebarTab === "pages" ? (
                <>
                  <div className="page-list">
                    {state.pages.map((p, i) => (
                      <PdfPageThumb
                        key={`${p.index}-${i}`}
                        pdf={pdf}
                        pageIndex={p.index}
                        displayNumber={i + 1}
                        slotIndex={i}
                        rotation={p.rotation}
                        active={active === i}
                        canDelete={state.pages.length > 1}
                        onSelect={() => {
                          setActive(i);
                          finishInlineEdit();
                          setSelected(null);
                          setSelectedOriginal(null);
                          setSelectedImageId(null);
                        }}
                        onRotatePage={() => handleRotatePageAt(i)}
                        onDuplicatePage={() => handleDuplicatePageAt(i)}
                        onDeletePage={() => handleDeletePageAt(i)}
                        onReorderDrop={handleReorderPageDrop}
                      />
                    ))}
                  </div>
                  <div className="sidebar-page-btns">
                    <button
                      type="button"
                      className="add-pages"
                      disabled={!!busy}
                      onClick={() => void handleInsertBlankPage()}
                      title="Aktif sayfadan sonra boş A4 sayfa ekle"
                    >
                      <FilePlus size={14} /> Boş sayfa
                    </button>
                    <button
                      type="button"
                      className="add-pages"
                      disabled={!!busy}
                      onClick={() => mergeInput.current?.click()}
                      title="Başka bir PDF dosyasını belgenin sonuna birleştir"
                    >
                      <Plus size={14} /> PDF ekle
                    </button>
                  </div>
                  <p>Sürükleyip sırala · Üzerine gelip döndür/sil.</p>
                </>
              ) : (
                <div className="bookmarks-tree">
                  {bookmarks.length === 0 ? (
                    <div className="bookmarks-empty">
                      <span>Bu PDF’de yer imi yok.</span>
                      <button
                        type="button"
                        className="add-pages"
                        style={{ marginTop: 8, width: "100%" }}
                        onClick={() => void openWithLiveBytes(() => setActiveProfessionalTool("navigation"))}
                      >
                        <Bookmark size={13} /> Yer İmi / İçindekiler Ekle
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const renderNode = (bm: PdfBookmarkItem, depth = 0): React.ReactNode => (
                        <div key={bm.id} style={{ paddingLeft: depth * 10 }}>
                          <button
                            type="button"
                            className={`bookmark-item-btn ${
                              state.pages[active]?.index === bm.pageIndex ? "active" : ""
                            }`}
                            onClick={() => {
                              const slot = state.pages.findIndex((p) => p.index === bm.pageIndex);
                              if (slot >= 0) setActive(slot);
                              else setActive(Math.max(0, Math.min(state.pages.length - 1, bm.pageIndex)));
                            }}
                          >
                            <span className="truncate">{bm.title}</span>
                            <small>S.{bm.pageIndex + 1}</small>
                          </button>
                          {bm.children?.map((ch) => renderNode(ch, depth + 1))}
                        </div>
                      );
                      return bookmarks.map((bm) => renderNode(bm, 0));
                    })()
                  )}
                </div>
              )}
            </aside>

            <div className="page-viewer">
              <div className="page-hint">
                {compareOriginal
                  ? "Orijinal belge önizlemesi açık — düzenlemeye dönmek için '\\' tuşuna veya Orijinal butonuna tıkla."
                  : formMode === "design"
                  ? "Form Tasarım modu aktif — üstteki araçtan Metin, Onay, Liste, Tarih veya İmza alanları ekleyip sürükleyin."
                  : formMode === "fill"
                  ? "Form Doldurma modu aktif — PDF üzerindeki interaktif form alanlarını doğrudan doldurup dışa aktarabilirsiniz."
                  : tool === "text"
                  ? "Metin eklemek istediğin yere tıkla ve hemen yaz."
                  : tool === "whiteout"
                  ? "Görsel kapatma için alanı sürükle (gizli bilgileri kalıcı silmek için Sansür aracını kullan)."
                  : tool === "redact"
                  ? "Kalıcı sansürlemek istediğin alanı sürükle — ardından 'Kalıcı Uygula' ile alttaki metin ve linkleri tamamen yok et."
                  : tool === "note"
                  ? "Yapışkan not bırakmak istediğin yere tıkla — yorumlar PDF içine standart not olarak kaydedilir."
                  : tool === "link"
                  ? "Üst çubuktan hedef URL / sayfa no belirle, ardından sayfada tıklanabilir alanı sürükleyip çiz."
                  : tool === "shape"
                  ? "Şekil çizmek için sürükle veya üst çubuktan tek tıkla ✓ / ✗ / Tarih ekle."
                  : tool === "highlight"
                  ? "Vurgulamak istediğin alanı sürükleyerek seç."
                  : tool === "draw"
                  ? "Sayfanın üzerinde çizim yap (Seç aracıyla çizimleri seçip taşıyabilir veya katmanını değiştirebilirsin)."
                  : tool === "signature"
                  ? "İmzayı yerleştirmek istediğin yere tıkla."
                  : "Öğeyi seç, çift tıkla, sağ tıkla veya ekran görüntüsü yapıştır (Ctrl+V · Space+Sürükle: Gezin · ?: Kısayollar)."}
              </div>
              <FindReplaceBar
                open={showFindReplace}
                onClose={() => {
                  setShowFindReplace(false);
                  setSearchMatches([]);
                }}
                marks={state.marks}
                originalTexts={
                  viewPdf && viewPdf !== pdf
                    ? allOriginalTexts
                    : allOriginalTexts.filter(
                        (item) => !state.removals.some((r) => r.id === item.id || (typeof r.id === "string" && r.id.startsWith(`${item.id}-sub-`)))
                      )
                }
                pdfBytes={bytes}
                currentPage={currentPageIdx}
                onMatchesChange={(m, idx) => {
                  setSearchMatches(m);
                  setActiveSearchMatchIdx(idx);
                }}
                onNavigatePage={(pIdx) => {
                  const slot = state.pages.findIndex((p) => p.index === pIdx);
                  setActive(slot >= 0 ? slot : Math.max(0, Math.min(state.pages.length - 1, pIdx)));
                }}
                onUpdateMarks={(newMarks) => change({ ...state, marks: newMarks })}
                onReplace={({ updatedMarks, newMarks, newRemovals }) => {
                  change({
                    ...state,
                    marks: [...updatedMarks, ...newMarks],
                    removals: [...state.removals, ...newRemovals]
                  });
                }}
              />
              <div
                className={`page-scroll ${showRulers ? "has-rulers" : ""} ${isSpaceHeld ? "is-panning" : ""} ${isPanningActive ? "is-panning-active" : ""}`}
                ref={pageScrollRef}
                onPointerDown={(e) => {
                  if (!isSpaceHeld || !pageScrollRef.current) return;
                  e.preventDefault();
                  setIsPanningActive(true);
                  panStateRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    scrollLeft: pageScrollRef.current.scrollLeft,
                    scrollTop: pageScrollRef.current.scrollTop
                  };
                }}
                onPointerMove={(e) => {
                  const ps = panStateRef.current;
                  if (!ps || !pageScrollRef.current) return;
                  e.preventDefault();
                  pageScrollRef.current.scrollLeft = ps.scrollLeft - (e.clientX - ps.startX);
                  pageScrollRef.current.scrollTop = ps.scrollTop - (e.clientY - ps.startY);
                }}
                onPointerUp={() => {
                  if (panStateRef.current) {
                    panStateRef.current = null;
                    setIsPanningActive(false);
                  }
                }}
                onPointerLeave={() => {
                  if (panStateRef.current) {
                    panStateRef.current = null;
                    setIsPanningActive(false);
                  }
                }}
              >
                {compareOriginal && (
                  <div className="flex justify-center">
                    <div className="compare-original-banner">
                      <Eye size={13} />
                      <span>Orijinal PDF Önizlemesi</span>
                      <button
                        type="button"
                        onClick={() => setCompareOriginal(false)}
                        className="ml-1 px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px]"
                      >
                        Düzenlemeye dön
                      </button>
                    </div>
                  </div>
                )}
                <div
                  className={`pdf-surface tool-${tool} ${eyedropperTarget ? "eyedropper-active" : ""}`}
                  ref={surface}
                  style={{ width: dimensions.width * zoom, height: dimensions.height * zoom }}
                  onPointerDownCapture={(e) => {
                    if (!eyedropperTarget || e.button === 2) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const box = surface.current?.getBoundingClientRect();
                    if (box && box.width && box.height) {
                      const vx = e.clientX - box.left;
                      const vy = e.clientY - box.top;
                      const hex = sampleCanvasPixelColor(canvas.current, vx, vy, box.width, box.height);
                      if (hex) {
                        applyEyedropperColor(hex);
                        return;
                      }
                    }
                    setEyedropperTarget(null);
                    setEyedropperPreview(null);
                  }}
                  onPointerDown={pointerDown}
                  onPointerMove={pointerMove}
                  onPointerUp={pointerUp}
                  onPointerLeave={() => {
                    if (eyedropperTarget) setEyedropperPreview(null);
                  }}
                  onPointerCancel={() => {
                    setSnapGuides([]);
                    setDragCoords(null);
                    setMarqueeRect(null);
                    setGroupDragDelta(null);
                    gesture.current = null;
                    applyDraft(null);
                  }}
                >
                  <canvas ref={canvas} aria-label={`PDF sayfa ${active + 1}`} style={{ width: "100%", height: "100%" }} />
                  {/* Native PDF.js WYSIWYG overlay canvas: committed text edits render with identical font, gamma & anti-aliasing as original PDF text */}
                  <canvas
                    ref={bakedCanvasRef}
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      pointerEvents: "none",
                      zIndex: 5,
                      borderRadius: "2px",
                      opacity: bakedCanvasActive ? 1 : 0
                    }}
                  />

                  {/* Optional Precision cm Rulers & Alignment Grid */}
                  {showRulers && (
                    <PdfPageRulers
                      widthPt={dimensions.width}
                      heightPt={dimensions.height}
                      zoom={zoom}
                      showGrid={true}
                    />
                  )}

                  {/* Layer 8: Live Find & Replace Canvas Match Highlights */}
                  {!compareOriginal && searchMatches.some((m) => m.pageIndex === currentPageIdx && m.bounds) && (
                    <svg
                      className="annotation-layer"
                      style={{ zIndex: 8, pointerEvents: "none" }}
                      viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
                    >
                      <g transform={transform}>
                        {searchMatches.map((m, idx) => {
                          if (m.pageIndex !== currentPageIdx || !m.bounds) return null;
                          const isActiveMatch = idx === activeSearchMatchIdx;
                          return (
                            <rect
                              key={m.id}
                              className={`search-match-highlight ${isActiveMatch ? "is-active" : ""}`}
                              x={m.bounds.x - 1.5}
                              y={m.bounds.y - 1}
                              width={Math.max(10, m.bounds.w + 3)}
                              height={Math.max(10, m.bounds.h + 2)}
                              rx={2}
                            />
                          );
                        })}
                      </g>
                    </svg>
                  )}

                  {/* Layer 10: Original PDF selectable text hitboxes & inline editor */}
                  {!compareOriginal && (
                    <svg
                      className="annotation-layer"
                      style={{ zIndex: editingOriginal ? 95 : 10 }}
                      viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
                    >
                      <g transform={transform}>
                        {tool === "select" &&
                          !rendering &&
                          !previewError &&
                          textItems
                            .filter(item => {
                              // When viewPdf already stripped vector removals, remaining prefix/suffix items stay live and editable!
                              const isOcrItem = Boolean((item as any).isOcr || item.id.startsWith("ocr-"));
                              if (viewPdf && viewPdf !== pdf && !isOcrItem) return true;
                              return !state.removals.some(r => r.id === item.id || (typeof r.id === "string" && r.id.startsWith(`${item.id}-sub-`)));
                            })
                            .map(item => {
                              const isSel = selectedOriginal?.id === item.id;
                              const box = {
                                w: Math.max(item.w, (item.text?.length || 1) * item.size * 0.58),
                                h: Math.max(item.h, item.size * 1.25)
                              };
                              return (
                                <g key={item.id} transform={`rotate(${item.angle} ${item.x} ${item.y + item.size})`}>
                                  {editingOriginal?.id === item.id ? null : (() => {
                                    const baseY = item.y + item.size;
                                    const hitAsc = typeof item.ascent === "number" && Number.isFinite(item.ascent) ? Math.max(item.ascent, 0.85) : 0.9;
                                    const hitDesc = typeof item.descent === "number" && Number.isFinite(item.descent) ? Math.max(Math.abs(item.descent), 0.18) : 0.22;
                                    const hitY = baseY - item.size * hitAsc;
                                    const hitH = Math.max(6, item.size * (hitAsc + hitDesc));
                                    return (
                                    <>
                                      <rect
                                        className={`original-text-hit ${isSel ? "is-selected" : ""} ${(item as any).isOcr ? "is-ocr" : ""}`}
                                        x={item.x - 1}
                                        y={hitY}
                                        width={Math.max(8, item.w + 2)}
                                        height={hitH}
                                        tabIndex={0}
                                        role="button"
                                        aria-label={`Metni düzenle: ${item.text}`}
                                        onPointerDown={e => {
                                          if (eyedropperTarget || e.button === 2) return;
                                          e.stopPropagation();
                                          setContextMenu(null);
                                          finishInlineEdit();
                                          setSelected(null);
                                          setSelectedImageId(null);
                                          setSelectedOriginal(item);
                                        }}
                                        onContextMenu={e => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          finishInlineEdit();
                                          setSelected(null);
                                          setSelectedImageId(null);
                                          setSelectedOriginal(item);
                                          setContextMenu({
                                            x: e.clientX,
                                            y: e.clientY,
                                            targetType: "original",
                                            targetId: item.id,
                                            originalItem: item
                                          });
                                        }}
                                        onDoubleClick={e => {
                                          e.stopPropagation();
                                          startInlineEditOriginal(item, e.clientX, e.clientY);
                                        }}
                                        onKeyDown={e => {
                                          if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            startInlineEditOriginal(item);
                                          }
                                        }}
                                      >
                                        <title>{item.text}</title>
                                      </rect>
                                      {isSel && (
                                        <>
                                          <rect
                                            className="selection-frame"
                                            x={item.x - 4}
                                            y={item.y - 2}
                                            width={box.w + 8}
                                            height={box.h + 4}
                                            rx={2}
                                            onPointerDown={e => startDragOriginal(item, e)}
                                            onDoubleClick={e => {
                                              e.stopPropagation();
                                              startInlineEditOriginal(item, e.clientX, e.clientY);
                                            }}
                                          />
                                          {renderResizeHandles(
                                            item.x - 4,
                                            item.y - 2,
                                            box.w + 8,
                                            box.h + 4,
                                            corner => e => startResizeOriginal(item, corner, e)
                                          )}
                                        </>
                                      )}
                                    </>
                                    );
                                  })()}
                                </g>
                              );
                            })}
                      </g>
                    </svg>
                  )}

                  {/* Layer 95: Pure HTML baseline-locked inline PDF text editor (zero <foreignObject> blur/outline/shift) */}
                  {!compareOriginal && editingOriginal && (() => {
                    const item = editingOriginal;
                    const origFontClass = classifyPdfFontFamily(item.originalFontName || item.fontName || item.fontFamily);
                    const origIsBold = Boolean(
                      item.bold ||
                      /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(item.originalFontName || "") ||
                      (typeof item.fontWeight === "number" && item.fontWeight >= 600)
                    );
                    const origIsItalic = Boolean(
                      item.italic ||
                      /italic|oblique|slanted|(?:-|,)it\b/i.test(item.originalFontName || "")
                    );
                    const origCssFam = resolvePreviewCssFontFamily(
                      origFontClass,
                      item.originalFontName || item.fontName,
                      false,
                      previewFontMap.get(normalizePdfFontKey(item.originalFontName || item.fontName))
                    );
                    const origScaleX = computePreviewScaleX(
                      {
                        id: item.id,
                        page: item.page,
                        kind: "text",
                        x: item.x,
                        y: item.y,
                        w: item.w,
                        h: item.h,
                        size: item.size,
                        color: item.color || "#000000",
                        font: origFontClass,
                        bold: origIsBold,
                        italic: origIsItalic,
                        scaleX: item.scaleX ?? 1,
                        originalFontName: item.originalFontName || item.fontName,
                        originalText: item.text,
                        originalWidth: item.originalWidth ?? item.w,
                        originalSize: item.size,
                      },
                      previewFontMap,
                      customFontCssMap
                    );
                    const baseLineY = item.y + item.size;
                    const maskAsc = typeof item.ascent === "number" && Number.isFinite(item.ascent) ? Math.max(item.ascent, 0.92) : 0.96;
                    const maskDesc = typeof item.descent === "number" && Number.isFinite(item.descent) ? Math.max(Math.abs(item.descent), 0.22) : 0.25;
                    return (
                      <InlinePdfTextEditor
                        key={`orig-edit-${item.id}`}
                        textareaRef={inlineTextareaRef}
                        value={editingOriginalDraftText}
                        onChange={(val) => {
                          setEditingOriginalDraftText(val);
                          if (val !== item.text) setEditingOriginalDirty(true);
                        }}
                        onBlur={finishInlineEditOriginal}
                        onCommit={finishInlineEditOriginal}
                        onCancel={cancelInlineEditOriginal}
                        x={item.x}
                        baselineY={baseLineY}
                        fontSize={item.size}
                        fontFamily={origCssFam}
                        fontWeight={origIsBold ? 700 : 400}
                        fontStyle={origIsItalic ? "italic" : "normal"}
                        color={item.color || "#000000"}
                        lineHeightMult={1.2}
                        letterSpacing={item.letterSpacing || 0}
                        scaleX={origScaleX}
                        align="left"
                        angle={item.angle || 0}
                        zoom={zoom}
                        pageBaseWidth={dimensions.baseWidth}
                        pageBaseHeight={dimensions.baseHeight}
                        pageRotation={current?.rotation || 0}
                        origCoverBox={{
                          x: item.x,
                          y: baseLineY - item.size * maskAsc,
                          w: Math.max(8, item.w),
                          h: item.size * (maskAsc + maskDesc),
                          bg: editingOriginalBg || item.ocrBackgroundColor || "#ffffff",
                        }}
                        minWidthPt={Math.max(8, item.w)}
                        initialClickLocalPoint={inlineClickLocalPointRef.current}
                      />
                    );
                  })()}
                  {!compareOriginal && !editingOriginal && editingId && (() => {
                    const m = state.marks.find(mk => mk.id === editingId && mk.kind === "text" && mk.page === currentPageIdx);
                    if (!m) return null;
                    const customFam = m.customFontId ? customFontCssMap.get(m.customFontId) : undefined;
                    const regFace = (!m.fontOverridden && m.originalFontName)
                      ? previewFontMap.get(normalizePdfFontKey(m.originalFontName))
                      : undefined;
                    const markCssFam = customFam
                      ? `"${customFam}", sans-serif`
                      : resolvePreviewCssFontFamily(m.font, m.originalFontName, m.fontOverridden, regFace);
                    const effScaleX = computePreviewScaleX(m, previewFontMap, customFontCssMap);
                    const lineMult = (typeof m.lineHeight === "number" && Number.isFinite(m.lineHeight) && m.lineHeight >= 0.7 && m.lineHeight <= 4)
                      ? m.lineHeight
                      : 1.25;
                    const coverW = Math.max(m.w || 0, m.originalWidth || 0);
                    return (
                      <InlinePdfTextEditor
                        key={`mark-edit-${m.id}`}
                        textareaRef={inlineTextareaRef}
                        value={m.text || ""}
                        onChange={(val) => updateActiveText(val, true)}
                        onBlur={finishInlineEdit}
                        onCommit={finishInlineEdit}
                        onCancel={cancelInlineEdit}
                        x={m.x}
                        baselineY={m.y + m.size}
                        fontSize={m.size}
                        fontFamily={markCssFam}
                        fontWeight={m.bold ? 700 : 400}
                        fontStyle={m.italic ? "italic" : "normal"}
                        textDecoration={[m.underline ? "underline" : "", m.strikethrough ? "line-through" : ""].filter(Boolean).join(" ") || undefined}
                        color={m.color || "#000000"}
                        opacity={m.opacity ?? 1}
                        lineHeightMult={lineMult}
                        letterSpacing={m.letterSpacing || 0}
                        scaleX={effScaleX}
                        align={m.align || "left"}
                        angle={m.angle || 0}
                        zoom={zoom}
                        pageBaseWidth={dimensions.baseWidth}
                        pageBaseHeight={dimensions.baseHeight}
                        pageRotation={current?.rotation || 0}
                        origCoverBox={(() => {
                          const coverBg = m.bg || (m.sourceId?.startsWith("ocr-") ? (m.ocrBackgroundColor || "#f8f6f0") : undefined);
                          return coverBg && coverW > 0 ? {
                            x: m.x,
                            y: m.y,
                            w: coverW,
                            h: Math.max(m.h || 0, m.size * 1.25),
                            bg: coverBg,
                          } : null;
                        })()}
                        minWidthPt={Math.max(18, m.originalWidth || m.w || 0)}
                        initialClickLocalPoint={inlineClickLocalPointRef.current}
                        initialSelectAll={inlineSelectAllRef.current}
                      />
                    );
                  })()}

                  {/* Layer 9: Base hitboxes for unmodified original PDF detected images (below Layer 10 text hits so text on banners stays selectable) */}
                  {!compareOriginal && unmodifiedDetectedImages.length > 0 && (
                    <ImageOverlay
                      mode="detected"
                      containerZIndex={9}
                      detectedImages={unmodifiedDetectedImages}
                      editedImages={[]}
                      selectedId={null}
                      tool={tool}
                      disableInteraction={Boolean(eyedropperTarget)}
                      onSelect={(id) => {
                        if (!id) return;
                        const det = unmodifiedDetectedImages.find(d => d.id === id);
                        if (det) void handleRequestEdit(det);
                      }}
                      onRequestEdit={(det) => void handleRequestEdit(det)}
                      onUpdate={() => {}}
                      pageWidth={dimensions.width}
                      pageHeight={dimensions.height}
                      baseWidth={dimensions.baseWidth}
                      baseHeight={dimensions.baseHeight}
                      rotation={current?.rotation || 0}
                      zoom={zoom}
                    />
                  )}

                  {/* Layers 20+: Unified Interleaved SVG Mark Slices + Edited/Inserted Images (1:1 with exportPdf!) */}
                  {!compareOriginal &&
                    renderSlices.map((slice, sliceIdx) => {
                      const z = Math.min(89, 20 + sliceIdx);
                      if (slice.type === "svg") {
                        return (
                          <svg
                            key={slice.key}
                            className="annotation-layer"
                            style={{
                              zIndex: z,
                              ...(slice.blendMode ? { mixBlendMode: slice.blendMode } : {})
                            }}
                            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
                          >
                            <g transform={transform}>{slice.marks.map(drawMark)}</g>
                          </svg>
                        );
                      }
                      return (
                        <ImageOverlay
                          key={slice.key}
                          mode="edits"
                          containerZIndex={z}
                          detectedImages={[]}
                          editedImages={[slice.image]}
                          selectedId={selectedImageId}
                          tool={tool}
                          disableInteraction={Boolean(eyedropperTarget)}
                          onSelect={(id) => {
                            if (!id) {
                              setSelectedImageId(null);
                              return;
                            }
                            setSelected(null);
                            setSelectedOriginal(null);
                            setMultiSelectedIds([]);
                            setSelectedImageId(id);
                          }}
                          onContextMenu={(id, e) => {
                            setSelected(null);
                            setSelectedOriginal(null);
                            setMultiSelectedIds([]);
                            setSelectedImageId(id);
                            setContextMenu({ x: e.clientX, y: e.clientY, targetType: "image", targetId: id });
                          }}
                          onUpdate={(id, up) => {
                            setImageEdits(prev => {
                              const next = prev.map(i => i.id === id ? { ...i, ...up, isModified: true } : i);
                              imageEditsRef.current = next;
                              return next;
                            });
                            setDirty(true);
                          }}
                          onCommit={() => {
                            const snap = imageDragStartRef.current || { ...stateRef.current, images: imageEditsRef.current };
                            imageDragStartRef.current = null;
                            setDirty(true);
                            setHistory(h => {
                              const nextH = [...h.slice(-39), snap];
                              historyRef.current = nextH;
                              return nextH;
                            });
                            setFuture([]);
                            futureRef.current = [];
                          }}
                          onDragStateChange={(dragging) => {
                            if (dragging) {
                              imageDragStartRef.current = { ...stateRef.current, images: imageEditsRef.current };
                            }
                            setIsDraggingImage(dragging);
                          }}
                          pageWidth={dimensions.width}
                          pageHeight={dimensions.height}
                          baseWidth={dimensions.baseWidth}
                          baseHeight={dimensions.baseHeight}
                          rotation={current?.rotation || 0}
                          zoom={zoom}
                        />
                      );
                    })}

                  {/* Layer 92: Active new-item live draft, redaction/link drafts, marquee selection + magnetic snap guides */}
                  {!compareOriginal &&
                    (isNewDraftMark ||
                      snapGuides.length > 0 ||
                      marqueeRect ||
                      draftRedactBox ||
                      draftLinkBox ||
                      pendingRedactions.some((r) => r.page === currentPageIdx) ||
                      pdfLinks.some((l) => l.pageIndex === currentPageIdx)) && (
                    <svg
                      className="annotation-layer"
                      style={{ zIndex: 92 }}
                      viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
                    >
                      <g transform={transform}>
                        {isNewDraftMark && draft && drawMark(draft)}
                        {pendingRedactions
                          .filter((r) => r.page === currentPageIdx)
                          .map((r) => {
                            const rw = r.w ?? r.width ?? 0;
                            const rh = r.h ?? r.height ?? 0;
                            return (
                              <g
                                key={r.id}
                                style={{ pointerEvents: "all", cursor: "pointer" }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingRedactions((prev) => prev.filter((item) => item.id !== r.id));
                                  toast.info("Sansür işareti kaldırıldı.");
                                }}
                              >
                                <rect
                                  className="redact-preview-box"
                                  x={r.x}
                                  y={r.y}
                                  width={rw}
                                  height={rh}
                                  fill={r.color || "#000000"}
                                />
                                {r.overlayText && (
                                  <text
                                    x={r.x + rw / 2}
                                    y={r.y + rh / 2 + 3}
                                    textAnchor="middle"
                                    fontSize={Math.max(7, Math.min(11, rh * 0.55))}
                                    fontWeight={700}
                                    fill="#ffffff"
                                    pointerEvents="none"
                                  >
                                    {r.overlayText}
                                  </text>
                                )}
                                <title>Kalıcı Sansür (kaldırmak için tıklayın)</title>
                              </g>
                            );
                          })}
                        {draftRedactBox && (
                          <rect
                            className="redact-preview-box is-draft"
                            x={draftRedactBox.x}
                            y={draftRedactBox.y}
                            width={draftRedactBox.w}
                            height={draftRedactBox.h}
                          />
                        )}
                        {pdfLinks
                          .filter((l) => l.pageIndex === currentPageIdx)
                          .map((l) => {
                            const baseH = dimensions.baseHeight || dimensions.height || 842;
                            const lx = Math.min(l.rect[0], l.rect[2]);
                            const lw = Math.abs(l.rect[2] - l.rect[0]);
                            const lyTop = baseH - Math.max(l.rect[1], l.rect[3]);
                            const lh = Math.abs(l.rect[3] - l.rect[1]);
                            return (
                              <g
                                key={l.id}
                                style={{ pointerEvents: "all", cursor: "pointer" }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPdfLinks((prev) => prev.filter((item) => item.id !== l.id));
                                  toast.info("Bağlantı kaldırıldı.");
                                }}
                              >
                                <rect
                                  className="link-preview-box"
                                  x={lx}
                                  y={lyTop}
                                  width={lw}
                                  height={lh}
                                  rx={2}
                                />
                                <title>{`Bağlantı (${l.type}): ${l.target} — kaldırmak için tıkla`}</title>
                              </g>
                            );
                          })}
                        {draftLinkBox && (
                          <rect
                            className="link-preview-box is-draft"
                            x={draftLinkBox.x}
                            y={draftLinkBox.y}
                            width={draftLinkBox.w}
                            height={draftLinkBox.h}
                            rx={2}
                          />
                        )}
                        {marqueeRect && (
                          <rect
                            className="marquee-selection-box"
                            x={marqueeRect.x}
                            y={marqueeRect.y}
                            width={marqueeRect.w}
                            height={marqueeRect.h}
                            rx={2}
                          />
                        )}
                        {snapGuides.map((g, idx) =>
                          g.axis === "x" ? (
                            <line
                              key={`snap-x-${idx}`}
                              x1={g.pos}
                              y1={g.start}
                              x2={g.pos}
                              y2={g.end}
                              stroke={g.kind === "center" ? "#ec4899" : "#7c3aed"}
                              strokeWidth={1 / Math.max(0.5, zoom)}
                              strokeDasharray={`${4 / Math.max(0.5, zoom)} ${3 / Math.max(0.5, zoom)}`}
                              pointerEvents="none"
                            />
                          ) : (
                            <line
                              key={`snap-y-${idx}`}
                              x1={g.start}
                              y1={g.pos}
                              x2={g.end}
                              y2={g.pos}
                              stroke={g.kind === "center" ? "#ec4899" : "#7c3aed"}
                              strokeWidth={1 / Math.max(0.5, zoom)}
                              strokeDasharray={`${4 / Math.max(0.5, zoom)} ${3 / Math.max(0.5, zoom)}`}
                              pointerEvents="none"
                            />
                          )
                        )}
                      </g>
                    </svg>
                  )}

                  {eyedropperTarget && eyedropperPreview && (
                    <div
                      className="eyedropper-loupe"
                      style={{
                        left: Math.min(dimensions.width * zoom - 104, Math.max(8, eyedropperPreview.x + 14)),
                        top: Math.max(8, eyedropperPreview.y - 34)
                      }}
                    >
                      <span className="eyedropper-swatch" style={{ backgroundColor: eyedropperPreview.hex }} />
                      <span>{eyedropperPreview.hex.toUpperCase()}</span>
                    </div>
                  )}

                  {dragCoords && (
                    <div
                      className="drag-coords-pill"
                      style={{
                        zIndex: 38,
                        left: Math.min(dimensions.width * zoom - 92, Math.max(8, dragCoords.x * zoom)),
                        top: Math.max(6, dragCoords.y * zoom - 28)
                      }}
                    >
                      X:{dragCoords.x} · Y:{dragCoords.y}
                    </div>
                  )}

                  {/* Floating Quick Bar for non-text selections (images, shapes, drawings, whiteouts) so text editing NEVER blocks adjacent PDF lines */}
                  {!compareOriginal &&
                    tool === "select" &&
                    !editingId &&
                    !draft &&
                    !rendering &&
                    (activeSelectedImage ||
                      (activeMark &&
                        activeMark.kind !== "text" &&
                        !activeMark.sourceId?.startsWith("cover-") &&
                        !activeMark.id.startsWith("cover-"))) &&
                    (() => {
                      const targetBox = activeSelectedImage
                        ? { x: activeSelectedImage.x, y: activeSelectedImage.y, w: activeSelectedImage.w, h: activeSelectedImage.h }
                        : selectedOriginal
                        ? {
                            x: selectedOriginal.x,
                            y: selectedOriginal.y,
                            w: Math.max(selectedOriginal.w, 24),
                            h: Math.max(selectedOriginal.h, selectedOriginal.size * 1.25)
                          }
                        : getMarkBounds(activeMark!);
                      const rot = ((current?.rotation || 0) % 360 + 360) % 360;
                      const vx =
                        rot === 90
                          ? dimensions.baseHeight - (targetBox.y + targetBox.h)
                          : rot === 180
                          ? dimensions.baseWidth - (targetBox.x + targetBox.w)
                          : rot === 270
                          ? targetBox.y
                          : targetBox.x;
                      const vy =
                        rot === 90
                          ? targetBox.x
                          : rot === 180
                          ? dimensions.baseHeight - (targetBox.y + targetBox.h)
                          : rot === 270
                          ? dimensions.baseWidth - (targetBox.x + targetBox.w)
                          : targetBox.y;
                      const barLeft = Math.min(Math.max(8, vx * zoom), Math.max(8, dimensions.width * zoom - 210));
                      const barTop = vy * zoom > 52 ? vy * zoom - 44 : (vy + targetBox.h) * zoom + 12;
                      const canInlineEdit = Boolean(
                        !activeSelectedImage && (selectedOriginal || (activeMark && activeMark.kind === "text" && !activeMark.locked))
                      );
                      const canReorder = Boolean(activeSelectedImage || activeMark);
                      const targetId = activeSelectedImage ? activeSelectedImage.id : activeMark?.id || "";
                      const targetType: LayerItemType = activeSelectedImage ? "image" : "mark";
                      const isLocked = activeSelectedImage
                        ? Boolean(activeSelectedImage.locked)
                        : Boolean(activeMark?.locked);

                      return (
                        <div
                          className="floating-quick-bar"
                          style={{ left: barLeft, top: barTop }}
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          {canInlineEdit && (
                            <button
                              type="button"
                              title="Doğrudan metni düzenle"
                              onClick={() => {
                                if (selectedOriginal) startInlineEditOriginal(selectedOriginal);
                                else if (activeMark) startInlineEditMark(activeMark);
                              }}
                            >
                              <Pencil size={12} />
                              <span>Düzenle</span>
                            </button>
                          )}
                          {canReorder && (
                            <>
                              <button
                                type="button"
                                title="Öne getir (Katman yukarı)"
                                onClick={() => handleReorderLayer(targetId, targetType, "forward")}
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                title="Arkaya gönder (Katman aşağı)"
                                onClick={() => handleReorderLayer(targetId, targetType, "backward")}
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                title={isLocked ? "Kilidi aç" : "Kilitle"}
                                onClick={() => handleToggleLayerLock(targetId, targetType)}
                              >
                                {isLocked ? <Lock size={12} className="text-amber-500" /> : <Unlock size={12} />}
                              </button>
                            </>
                          )}
                          <button type="button" title="Çoğalt (Ctrl+D)" onClick={duplicateSelected}>
                            <Copy size={12} />
                          </button>
                          <button type="button" className="danger" title="Sil (Delete)" onClick={deleteSelected}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      );
                    })()}

                  {/* Interactive Sticky Notes & Inline Note Popover (1:1 synced with Comments Panel & PDF export) */}
                  {!compareOriginal &&
                    pdfAnnotations
                      .filter((a) => a.pageIndex === currentPageIdx)
                      .map((annot) => {
                        const baseW = dimensions.baseWidth || dimensions.width || 595;
                        const baseH = dimensions.baseHeight || dimensions.height || 842;
                        const rot = ((current?.rotation || 0) % 360 + 360) % 360;
                        const bx = Math.min(annot.rect[0], annot.rect[2]);
                        const byTop = Math.max(0, baseH - Math.max(annot.rect[1], annot.rect[3]));
                        const vx =
                          rot === 90
                            ? baseH - (byTop + 20)
                            : rot === 180
                            ? baseW - (bx + 20)
                            : rot === 270
                            ? byTop
                            : bx;
                        const vy =
                          rot === 90
                            ? bx
                            : rot === 180
                            ? baseH - (byTop + 20)
                            : rot === 270
                            ? baseW - (bx + 20)
                            : byTop;
                        const isOpen = openNoteId === annot.id;
                        return (
                          <React.Fragment key={annot.id}>
                            <button
                              type="button"
                              className={`sticky-note-pin ${annot.resolved ? "is-resolved" : ""} ${isOpen ? "is-open" : ""}`}
                              style={{
                                left: Math.max(2, Math.min(dimensions.width * zoom - 26, vx * zoom)),
                                top: Math.max(2, Math.min(dimensions.height * zoom - 26, vy * zoom)),
                                backgroundColor: annot.color || "#f59e0b"
                              }}
                              title={`${annot.author || "Kullanıcı"}: ${annot.contents || "Boş not (düzenlemek için tıkla)"}`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenNoteId(isOpen ? null : annot.id);
                              }}
                            >
                              <MessageSquare size={12} />
                            </button>
                            {isOpen && (
                              <div
                                className="sticky-note-popover"
                                style={{
                                  left: Math.max(8, Math.min(dimensions.width * zoom - 246, vx * zoom + 26)),
                                  top: Math.max(8, Math.min(dimensions.height * zoom - 150, vy * zoom))
                                }}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="sticky-note-popover-head">
                                  <span className="truncate font-semibold">{annot.author || "Kullanıcı"}</span>
                                  <button
                                    type="button"
                                    onClick={() => setOpenNoteId(null)}
                                    aria-label="Not penceresini kapat"
                                  >
                                    <X size={12} />
                                  </button>
                                </div>
                                <textarea
                                  autoFocus
                                  rows={3}
                                  placeholder="Yorum veya inceleme notu yazın…"
                                  value={annot.contents}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setPdfAnnotations((prev) =>
                                      prev.map((item) => (item.id === annot.id ? { ...item, contents: val } : item))
                                    );
                                    annotationsDirtyRef.current = true;
                                    setDirty(true);
                                  }}
                                />
                                <div className="sticky-note-popover-foot">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPdfAnnotations((prev) =>
                                        prev.map((item) =>
                                          item.id === annot.id ? { ...item, resolved: !item.resolved } : item
                                        )
                                      );
                                      annotationsDirtyRef.current = true;
                                      setDirty(true);
                                    }}
                                  >
                                    {annot.resolved ? "Yeniden Aç" : "Çözüldü"}
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    onClick={() => {
                                      setPdfAnnotations((prev) => prev.filter((item) => item.id !== annot.id));
                                      annotationsDirtyRef.current = true;
                                      setOpenNoteId(null);
                                      setDirty(true);
                                    }}
                                  >
                                    Sil
                                  </button>
                                </div>
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}

                  {rendering && (
                    <div className="rendering-label" style={{ zIndex: 35 }}>
                      <LoaderCircle className="spin" size={15} /> Sayfa yükleniyor
                    </div>
                  )}

                  {formMode === "design" && (
                    <FormDesignerOverlay
                      fields={formFields}
                      pageIndex={currentPageIdx}
                      zoom={zoom}
                      onAddField={(type: FormFieldItem["type"]) => {
                        const newField: FormFieldItem = {
                          id: `field_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          page: currentPageIdx,
                          type,
                          name: `Alan_${formFields.length + 1}`,
                          label: type === "checkbox" ? "Onay Kutusu" : "Metin Alanı",
                          value: type === "checkbox" ? false : "",
                          options: type === "dropdown" ? ["Seçenek 1", "Seçenek 2"] : undefined,
                          x: 80,
                          y: 80 + (formFields.filter(f => f.page === currentPageIdx).length % 10) * 45,
                          w: type === "checkbox" ? 22 : type === "multiline" ? 260 : 180,
                          h: type === "checkbox" ? 22 : type === "multiline" ? 70 : 28
                        };
                        setFormFields(prev => [...prev, newField]);
                        formFieldsDirtyRef.current = true;
                        setDirty(true);
                      }}
                      onUpdateField={(id, up) => {
                        setFormFields(prev => prev.map(f => f.id === id ? { ...f, ...up } : f));
                        formFieldsDirtyRef.current = true;
                        setDirty(true);
                      }}
                      onDeleteField={(id) => {
                        setFormFields(prev => prev.filter(f => f.id !== id));
                        formFieldsDirtyRef.current = true;
                        setDirty(true);
                      }}
                      pageWidth={dimensions.width}
                      pageHeight={dimensions.height}
                    />
                  )}
                  {formMode === "fill" && (
                    <FormFieldsLayer
                      fields={formFields}
                      pageIndex={currentPageIdx}
                      zoom={zoom}
                      onFieldValueChange={(id, val) => {
                        setFormFields(prev => prev.map(f => f.id === id ? { ...f, value: val } : f));
                        formFieldsDirtyRef.current = true;
                        setDirty(true);
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="page-bottom">
                <IconButton label="İlk sayfa" disabled={active === 0} onClick={() => setActive(0)}>
                  <ChevronsLeft size={16} />
                </IconButton>
                <IconButton label="Önceki sayfa" disabled={active === 0} onClick={() => setActive(a => a - 1)}>
                  <ChevronLeft size={17} />
                </IconButton>
                <div className="page-jump-box">
                  <input
                    aria-label="Sayfa numarasına git"
                    type="text"
                    inputMode="numeric"
                    value={pageInputVal}
                    onChange={(e) => setPageInputVal(e.target.value.replace(/[^0-9]/g, ""))}
                    onBlur={() => {
                      const n = parseInt(pageInputVal, 10);
                      if (Number.isFinite(n) && n >= 1 && n <= state.pages.length) {
                        setActive(n - 1);
                      } else {
                        setPageInputVal(String(active + 1));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        const n = parseInt(pageInputVal, 10);
                        if (Number.isFinite(n) && n >= 1 && n <= state.pages.length) {
                          setActive(n - 1);
                        } else {
                          setPageInputVal(String(active + 1));
                        }
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                  />
                  <span>/ {state.pages.length}</span>
                </div>
                <IconButton
                  label="Sonraki sayfa"
                  disabled={active >= state.pages.length - 1}
                  onClick={() => setActive(a => a + 1)}
                >
                  <ChevronRight size={17} />
                </IconButton>
                <IconButton
                  label="Son sayfa"
                  disabled={active >= state.pages.length - 1}
                  onClick={() => setActive(state.pages.length - 1)}
                >
                  <ChevronsRight size={16} />
                </IconButton>
                <span className="page-size-pill" title="Aktif sayfanın fiziksel boyutu">
                  {Math.round(dimensions.width * 0.352778)} × {Math.round(dimensions.height * 0.352778)} mm
                </span>
                <div className="page-bottom-divider" />
                <div className="page-bottom-zoom">
                  <IconButton label="Uzaklaştır (Ctrl+-)" onClick={() => setZoom(z => Math.max(0.4, Math.round((z - 0.15) * 20) / 20))}>
                    <ZoomOut size={15} />
                  </IconButton>
                  <select
                    aria-label="Yakınlaştırma oranı"
                    className="zoom-preset-select"
                    value={String(Math.round(zoom * 100))}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "fit-width") fitToWidth();
                      else if (v === "fit-page") fitToPage();
                      else {
                        const n = Number(v);
                        if (Number.isFinite(n) && n >= 40 && n <= 300) {
                          setZoom(n / 100);
                        }
                      }
                    }}
                  >
                    {![50, 75, 100, 125, 150, 200].includes(Math.round(zoom * 100)) && (
                      <option value={String(Math.round(zoom * 100))}>%{Math.round(zoom * 100)}</option>
                    )}
                    <option value="50">%50</option>
                    <option value="75">%75</option>
                    <option value="100">%100</option>
                    <option value="125">%125</option>
                    <option value="150">%150</option>
                    <option value="200">%200</option>
                    <option value="fit-width">Genişliğe Sığdır</option>
                    <option value="fit-page">Sayfaya Sığdır</option>
                  </select>
                  <IconButton label="Yakınlaştır (Ctrl++)" onClick={() => setZoom(z => Math.min(3, Math.round((z + 0.15) * 20) / 20))}>
                    <ZoomIn size={15} />
                  </IconButton>
                  <IconButton label="Sayfaya sığdır" onClick={fitToPage}>
                    <Maximize2 size={14} />
                  </IconButton>
                </div>
              </div>
            </div>

            {/* Collapsible Right-Side Unified Layers Panel */}
            <LayersPanel
              open={showLayersPanel}
              onClose={() => setShowLayersPanel(false)}
              items={panelLayers}
              selectedMarkId={selected}
              selectedImageId={selectedImageId}
              onSelect={(id, type) => {
                setTool("select");
                setCompareOriginal(false);
                setMultiSelectedIds([]);
                finishInlineEdit();
                setSelectedOriginal(null);
                if (type === "mark") {
                  setSelectedImageId(null);
                  setSelected(id);
                } else {
                  setSelected(null);
                  setSelectedImageId(id);
                }
              }}
              onReorder={handleReorderLayer}
              onToggleHidden={handleToggleLayerHidden}
              onToggleLock={handleToggleLayerLock}
              onDelete={handleDeleteLayer}
            />

            {/* Collapsible Right-Side Saved Signature, Logo & Snippet Vault */}
            <AssetVaultPanel
              open={showVaultPanel}
              onClose={() => setShowVaultPanel(false)}
              assets={vaultAssets}
              onInsertAsset={handleInsertVaultAsset}
              onDeleteAsset={(id) => void handleDeleteVaultAsset(id)}
              onUploadLogoAsset={(f) => void handleUploadLogoToVault(f)}
              onSaveTextAsset={(title, body) => void handleSaveTextToVault(title, body)}
            />

            {/* Collapsible Right-Side Docked Comments & Review Panel */}
            <AnnotationSidePanel
              isOpen={showCommentsPanel}
              onClose={() => setShowCommentsPanel(false)}
              annotations={pdfAnnotations}
              onAddQuickNote={handleAddQuickNoteOnPage}
              onUpdateAnnotation={(annot) => {
                setPdfAnnotations((prev) => prev.map((a) => (a.id === annot.id ? annot : a)));
                annotationsDirtyRef.current = true;
                setDirty(true);
              }}
              onDeleteAnnotation={(id) => {
                setPdfAnnotations((prev) => prev.filter((a) => a.id !== id));
                annotationsDirtyRef.current = true;
                if (openNoteId === id) setOpenNoteId(null);
                setDirty(true);
              }}
              onJumpToAnnotation={(annot) => {
                const slot = state.pages.findIndex((p) => p.index === annot.pageIndex);
                if (slot >= 0) setActive(slot);
                setOpenNoteId(annot.id);
              }}
              pageCount={state.pages.length}
              documentName={`${name || "belge"}.pdf`}
            />
          </div>

          {/* Right-click Context Menu for Marks, Images, and Original Text */}
          {contextMenu && (() => {
            const winW = typeof window !== "undefined" ? window.innerWidth : 1200;
            const winH = typeof window !== "undefined" ? window.innerHeight : 800;
            const estMenuH = contextMenu.targetType === "original" ? 190 : 368;
            const clampedLeft = Math.max(8, Math.min(contextMenu.x, winW - 216));
            const clampedTop = Math.max(8, Math.min(contextMenu.y, winH - estMenuH - 8));
            const ctxMark = contextMenu.targetType === "mark" ? state.marks.find(item => item.id === contextMenu.targetId) : null;
            const ctxImg = contextMenu.targetType === "image" ? imageEdits.find(item => item.id === contextMenu.targetId) : null;
            const ctxLocked = Boolean(ctxMark?.locked || ctxImg?.locked);
            const ctxHidden = Boolean(ctxMark?.hidden || ctxImg?.hidden);
            return (
            <div
              className="canvas-context-menu"
              style={{
                left: clampedLeft,
                top: clampedTop
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {contextMenu.targetType === "original" && contextMenu.originalItem && (
                <button
                  type="button"
                  onClick={() => {
                    startInlineEditOriginal(contextMenu.originalItem!);
                    setContextMenu(null);
                  }}
                >
                  <Pencil size={13} />
                  <span>Metni Düzenle</span>
                </button>
              )}
              {contextMenu.targetType === "mark" && ctxMark?.kind === "text" && !ctxMark.locked && (
                <button
                  type="button"
                  onClick={() => {
                    startInlineEditMark(ctxMark);
                    setContextMenu(null);
                  }}
                >
                  <Pencil size={13} />
                  <span>Metni Düzenle</span>
                </button>
              )}
              {(contextMenu.targetType === "mark" || contextMenu.targetType === "image") && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleReorderLayer(contextMenu.targetId, contextMenu.targetType as LayerItemType, "forward");
                      setContextMenu(null);
                    }}
                  >
                    <ArrowUp size={13} />
                    <span>Öne Getir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleReorderLayer(contextMenu.targetId, contextMenu.targetType as LayerItemType, "front");
                      setContextMenu(null);
                    }}
                  >
                    <ArrowUpToLine size={13} />
                    <span>En Öne Getir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleReorderLayer(contextMenu.targetId, contextMenu.targetType as LayerItemType, "backward");
                      setContextMenu(null);
                    }}
                  >
                    <ArrowDown size={13} />
                    <span>Arkaya Gönder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleReorderLayer(contextMenu.targetId, contextMenu.targetType as LayerItemType, "back");
                      setContextMenu(null);
                    }}
                  >
                    <ArrowDownToLine size={13} />
                    <span>En Arkaya Gönder</span>
                  </button>
                  <div className="canvas-context-menu-sep" />
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleLayerLock(contextMenu.targetId, contextMenu.targetType as LayerItemType);
                      setContextMenu(null);
                    }}
                  >
                    <Lock size={13} />
                    <span>{ctxLocked ? "Kilidi Aç" : "Kilitle"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleLayerHidden(contextMenu.targetId, contextMenu.targetType as LayerItemType);
                      setContextMenu(null);
                    }}
                  >
                    <EyeOff size={13} />
                    <span>{ctxHidden ? "Göster" : "Gizle"}</span>
                  </button>
                </>
              )}
              <div className="canvas-context-menu-sep" />
              <button
                type="button"
                onClick={() => {
                  copySelectedToClipboard();
                  setContextMenu(null);
                }}
              >
                <Copy size={13} />
                <span>Kopyala (Ctrl+C)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  duplicateSelected();
                  setContextMenu(null);
                }}
              >
                <Copy size={13} />
                <span>Çoğalt (Ctrl+D)</span>
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (contextMenu.targetType === "original" && contextMenu.originalItem) {
                    deleteOriginal(contextMenu.originalItem);
                  } else {
                    handleDeleteLayer(contextMenu.targetId, contextMenu.targetType as LayerItemType);
                  }
                  setContextMenu(null);
                }}
              >
                <Trash2 size={13} />
                <span>Sil (Delete)</span>
              </button>
            </div>
            );
          })()}
        </>
      ) : (
        <>
          <div className="editor-toolbar word-toolbar">
            <Choice
              label="Paragraf biçimi"
              value={wordBlockFormat}
              onChange={v => command("formatBlock", v)}
              items={[
                { value: "p", label: "Normal metin" },
                { value: "h1", label: "Başlık 1" },
                { value: "h2", label: "Başlık 2" }
              ]}
            />
            <div className="toolbar-divider" />
            {[
              { label: "Kalın", cmd: "bold", icon: Bold },
              { label: "İtalik", cmd: "italic", icon: Italic },
              { label: "Altı çizili", cmd: "underline", icon: Underline },
              { label: "Madde işaretleri", cmd: "insertUnorderedList", icon: List },
              { label: "Geri al", cmd: "undo", icon: Undo2 },
              { label: "Yinele", cmd: "redo", icon: Redo2 }
            ].map(b => (
              <IconButton
                key={b.cmd}
                label={b.label}
                onMouseDown={e => e.preventDefault()}
                onClick={() => command(b.cmd)}
              >
                <b.icon size={17} />
              </IconButton>
            ))}
          </div>
          <div className="word-workarea">
            <div className="word-info">
              Temel metin, başlık, liste ve tablolar düzenlenebilir. Karmaşık Word yerleşimleri sadeleşebilir.
            </div>
            <div
              ref={editor}
              className="word-paper"
              contentEditable={!busy}
              suppressContentEditableWarning
              role="textbox"
              aria-label="Belge metni"
              aria-multiline="true"
              spellCheck
              lang="tr"
              onMouseUp={rememberSelection}
              onKeyUp={rememberSelection}
              onInput={() => {
                htmlRef.current = editor.current?.innerHTML || "";
                setCount((editor.current?.innerText || "").trim().split(/\s+/).filter(Boolean).length);
                setWordRevision(r => r + 1);
                setDirty(true);
                rememberSelection();
              }}
              onPaste={e => {
                e.preventDefault();
                const html = e.clipboardData.getData("text/html");
                if (html) command("insertHTML", safeHtml(html));
                else command("insertText", e.clipboardData.getData("text/plain"));
              }}
            />
          </div>
        </>
      )}

      {busy && (
        <div className="busy-overlay" role="status">
          <LoaderCircle className="spin" size={30} />
          <strong>{busy}</strong>
        </div>
      )}

      <input
        type="file"
        className="sr-only"
        tabIndex={-1}
        ref={mergeInput}
        accept=".pdf"
        multiple
        aria-label="Birleştirilecek PDF dosyaları"
        onChange={e => {
          void append(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />

      <input
        type="file"
        className="sr-only"
        tabIndex={-1}
        ref={insertImageInputRef}
        accept="image/png,image/jpeg,image/jpg,image/webp"
        aria-label="Sayfaya eklenecek görsel"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) void insertImageFromFile(f);
          e.target.value = "";
        }}
      />

      <input
        type="file"
        className="sr-only"
        tabIndex={-1}
        ref={customFontInputRef}
        accept=".ttf,.otf"
        aria-label="Özel yazı tipi dosyası yükle"
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) void handleUploadCustomFontFile(f);
          e.target.value = "";
        }}
      />

      <ImageCropModal
        open={Boolean(croppingImageId)}
        image={croppingImageId ? (imageEdits.find(i => i.id === croppingImageId && !i.deleted) || null) : null}
        onClose={() => setCroppingImageId(null)}
        onApply={({ dataUrl, format: fmt, pixelWidth, pixelHeight, newW, newH }) => {
          if (!croppingImageId) return;
          const targetImg = imageEditsRef.current.find(i => i.id === croppingImageId && !i.deleted);
          if (targetImg?.locked) {
            toast.info("Kilitli görsel kırpılamaz. Önce kilidi açın.");
            return;
          }
          const snap: Snapshot = { ...stateRef.current, images: imageEditsRef.current };
          setHistory(h => {
            const nextH = [...h.slice(-39), snap];
            historyRef.current = nextH;
            return nextH;
          });
          setFuture([]);
          futureRef.current = [];
          setImageEdits(prev => {
            const next = prev.map(i =>
              i.id === croppingImageId
                ? {
                    ...i,
                    dataUrl,
                    previewUrl: dataUrl,
                    format: fmt,
                    pixelWidth,
                    pixelHeight,
                    w: newW,
                    h: newH,
                    isModified: true
                  }
                : i
            );
            imageEditsRef.current = next;
            return next;
          });
          setDirty(true);
          toast.success("Görsel kırpıldı.");
        }}
      />

      <SignatureDialog
        open={signOpen}
        onOpenChange={setSignOpen}
        onSave={async (data, saveToVault) => {
          setSig(data);
          setSignOpen(false);
          setTool("signature");
          setSelected(null);
          if (saveToVault) {
            try {
              const saved = await saveVaultAsset({
                kind: "signature",
                name: `İmza (${new Date().toLocaleDateString("tr-TR")})`,
                dataUrl: data,
                format: "png",
                width: 180,
                height: 68
              });
              setVaultAssets((prev) => [saved, ...prev]);
              toast.success("İmza oluşturuldu ve Kasaya kaydedildi — sayfaya tıklayıp yerleştirin.");
              return;
            } catch {}
          }
          toast("İmzayı yerleştirmek için sayfaya tıkla.");
        }}
      />

      <Dialog open={exportOpen && !busy} onOpenChange={setExportOpen}>
        <DialogContent className="forma-dialog export-dialog bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
          <DialogTitle>Belgeni dışa aktar</DialogTitle>
          <DialogDescription>Düzenlediğin dosyanın bir kopyasını cihazına indir.</DialogDescription>
          <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span>Dosya adı</span>
            <input
              className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-normal text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Dosya türü</label>
            <Choice
              label="Dosya türü"
              value={format}
              onChange={setFormat}
              items={
                kind === "pdf"
                  ? [
                      { value: "pdf", label: "PDF belgesi (.pdf)" },
                      { value: "docx", label: "Word belgesi (.docx)" },
                      { value: "xlsx", label: "Excel tablosu (.xlsx)" },
                      { value: "png", label: "PNG görseli (.png)" },
                      { value: "jpg", label: "JPG görseli (.jpg)" },
                      { value: "txt", label: "Düz metin (.txt)" }
                    ]
                  : [
                      { value: "pdf", label: "PDF belgesi (.pdf)" },
                      { value: "docx", label: "Word belgesi (.docx)" },
                      { value: "txt", label: "Düz metin (.txt)" }
                    ]
              }
            />
          </div>
          {kind === "pdf" && (
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Sayfalar</span>
              <input
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-normal text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                placeholder="Tüm sayfalar · Örnek: 1, 3-5"
                value={range}
                onChange={e => {
                  setRange(e.target.value);
                  setRangeError("");
                }}
              />
              <small className="font-normal">Görünen sayfa sırasına göre. Boş bırakırsan tüm sayfalar alınır.</small>
              {rangeError && (
                <span role="alert" className="field-error font-normal">
                  {rangeError}
                </span>
              )}
            </label>
          )}
          {kind === "pdf" && format === "pdf" && formFields.length > 0 && (
            <div className="flex items-center gap-2 py-1">
              <input
                type="checkbox"
                id="flattenCheck"
                checked={flattenForms}
                onChange={e => setFlattenForms(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              <label htmlFor="flattenCheck" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                Form alanlarını düzleştir (AcroForm flatten - salt okunur/sabit yap)
              </label>
            </div>
          )}
          {kind === "pdf" && format === "pdf" && (
            <div className="flex items-start gap-2 py-1">
              <input
                type="checkbox"
                id="flattenPagesCheck"
                checked={flattenExport}
                onChange={e => setFlattenExport(e.target.checked)}
                className="rounded accent-indigo-600 mt-0.5"
              />
              <label htmlFor="flattenPagesCheck" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer leading-snug">
                <span>Sayfaları tek katmana düzleştir (Flatten PDF)</span>
                <small className="block text-[10px] text-muted-foreground mt-0.5">
                  Tüm metin, şekil ve görselleri sabitler; farklı telefon/PDF okuyucularda %100 aynı görünür.
                </small>
              </label>
            </div>
          )}
          {kind === "pdf" && (format === "docx" || format === "xlsx" || format === "txt") && (
            <p className="conversion-note">
              Bu dönüşüm PDF’deki seçilebilir metni alır. Sayfa tasarımı, resimler ve imzalar Word/Excel/TXT dosyasına taşınmaz.
              Taranmış sayfalarda OCR gerekir.
            </p>
          )}
          {kind === "pdf" && (format === "png" || format === "jpg") && (
            <p className="conversion-note">
              Tüm düzenlemelerin yüksek çözünürlüklü görsel olarak indirilir (çok sayfalı belgeler ZIP paketi olarak kaydedilir).
            </p>
          )}
          {kind === "word" && format !== "txt" && (
            <p className="conversion-note">Temel biçimlendirme korunur. Özgün Word sayfa düzeni farklı görünebilir.</p>
          )}
          <button className="primary" onClick={() => void save()}>
            <Download size={17} /> Dosyayı indir
          </button>
        </DialogContent>
      </Dialog>

      <AlertDialog open={exit} onOpenChange={setExit}>
        <AlertDialogContent>
          <AlertDialogTitle>İndirmeden çıkılsın mı?</AlertDialogTitle>
          <AlertDialogDescription>
            Bu belgedeki değişiklikler henüz indirilmedi. Çıkarsan tarayıcıdaki değişiklikler kaybolur.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Düzenlemeye dön</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>İndirmeden çık</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <OcrModal
        open={showOcr}
        onOpenChange={setShowOcr}
        totalPages={state.pages.length}
        currentPage={(current?.index ?? active) + 1}
        pdfBytes={bytes || undefined}
        fileName={files[0]?.name}
        onInsertText={(txt) => {
          addMark({ ...newMark("text", 50, 80), text: txt });
        }}
        onApplyOcr={handleApplyOcr}
      />

      <CompressDialog
        open={showCompress}
        onOpenChange={(v) => {
          setShowCompress(v);
          if (!v) setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes || undefined}
        fileName={files[0]?.name}
        onApplyCompressedBytes={(compressedBytes) => {
          void handleApplyProfessionalPdf(compressedBytes, active);
        }}
      />

      <PageOrganizerModal
        open={showPageOrganizer}
        onOpenChange={(v) => {
          setShowPageOrganizer(v);
          if (!v) {
            setModalBytes(null);
            setModalBytesBaked(false);
          }
        }}
        pages={
          modalBytesBaked
            ? state.pages.map((_, idx) => ({ index: idx, rotation: 0 }))
            : state.pages
        }
        pdfBytes={modalBytes || bytes || undefined}
        fileName={files[0]?.name}
        onApplyPages={(newPages, newPdfBytes) => {
          if (newPdfBytes) {
            void handleApplyProfessionalPdf(newPdfBytes, Math.min(active, Math.max(0, newPages.length - 1)));
          } else {
            change({ ...state, pages: newPages });
            setActive((a) => Math.max(0, Math.min(newPages.length - 1, a)));
          }
        }}
      />

      <SecurityDialog
        open={showSecurity}
        onOpenChange={(v) => {
          setShowSecurity(v);
          if (!v) setModalBytes(null);
        }}
        defaultTab={securityDefaultTab}
        pdfBytes={modalBytes || bytes || undefined}
        fileName={files[0]?.name}
        onApplySanitizedBytes={(newBytes) => {
          void handleApplyProfessionalPdf(newBytes, active);
        }}
      />

      <StampGeneratorModal
        open={showStampModal}
        onOpenChange={setShowStampModal}
        onApplyStampToDocument={handleApplyStamp}
      />

      <WatermarkRemovalModal
        open={showWatermarkModal}
        onOpenChange={(v) => {
          setShowWatermarkModal(v);
          if (!v) setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        currentPage={active + 1}
        totalPages={state.pages.length}
        onApplyRemoval={async (cleanedBytes, count) => {
          await handleApplyProfessionalPdf(cleanedBytes, active);
          toast.success(`Seçtiğiniz filigran adayları kaldırıldı (${count} adet nesne). Önemli belgelerde sonucu kontrol ederek dışa aktarın.`);
        }}
      />

      <PdfDocumentPropertiesModal
        open={showDocProperties}
        onOpenChange={(v) => {
          setShowDocProperties(v);
          if (!v) setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        fileName={`${name || "belge"}.pdf`}
        onApplyMetadata={async (updated) => {
          await handleApplyProfessionalPdf(updated, active);
        }}
      />

      <PdfPasswordPromptModal
        open={Boolean(pendingEncryptedBytes)}
        fileName={files[0]?.name || "belge.pdf"}
        errorText={passwordError}
        loading={passwordLoading}
        onSubmit={(pwd) => void handleUnlockEncryptedPdf(pwd)}
        onCancel={() => {
          setPendingEncryptedBytes(null);
          onClose();
        }}
      />

      <PdfShortcutsModal open={showShortcuts} onOpenChange={setShowShortcuts} />

      <ToolHubModal
        isOpen={showToolHub}
        onClose={() => setShowToolHub(false)}
        onSelectTool={(toolId) => {
          setShowToolHub(false);
          if (toolId === 'watermark-removal') {
            void openWithLiveBytes(() => setShowWatermarkModal(true));
          } else if (toolId === 'stamp') {
            setShowStampModal(true);
          } else if (toolId === 'kvkk') {
            setSecurityDefaultTab("kvkk");
            void openWithLiveBytes(() => setShowSecurity(true));
          } else if (toolId === 'ocr') {
            setShowOcr(true);
          } else if (toolId === 'forms') {
            setFormMode((m) => (m === "none" ? "design" : m));
            toast.info("Form Tasarım modu açıldı — sayfaya form alanları ekleyebilirsiniz.");
          } else if (toolId === 'compress') {
            void openWithLiveBytes(() => setShowCompress(true));
          } else if (toolId === 'properties') {
            void openWithLiveBytes(() => setShowDocProperties(true));
          } else if (toolId === 'annotations') {
            setShowCommentsPanel(true);
            setShowLayersPanel(false);
            setShowVaultPanel(false);
          } else if (toolId === 'scanner' || toolId === 'batch') {
            setActiveProfessionalTool(toolId);
          } else {
            void openWithLiveBytes(() => setActiveProfessionalTool(toolId));
          }
        }}
      />

      <DocumentScannerModal
        isOpen={activeProfessionalTool === 'scanner'}
        onClose={() => setActiveProfessionalTool(null)}
        onImportToWorkspace={(newPdfBytes) => {
          void handleApplyProfessionalPdf(newPdfBytes, 0);
          setActiveProfessionalTool(null);
        }}
      />

      <PageDecorationModal
        isOpen={activeProfessionalTool === 'decoration'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        fileName={files[0]?.name || `${name || "belge"}.pdf`}
        onApplyToWorkspace={(newPdfBytes: Uint8Array) => {
          void handleApplyProfessionalPdf(newPdfBytes, active);
          setActiveProfessionalTool(null);
        }}
      />

      <PdfCompareModal
        isOpen={activeProfessionalTool === 'compare'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        currentPdfBytes={modalBytes || bytes}
        currentFileName={files[0]?.name}
      />

      <BatchProcessingModal
        isOpen={activeProfessionalTool === 'batch'}
        onClose={() => setActiveProfessionalTool(null)}
      />

      <NavigationModal
        isOpen={activeProfessionalTool === 'navigation'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        pageCount={state.pages.length}
        onApplyToWorkspace={(newPdfBytes: Uint8Array) => {
          void handleApplyProfessionalPdf(newPdfBytes, active);
          setActiveProfessionalTool(null);
        }}
      />

      <PageSizingModal
        isOpen={activeProfessionalTool === 'page-sizing'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        onApply={(newPdfBytes: Uint8Array) => {
          void handleApplyProfessionalPdf(newPdfBytes, active);
          setActiveProfessionalTool(null);
        }}
      />

      <AdvancedConversionModal
        isOpen={activeProfessionalTool === 'conversion'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        fileName={files[0]?.name}
        initialTab={conversionInitialTab as any}
        onOpenConvertedPdf={(newPdfBytes) => {
          void handleApplyProfessionalPdf(newPdfBytes, 0);
          setActiveProfessionalTool(null);
        }}
      />

      <DigitalSignatureModal
        isOpen={activeProfessionalTool === 'signature'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        onApply={(newPdfBytes: Uint8Array) => {
          void handleApplyProfessionalPdf(newPdfBytes, active);
          setActiveProfessionalTool(null);
        }}
      />

      <ComplianceModal
        isOpen={activeProfessionalTool === 'compliance'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        onApply={(newPdfBytes: Uint8Array, options?: { keepOpen?: boolean }) => {
          void handleApplyProfessionalPdf(newPdfBytes, active);
          if (!options?.keepOpen) {
            setActiveProfessionalTool(null);
          }
        }}
      />

      <DocumentEnhancerModal
        isOpen={activeProfessionalTool === 'enhancer'}
        onClose={() => {
          setActiveProfessionalTool(null);
          setModalBytes(null);
        }}
        pdfBytes={modalBytes || bytes}
        fileName={files[0]?.name}
        onImportToWorkspace={(newPdfBytes: Uint8Array) => {
          void handleApplyProfessionalPdf(newPdfBytes, active);
          setActiveProfessionalTool(null);
        }}
      />

      {(() => {
        const rawSelected = selectedImageId
          ? detectedImages.find((d) => d.id === selectedImageId) ||
            imageEdits.find((e) => e.id === selectedImageId) || null
          : null;

        const selectedImgContext = rawSelected
          ? {
              id: rawSelected.id,
              page: rawSelected.page,
              originalBounds: rawSelected.originalBounds,
              imageIndex: rawSelected.imageIndex,
              pixelWidth: rawSelected.pixelWidth,
              pixelHeight: rawSelected.pixelHeight,
              matrix: rawSelected.matrix,
              objectRef: rawSelected.objectRef,
              dataUrl: (rawSelected as any).dataUrl || (rawSelected as any).previewUrl,
              previewUrl: (rawSelected as any).previewUrl,
              format: (rawSelected as any).format,
              x: (rawSelected as any).x,
              y: (rawSelected as any).y,
              w: (rawSelected as any).w,
              h: (rawSelected as any).h,
              rotation: (rawSelected as any).rotation,
              opacity: (rawSelected as any).opacity,
            }
          : null;

        return (
          <FormaAiCopilot
            pdfBytes={bytes}
            getLivePdfBytes={() => bakeCurrentEditsIntoBytes()}
            onOpenChange={setAiCopilotOpen}
            fileName={files[0]?.name}
            currentPage={current?.index ?? active}
            selectedImage={selectedImgContext}
            existingMarks={state.marks}
            existingRemovals={state.removals}
            onApplyMarksAndRemovals={(newMarks, newRemovals) => {
              const cur = stateRef.current;
              change({
                ...cur,
                marks: [...cur.marks, ...newMarks],
                removals: [...cur.removals, ...newRemovals],
              });
              toast.success("Metin değişikliği çalışma alanına uygulandı.");
            }}
            onRollbackMarksAndRemovals={(marksToRemove, removalsToRemove) => {
              const removeMarkIds = new Set(marksToRemove.map((m) => m.id));
              const removeRemIds = new Set(removalsToRemove.map((r) => r.id));
              const cur = stateRef.current;
              change({
                ...cur,
                marks: cur.marks.filter((m) => !removeMarkIds.has(m.id)),
                removals: cur.removals.filter((r) => !removeRemIds.has(r.id)),
              });
              toast.info("İşlem geri alındı.");
            }}
            onApplyPdfBytes={async (newBytes) => {
              await handleApplyProfessionalPdf(newBytes);
              setSelectedImageId(null);
            }}
          />
        );
      })()}
    </div>
  );
}

function SignatureDialog({
  open,
  onOpenChange,
  onSave
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSave: (data: string, saveToVault?: boolean) => void;
}) {
  const [mode, setMode] = useState("draw");
  const [name, setName] = useState("");
  const [drawn, setDrawn] = useState(false);
  const [inkColor, setInkColor] = useState("#111827");
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [typeStyle, setTypeStyle] = useState<"serif" | "cursive" | "modern">("serif");
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);
  const [saveToVault, setSaveToVault] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);

  const INK_SWATCHES = [
    { label: "Siyah Mürekkep", value: "#111827" },
    { label: "Resmi Lacivert", value: "#1e3a8a" },
    { label: "Kraliyet Mavisi", value: "#1d4ed8" },
    { label: "Kırmızı Kalem", value: "#b91c1c" }
  ];

  useEffect(() => {
    if (open) {
      queueMicrotask(() => {
        setDrawn(false);
        setName("");
        setUploadedDataUrl(null);
        setMode("draw");
      });
    }
  }, [open]);

  function draw(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget;
    const ctx = c.getContext("2d")!;
    const box = c.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * c.width;
    const y = ((e.clientY - box.top) / box.height) * c.height;
    if (e.type === "pointerdown") {
      drawing.current = true;
      try {
        c.setPointerCapture(e.pointerId);
      } catch {}
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (drawing.current) {
      ctx.lineWidth = strokeWidth;
      ctx.strokeStyle = inkColor;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineTo(x, y);
      ctx.stroke();
      setDrawn(true);
    }
  }

  async function handleUploadSignatureFile(file: File) {
    try {
      const readerUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject());
        reader.onerror = () => reject();
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject();
        el.src = readerUrl;
      });
      const c = document.createElement("canvas");
      const maxW = 640;
      const maxH = 260;
      const sc = Math.min(1, maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight));
      c.width = Math.max(40, Math.round(img.naturalWidth * sc));
      c.height = Math.max(40, Math.round(img.naturalHeight * sc));
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, c.width, c.height);

      if (removeWhiteBg) {
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (lum > 225) {
            d[i + 3] = 0;
          } else if (lum > 190) {
            d[i + 3] = Math.round(((225 - lum) / 35) * d[i + 3]);
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }
      setUploadedDataUrl(c.toDataURL("image/png"));
    } catch {
      toast.error("İmza görseli işlenemedi.");
    }
  }

  function save() {
    if (mode === "draw") {
      if (drawn && canvas.current) onSave(canvas.current.toDataURL("image/png"), saveToVault);
    } else if (mode === "upload") {
      if (uploadedDataUrl) onSave(uploadedDataUrl, saveToVault);
    } else if (name.trim()) {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 240;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = inkColor;
      ctx.font =
        typeStyle === "cursive"
          ? "italic 66px 'Brush Script MT', 'Segoe Script', cursive"
          : typeStyle === "modern"
          ? "600 54px 'Plus Jakarta Sans', Arial, sans-serif"
          : "italic 64px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(name.trim(), 320, 120, 600);
      onSave(c.toDataURL("image/png"), saveToVault);
    }
  }

  const canSubmit =
    mode === "draw" ? drawn : mode === "upload" ? Boolean(uploadedDataUrl) : Boolean(name.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="forma-dialog signature-dialog bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
        <DialogTitle>İmza Stüdyosu</DialogTitle>
        <DialogDescription>İmzanı çiz, yaz veya fotoğrafından şeffaf PNG olarak yükle.</DialogDescription>

        {/* Ink color + stroke width bar */}
        <div className="flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Mürekkep:</span>
            {INK_SWATCHES.map((s) => (
              <button
                key={s.value}
                type="button"
                title={s.label}
                onClick={() => setInkColor(s.value)}
                style={{ backgroundColor: s.value }}
                className={`w-5 h-5 rounded-full transition-transform ${
                  inkColor === s.value ? "ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900 scale-110" : "opacity-80 hover:opacity-100"
                }`}
              />
            ))}
          </div>
          {mode === "draw" && (
            <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 !mt-0">
              <span>Kalınlık</span>
              <input
                type="range"
                min={1.5}
                max={6}
                step={0.5}
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                className="w-20 accent-indigo-600"
              />
            </label>
          )}
        </div>

        <Tabs value={mode} onValueChange={setMode}>
          <TabsList className="w-full grid grid-cols-3">
            <TabsTrigger value="draw">İmza Çiz</TabsTrigger>
            <TabsTrigger value="type">Yazarak Oluştur</TabsTrigger>
            <TabsTrigger value="upload">Görsel Yükle</TabsTrigger>
          </TabsList>

          <TabsContent value="draw" forceMount hidden={mode !== "draw"}>
            <canvas
              ref={canvas}
              width={640}
              height={240}
              className="signature-canvas"
              aria-label="İmzanı çiz"
              onPointerDown={draw}
              onPointerMove={draw}
              onPointerUp={() => (drawing.current = false)}
              onPointerCancel={() => (drawing.current = false)}
            />
            <button
              type="button"
              className="clear-signature"
              onClick={() => {
                canvas.current?.getContext("2d")?.clearRect(0, 0, 640, 240);
                setDrawn(false);
              }}
            >
              <Trash2 size={14} /> Temizle
            </button>
          </TabsContent>

          <TabsContent value="type" className="space-y-3">
            <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Adın ve soyadın</span>
              <input
                autoFocus
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-normal text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={60}
                placeholder="Ad Soyad"
              />
            </label>
            <div className="flex items-center gap-1.5 text-xs">
              {(
                [
                  { id: "serif", label: "Klasik Serif" },
                  { id: "cursive", label: "El Yazısı" },
                  { id: "modern", label: "Modern" }
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setTypeStyle(st.id)}
                  className={`px-2.5 py-1 rounded-md border text-xs ${
                    typeStyle === st.id
                      ? "bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 text-indigo-700 dark:text-indigo-200 font-semibold"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div
              className="typed-signature"
              style={{
                color: inkColor,
                fontFamily:
                  typeStyle === "cursive"
                    ? "'Brush Script MT', 'Segoe Script', cursive"
                    : typeStyle === "modern"
                    ? "'Plus Jakarta Sans', sans-serif"
                    : "Georgia, serif",
                fontStyle: typeStyle === "modern" ? "normal" : "italic"
              }}
            >
              {name || "İmzan burada"}
            </div>
          </TabsContent>

          <TabsContent value="upload" className="space-y-3 pt-2">
            <input
              ref={uploadRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadSignatureFile(f);
                e.target.value = "";
              }}
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 !mt-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeWhiteBg}
                  onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>Beyaz kağıt zeminini otomatik şeffaflaştır</span>
              </label>
              <button
                type="button"
                className="secondary !min-h-[34px] !px-3 text-xs"
                onClick={() => uploadRef.current?.click()}
              >
                <Upload size={14} /> Fotoğraf Seç
              </button>
            </div>
            {uploadedDataUrl ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center min-h-[130px]">
                <img src={uploadedDataUrl} alt="Yüklenen imza önizlemesi" className="max-h-28 object-contain" />
              </div>
            ) : (
              <div
                onClick={() => uploadRef.current?.click()}
                className="p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400 cursor-pointer hover:border-indigo-400"
              >
                Beyaz kağıda attığınız imzanın fotoğrafını veya PNG dosyasını yükleyin
              </div>
            )}
          </TabsContent>
        </Tabs>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 !mt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={saveToVault}
            onChange={(e) => setSaveToVault(e.target.checked)}
            className="accent-indigo-600"
          />
          <span>Bu imzayı daha sonra tek tıkla kullanmak için Kasaya kaydet</span>
        </label>

        <p className="conversion-note">Bu araç belgeye görsel imza ekler; sertifikalı kriptografik imza için Araçlar → Dijital İmza modülünü kullanın.</p>
        <button className="primary" disabled={!canSubmit} onClick={save}>
          <Check size={17} /> İmzayı kullan
        </button>
      </DialogContent>
    </Dialog>
  );
}
