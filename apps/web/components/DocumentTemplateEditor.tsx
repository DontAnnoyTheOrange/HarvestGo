'use client';

import { Button } from './Button';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  activeTemplateSchema,
  currentQuarterInManila,
  reportTemplateDraftResponseSchema,
  reportTemplateDocumentSchema,
  type ReportTemplateDocument,
} from '@harvestgo/shared';
import { ApiRequestError, apiFetch, apiFetchBlob } from '@/lib/api';
import { Dialog, inputClass } from './Dialog';

type TemplatePage = ReportTemplateDocument['pages'][number];
type TemplateElement = TemplatePage['elements'][number];
type ElementType = TemplateElement['type'];
type FlowElement = Exclude<TemplateElement, { type: 'page_break' }>;
type PositionedPlacement = Extract<FlowElement['placement'], { mode: 'positioned' }>;
type StyledElement = Extract<TemplateElement, { type: 'report_title' | 'section_heading' | 'paragraph' | 'static_label' | 'dynamic_field' | 'signature' | 'page_number' }>;
type TableElement = Extract<TemplateElement, { type: 'table' }>;
type TableBinding = TableElement['binding'];
type TableField = TableElement['columns'][number]['field'];
type CanvasGesture = {
  pageId: string;
  elementId: string;
  pointerId: number;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  bounds: { left: number; top: number; width: number; height: number };
  placement: PositionedPlacement;
};

const tableFields: Record<TableBinding, TableField[]> = {
  'report.services': ['serviceType', 'activities', 'titles', 'male', 'female'],
  'report.participantTypes': ['name', 'male', 'female', 'total'],
  'report.yield': ['category', 'crop', 'kg', 'pcs'],
  'report.cost': ['category', 'label', 'amount'],
  'report.sales': ['category', 'label', 'amount'],
  'report.income': ['category', 'label', 'amount'],
  'report.issues': ['date', 'problem', 'actionTaken', 'recommendation'],
};

const elementTypes: { value: ElementType; label: string }[] = [
  { value: 'report_title', label: 'Report title' },
  { value: 'section_heading', label: 'Section heading' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'static_label', label: 'Static label' },
  { value: 'dynamic_field', label: 'Dynamic field' },
  { value: 'table', label: 'Data table' },
  { value: 'photo_group', label: 'Photo group' },
  { value: 'photo', label: 'Single photo' },
  { value: 'logo', label: 'Logo' },
  { value: 'signature', label: 'Signature block' },
  { value: 'divider', label: 'Divider' },
  { value: 'page_number', label: 'Page number' },
  { value: 'page_break', label: 'Page break' },
];

const dynamicBindings = [
  'report.year', 'report.quarter', 'report.period.from', 'report.period.to', 'report.generatedOn',
  'farm.name', 'farm.shortName', 'signature.name',
] as const;

const fieldClass = `${inputClass} text-sm`;
const templateOptions = [
  { name: 'Quarterly Farm Report', description: 'Published DA-ATI report layout', type: 'official', binding: null },
  { name: 'Quarterly report starter', description: 'A flexible starter with training and participant data', type: 'mine', binding: 'report.services' },
  { name: 'Harvest & Production Log', description: 'Crop yield records by category', type: 'mine', binding: 'report.yield' },
  { name: 'Expense Summary', description: 'Expense records from the selected quarter', type: 'mine', binding: 'report.cost' },
  { name: 'Sales & Income Summary', description: 'Sales and income totals from report records', type: 'mine', binding: 'report.sales' },
  { name: 'Farm Concerns & Photos', description: 'Issue records and attached report photos', type: 'mine', binding: 'report.issues' },
  { name: 'Blank flexible report', description: 'Build a custom report from a clean page', type: 'mine', binding: null },
] as const;
let generatedId = 0;
const id = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++generatedId).toString(36)}`;

function blankPage(pageId = 'page-1', name = 'Page 1') {
  return {
    id: pageId,
    name,
    settings: { size: 'letter' as const, orientation: 'portrait' as const, margins: { top: 16, right: 14, bottom: 16, left: 14 } },
    layout: { mode: 'flow' as const, columns: 1, gapMm: 5 },
    backgroundColor: null,
    border: { enabled: false, color: '#333333', widthMm: 0.5 },
    header: { enabled: false, lines: [], alignment: 'left' as const, showLogo: false, showPageNumber: false },
    footer: { enabled: false, lines: [], alignment: 'center' as const, showLogo: false, showPageNumber: true },
    elements: [],
  };
}

function blankDocument(): ReportTemplateDocument {
  return reportTemplateDocumentSchema.parse({
    schemaVersion: 2,
    name: 'Flexible farm report',
    farm: { name: 'Kabutihan Farm', shortName: 'Kabutihan' },
    logoPath: null,
    pages: [blankPage()],
  });
}

function starterDocument(): ReportTemplateDocument {
  return reportTemplateDocumentSchema.parse({
    schemaVersion: 2,
    name: 'Quarterly Farm Report',
    farm: { name: 'Kabutihan Farm', shortName: 'Kabutihan' },
    logoPath: null,
    pages: [
      {
        ...blankPage('overview', 'Overview'),
        header: { enabled: true, lines: ['Quarterly Accomplishment Report'], alignment: 'center', showLogo: false, showPageNumber: false },
        footer: { enabled: true, lines: ['Farm report'], alignment: 'right', showLogo: false, showPageNumber: true },
        elements: [
          { id: 'report-title', type: 'report_title', text: 'Quarterly Accomplishment Report', placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 20, bold: true, alignment: 'center' },
          { id: 'period', type: 'dynamic_field', binding: 'report.year', prefix: 'Year: ', suffix: '', placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 11 },
          { id: 'services-heading', type: 'section_heading', text: 'Services and Participants', placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 14, bold: true },
          {
            id: 'services-table', type: 'table', binding: 'report.services',
            columns: [
              { field: 'serviceType', label: 'Service', widthPercent: 30, alignment: 'left', visible: true },
              { field: 'activities', label: 'Activities', widthPercent: 18, alignment: 'right', visible: true },
              { field: 'male', label: 'Male', widthPercent: 16, alignment: 'right', visible: true },
              { field: 'female', label: 'Female', widthPercent: 16, alignment: 'right', visible: true },
              { field: 'titles', label: 'Activities conducted', widthPercent: 20, alignment: 'left', visible: true },
            ],
            placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 9,
            headerBackground: '#E4EFE4', headerColor: '#000000', repeatHeader: true,
            rowBehavior: 'keep-together', emptyText: 'No services recorded.',
          },
          { id: 'yield-heading', type: 'section_heading', text: 'Production', placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 14, bold: true },
          {
            id: 'yield-table', type: 'table', binding: 'report.yield',
            columns: [
              { field: 'category', label: 'Category', widthPercent: 30, alignment: 'left', visible: true },
              { field: 'crop', label: 'Crop', widthPercent: 40, alignment: 'left', visible: true },
              { field: 'kg', label: 'Yield (kg)', widthPercent: 30, alignment: 'right', visible: true },
            ],
            placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 9,
            headerBackground: '#E4EFE4', headerColor: '#000000', repeatHeader: true,
            rowBehavior: 'allow-split', emptyText: 'No production recorded.',
          },
        ],
      },
      {
        ...blankPage('documentation', 'Issues and Photos'),
        elements: [
          { id: 'issues-heading', type: 'section_heading', text: 'Issues and Actions', placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 14, bold: true },
          {
            id: 'issues-table', type: 'table', binding: 'report.issues',
            columns: [
              { field: 'date', label: 'Date', widthPercent: 18, alignment: 'left', visible: true },
              { field: 'problem', label: 'Issue', widthPercent: 32, alignment: 'left', visible: true },
              { field: 'actionTaken', label: 'Action taken', widthPercent: 25, alignment: 'left', visible: true },
              { field: 'recommendation', label: 'Recommendation', widthPercent: 25, alignment: 'left', visible: true },
            ],
            placement: { mode: 'flow', column: 0, columnSpan: 1 }, fontSizePt: 9,
            headerBackground: '#E4EFE4', headerColor: '#000000', repeatHeader: true,
            rowBehavior: 'keep-together', emptyText: 'No issues recorded.',
          },
          {
            id: 'photos', type: 'photo_group', binding: 'report.photos', startIndex: 0,
            columns: 2, imageHeightMm: 70, fit: 'contain', alignment: 'center',
            showCaptions: true, maxPhotos: 6, continueAcrossPages: true,
            placement: { mode: 'flow', column: 0, columnSpan: 1 },
          },
        ],
      },
    ],
  });
}

function boundStarterDocument(name: string, binding: TableBinding): ReportTemplateDocument {
  const starter = starterDocument();
  const overview = starter.pages[0]!;
  const title = overview.elements.find((element) => element.type === 'report_title');
  const heading = overview.elements.find((element) => element.type === 'section_heading');
  const table = overview.elements.find((element) => element.type === 'table');
  if (!title || title.type !== 'report_title' || !heading || heading.type !== 'section_heading' || !table || table.type !== 'table') {
    throw new Error('The quarterly report starter is missing its title, heading, or data table.');
  }
  const fields = tableFields[binding];
  const columnWidth = Math.floor(100 / fields.length);
  const columns = fields.map((field, index) => ({
    field,
    label: field.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase()),
    widthPercent: index === fields.length - 1 ? 100 - columnWidth * (fields.length - 1) : columnWidth,
    alignment: 'left' as const,
    visible: true,
  }));
  const reportTable = { ...table, id: 'template-data-table', binding, columns };
  const reportTitle = { ...title, text: name };
  const sectionHeading = { ...heading, id: 'template-section-heading', text: name };
  const pages = binding === 'report.issues'
    ? (() => {
      const concernsPage = starter.pages[1]!;
      const concernsTable = concernsPage.elements.find((element) => element.type === 'table');
      const photos = concernsPage.elements.find((element) => element.type === 'photo_group');
      if (!concernsTable || concernsTable.type !== 'table' || !photos || photos.type !== 'photo_group') {
        throw new Error('The quarterly report starter is missing its concerns table or photo group.');
      }
      return [{ ...concernsPage, id: 'overview', name: 'Concerns and Photos', elements: [reportTitle, sectionHeading, concernsTable, photos] }];
    })()
    : [{ ...overview, elements: [reportTitle, sectionHeading, reportTable] }];
  return reportTemplateDocumentSchema.parse({ ...starter, name, pages });
}

function visibleText(element: TemplateElement): string {
  if ('text' in element) return element.text;
  if (element.type === 'dynamic_field') return element.binding.replaceAll('.', ' ');
  if (element.type === 'table') return `${element.binding.replace('report.', '')} table`;
  if (element.type === 'photo_group') return `Photos ${element.startIndex + 1}–${element.startIndex + element.maxPhotos}`;
  if (element.type === 'photo') return `Photo ${element.index + 1}`;
  if (element.type === 'logo') return 'Logo';
  if (element.type === 'signature') return 'Signature';
  if (element.type === 'divider') return 'Divider';
  if (element.type === 'page_number') return 'Page number';
  return 'Page break';
}

function hasTextStyle(element: TemplateElement): element is StyledElement {
  return ['report_title', 'section_heading', 'paragraph', 'static_label', 'dynamic_field', 'signature', 'page_number'].includes(element.type);
}

function textControl(element: TemplateElement): element is Extract<TemplateElement, { text: string }> {
  return 'text' in element;
}

function flowElement(element: TemplateElement): element is FlowElement {
  return element.type !== 'page_break';
}

export function DocumentTemplateEditor({
  initial,
  onSaved,
  onClose,
  standalone = false,
}: {
  initial?: ReportTemplateDocument;
  onSaved: () => void;
  onClose: () => void;
  standalone?: boolean;
}) {
  const [document, setDocument] = useState<ReportTemplateDocument | null>(initial ?? null);
  const [pageId, setPageId] = useState(initial?.pages[0]?.id ?? '');
  const [elementId, setElementId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ document: ReportTemplateDocument; updatedAt: string } | null>(null);
  const [draftLoading, setDraftLoading] = useState(true);
  const [draftLoadError, setDraftLoadError] = useState<string | null>(null);
  const [officialTemplate, setOfficialTemplate] = useState<ReportTemplateDocument | null>(null);
  const [officialTemplateName, setOfficialTemplateName] = useState<string | null>(null);
  const [officialTemplateError, setOfficialTemplateError] = useState<string | null>(null);
  const [officialTemplateReload, setOfficialTemplateReload] = useState(0);
  const [draftMessage, setDraftMessage] = useState<string | null>(null);
  const [year, setYear] = useState(currentQuarterInManila().year);
  const [quarter, setQuarter] = useState<number>(currentQuarterInManila().quarter);
  const canvasRef = useRef<HTMLDivElement>(null);
  const canvasGesture = useRef<CanvasGesture | null>(null);
  const flowDragId = useRef<string | null>(null);
  const pageDragId = useRef<string | null>(null);
  const [dropElementId, setDropElementId] = useState<string | null>(null);
  const [dropPageId, setDropPageId] = useState<string | null>(null);
  const [guidesVisible, setGuidesVisible] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'mine' | 'official'>('all');
  const [librarySearch, setLibrarySearch] = useState('');
  const [sidebarTab, setSidebarTab] = useState<'elements' | 'design' | 'properties'>('elements');
  const [zoom, setZoom] = useState(100);
  const [historyPast, setHistoryPast] = useState<ReportTemplateDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ReportTemplateDocument[]>([]);
  const previousDocument = useRef<ReportTemplateDocument | null>(null);
  const historyAction = useRef(false);

  const selectedPage = document?.pages.find((page) => page.id === pageId) ?? document?.pages[0];
  const selectedElement = selectedPage?.elements.find((element) => element.id === elementId);
  const selectedFlowPlacement = selectedElement && selectedElement.type !== 'page_break' && selectedElement.placement.mode === 'flow'
    ? selectedElement.placement : null;
  const selectedPositionPlacement = selectedElement && selectedElement.type !== 'page_break' && selectedElement.placement.mode === 'positioned'
    ? selectedElement.placement : null;
  const validation = useMemo(() => document ? reportTemplateDocumentSchema.safeParse(document) : null, [document]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (historyAction.current) {
      historyAction.current = false;
      previousDocument.current = document;
      return;
    }
    if (document && previousDocument.current && previousDocument.current !== document) {
      const previous = previousDocument.current;
      setHistoryPast((past) => [...past.slice(-49), previous]);
      setHistoryFuture([]);
    }
    previousDocument.current = document;
  }, [document]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<unknown>('/report-templates/draft')
      .then((raw) => {
        const parsed = reportTemplateDraftResponseSchema.safeParse(raw);
        if (!parsed.success) throw new Error('The saved draft response was invalid.');
        if (!cancelled) setDraft(parsed.data.draft);
      })
      .catch((err: unknown) => {
        if (!cancelled) setDraftLoadError(err instanceof Error ? err.message : 'Could not load the saved draft.');
      })
      .finally(() => {
        if (!cancelled) setDraftLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<unknown>('/report-templates/active')
      .then((raw) => {
        const parsed = activeTemplateSchema.safeParse(raw);
        if (!parsed.success) throw new Error('The active report template response was invalid.');
        const active = parsed.data.template;
        if (!cancelled && active) {
          setOfficialTemplateName(active.name);
          if (active.config.schemaVersion === 2) {
            const document = reportTemplateDocumentSchema.safeParse(active.config);
            if (document.success) setOfficialTemplate(document.data);
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setOfficialTemplateError(err instanceof Error ? err.message : 'Could not load the active template.');
      });
    return () => { cancelled = true; };
  }, [officialTemplateReload]);

  function updateDocument(patch: Partial<ReportTemplateDocument>) {
    setDocument((current) => current ? { ...current, ...patch } : current);
    setIssues([]);
  }

  function updateElementPlacement(pageId: string, elementId: string, placement: FlowElement['placement']) {
    setDocument((current) => current ? {
      ...current,
      pages: current.pages.map((page) => page.id !== pageId ? page : {
        ...page,
        elements: page.elements.map((element) => element.id === elementId && flowElement(element)
          ? { ...element, placement }
          : element),
      }),
    } : current);
    setIssues([]);
  }

  function startCanvasGesture(event: ReactPointerEvent<HTMLButtonElement>, page: TemplatePage, element: FlowElement, mode: CanvasGesture['mode']) {
    if (element.placement.mode !== 'positioned') return;
    const canvas = canvasRef.current;
    const bounds = canvas?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setGuidesVisible(true);
    canvasGesture.current = {
      pageId: page.id,
      elementId: element.id,
      pointerId: event.pointerId,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      bounds: { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height },
      placement: element.placement,
    };
    setElementId(element.id);
  }

  function moveCanvasGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    const gesture = canvasGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaX = ((event.clientX - gesture.startX) / gesture.bounds.width) * 100;
    const deltaY = ((event.clientY - gesture.startY) / gesture.bounds.height) * 100;
    const { placement } = gesture;
    const updated: PositionedPlacement = gesture.mode === 'move'
      ? {
        ...placement,
        x: Math.max(0, Math.min(100 - placement.width, Math.round((placement.x + deltaX) * 2) / 2)),
        y: Math.max(0, Math.min(100 - placement.height, Math.round((placement.y + deltaY) * 2) / 2)),
      }
      : {
        ...placement,
        width: Math.max(1, Math.min(100 - placement.x, placement.width + deltaX)),
        height: Math.max(1, Math.min(100 - placement.y, placement.height + deltaY)),
      };
    updateElementPlacement(gesture.pageId, gesture.elementId, updated);
  }

  function endCanvasGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    if (canvasGesture.current?.pointerId === event.pointerId) {
      canvasGesture.current = null;
      setGuidesVisible(false);
    }
  }

  function reorderElements(sourceId: string, targetId: string) {
    if (!selectedPage || sourceId === targetId) return;
    const elements = [...selectedPage.elements];
    const sourceIndex = elements.findIndex((element) => element.id === sourceId);
    const targetIndex = elements.findIndex((element) => element.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    if (elements[sourceIndex]?.locked || elements[targetIndex]?.locked) return;
    const [element] = elements.splice(sourceIndex, 1);
    if (!element) return;
    elements.splice(targetIndex, 0, element);
    updatePage({ elements });
  }

  function reorderPages(sourceId: string, targetId: string) {
    if (!document || sourceId === targetId) return;
    const pages = [...document.pages];
    const sourceIndex = pages.findIndex((page) => page.id === sourceId);
    const targetIndex = pages.findIndex((page) => page.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const [page] = pages.splice(sourceIndex, 1);
    if (!page) return;
    pages.splice(targetIndex, 0, page);
    setDocument({ ...document, pages });
    setPageId(sourceId);
  }

  function updatePage(patch: Partial<TemplatePage>) {
    if (!document || !selectedPage) return;
    setDocument({
      ...document,
      pages: document.pages.map((page) => page.id === selectedPage.id ? { ...page, ...patch } : page),
    });
    setIssues([]);
  }

  function updateElementById(targetId: string, patch: Partial<TemplateElement>) {
    if (!document || !selectedPage) return;
    setDocument({
      ...document,
      pages: document.pages.map((page) => page.id === selectedPage.id
        ? { ...page, elements: page.elements.map((element) => element.id === targetId ? { ...element, ...patch } as TemplateElement : element) }
        : page),
    });
    setIssues([]);
  }

  function updateElement(patch: Partial<TemplateElement>) {
    if (selectedElement) updateElementById(selectedElement.id, patch);
  }

  function startFrom(template: ReportTemplateDocument) {
    setDocument(template);
    setPageId(template.pages[0]!.id);
    setElementId(null);
    setError(null);
    setIssues([]);
    setHistoryPast([]);
    setHistoryFuture([]);
    previousDocument.current = template;
  }

  function duplicateElement() {
    if (!document || !selectedPage || !selectedElement || selectedPage.elements.length >= 100) return;
    const duplicate = { ...selectedElement, id: id(selectedElement.type.replaceAll('_', '-')), layerName: '', visible: true, locked: false } as TemplateElement;
    const index = selectedPage.elements.findIndex((element) => element.id === selectedElement.id);
    const elements = [...selectedPage.elements];
    elements.splice(index + 1, 0, duplicate);
    updatePage({ elements });
    setElementId(duplicate.id);
  }

  function undo() {
    if (!document || historyPast.length === 0) return;
    const previous = historyPast.at(-1)!;
    historyAction.current = true;
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((future) => [document, ...future]);
    setDocument(previous);
    setPageId(previous.pages[0]?.id ?? '');
    setElementId(null);
  }

  function redo() {
    if (!document || historyFuture.length === 0) return;
    const next = historyFuture[0]!;
    historyAction.current = true;
    setHistoryFuture((future) => future.slice(1));
    setHistoryPast((past) => [...past, document]);
    setDocument(next);
    setPageId(next.pages[0]?.id ?? '');
    setElementId(null);
  }

  function addPage() {
    if (!document || document.pages.length >= 50) return;
    const newPage = blankPage(id('page'), `Page ${document.pages.length + 1}`);
    const parsed = reportTemplateDocumentSchema.parse({ ...document, pages: [...document.pages, newPage] });
    setDocument(parsed);
    setPageId(newPage.id);
    setElementId(null);
  }

  function duplicatePage() {
    if (!document || !selectedPage || document.pages.length >= 50) return;
    const copy = reportTemplateDocumentSchema.parse({
      ...document,
      pages: [...document.pages, {
        ...selectedPage,
        id: id('page'),
        name: `${selectedPage.name} copy`,
        elements: selectedPage.elements.map((element) => ({ ...element, id: id(element.type.replaceAll('_', '-')) })),
      }],
    }).pages.at(-1)!;
    setDocument((current) => current ? { ...current, pages: [...current.pages, copy] } : current);
    setPageId(copy.id);
    setElementId(null);
  }

  function removePage() {
    if (!document || !selectedPage || document.pages.length <= 1) return;
    if (!window.confirm(`Delete "${selectedPage.name}" and all of its elements?`)) return;
    const nextPages = document.pages.filter((page) => page.id !== selectedPage.id);
    setDocument({ ...document, pages: nextPages });
    setPageId(nextPages[0]!.id);
    setElementId(null);
  }

  function movePageById(targetId: string, direction: -1 | 1) {
    if (!document) return;
    const index = document.pages.findIndex((page) => page.id === targetId);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= document.pages.length) return;
    const pages = [...document.pages];
    [pages[index], pages[destination]] = [pages[destination]!, pages[index]!];
    setDocument({ ...document, pages });
    setPageId(targetId);
  }

  function addElement(type: ElementType) {
    if (!document || !selectedPage || selectedPage.elements.length >= 100) return;
    const base = { id: id(type.replaceAll('_', '-')) };
    const placement = { mode: 'flow' as const, column: 0, columnSpan: selectedPage.layout.columns };
    let element: unknown;
    switch (type) {
      case 'report_title':
      case 'section_heading':
      case 'paragraph':
      case 'static_label':
        element = { ...base, type, text: type === 'report_title' ? 'Report title' : type === 'section_heading' ? 'Section heading' : 'Enter text', placement };
        break;
      case 'dynamic_field':
        element = { ...base, type, binding: 'report.year', prefix: '', suffix: '', placement };
        break;
      case 'table':
        element = {
          ...base, type, binding: 'report.services', placement, fontSizePt: 9,
          columns: [{ field: 'serviceType', label: 'Service', widthPercent: 100, alignment: 'left', visible: true }],
          headerBackground: '#E4EFE4', headerColor: '#000000', repeatHeader: true,
          rowBehavior: 'keep-together', emptyText: 'No data recorded.',
        };
        break;
      case 'photo_group':
        element = {
          ...base, type, binding: 'report.photos', placement, startIndex: 0, columns: 2,
          imageHeightMm: 70, fit: 'contain', alignment: 'center', showCaptions: true,
          maxPhotos: 6, continueAcrossPages: true,
        };
        break;
      case 'photo':
        element = {
          ...base, type, binding: 'report.photos', placement, index: 0, widthPercent: 100,
          imageHeightMm: 70, fit: 'contain', alignment: 'center', showCaption: true,
        };
        break;
      case 'logo':
        element = { ...base, type, placement, widthPercent: 35, imageHeightMm: 25, fit: 'contain', alignment: 'center' };
        break;
      case 'signature':
        element = {
          ...base, type, placement, preparedByLabel: 'Prepared by:', name: '', position: '',
          dateLabel: 'Date:', dateMode: 'report_date',
        };
        break;
      case 'divider':
        element = { ...base, type, placement, color: '#333333', thicknessMm: 0.5 };
        break;
      case 'page_number':
        element = { ...base, type, placement, format: '{page} / {pages}' };
        break;
      case 'page_break':
        element = { ...base, type };
        break;
    }

    const pages = document.pages.map((page) => page.id === selectedPage.id
      ? { ...page, elements: [...page.elements, element] }
      : page);
    const parsed = reportTemplateDocumentSchema.parse({ ...document, pages });
    const added = parsed.pages.find((page) => page.id === selectedPage.id)!.elements.at(-1)!;
    setDocument(parsed);
    setElementId(added.id);
  }

  function removeElement() {
    if (!document || !selectedPage || !selectedElement) return;
    if (!window.confirm(`Delete "${selectedElement.layerName || visibleText(selectedElement)}" from this template?`)) return;
    setDocument({
      ...document,
      pages: document.pages.map((page) => page.id === selectedPage.id
        ? { ...page, elements: page.elements.filter((element) => element.id !== selectedElement.id) }
        : page),
    });
    setElementId(null);
  }

  function moveElement(direction: -1 | 1) {
    if (!document || !selectedPage || !selectedElement) return;
    const index = selectedPage.elements.findIndex((element) => element.id === selectedElement.id);
    const destination = index + direction;
    if (destination < 0 || destination >= selectedPage.elements.length) return;
    const elements = [...selectedPage.elements];
    [elements[index], elements[destination]] = [elements[destination]!, elements[index]!];
    updatePage({ elements });
  }

  function setLayoutMode(mode: TemplatePage['layout']['mode']) {
    if (!selectedPage) return;
    const columns = mode === 'flow' ? 1 : selectedPage.layout.columns;
    const elements = mode !== 'hybrid'
      ? selectedPage.elements.map((element) => element.type === 'page_break' ? element : {
        ...element,
        placement: element.placement.mode === 'flow'
          ? {
            ...element.placement,
            column: mode === 'flow' ? 0 : Math.min(element.placement.column, columns - 1),
            columnSpan: mode === 'flow' ? 1 : Math.min(element.placement.columnSpan, columns - Math.min(element.placement.column, columns - 1)),
          }
          : { mode: 'flow' as const, column: 0, columnSpan: 1 },
      } as TemplateElement)
      : selectedPage.elements;
    updatePage({ layout: { ...selectedPage.layout, mode, columns }, elements });
  }

  function setColumns(columns: number) {
    if (!selectedPage) return;
    updatePage({
      layout: { ...selectedPage.layout, columns },
      elements: selectedPage.elements.map((element) => element.type === 'page_break' || element.placement.mode !== 'flow'
        ? element
        : {
          ...element,
          placement: {
            ...element.placement,
            column: Math.min(element.placement.column, columns - 1),
            columnSpan: Math.min(element.placement.columnSpan, columns - Math.min(element.placement.column, columns - 1)),
          },
        }),
    });
  }

  function setPlacementMode(mode: 'flow' | 'positioned') {
    if (!selectedElement || selectedElement.type === 'page_break') return;
    if (!document || !selectedPage) return;
    const placement: FlowElement['placement'] = mode === 'positioned'
      ? { mode, x: 5, y: 5, width: 50, height: 15 }
      : { mode, column: 0, columnSpan: selectedPage.layout.columns };
    setDocument({
      ...document,
      pages: document.pages.map((page) => page.id === selectedPage.id ? {
        ...page,
        layout: mode === 'positioned' ? { ...page.layout, mode: 'hybrid' } : page.layout,
        elements: page.elements.map((element) => element.id === selectedElement.id ? { ...element, placement } as TemplateElement : element),
      } : page),
    });
  }

  function changeTableBinding(binding: TableBinding) {
    if (!selectedElement || selectedElement.type !== 'table') return;
    const field = tableFields[binding][0]!;
    updateElement({
      binding,
      columns: [{ field, label: field, widthPercent: 100, alignment: 'left', visible: true }],
    });
  }

  function updateTableColumn(index: number, patch: Partial<TableElement['columns'][number]>) {
    if (!selectedElement || selectedElement.type !== 'table') return;
    updateElement({ columns: selectedElement.columns.map((column, i) => i === index ? { ...column, ...patch } : column) });
  }

  function addTableColumn() {
    if (!selectedElement || selectedElement.type !== 'table') return;
    const field = tableFields[selectedElement.binding].find((item) => !selectedElement.columns.some((column) => column.field === item));
    if (!field || selectedElement.columns.length >= 15) return;
    const equalWidth = Math.floor(100 / (selectedElement.columns.length + 1));
    updateElement({
      columns: [
        ...selectedElement.columns.map((column) => ({ ...column, widthPercent: equalWidth })),
        { field, label: field, widthPercent: 100 - equalWidth * selectedElement.columns.length, alignment: 'left', visible: true },
      ],
    });
  }

  function validationMessages(): string[] {
    if (!document) return ['Choose a starting point first.'];
    const parsed = reportTemplateDocumentSchema.safeParse(document);
    return parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.') || 'Template'}: ${issue.message}`);
  }

  async function save() {
    setError(null);
    const parsed = document ? reportTemplateDocumentSchema.safeParse(document) : null;
    if (!parsed?.success) {
      setIssues(validationMessages());
      setError('Fix the template validation issues before publishing.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/report-templates/custom', { method: 'POST', json: parsed.data });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not publish the template.');
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    setError(null);
    const parsed = document ? reportTemplateDocumentSchema.safeParse(document) : null;
    if (!parsed?.success) {
      setIssues(validationMessages());
      setError('Fix the template validation issues before saving a draft.');
      return;
    }
    setBusy(true);
    try {
      const raw = await apiFetch<unknown>('/report-templates/draft', { method: 'POST', json: parsed.data });
      const saved = reportTemplateDraftResponseSchema.safeParse(raw);
      if (!saved.success || !saved.data.draft) throw new Error('The saved draft response was invalid.');
      setDraft(saved.data.draft);
      setDraftMessage('Draft saved. You can resume it later or publish it when ready.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : err instanceof Error ? err.message : 'Could not save the draft.');
    } finally {
      setBusy(false);
    }
  }

  async function discardDraft() {
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/report-templates/draft', { method: 'DELETE' });
      setDraft(null);
      setDraftMessage('Saved draft discarded.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not discard the saved draft.');
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    setError(null);
    setPreviewUrl(null);
    const parsed = document ? reportTemplateDocumentSchema.safeParse(document) : null;
    if (!parsed?.success) {
      setIssues(validationMessages());
      setError('Fix the template validation issues before previewing.');
      return;
    }
    setBusy(true);
    try {
      const blob = await apiFetchBlob('/report-templates/preview', {
        method: 'POST',
        json: { document: parsed.data, year, quarter, photoIds: [] },
      });
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      const layoutIssues = err instanceof ApiRequestError ? err.details?.layout : undefined;
      setIssues(layoutIssues ?? []);
      setError(err instanceof ApiRequestError ? err.message : 'Could not render the PDF preview.');
    } finally {
      setBusy(false);
    }
  }

  const elementPreview = selectedPage?.elements ?? [];
  const selectedElementIndex = selectedPage?.elements.findIndex((element) => element.id === selectedElement?.id) ?? -1;
  const sizeAspectRatio = selectedPage
    ? (() => {
      const dimensions = selectedPage.settings.size === 'a4' ? [297, 210]
        : selectedPage.settings.size === 'letter' ? [279.4, 215.9] : [330.2, 215.9];
      const [width, height] = selectedPage.settings.orientation === 'landscape' ? dimensions : [dimensions[1], dimensions[0]];
      return `${width} / ${height}`;
    })()
    : '8.5 / 11';

  return (
    <Dialog title="Flexible report template editor" onClose={onClose} className={standalone ? 'max-w-none' : 'max-w-6xl'} inline={standalone}>
      <div className={standalone ? 'min-h-0 overflow-visible pr-0' : 'max-h-[82vh] overflow-y-auto pr-1'}>
        {!document ? (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[#f3f5f3] p-5 sm:p-7">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#228b3b]">HarvestGo Studio</p>
              <h3 className="mt-1 text-2xl font-bold text-[#14532d]">What are we creating today?</h3>
              <p className="mt-1 max-w-2xl text-sm text-slate-600">Choose a starting point. Your report stays connected to real HarvestGo records, and the official ATI template is never changed unless you publish a new version.</p>
            </div>
            {draftMessage && <p role="status" className="text-sm text-leaf-900/70">{draftMessage}</p>}
            {draftLoading && <p role="status" className="text-sm text-leaf-900/70">Checking for a saved draft…</p>}
            {draftLoadError && <p role="alert" className="text-sm text-red-800">{draftLoadError}</p>}
            {officialTemplateError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">Could not load the published template. <Button type="button" onClick={() => setOfficialTemplateReload((value) => value + 1)} variant="secondary">Retry</Button></p>}
            {draft && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfe8df] bg-white p-3 shadow-sm"><p className="text-sm"><span className="font-semibold">Saved draft:</span> {draft.document.name}</p><div className="flex gap-2"><Button type="button" onClick={() => startFrom(draft.document)} variant="primary">Resume saved draft</Button><Button type="button" onClick={() => void discardDraft()} disabled={busy} variant="danger">Discard draft</Button></div></div>}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
              <section aria-label="Template library" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Template Library</h3>
                    <p className="text-sm text-slate-500">A flexible starting point for your farm reports.</p>
                  </div>
                  <label className="sr-only" htmlFor="template-search">Search templates</label>
                  <input id="template-search" value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Search templates..." className={`${fieldClass} mt-0 w-full sm:max-w-xs`} />
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Template categories">
                  {([
                    ['all', 'All Templates'], ['mine', 'My Templates'], ['official', 'Official Templates'],
                  ] as const).map(([filter, label]) => (
                    <Button key={filter} type="button" aria-pressed={libraryFilter === filter} onClick={() => setLibraryFilter(filter)} variant="unstyled" className={`min-h-9 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${libraryFilter === filter ? 'border-slate-300 bg-slate-200 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{label}</Button>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {templateOptions.filter((option) => (libraryFilter === 'all' || option.type === libraryFilter) && option.name.toLowerCase().includes(librarySearch.toLowerCase())).map((option) => {
                    const blank = option.name === 'Blank flexible report';
                    return (
                      <Button key={option.name} type="button" disabled={option.type === 'official' && !officialTemplate} onClick={() => {
                        if (document && !window.confirm('Replace the current unsaved design with this template?')) return;
                        const selected = option.type === 'official' ? officialTemplate : option.binding ? boundStarterDocument(option.name, option.binding) : blankDocument();
                        if (selected) startFrom(selected);
                      }} variant="unstyled" className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-leaf-600 disabled:cursor-not-allowed disabled:opacity-55" aria-label={option.name}>
                        <div className="relative flex h-44 items-center justify-center overflow-hidden bg-[#eef3ee] p-4">
                          <div className="relative h-full w-[62%] overflow-hidden rounded-sm bg-white p-3 shadow-md transition group-hover:scale-[1.03]">
                            <div className="flex items-center gap-1 border-b border-[#e2e8e2] pb-2"><span className="h-3 w-3 rounded-full bg-[#228b3b]" /><span className="text-[6px] font-bold text-[#14532d]">HarvestGo</span></div>
                            <div className="mt-2 h-2 w-3/4 rounded-sm bg-[#14532d]" />
                            <div className="mt-1 h-1 w-1/2 rounded-sm bg-[#a7c7a7]" />
                            {!blank && <div className="mt-2 h-10 rounded-sm bg-cover bg-center" style={{ backgroundImage: "url('/kabutihanfarm.jpg')" }} aria-label="Agricultural report photo preview" />}
                            <div className="mt-2 space-y-1">
                              <div className="h-1 rounded bg-[#e8f5e9]" />
                              <div className="h-1 w-5/6 rounded bg-slate-200" />
                              <div className="grid grid-cols-3 gap-1 pt-1">{[0, 1, 2].map((cell) => <span key={cell} className="h-3 rounded-sm border border-[#dce6dc] bg-[#f8faf8]" />)}</div>
                              <div className="mt-1 flex h-5 items-end gap-1 border-b border-l border-slate-200 px-1">{[2, 4, 3, 5].map((bar, index) => <span key={index} className="w-2 rounded-t-sm bg-[#4caf50]" style={{ height: `${bar * 3}px` }} />)}</div>
                            </div>
                          </div>
                          {option.type === 'official' && <span className="absolute right-3 top-3 rounded-full bg-[#dcfce7] px-2 py-1 text-[10px] font-bold text-[#14532d]">OFFICIAL</span>}
                        </div>
                        <div className="p-3">
                          <span className="block font-semibold text-slate-900">{option.name}</span>
                          <span className="mt-1 block text-xs text-slate-500">{option.type === 'official' && !officialTemplate ? (officialTemplateName ? `${officialTemplateName} needs flexible-format conversion first.` : 'Loading published official template...') : option.description}</span>
                        </div>
                      </Button>
                    );
                  })}
                  {templateOptions.filter((option) => (libraryFilter === 'all' || option.type === libraryFilter) && option.name.toLowerCase().includes(librarySearch.toLowerCase())).length === 0 && <p className="col-span-full rounded-xl border border-dashed border-[#d5dfd5] p-8 text-center text-sm text-slate-500">No templates match your search.</p>}
                </div>
              </section>
              <aside className="rounded-xl border border-[#e2e8e2] bg-white p-4">
                <h3 className="font-bold text-slate-900">Recent Templates</h3>
                <p className="mt-1 text-xs text-slate-500">Pick up where you left off.</p>
                {draft ? (
                  <Button type="button" onClick={() => startFrom(draft.document)} variant="unstyled" className="mt-4 flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-slate-50">
                    <span className="flex h-16 w-12 shrink-0 flex-col gap-1 rounded border border-[#e2e8e2] bg-white p-1 shadow-sm"><span className="h-1 w-3/4 bg-[#14532d]" /><span className="h-1 bg-[#e8f5e9]" /><span className="h-5 bg-cover bg-center" style={{ backgroundImage: "url('/kabutihanfarm.jpg')" }} /><span className="h-1 bg-slate-200" /></span>
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{draft.document.name}</span><span className="block text-xs text-slate-500">Saved draft</span></span>
                  </Button>
                ) : <p className="mt-4 rounded-lg bg-[#f7f9f7] p-3 text-xs text-slate-500">Your saved drafts will appear here.</p>}
                <Button type="button" onClick={() => startFrom(blankDocument())} variant="primary" className="mt-6 w-full">＋ Create New Template</Button>
                <p className="mt-3 text-xs leading-5 text-slate-500">The preview uses a project image for design purposes only. It is not inserted into your farm records.</p>
              </aside>
            </div>
            <div className="flex justify-end"><Button type="button" onClick={onClose} variant="secondary">Close</Button></div>
          </div>
        ) : (
          <div className={standalone ? 'flex min-h-[calc(100vh-13rem)] flex-col gap-3' : 'space-y-4'}>
            <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e2e8e2] bg-white px-4 py-3 shadow-sm">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e8f5e9] text-lg text-[#14532d]" aria-hidden="true">▤</span>
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Document name</span>
                  <input id="document-name" value={document.name} onChange={(event) => updateDocument({ name: event.target.value })} className="w-full max-w-sm truncate border-0 bg-transparent p-0 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#228b3b]" />
                  <span role="status" aria-live="polite" className="block text-xs text-slate-500">{busy ? 'Saving…' : draftMessage ?? 'Changes are not saved automatically.'}</span>
                </label>
                <div className="hidden items-center gap-1 border-l border-slate-200 pl-3 sm:flex">
                  <Button type="button" onClick={undo} disabled={historyPast.length === 0} aria-label="Undo" title="Undo" variant="outline" className="min-h-9 min-w-9 p-2">↶</Button>
                  <Button type="button" onClick={redo} disabled={historyFuture.length === 0} aria-label="Redo" title="Redo" variant="outline" className="min-h-9 min-w-9 p-2">↷</Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label className="sr-only" htmlFor="editor-page-selector">Current page</label>
                <select id="editor-page-selector" aria-label="Current page" value={selectedPage?.id ?? ''} onChange={(event) => { setPageId(event.target.value); setElementId(null); }} className="rounded-lg border border-[#e2e8e2] bg-white px-2 py-2 text-sm">
                  {document.pages.map((page, index) => <option key={page.id} value={page.id}>Page {index + 1} of {document.pages.length}</option>)}
                </select>
                <Button type="button" onClick={() => setZoom((value) => Math.max(50, value - 10))} aria-label="Zoom out" variant="outline" className="min-h-9 min-w-9 p-2">−</Button>
                <span className="min-w-12 text-center text-xs font-medium">{zoom}%</span>
                <Button type="button" onClick={() => setZoom((value) => Math.min(150, value + 10))} aria-label="Zoom in" variant="outline" className="min-h-9 min-w-9 p-2">＋</Button>
                <Button type="button" onClick={() => void preview()} disabled={busy || !document} variant="secondary">{busy ? 'Rendering…' : 'Preview PDF'}</Button>
                <Button type="button" onClick={() => void saveDraft()} disabled={busy || !document} variant="secondary">Save draft</Button>
                <Button type="button" onClick={() => void save()} disabled={busy || !document} variant="primary">{busy ? 'Saving…' : 'Save and publish'}</Button>
              </div>
            </header>
            <div className="grid min-w-0 flex-1 gap-3 xl:grid-cols-[16rem_minmax(22rem,1fr)_19rem]">
              <section className="min-w-0 space-y-3 rounded-xl border border-[#e2e8e2] bg-white p-3 shadow-sm xl:sticky xl:top-2 xl:max-h-[calc(100vh-15rem)] xl:overflow-y-auto" aria-label="Template library and document details">
                <div className="flex items-center justify-between">
                  <div><h3 className="font-bold text-slate-900">Template Library</h3><p className="text-xs text-slate-500">Choose a starting layout</p></div>
                  <Button type="button" aria-label="Create new template" title="Create new template" onClick={() => {
                    if (window.confirm('Start a new blank template? This replaces the current editor contents.')) startFrom(blankDocument());
                  }} variant="primary" className="min-h-9 min-w-9 p-0">＋</Button>
                </div>
                <label className="sr-only" htmlFor="editor-library-search">Search templates</label>
                <input id="editor-library-search" value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Search templates..." className={`${fieldClass} mt-0`} />
                <div className="flex flex-wrap gap-1" role="group" aria-label="Template categories">
                  {([['all', 'All'], ['mine', 'My'], ['official', 'Official']] as const).map(([filter, label]) => <Button key={filter} type="button" aria-pressed={libraryFilter === filter} onClick={() => setLibraryFilter(filter)} variant="unstyled" className={`min-h-8 rounded-full border px-3 py-1 text-xs font-semibold ${libraryFilter === filter ? 'border-slate-300 bg-slate-200 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'}`}>{label}</Button>)}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {templateOptions.filter((option) => (libraryFilter === 'all' || option.type === libraryFilter) && option.name.toLowerCase().includes(librarySearch.toLowerCase())).map((option) => (
                    <Button key={option.name} type="button" disabled={option.type === 'official' && !officialTemplate} onClick={() => {
                      const next = option.type === 'official' ? officialTemplate : option.binding ? boundStarterDocument(option.name, option.binding) : blankDocument();
                      if (next && window.confirm(`Load "${option.name}"? This replaces the current editor contents.`)) startFrom(next);
                    }} variant="unstyled" className="group min-w-0 rounded-lg border border-slate-200 p-2 text-left transition hover:border-slate-400 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50">
                      <span className="mb-2 flex h-24 items-center justify-center rounded bg-[#f2f5f2] p-2">
                        <span className="flex h-full w-3/4 flex-col gap-1 rounded-sm bg-white p-2 shadow">
                          <span className="h-1 w-3/4 rounded bg-[#14532d]" />
                          <span className="h-1 w-1/2 rounded bg-[#a7c7a7]" />
                          {option.name !== 'Blank flexible report' && <span className="h-7 rounded-sm bg-cover bg-center" style={{ backgroundImage: "url('/kabutihanfarm.jpg')" }} />}
                          <span className="h-1 rounded bg-[#e8f5e9]" />
                          <span className="h-1 w-3/4 rounded bg-slate-200" />
                        </span>
                      </span>
                      <span className="block truncate text-xs font-semibold text-slate-800">{option.name}</span>
                      <span className="mt-1 block text-[10px] text-slate-500">{option.type === 'official' ? 'Official starting point' : 'Flexible layout'}</span>
                    </Button>
                  ))}
                </div>
                {draft && <Button type="button" onClick={() => startFrom(draft.document)} variant="unstyled" className="flex w-full items-center gap-2 rounded-lg border border-slate-200 p-2 text-left hover:bg-slate-50"><span className="grid h-9 w-8 place-items-center rounded bg-slate-100 text-slate-700">▤</span><span className="min-w-0"><span className="block truncate text-xs font-semibold">Recent: {draft.document.name}</span><span className="block text-[10px] text-slate-500">Saved draft</span></span></Button>}
                {officialTemplateError && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">Published template unavailable. <Button type="button" onClick={() => setOfficialTemplateReload((value) => value + 1)} variant="secondary">Retry</Button></p>}
                <details className="border-t border-[#e2e8e2] pt-3">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-700">Document details</summary>
                  <div className="mt-2 space-y-2">
                    <label className="block text-xs font-medium">Farm name<input value={document.farm.name} onChange={(event) => updateDocument({ farm: { ...document.farm, name: event.target.value } })} className={fieldClass} /></label>
                    <label className="block text-xs font-medium">Short name<input value={document.farm.shortName} onChange={(event) => updateDocument({ farm: { ...document.farm, shortName: event.target.value } })} className={fieldClass} /></label>
                    <label className="block text-xs font-medium">Logo storage path<input value={document.logoPath ?? ''} onChange={(event) => updateDocument({ logoPath: event.target.value || null })} placeholder="Optional existing asset path" className={fieldClass} /></label>
                  </div>
                </details>
              </section>

              <section className="min-w-0 space-y-3 rounded-xl border border-leaf-100 bg-leaf-50/50 p-3" aria-label="Page preview">
                {selectedPage && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Current page</label>
                        <input aria-label="Page name" value={selectedPage.name} onChange={(event) => updatePage({ name: event.target.value })} className="max-w-48 border-0 p-0 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#228b3b]" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{document.pages.findIndex((page) => page.id === selectedPage.id) + 1} of {document.pages.length}</span>
                        <select aria-label="Add element" defaultValue="" onChange={(event) => {
                          if (event.target.value) addElement(event.target.value as ElementType);
                          event.target.value = '';
                        }} className={`${fieldClass} mt-0 w-auto`}>
                          <option value="" disabled>Add element…</option>
                          {elementTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      </div>
                    </div>
                    {selectedElement && !selectedElement.locked && (
                      <div role="toolbar" aria-label={`Formatting controls for ${visibleText(selectedElement)}`} className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-[#dfe8df] bg-white px-2 py-2 shadow-md">
                        <span className="mr-1 max-w-32 truncate text-xs font-semibold text-[#14532d]">{visibleText(selectedElement)}</span>
                        {hasTextStyle(selectedElement) && (
                          <>
                            <select aria-label="Font family" value={selectedElement.fontFamily} onChange={(event) => updateElement({ fontFamily: event.target.value as typeof selectedElement.fontFamily })} className="rounded border border-slate-200 px-2 py-1 text-xs"><option value="serif">Serif</option><option value="sans-serif">Sans</option></select>
                            <input aria-label="Font size" type="number" min={6} max={72} value={selectedElement.fontSizePt} onChange={(event) => updateElement({ fontSizePt: Number(event.target.value) })} className="w-14 rounded border border-slate-200 px-2 py-1 text-xs" />
                            <Button type="button" aria-label="Toggle bold" aria-pressed={selectedElement.bold} onClick={() => updateElement({ bold: !selectedElement.bold })} variant="unstyled" className={`min-h-8 rounded px-2 py-1 text-sm font-bold ${selectedElement.bold ? 'bg-slate-200 text-slate-900' : 'hover:bg-slate-100'}`}>B</Button>
                            <input aria-label="Text color" type="color" value={selectedElement.color} onChange={(event) => updateElement({ color: event.target.value })} className="h-7 w-8 rounded border border-slate-200 p-0.5" />
                            <select aria-label="Text alignment" value={selectedElement.alignment} onChange={(event) => updateElement({ alignment: event.target.value as typeof selectedElement.alignment })} className="rounded border border-slate-200 px-2 py-1 text-xs"><option value="left">Align left</option><option value="center">Center</option><option value="right">Align right</option></select>
                          </>
                        )}
                        {selectedElement.type === 'table' && <><span className="text-[10px] text-slate-500">Table settings are in Properties</span><Button type="button" onClick={() => setSidebarTab('properties')} variant="secondary" className="min-h-8 px-2 py-1 text-xs">Edit table</Button></>}
                        {(selectedElement.type === 'photo' || selectedElement.type === 'photo_group') && <><span className="text-[10px] text-slate-500">Image fit and dimensions are in Properties</span><Button type="button" onClick={() => setSidebarTab('properties')} variant="secondary" className="min-h-8 px-2 py-1 text-xs">Image settings</Button></>}
                        <Button type="button" onClick={duplicateElement} variant="outline" className="ml-auto min-h-8 px-2 py-1 text-xs">Duplicate</Button>
                      </div>
                    )}
                    <div className="overflow-auto rounded-xl bg-[#e9ede9] p-5">
                      <div className="mb-1 flex justify-end pr-3 text-[9px] text-slate-500" aria-hidden="true">0　　20　　40　　60　　80　　100　 mm</div>
                      <div className="relative mx-auto overflow-hidden border border-[#d6ddd6] bg-white shadow-[0_8px_24px_rgba(15,23,42,0.12)]" style={{ aspectRatio: sizeAspectRatio, width: '100%', maxWidth: `${34 * zoom / 100}rem`, backgroundColor: selectedPage.backgroundColor ?? '#ffffff' }} aria-label={`${selectedPage.name} canvas`}>
                        <div className="pointer-events-none absolute inset-[8%] border border-dashed border-[#d7e3d7]" aria-hidden="true" />
                        <div className="pointer-events-none absolute left-2 top-[8%] bottom-[8%] flex flex-col justify-between text-[8px] text-slate-400" aria-hidden="true"><span>0</span><span>50</span><span>100</span><span>150</span><span>200</span></div>
                        <div ref={canvasRef} data-canvas-content className="absolute inset-[9%]">
                          {guidesVisible && <div className="pointer-events-none absolute inset-0 z-10" aria-hidden="true"><span className="absolute bottom-0 left-1/2 top-0 border-l border-dashed border-[#228b3b]/70" /><span className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#228b3b]/70" /></div>}
                          {elementPreview.map((element, index) => {
                            const positioned = flowElement(element) && element.placement.mode === 'positioned';
                            const locked = element.locked;
                            const reorderable = !locked && (element.type === 'page_break' || element.placement.mode === 'flow');
                            const place = flowElement(element) ? element.placement : null;
                            const style = positioned && place?.mode === 'positioned'
                              ? { position: 'absolute' as const, left: `${place.x}%`, top: `${place.y}%`, width: `${place.width}%`, height: `${place.height}%` }
                              : undefined;
                            if (!element.visible) return null;
                            return (
                              <div
                                key={element.id}
                                style={style}
                                onDragOver={(event) => {
                                  if (!reorderable || !flowDragId.current) return;
                                  event.preventDefault();
                                  setDropElementId(element.id);
                                }}
                                onDrop={(event) => {
                                  if (!reorderable) return;
                                  event.preventDefault();
                                  const sourceId = flowDragId.current ?? event.dataTransfer.getData('text/plain');
                                  if (sourceId) reorderElements(sourceId, element.id);
                                  flowDragId.current = null;
                                  setDropElementId(null);
                                }}
                                className={`relative ${positioned ? 'h-full' : 'mb-2 w-full'} ${dropElementId === element.id ? 'ring-2 ring-leaf-600' : ''}`}
                              >
                                <Button
                                  type="button"
                                  draggable={reorderable}
                                  onDragStart={(event) => {
                                    flowDragId.current = element.id;
                                    event.dataTransfer.effectAllowed = 'move';
                                    event.dataTransfer.setData('text/plain', element.id);
                                  }}
                                  onDragEnd={() => { flowDragId.current = null; setDropElementId(null); }}
                                  onClick={() => setElementId(element.id)}
                                  onPointerDown={(event) => {
                                    if (!locked && positioned && flowElement(element)) startCanvasGesture(event, selectedPage, element, 'move');
                                  }}
                                  onPointerMove={moveCanvasGesture}
                                  onPointerUp={endCanvasGesture}
                                  onPointerCancel={endCanvasGesture}
                                  onLostPointerCapture={endCanvasGesture}
                                  aria-label={`${visibleText(element)}${positioned ? '. Drag to reposition; use the resize handle to resize.' : '. Drag to reorder.'}`}
                                  aria-pressed={element.id === elementId}
                                  variant="unstyled"
                                  className={`block h-full max-w-full overflow-hidden rounded-sm border px-2 py-1 text-left text-xs transition ${element.id === elementId ? 'border-[#228b3b] bg-[#f7fcf7] ring-2 ring-[#228b3b]/25' : 'border-transparent bg-white/80 hover:border-slate-300'} ${positioned ? 'w-full cursor-pointer select-none' : 'w-full'}`}
                                  style={positioned ? { touchAction: 'none' } : undefined}
                                >
                                  {element.type === 'report_title' && <span className="block border-b border-[#e2e8e2] pb-2 text-center text-base font-bold text-[#14532d]">{element.text}</span>}
                                  {element.type === 'section_heading' && <span className="block border-b border-[#dce9dc] pb-1 text-left text-[10px] font-bold text-[#228b3b]">{element.text}</span>}
                                  {element.type === 'paragraph' && <span className="block text-[8px] leading-relaxed text-slate-600">{element.text || 'Add report introduction or notes here.'}</span>}
                                  {element.type === 'dynamic_field' && <span className="block text-[8px] font-medium text-slate-600">{element.prefix}{visibleText(element)}{element.suffix}</span>}
                                  {element.type === 'table' && <span className="block overflow-hidden rounded border border-[#dce6dc] text-[7px]"><span className="grid bg-[#e8f5e9] font-semibold" style={{ gridTemplateColumns: `repeat(${Math.min(element.columns.length, 5)}, minmax(0, 1fr))` }}>{element.columns.slice(0, 5).map((column) => <span key={column.field} className="truncate border-r border-[#dce6dc] px-1 py-1">{column.label}</span>)}</span>{[1, 2].map((row) => <span key={row} className="grid" style={{ gridTemplateColumns: `repeat(${Math.min(element.columns.length, 5)}, minmax(0, 1fr))` }}>{element.columns.slice(0, 5).map((column, col) => <span key={`${row}-${column.field}`} className="h-4 border-r border-t border-[#edf1ed] px-1 py-0.5 text-slate-400">{col === 0 ? 'Report data' : ''}</span>)}</span>)}</span>}
                                  {(element.type === 'photo_group' || element.type === 'photo' || element.type === 'logo') && <span className="grid min-h-12 place-items-center rounded border border-dashed border-[#b8cbb8] bg-[#f3f7f3] p-2 text-center text-[8px] text-slate-500">{element.type === 'logo' ? 'Farm logo' : 'Report photo placeholder · real report photos render in PDF'}</span>}
                                  {element.type === 'signature' && <span className="block border-t border-slate-300 pt-2 text-[8px] text-slate-600">{element.preparedByLabel} {element.name}</span>}
                                  {element.type === 'divider' && <span className="block h-px bg-[#aabbaa]" />}
                                  {element.type === 'page_number' && <span className="block text-center text-[8px] text-slate-500">{element.format}</span>}
                                  {element.type === 'static_label' && <span className="block text-[8px] text-slate-700">{element.text}</span>}
                                  {element.type === 'page_break' && <span className="block border-t-2 border-dashed border-[#aabbaa] pt-1 text-[8px] text-slate-500">Page break</span>}
                                </Button>
                                {positioned && flowElement(element) && (
                                  <Button
                                    type="button"
                                    aria-label={`Resize ${visibleText(element)}`}
                                    title="Drag to resize"
                                    onPointerDown={(event) => !locked && startCanvasGesture(event, selectedPage, element, 'resize')}
                                    onPointerMove={moveCanvasGesture}
                                    onPointerUp={endCanvasGesture}
                                    onPointerCancel={endCanvasGesture}
                                    onLostPointerCapture={endCanvasGesture}
                                    variant="unstyled"
                                    className="absolute bottom-0 right-0 h-5 w-5 cursor-pointer rounded-tl bg-leaf-700 text-xs font-bold text-white"
                                    style={{ touchAction: 'none' }}
                                  >
                                    ↘
                                  </Button>
                                )}
                              </div>
                            );
                          })}
                          {elementPreview.length === 0 && <p className="text-center text-sm text-slate-400">Add an element from the menu.</p>}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-leaf-900/60">Canvas preview is a layout guide; use “Preview PDF” for the renderer’s actual output.</p>
                  </>
                )}
              </section>

              <section className="space-y-3 rounded-xl border border-leaf-100 p-3 xl:sticky xl:top-2 xl:max-h-[calc(100vh-15rem)] xl:overflow-y-auto" aria-label="Page and element settings">
                <div role="tablist" aria-label="Editor sidebar" className="grid grid-cols-3 rounded-lg bg-[#f3f5f3] p-1">
                  {([
                    ['elements', 'Elements'], ['design', 'Design'], ['properties', 'Properties'],
                  ] as const).map(([tab, label]) => (
                    <Button key={tab} type="button" role="tab" aria-selected={sidebarTab === tab} onClick={() => setSidebarTab(tab)} variant="unstyled" className={`min-h-8 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${sidebarTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</Button>
                  ))}
                </div>
                {sidebarTab === 'elements' && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Add elements</h3>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {([
                          ['Text', 'T', 'paragraph'], ['Image', '▧', 'photo_group'], ['Table', '▦', 'table'],
                          ['Chart', '▥', null], ['Shape', '◇', null], ['Line', '／', 'divider'],
                        ] as const).map(([label, icon, type]) => (
                          <Button key={label} type="button" disabled={!type} title={!type ? `${label} elements are not supported by the current report template and PDF renderer.` : `Add ${label.toLowerCase()}`} onClick={() => { if (type) addElement(type); }} variant="unstyled" className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45">
                            <span className="text-xl text-[#14532d]" aria-hidden="true">{icon}</span>{label}
                          </Button>
                        ))}
                      </div>
                      <p className="mt-2 text-[10px] leading-4 text-slate-500">Charts and freeform shapes are not in the current template schema or PDF renderer.</p>
                    </div>
                    <div className="border-t border-[#e2e8e2] pt-3">
                      <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-slate-800">Layers</h3><span className="text-[10px] text-slate-500">{selectedPage?.elements.length ?? 0}</span></div>
                      <p className="mt-1 text-[10px] text-slate-500">Select, rename, reorder, hide, or lock a layer.</p>
                      <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                        {selectedPage?.elements.map((element, index) => {
                          const name = element.layerName || visibleText(element);
                          return (
                            <li key={element.id} className={`flex items-center gap-1 rounded-lg p-1 ${element.id === elementId ? 'bg-[#e8f5e9]' : 'hover:bg-[#f6f8f6]'}`}>
                              <Button type="button" onClick={() => { setElementId(element.id); setSidebarTab('properties'); }} variant="unstyled" className="min-h-8 min-w-0 flex-1 truncate rounded px-1 text-left text-xs font-medium text-slate-700 hover:bg-slate-100" aria-label={`Select layer ${name}`}>{index + 1}. {name}</Button>
                              <Button type="button" aria-label={`${element.visible ? 'Hide' : 'Show'} ${name}`} title={element.visible ? 'Hide layer' : 'Show layer'} onClick={() => updateElementById(element.id, { visible: !element.visible })} variant="unstyled" className="min-h-8 rounded px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-100">{element.visible ? '◉' : '◌'}</Button>
                              <Button type="button" aria-label={`${element.locked ? 'Unlock' : 'Lock'} ${name}`} title={element.locked ? 'Unlock layer' : 'Lock layer'} onClick={() => updateElementById(element.id, { locked: !element.locked })} variant="unstyled" className="min-h-8 rounded px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-100">{element.locked ? '🔒' : '♧'}</Button>
                              <label className="sr-only" htmlFor={`layer-name-${element.id}`}>Rename layer {name}</label>
                              <input id={`layer-name-${element.id}`} aria-label={`Rename ${name}`} value={element.layerName} placeholder="Rename" maxLength={100} onChange={(event) => updateElementById(element.id, { layerName: event.target.value })} className="w-16 min-w-0 rounded border border-transparent bg-transparent px-1 text-[10px] focus:border-[#228b3b] focus:bg-white" />
                              <Button type="button" aria-label={`Move ${name} up`} disabled={index === 0 || element.locked} onClick={() => { const previous = selectedPage!.elements[index - 1]; if (previous) reorderElements(element.id, previous.id); }} variant="unstyled" className="min-h-8 rounded px-1 text-xs text-slate-500 hover:bg-slate-100">↑</Button>
                              <Button type="button" aria-label={`Move ${name} down`} disabled={index === (selectedPage?.elements.length ?? 0) - 1 || element.locked} onClick={() => { const next = selectedPage!.elements[index + 1]; if (next) reorderElements(element.id, next.id); }} variant="unstyled" className="min-h-8 rounded px-1 text-xs text-slate-500 hover:bg-slate-100">↓</Button>
                            </li>
                          );
                        })}
                        {selectedPage?.elements.length === 0 && <li className="rounded-lg bg-[#f7f9f7] p-3 text-xs text-slate-500">Your page is empty. Add an element to begin.</li>}
                      </ul>
                    </div>
                  </div>
                )}
                {sidebarTab === 'design' && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Report themes</h3>
                      <p className="mt-1 text-xs text-slate-500">Apply a coordinated palette to the page and report tables.</p>
                      <div className="mt-3 space-y-2">
                        {([
                          ['Harvest Green', '#ffffff', '#e8f5e9', '#14532d'],
                          ['Field Notes', '#fffef9', '#f3edda', '#4b6348'],
                          ['Clean Official', '#ffffff', '#edf2f7', '#28445d'],
                        ] as const).map(([name, pageColor, tableColor, textColor]) => (
                          <Button key={name} type="button" onClick={() => {
                            if (!document || !selectedPage) return;
                            const pages = document.pages.map((page) => page.id === selectedPage.id ? { ...page, backgroundColor: pageColor, elements: page.elements.map((element) => element.type === 'table' ? { ...element, headerBackground: tableColor, headerColor: textColor } : element) } : page);
                            setDocument({ ...document, pages });
                          }} variant="unstyled" className="flex w-full items-center gap-3 rounded-lg border border-slate-200 p-2 text-left hover:border-slate-400">
                            <span className="flex gap-1"><span className="h-7 w-7 rounded border border-slate-200" style={{ backgroundColor: pageColor }} /><span className="h-7 w-7 rounded" style={{ backgroundColor: tableColor }} /><span className="h-7 w-7 rounded" style={{ backgroundColor: textColor }} /></span>
                            <span className="text-xs font-semibold text-slate-700">{name}</span>
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="border-t border-[#e2e8e2] pt-3">
                      <h3 className="text-sm font-bold text-slate-800">Page background</h3>
                      <label className="mt-2 block text-xs">Choose color<input type="color" value={selectedPage?.backgroundColor ?? '#ffffff'} onChange={(event) => updatePage({ backgroundColor: event.target.value })} className="mt-1 h-10 w-full rounded border border-slate-200 p-1" /></label>
                    </div>
                    <p className="rounded-lg bg-[#f7f9f7] p-3 text-[11px] leading-4 text-slate-500">Styles are saved with this template. The official DA-ATI layout remains available as a separate starting point.</p>
                  </div>
                )}
                {sidebarTab === 'properties' && selectedPage && (
                  <>
                    <details open>
                      <summary className="cursor-pointer font-semibold">Page setup</summary>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <label className="text-xs">Paper<select value={selectedPage.settings.size} onChange={(event) => updatePage({ settings: { ...selectedPage.settings, size: event.target.value as TemplatePage['settings']['size'] } })} className={fieldClass}><option value="long">Long</option><option value="a4">A4</option><option value="letter">Letter</option></select></label>
                        <label className="text-xs">Orientation<select value={selectedPage.settings.orientation} onChange={(event) => updatePage({ settings: { ...selectedPage.settings, orientation: event.target.value as TemplatePage['settings']['orientation'] } })} className={fieldClass}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
                        <label className="col-span-2 text-xs">Layout mode<select value={selectedPage.layout.mode} onChange={(event) => setLayoutMode(event.target.value as TemplatePage['layout']['mode'])} className={fieldClass}><option value="flow">Flow</option><option value="columns">Columns</option><option value="hybrid">Hybrid (flow + positioned)</option></select></label>
                        <label className="text-xs">Columns<input type="number" min={1} max={4} disabled={selectedPage.layout.mode === 'flow'} value={selectedPage.layout.columns} onChange={(event) => setColumns(Math.max(1, Math.min(4, Number(event.target.value))))} className={fieldClass} /></label>
                        <label className="text-xs">Column gap (mm)<input type="number" min={0} max={30} value={selectedPage.layout.gapMm} onChange={(event) => updatePage({ layout: { ...selectedPage.layout, gapMm: Number(event.target.value) } })} className={fieldClass} /></label>
                        {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                          <label key={side} className="text-xs">Margin {side} (mm)<input type="number" min={0} max={50} value={selectedPage.settings.margins[side]} onChange={(event) => updatePage({ settings: { ...selectedPage.settings, margins: { ...selectedPage.settings.margins, [side]: Number(event.target.value) } } })} className={fieldClass} /></label>
                        ))}
                        <label className="text-xs">Background<input type="text" placeholder="#FFFFFF" value={selectedPage.backgroundColor ?? ''} onChange={(event) => updatePage({ backgroundColor: event.target.value || null })} className={fieldClass} /></label>
                        <label className="text-xs">Border color<input value={selectedPage.border.color} onChange={(event) => updatePage({ border: { ...selectedPage.border, color: event.target.value } })} className={fieldClass} /></label>
                        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedPage.border.enabled} onChange={(event) => updatePage({ border: { ...selectedPage.border, enabled: event.target.checked } })} /> Page border <input aria-label="Border width in millimeters" type="number" min={0} max={5} value={selectedPage.border.widthMm} onChange={(event) => updatePage({ border: { ...selectedPage.border, widthMm: Number(event.target.value) } })} className={fieldClass} /></label>
                      </div>
                    </details>

                    <details>
                      <summary className="cursor-pointer font-semibold">Header and footer</summary>
                      {(['header', 'footer'] as const).map((region) => (
                        <fieldset key={region} className="mt-2 space-y-2 rounded-lg border border-leaf-100 p-2">
                          <legend className="px-1 text-sm font-semibold">{region === 'header' ? 'Header' : 'Footer'}</legend>
                          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedPage[region].enabled} onChange={(event) => updatePage({ [region]: { ...selectedPage[region], enabled: event.target.checked } })} /> Show {region}</label>
                          <textarea aria-label={`${region} lines`} rows={3} value={selectedPage[region].lines.join('\n')} onChange={(event) => updatePage({ [region]: { ...selectedPage[region], lines: event.target.value.split('\n').slice(0, 6) } })} className={fieldClass} />
                          <label className="text-xs">Alignment<select value={selectedPage[region].alignment} onChange={(event) => updatePage({ [region]: { ...selectedPage[region], alignment: event.target.value as TemplatePage[typeof region]['alignment'] } })} className={fieldClass}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                          <div className="flex flex-wrap gap-3 text-xs">
                            <label className="flex items-center gap-1"><input type="checkbox" checked={selectedPage[region].showLogo} onChange={(event) => updatePage({ [region]: { ...selectedPage[region], showLogo: event.target.checked } })} /> Logo</label>
                            <label className="flex items-center gap-1"><input type="checkbox" checked={selectedPage[region].showPageNumber} onChange={(event) => updatePage({ [region]: { ...selectedPage[region], showPageNumber: event.target.checked } })} /> Page number</label>
                          </div>
                        </fieldset>
                      ))}
                    </details>

                    {selectedElement ? (
                      <fieldset disabled={selectedElement.locked} className="min-w-0 space-y-2 disabled:opacity-70">
                        {selectedElement.locked && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">This layer is locked. Unlock it in Layers to edit its properties.</p>}
                      <details open>
                        <summary className="cursor-pointer font-semibold">Element: {visibleText(selectedElement)}</summary>
                        {selectedElement.type !== 'page_break' && (
                          <div className="mt-2 space-y-2">
                            <label className="block text-xs">Placement<select value={selectedElement.placement.mode} onChange={(event) => setPlacementMode(event.target.value as 'flow' | 'positioned')} className={fieldClass}><option value="flow">Document flow</option><option value="positioned">Positioned on page</option></select></label>
                            {selectedFlowPlacement ? (
                              <div className="grid grid-cols-2 gap-2">
                                <label className="text-xs">Column<input type="number" min={0} max={selectedPage.layout.columns - 1} value={selectedFlowPlacement.column} onChange={(event) => updateElement({ placement: { ...selectedFlowPlacement, column: Number(event.target.value) } })} className={fieldClass} /></label>
                                <label className="text-xs">Column span<input type="number" min={1} max={selectedPage.layout.columns} value={selectedFlowPlacement.columnSpan} onChange={(event) => updateElement({ placement: { ...selectedFlowPlacement, columnSpan: Number(event.target.value) } })} className={fieldClass} /></label>
                              </div>
                            ) : selectedPositionPlacement ? (
                              <div className="grid grid-cols-2 gap-2">
                                {(['x', 'y', 'width', 'height'] as const).map((key) => (
                                  <label key={key} className="text-xs">{key.toUpperCase()} (%)<input type="number" min={key === 'width' || key === 'height' ? 1 : 0} max={100} value={selectedPositionPlacement[key]} onChange={(event) => updateElement({ placement: { ...selectedPositionPlacement, [key]: Number(event.target.value) } })} className={fieldClass} /></label>
                                ))}
                              </div>
                            ) : null}
                            <label className="block text-xs">Break before<select value={selectedElement.breakBefore} onChange={(event) => updateElement({ breakBefore: event.target.value as FlowElement['breakBefore'] })} className={fieldClass}><option value="auto">Automatic</option><option value="page">New page</option></select></label>
                            <div className="flex flex-wrap gap-3 text-xs">
                              <label className="flex items-center gap-1"><input type="checkbox" checked={selectedElement.keepTogether} onChange={(event) => updateElement({ keepTogether: event.target.checked })} /> Keep together</label>
                              <label className="flex items-center gap-1"><input type="checkbox" checked={selectedElement.keepWithNext} onChange={(event) => updateElement({ keepWithNext: event.target.checked })} /> Keep with next</label>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <label className="text-xs">Space before (mm)<input type="number" min={0} max={50} value={selectedElement.spacingBeforeMm} onChange={(event) => updateElement({ spacingBeforeMm: Number(event.target.value) })} className={fieldClass} /></label>
                              <label className="text-xs">Space after (mm)<input type="number" min={0} max={50} value={selectedElement.spacingAfterMm} onChange={(event) => updateElement({ spacingAfterMm: Number(event.target.value) })} className={fieldClass} /></label>
                            </div>
                            {textControl(selectedElement) && <label className="block text-xs">Text<textarea value={selectedElement.text} rows={3} onChange={(event) => updateElement({ text: event.target.value })} className={fieldClass} /></label>}
                            {selectedElement.type === 'dynamic_field' && (
                              <>
                                <label className="block text-xs">Data binding<select value={selectedElement.binding} onChange={(event) => updateElement({ binding: event.target.value as typeof selectedElement.binding })} className={fieldClass}>{dynamicBindings.map((binding) => <option key={binding} value={binding}>{binding}</option>)}</select></label>
                                <div className="grid grid-cols-2 gap-2"><label className="text-xs">Prefix<input value={selectedElement.prefix} onChange={(event) => updateElement({ prefix: event.target.value })} className={fieldClass} /></label><label className="text-xs">Suffix<input value={selectedElement.suffix} onChange={(event) => updateElement({ suffix: event.target.value })} className={fieldClass} /></label></div>
                              </>
                            )}
                            {hasTextStyle(selectedElement) && (
                              <div className="grid grid-cols-2 gap-2">
                                <label className="text-xs">Font size (pt)<input type="number" min={6} max={72} value={selectedElement.fontSizePt} onChange={(event) => updateElement({ fontSizePt: Number(event.target.value) })} className={fieldClass} /></label>
                                <label className="text-xs">Alignment<select value={selectedElement.alignment} onChange={(event) => updateElement({ alignment: event.target.value as typeof selectedElement.alignment })} className={fieldClass}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                                <label className="text-xs">Font<select value={selectedElement.fontFamily} onChange={(event) => updateElement({ fontFamily: event.target.value as typeof selectedElement.fontFamily })} className={fieldClass}><option value="serif">Serif</option><option value="sans-serif">Sans serif</option></select></label>
                                <label className="text-xs">Text color<input value={selectedElement.color} onChange={(event) => updateElement({ color: event.target.value })} className={fieldClass} /></label>
                                <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedElement.bold} onChange={(event) => updateElement({ bold: event.target.checked })} /> Bold</label>
                              </div>
                            )}
                            {selectedElement.type === 'table' && (
                              <div className="space-y-2 border-t border-leaf-100 pt-2">
                                <label className="block text-xs">Data table<select value={selectedElement.binding} onChange={(event) => changeTableBinding(event.target.value as TableBinding)} className={fieldClass}>{Object.keys(tableFields).map((binding) => <option key={binding} value={binding}>{binding}</option>)}</select></label>
                                {selectedElement.columns.map((column, index) => (
                                  <fieldset key={`${selectedElement.id}-column-${index}`} className="grid grid-cols-2 gap-2 rounded border border-leaf-100 p-2">
                                    <legend className="px-1 text-xs">Column {index + 1}</legend>
                                    <label className="text-xs">Field<select value={column.field} onChange={(event) => updateTableColumn(index, { field: event.target.value as TableField })} className={fieldClass}>{tableFields[selectedElement.binding].map((field) => <option key={field} value={field}>{field}</option>)}</select></label>
                                    <label className="text-xs">Label<input value={column.label} onChange={(event) => updateTableColumn(index, { label: event.target.value })} className={fieldClass} /></label>
                                    <label className="text-xs">Width (%)<input type="number" min={1} max={100} value={column.widthPercent} onChange={(event) => updateTableColumn(index, { widthPercent: Number(event.target.value) })} className={fieldClass} /></label>
                                    <label className="text-xs">Align<select value={column.alignment} onChange={(event) => updateTableColumn(index, { alignment: event.target.value as typeof column.alignment })} className={fieldClass}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                                    <label className="col-span-2 flex items-center justify-between text-xs"><span><input type="checkbox" checked={column.visible} onChange={(event) => updateTableColumn(index, { visible: event.target.checked })} /> Visible</span><Button type="button" onClick={() => updateElement({ columns: selectedElement.columns.filter((_, columnIndex) => columnIndex !== index) })} variant="danger" className="min-h-8 px-2 py-1 text-xs">Remove column</Button></label>
                                  </fieldset>
                                ))}
                                <Button type="button" onClick={addTableColumn} variant="primary">Add table column</Button>
                                <label className="block text-xs">Table font size (pt)<input type="number" min={6} max={24} value={selectedElement.fontSizePt} onChange={(event) => updateElement({ fontSizePt: Number(event.target.value) })} className={fieldClass} /></label>
                                <label className="block text-xs">Empty table text<input value={selectedElement.emptyText} onChange={(event) => updateElement({ emptyText: event.target.value })} className={fieldClass} /></label>
                                <div className="grid grid-cols-2 gap-2"><label className="text-xs">Header background<input value={selectedElement.headerBackground} onChange={(event) => updateElement({ headerBackground: event.target.value })} className={fieldClass} /></label><label className="text-xs">Header text<input value={selectedElement.headerColor} onChange={(event) => updateElement({ headerColor: event.target.value })} className={fieldClass} /></label></div>
                                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={selectedElement.repeatHeader} onChange={(event) => updateElement({ repeatHeader: event.target.checked })} /> Repeat header on new pages</label>
                                <label className="block text-xs">Row behavior<select value={selectedElement.rowBehavior} onChange={(event) => updateElement({ rowBehavior: event.target.value as typeof selectedElement.rowBehavior })} className={fieldClass}><option value="allow-split">Allow rows to split</option><option value="keep-together">Keep rows together</option></select></label>
                              </div>
                            )}
                            {(selectedElement.type === 'photo_group' || selectedElement.type === 'photo') && (
                              <div className="grid grid-cols-2 gap-2 border-t border-leaf-100 pt-2">
                                {selectedElement.type === 'photo_group' ? (
                                  <>
                                    <label className="text-xs">Start photo<input type="number" min={0} max={11} value={selectedElement.startIndex} onChange={(event) => updateElement({ startIndex: Number(event.target.value) })} className={fieldClass} /></label>
                                    <label className="text-xs">Maximum<input type="number" min={1} max={12} value={selectedElement.maxPhotos} onChange={(event) => updateElement({ maxPhotos: Number(event.target.value) })} className={fieldClass} /></label>
                                    <label className="text-xs">Grid columns<input type="number" min={1} max={6} value={selectedElement.columns} onChange={(event) => updateElement({ columns: Number(event.target.value) })} className={fieldClass} /></label>
                                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={selectedElement.continueAcrossPages} onChange={(event) => updateElement({ continueAcrossPages: event.target.checked })} /> Continue to pages</label>
                                  </>
                                ) : <label className="text-xs">Photo index<input type="number" min={0} max={11} value={selectedElement.index} onChange={(event) => updateElement({ index: Number(event.target.value) })} className={fieldClass} /></label>}
                                <label className="text-xs">Image height (mm)<input type="number" min={20} max={250} value={selectedElement.imageHeightMm} onChange={(event) => updateElement({ imageHeightMm: Number(event.target.value) })} className={fieldClass} /></label>
                                <label className="text-xs">Image fit<select value={selectedElement.fit} onChange={(event) => updateElement({ fit: event.target.value as typeof selectedElement.fit })} className={fieldClass}><option value="contain">Contain</option><option value="cover">Cover</option></select></label>
                                <label className="text-xs">Alignment<select value={selectedElement.alignment} onChange={(event) => updateElement({ alignment: event.target.value as typeof selectedElement.alignment })} className={fieldClass}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                                <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={selectedElement.type === 'photo_group' ? selectedElement.showCaptions : selectedElement.showCaption} onChange={(event) => selectedElement.type === 'photo_group' ? updateElement({ showCaptions: event.target.checked }) : updateElement({ showCaption: event.target.checked })} /> Show captions</label>
                              </div>
                            )}
                            {selectedElement.type === 'signature' && (
                              <div className="space-y-2">
                                {(['preparedByLabel', 'name', 'position', 'dateLabel'] as const).map((key) => <label key={key} className="block text-xs">{key}<input value={selectedElement[key]} onChange={(event) => updateElement({ [key]: event.target.value })} className={fieldClass} /></label>)}
                                <label className="block text-xs">Date mode<select value={selectedElement.dateMode} onChange={(event) => updateElement({ dateMode: event.target.value as typeof selectedElement.dateMode })} className={fieldClass}><option value="report_date">Report date</option><option value="blank">Blank</option></select></label>
                              </div>
                            )}
                            {(selectedElement.type === 'logo' || selectedElement.type === 'photo') && (
                              <div className="grid grid-cols-2 gap-2">
                                <label className="text-xs">Width (%)<input type="number" min={1} max={100} value={selectedElement.widthPercent} onChange={(event) => updateElement({ widthPercent: Number(event.target.value) })} className={fieldClass} /></label>
                                {selectedElement.type === 'logo' && (
                                  <>
                                    <label className="text-xs">Image height (mm)<input type="number" min={5} max={100} value={selectedElement.imageHeightMm} onChange={(event) => updateElement({ imageHeightMm: Number(event.target.value) })} className={fieldClass} /></label>
                                    <label className="text-xs">Fit<select value={selectedElement.fit} onChange={(event) => updateElement({ fit: event.target.value as typeof selectedElement.fit })} className={fieldClass}><option value="contain">Contain</option><option value="cover">Cover</option></select></label>
                                    <label className="text-xs">Alignment<select value={selectedElement.alignment} onChange={(event) => updateElement({ alignment: event.target.value as typeof selectedElement.alignment })} className={fieldClass}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                                  </>
                                )}
                              </div>
                            )}
                            {selectedElement.type === 'divider' && <div className="grid grid-cols-2 gap-2"><label className="text-xs">Color<input value={selectedElement.color} onChange={(event) => updateElement({ color: event.target.value })} className={fieldClass} /></label><label className="text-xs">Thickness (mm)<input type="number" min={0.1} max={5} value={selectedElement.thicknessMm} onChange={(event) => updateElement({ thicknessMm: Number(event.target.value) })} className={fieldClass} /></label></div>}
                            {selectedElement.type === 'page_number' && <label className="block text-xs">Format<input value={selectedElement.format} onChange={(event) => updateElement({ format: event.target.value })} className={fieldClass} /><span className="block text-leaf-900/60">Use {'{page}'} and {'{pages}'} tokens.</span></label>}
                            <div className="flex justify-between gap-2 border-t border-leaf-100 pt-2">
                              <div className="flex gap-2">
                                <Button type="button" aria-label="Move element up" disabled={selectedElementIndex <= 0} onClick={() => moveElement(-1)} variant="secondary">↑</Button>
                                <Button type="button" aria-label="Move element down" disabled={selectedElementIndex < 0 || selectedElementIndex >= selectedPage.elements.length - 1} onClick={() => moveElement(1)} variant="secondary">↓</Button>
                              </div>
                              <Button type="button" onClick={removeElement} variant="danger">Remove element</Button>
                            </div>
                          </div>
                        )}
                        {selectedElement.type === 'page_break' && <p className="mt-2 text-sm text-leaf-900/70">This element starts a new printed page.</p>}
                      </details>
                      </fieldset>
                    ) : <p className="text-sm text-leaf-900/60">Select an element on the page to edit it.</p>}
                  </>
                )}
              </section>
            </div>

            <section aria-label="Page thumbnails" className="rounded-xl border border-[#e2e8e2] bg-white p-3 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="text-sm font-bold text-slate-800">Pages</h3><p className="text-xs text-slate-500">Drag to reorder · select to edit</p></div>
                <div className="flex gap-2">
                  <Button type="button" onClick={duplicatePage} disabled={document.pages.length >= 50} variant="secondary">Duplicate page</Button>
                  <Button type="button" onClick={removePage} disabled={document.pages.length <= 1} variant="danger">Delete page</Button>
                  <Button type="button" onClick={addPage} disabled={document.pages.length >= 50} variant="primary">＋ Add page</Button>
                </div>
              </div>
              <ol className="flex gap-3 overflow-x-auto pb-2" aria-label="Template pages. Drag pages to reorder, or use the arrow buttons.">
                {document.pages.map((page, index) => (
                  <li key={page.id} onDragOver={(event) => { if (!pageDragId.current) return; event.preventDefault(); setDropPageId(page.id); }} onDrop={(event) => {
                    event.preventDefault();
                    const sourceId = pageDragId.current ?? event.dataTransfer.getData('text/plain');
                    if (sourceId) reorderPages(sourceId, page.id);
                    pageDragId.current = null;
                    setDropPageId(null);
                  }} className={`w-28 shrink-0 rounded-lg p-1 ${dropPageId === page.id ? 'bg-[#dcfce7]' : ''}`}>
                    <Button type="button" draggable onDragStart={(event) => { pageDragId.current = page.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', page.id); }} onDragEnd={() => { pageDragId.current = null; setDropPageId(null); }} onClick={() => { setPageId(page.id); setElementId(null); }} aria-label={`Select and drag ${page.name} to reorder`} aria-current={page.id === selectedPage?.id ? 'page' : undefined} variant="unstyled" className={`block w-full rounded-md border p-1 transition ${page.id === selectedPage?.id ? 'border-[#228b3b] ring-2 ring-[#228b3b]/20' : 'border-slate-200 hover:border-slate-400'}`}>
                      <span className="flex aspect-[3/4] flex-col gap-1 overflow-hidden rounded-sm bg-white p-2 text-left shadow-sm">
                        <span className="h-1 w-3/4 rounded bg-[#14532d]" />
                        <span className="h-1 w-1/2 rounded bg-[#a7c7a7]" />
                        {page.elements.slice(0, 5).map((element) => <span key={element.id} className={`h-1 rounded ${element.type === 'table' ? 'bg-[#dcebdd]' : 'bg-slate-200'}`} />)}
                        {page.elements.some((element) => element.type === 'photo' || element.type === 'photo_group') && <span className="mt-1 h-8 rounded-sm bg-cover bg-center" style={{ backgroundImage: "url('/kabutihanfarm.jpg')" }} />}
                        <span className="mt-auto border-t border-slate-100 pt-1 text-center text-[7px] text-slate-400">{index + 1}</span>
                      </span>
                    </Button>
                    <span className="block truncate px-1 pt-1 text-center text-xs font-medium text-slate-700">{index + 1}. {page.name}</span>
                    <div className="mt-1 flex justify-center gap-1">
                      <Button type="button" onClick={() => movePageById(page.id, -1)} disabled={index === 0} aria-label={`Move ${page.name} up`} variant="unstyled" className="min-h-8 rounded px-2 text-xs text-slate-500 hover:bg-slate-100">↑</Button>
                      <Button type="button" onClick={() => movePageById(page.id, 1)} disabled={index === document.pages.length - 1} aria-label={`Move ${page.name} down`} variant="unstyled" className="min-h-8 rounded px-2 text-xs text-slate-500 hover:bg-slate-100">↓</Button>
                    </div>
                  </li>
                ))}
                <li className="w-28 shrink-0">
                  <Button type="button" onClick={addPage} disabled={document.pages.length >= 50} variant="primary" className="flex aspect-[3/4] w-full flex-col items-center justify-center text-2xl disabled:opacity-40">＋<span className="mt-1 text-xs font-medium">Add Page</span></Button>
                </li>
              </ol>
            </section>

            {error && <p role="alert" className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
            {draftMessage && <p role="status" className="text-sm text-leaf-900/70">{draftMessage}</p>}
            {draftLoadError && <p role="alert" className="text-sm text-red-800">{draftLoadError}</p>}
            {draft && document && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-leaf-50 p-2 text-sm"><span>Saved draft available: {draft.document.name}</span><Button type="button" onClick={() => startFrom(draft.document)} variant="secondary">Load saved draft</Button></div>}
            {issues.length > 0 && <ul className="list-disc space-y-1 rounded-lg bg-amber-50 p-3 pl-8 text-sm text-amber-900">{issues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}</ul>}
            {validation && !validation.success && <p className="text-xs text-amber-800">{validation.error.issues.length} validation issue(s) need attention.</p>}
            {previewUrl && (
              <section className="space-y-2 rounded-xl border-2 border-leaf-100 p-3" aria-label="PDF preview">
                <div className="flex items-center justify-between"><h3 className="font-semibold">Rendered PDF preview</h3><Button type="button" onClick={() => setPreviewUrl(null)} variant="secondary">Close preview</Button></div>
                <iframe title="Rendered report PDF preview" src={previewUrl} className="h-[65vh] w-full rounded-lg border border-leaf-100" />
              </section>
            )}
            <div className="flex flex-wrap items-end justify-between gap-3 border-t border-leaf-100 pt-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs">Preview year<input type="number" min={2020} max={2100} value={year} onChange={(event) => setYear(Number(event.target.value))} className={fieldClass} /></label>
                <label className="text-xs">Quarter<select value={quarter} onChange={(event) => setQuarter(Number(event.target.value))} className={fieldClass}><option value={1}>Q1</option><option value={2}>Q2</option><option value={3}>Q3</option><option value={4}>Q4</option></select></label>
                {draft && <Button type="button" onClick={() => void discardDraft()} disabled={busy} variant="danger">Discard saved draft</Button>}
              </div>
              <Button type="button" onClick={onClose} variant="secondary">Close editor</Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
